import { createConnection, createServer } from "node:net";
import { createHash } from "node:crypto";
import { mkdirSync, lstatSync, chmodSync, unlinkSync, writeFileSync, renameSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IPC } from "./ipc";
import { DirectEngine } from "./direct";
import { boardPath } from "./service";
import { compiled, windows, controlPaths } from "./platform";

const args=process.argv.slice(2);
const option=(key:string)=>args[args.indexOf(key)+1];
const apiSocket=args.includes("--socket")?option("--socket"):process.env.KICAD_API_SOCKET;
if(!apiSocket) throw Error("Launch Constrain Distance from KiCad's toolbar.");
process.env.KICAD_API_SOCKET=apiSocket;
if(args.includes("--probe")) {
  const connection=new IPC(apiSocket);
  try{console.log(JSON.stringify(connection.call("GetVersion")));}finally{connection.close();}
  process.exit(0);
}
const {folder,endpoint:control,pidFile,keyFile}=controlPaths(apiSocket);
const uid=windows?undefined:process.getuid!();
mkdirSync(folder,{recursive:true,mode:0o700});
const stat=lstatSync(folder);
if(!stat.isDirectory() || stat.isSymbolicLink() || (!windows&&stat.uid!==uid)) throw Error("Unsafe plugin control directory.");
if(!windows)chmodSync(folder,0o700);
// Windows pipes are not filesystem sockets: authenticate every local request.
if(windows)try{writeFileSync(keyFile,crypto.randomUUID()+crypto.randomUUID(),{flag:"wx",mode:0o600});}catch(e:any){if(e.code!=="EEXIST")throw e;}
const controlToken=windows?readFileSync(keyFile,"utf8"):undefined;
if(windows&&(!lstatSync(keyFile).isFile()||lstatSync(keyFile).isSymbolicLink()))throw Error("Unsafe plugin control key.");
if(windows&&(!controlToken||controlToken.length<64))throw Error("Invalid plugin control key.");
type Request={mode:"add"|"horizontal"|"vertical"|"perpendicular"|"watch"|"cancel"|"move-linked"|"finish-linked";board?:string;hostPid?:number;dimensions?:string[]};
function send(request:Request):Promise<void> {
  return new Promise((resolve,reject)=>{
    const socket=createConnection(control);let result="";
    socket.setTimeout(4000,()=>socket.destroy(Error("Plugin control timed out.")));
    socket.on("connect",()=>socket.write(JSON.stringify({...request,controlToken})+"\n"));
    socket.on("data",data=>{result+=data.toString(); if(result.length>8192) socket.destroy(Error("Invalid plugin response."));});
    socket.on("error",reject);
    socket.on("end",()=>{try {const reply=JSON.parse(result);if(!reply.ok)throw Error(reply.error);resolve();}catch(e){reject(e);}});
  });
}

if(!args.includes("--daemon")) {
  const request:Request={mode:args.includes("--finish-linked")?"finish-linked":args.includes("--move-linked")?"move-linked":args.includes("--cancel")?"cancel":args.includes("--watch")?"watch":"add"};
  for(const kind of ["horizontal","vertical","perpendicular"] as const)if(args.includes("--"+kind))request.mode=kind;
  if(args.includes("--dimensions"))request.dimensions=JSON.parse(option("--dimensions"));
  if(args.includes("--expected-board"))request.board=option("--expected-board");
  if(args.includes("--host-pid"))request.hostPid=Number(option("--host-pid"));
  try { await send(request); }
  catch(e:any) {
    if(!["ECONNREFUSED","ENOENT"].includes(e.code))throw e;
    const childArgs=compiled?[]:[Bun.main];
    const child=Bun.spawn([process.execPath,...childArgs,"--daemon","--socket",apiSocket,...(args.includes("--test-board")?["--test-board",option("--test-board")]:[])],{stdin:"ignore",stdout:"ignore",stderr:"ignore",env:process.env});
    child.unref();
    let error:unknown;
    for(let i=0;i<35;i++) {await Bun.sleep(100);try {await send(request);error=undefined;break;}catch(e){error=e;}}
    if(error)throw error;
  }
  process.exit(0);
}

const ipc=new IPC(apiSocket);
let hostPid=0, busy=false, failures=0;
const engine=new DirectEngine(ipc,message=>notice(message),args.includes("--test-board")?option("--test-board"):undefined);
function notice(message:string) {
  if(!hostPid)return;
  const path=join(folder,`notice-${hostPid}.json`),temp=path+".tmp";
  writeFileSync(temp,JSON.stringify({id:crypto.randomUUID(),board:engine.path,message}),{mode:0o600});renameSync(temp,path);
}
const server=createServer(socket=>{
  // A launcher may disconnect while KiCad holds its UI in a modal dialog.
  // Its closed reply channel must never interrupt an in-flight board commit.
  socket.on("error",()=>{});
  let buffer="";
  socket.setTimeout(5000,()=>socket.destroy());
  socket.on("data",async data=>{
    buffer+=data.toString();if(buffer.length>8192){socket.destroy();return;}if(!buffer.includes("\n"))return;
    socket.pause();
    if(busy){socket.end(JSON.stringify({ok:false,error:"KiCad is processing another constraint; try again."}));return;}
    busy=true;
    let request:Request|undefined;
    try {
      request=JSON.parse(buffer.trim()) as Request;
      if(windows&&(request as any).controlToken!==controlToken)throw Error("Invalid plugin control key.");
      if(!["add","horizontal","vertical","perpendicular","watch","cancel","move-linked","finish-linked"].includes(request.mode))throw Error("Invalid plugin command.");
      if(request.hostPid && Number.isSafeInteger(request.hostPid) && request.hostPid>0)hostPid=request.hostPid;
      const s=engine.read();
      if(request.board && boardPath(s.board)!==request.board)throw Error("KiCad API does not match this editor's board.");
      if(request.mode==="add")await engine.start();
      else if(request.mode==="horizontal"||request.mode==="vertical")await engine.start(request.mode);
      else if(request.mode==="perpendicular"){
        if(request.dimensions&&(!Array.isArray(request.dimensions)||request.dimensions.some(id=>typeof id!=="string")))throw Error("Invalid dimension selection.");
        engine.createPerpendicular(request.dimensions);
      }
      else if(request.mode==="move-linked")engine.startLinkedMove();
      else if(request.mode==="finish-linked")engine.finishLinkedMove();
      else if(request.mode==="cancel")engine.armed=undefined;
      else if(boardPath(s.board)!==engine.path)engine.adopt(s);
      socket.end(JSON.stringify({ok:true}));
    } catch(e) {const message=String((e as Error).message);if(request&&["move-linked","horizontal","vertical","perpendicular"].includes(request.mode))notice(message);socket.end(JSON.stringify({ok:false,error:message}));}
    finally{busy=false;}
  });
});
server.on("error",e=>{if((e as any).code!=="EADDRINUSE")throw e;process.exit(0);});
if(!windows&&existsSync(control)) {
  try {await send({mode:"watch"});process.exit(0);}
  catch(e:any) {if(!["ECONNREFUSED","ENOENT"].includes(e.code))process.exit(0);}
  const s=lstatSync(control);if(!s.isSocket() || s.uid!==uid)throw Error("Unsafe control socket.");unlinkSync(control);
}
server.listen(control,()=>{if(!windows)chmodSync(control,0o600);});
writeFileSync(pidFile,String(process.pid),{mode:0o600});
const timer=setInterval(async()=>{
  if(busy)return;busy=true;
  try{await engine.tick();failures=0;}
  catch(e){
    const message=String((e as Error).message);
    if(/busy|\(4\)/i.test(message))return;
    if(/transport|connection|closed|timed out/i.test(message)){
      let hostAlive=false;
      if(hostPid)try{process.kill(hostPid,0);hostAlive=true;}catch{}
      if(!hostAlive && ++failures>20){clearInterval(timer);server.close();ipc.close();process.exit(0);}
      return;
    }
    engine.armed=undefined;
    notice(message);
    try{engine.adopt(engine.read());}catch{}
  }finally{busy=false;}
},250);
