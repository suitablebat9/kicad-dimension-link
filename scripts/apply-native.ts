import { resolve } from "node:path";
import { cpSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { snapshotSources, restoreUnchangedSources } from "./native-source-cache";
const source=process.argv[2];if(!source)throw Error("Usage: bun scripts/apply-native.ts /path/to/kicad-10.0.5");
const directory=resolve(source),root=resolve(import.meta.dir,"..");
if(!existsSync(resolve(directory,"pcbnew/tools/drawing_tool.cpp")))throw Error("Not a KiCad source tree.");
const overlays=["driving_solver.h","driving_dimension.h","driving_dimension.cpp"];
let before: ReturnType<typeof snapshotSources> | undefined;
if(process.argv[3]==="--refresh"){
  const git=(...args:string[])=>execFileSync("git",["-C",directory,...args],{encoding:"utf8"}).trim();
  if(process.env.GITHUB_ACTIONS!=="true" || git("rev-parse","--show-toplevel")!==directory
      || git("remote","get-url","origin")!=="https://github.com/KiCad/kicad-source-mirror.git"
      || git("rev-parse","HEAD")!==git("rev-parse","10.0.5^{commit}"))
    throw Error("Refresh is restricted to the pinned upstream CI checkout.");
  const paths=git("ls-files","-z").split("\0").filter(Boolean).map(file=>resolve(directory,file));
  before=snapshotSources([...paths,...overlays.map(file=>resolve(directory,"pcbnew/tools",file))]);
  git("reset","--hard","HEAD");
  git("clean","-fd");
}
for(const args of [["apply","--check"],["apply"]]){
  const p=Bun.spawn(["git","-C",directory,...args,resolve(root,"native/kicad-10.0.5.patch")],{stdout:"inherit",stderr:"inherit"});
  if(await p.exited!==0)throw Error("Native patch does not apply cleanly; source version must be 10.0.5.");
}
for(const file of overlays)cpSync(resolve(root,"native",file),resolve(directory,"pcbnew/tools",file));
if(before)console.log(`Preserved timestamps for ${restoreUnchangedSources(before)} unchanged source files.`);
console.log("Native two-point tool and dimension properties integration applied.");
