import { resolve } from "node:path";
import { cpSync, existsSync } from "node:fs";
const source=process.argv[2];if(!source)throw Error("Usage: bun scripts/apply-native.ts /path/to/kicad-10.0.5");
const directory=resolve(source),root=resolve(import.meta.dir,"..");
if(!existsSync(resolve(directory,"pcbnew/tools/drawing_tool.cpp")))throw Error("Not a KiCad source tree.");
for(const args of [["apply","--check"],["apply"]]){
  const p=Bun.spawn(["git","-C",directory,...args,resolve(root,"native/kicad-10.0.5.patch")],{stdout:"inherit",stderr:"inherit"});
  if(await p.exited!==0)throw Error("Native patch does not apply cleanly; source version must be 10.0.5.");
}
for(const file of ["driving_solver.h","driving_dimension.h","driving_dimension.cpp"])cpSync(resolve(root,"native",file),resolve(directory,"pcbnew/tools",file));
console.log("Native two-point tool and dimension properties integration applied.");
