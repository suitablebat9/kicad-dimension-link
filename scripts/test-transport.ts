// An NNG protocol fixture checks FFI + packaged protobuf lookup. It is not KiCad acceptance.
import {dlopen,FFIType as T,ptr,toArrayBuffer} from "bun:ffi";
import {IPC,pack,type} from "../src/ipc";
import {nngCandidates} from "../src/platform";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
const probeName="dimension-link-probe-"+crypto.randomUUID().slice(0,8)+".sock";
const address=process.argv[3]||(process.platform==="win32"?probeName:join("/tmp",probeName));
if(process.argv[2]==="--server") {
  const dll=nngCandidates().find(existsSync);if(!dll)throw Error("Missing NNG library");
  const lib=dlopen(dll,{
    nng_rep0_open:{args:[T.ptr],returns:T.i32},nng_listen:{args:[T.u32,T.ptr,T.ptr,T.i32],returns:T.i32},
    nng_recv:{args:[T.u32,T.ptr,T.ptr,T.i32],returns:T.i32},nng_send:{args:[T.u32,T.ptr,T.u64,T.i32],returns:T.i32},
    nng_free:{args:[T.ptr,T.u64],returns:T.void},nng_close:{args:[T.u32],returns:T.i32}
  });
  const check=(code:number)=>{if(code)throw Error("NNG fixture error "+code);},socket=new Uint32Array(1);
  check(lib.symbols.nng_rep0_open(ptr(socket)));check(lib.symbols.nng_listen(socket[0],ptr(Buffer.from("ipc://"+address+"\0")),null,0));
  console.log("READY");
  try {
    const data=new BigUint64Array(1),length=new BigUint64Array(1);
    check(lib.symbols.nng_recv(socket[0],ptr(data),ptr(length),1));
    const request=type("kiapi.common.ApiRequest").decode(new Uint8Array(toArrayBuffer(Number(data[0]),0,Number(length[0])))) as any;
    if(!request.message.type_url.endsWith(".GetVersion"))throw Error("Unexpected probe command");
    lib.symbols.nng_free(Number(data[0]),Number(length[0]));
    const response=type("kiapi.common.ApiResponse");
    const body=response.encode(response.fromObject({status:{status:1},message:pack("kiapi.common.commands.GetVersionResponse",{version:{major:10,minor:0,patch:5}})})).finish();
    check(lib.symbols.nng_send(socket[0],ptr(body),body.length,0));
  }finally{lib.symbols.nng_close(socket[0]);}
} else {
  const server=Bun.spawn([process.execPath,import.meta.filename,"--server",address],{stdout:"pipe",stderr:"inherit"});
  try {
    const reader=server.stdout.getReader();const ready=await reader.read();reader.releaseLock();
    if(!new TextDecoder().decode(ready.value).includes("READY"))throw Error("NNG fixture did not start");
    const executable=process.argv[2];let result:any;
    if(executable){const child=Bun.spawn([executable,"--probe","--socket",address],{stdout:"pipe",stderr:"inherit"});result=JSON.parse(await new Response(child.stdout).text());if(await child.exited!==0)throw Error("Packaged worker failed");}
    else {const client=new IPC(address);try{result=client.call("GetVersion");}finally{client.close();}}
    if(result.version?.major!==10)throw Error("Version readback mismatch");
    if(await server.exited!==0)throw Error("NNG fixture failed");
    console.log("PASS: NNG IPC round trip"+(executable?" through packaged worker":""));
  }finally{server.kill();}
}
