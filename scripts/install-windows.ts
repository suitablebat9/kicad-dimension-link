import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { runtimeRoot, compiled } from "../src/platform";

export function installWindows(source:string, runtime:string, documents:string, update=false) {
  if(resolve(source)===resolve(runtime))throw Error("Run the installer from an extracted package, not the installed runtime.");
  for(const file of ["dimension-link.exe","lib/nng.dll","plugin.json","proto/board/board_commands.proto","legacy/dimension_link/__init__.py"])
    if(!existsSync(join(source,file)))throw Error("Incomplete Windows package: "+file);
  if(JSON.parse(readFileSync(join(source,"plugin.json"),"utf8")).identifier!=="org.dimensionlink.kicad")throw Error("Wrong package identity.");
  const adapter=join(documents,"KiCad/10.0/scripting/plugins/dimension_link");
  for(const dest of [runtime,adapter]) {
    if(!existsSync(dest))continue;
    if(lstatSync(dest).isSymbolicLink()||!lstatSync(dest).isDirectory())throw Error("Refusing non-directory destination: "+dest);
    if(!update)throw Error("Already installed. Run Install Dimension Link.exe --update to retain a backup and update.");
    const owned=dest===runtime ? existsSync(join(dest,"plugin.json"))&&JSON.parse(readFileSync(join(dest,"plugin.json"),"utf8")).identifier==="org.dimensionlink.kicad"
      : existsSync(join(dest,"__init__.py"))&&readFileSync(join(dest,"__init__.py"),"utf8").includes("class DimensionLink(pcbnew.ActionPlugin)");
    if(!owned)throw Error("Refusing foreign destination: "+dest);
  }
  const tag=Date.now()+"-"+crypto.randomUUID(),backupRoot=join(documents,"KiCad/10.0/plugin-backups");
  const stages=[runtime+".stage-"+tag,join(backupRoot,"stage-adapter-"+tag)];
  const destinations=[runtime,adapter],backups:string[]=[], installed:boolean[]=[];
  try {
    for(const dest of destinations)mkdirSync(dirname(dest),{recursive:true});
    mkdirSync(backupRoot,{recursive:true});
    cpSync(source,stages[0],{recursive:true,errorOnExist:true,force:false});
    cpSync(join(source,"legacy/dimension_link"),stages[1],{recursive:true,errorOnExist:true,force:false});
    for(let i=0;i<destinations.length;i++) {
      const dest=destinations[i];
      if(existsSync(dest)){backups[i]=i===0?dest+".backup-"+tag:join(backupRoot,"dimension-link-adapter-"+tag);renameSync(dest,backups[i]);}
      renameSync(stages[i],dest);installed[i]=true;
    }
  } catch(e) {
    for(let i=destinations.length-1;i>=0;i--){
      if(installed[i])rmSync(destinations[i],{recursive:true,force:true});
      if(backups[i])renameSync(backups[i],destinations[i]);
    }
    throw e;
  } finally {for(const stage of stages)rmSync(stage,{recursive:true,force:true});}
  return {runtime,adapter,backups:backups.filter(Boolean)};
}

if(import.meta.main) {
  try {
    if(process.platform!=="win32")throw Error("Run this installer on Windows x64.");
    const option=(name:string)=>{const i=process.argv.indexOf(name);if(i<0)return undefined;const value=process.argv[i+1];if(!value||value.startsWith("--"))throw Error("Missing "+name);return value;};
    const documents=option("--documents-home")||process.env.KICAD_DOCUMENTS_HOME||execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command","[Environment]::GetFolderPath('MyDocuments')"],{encoding:"utf8",windowsHide:true}).trim();
    if(!documents)throw Error("Cannot locate Documents. Pass --documents-home with your Documents folder.");
    const source=compiled?dirname(process.execPath):resolve(import.meta.dir,"../dist/dimension-link-windows-x64");
    console.log(JSON.stringify(installWindows(source,runtimeRoot(),documents,process.argv.includes("--update")),null,2));
    console.log("Installed. Enable Preferences > Plugins > Enable KiCad API, then restart standard KiCad. No administrator access is needed.");
  } catch(e) {console.error(String((e as Error).message));process.exitCode=1;}
  // Keep double-clicked installer output visible; scripted installs can opt out.
  if(!process.argv.includes("--quiet")){process.stdout.write("Press Enter to close.");await new Promise<void>(resolve=>{process.stdin.resume();process.stdin.once("data",()=>{process.stdin.pause();resolve();});});}
}
