import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const root=resolve(import.meta.dir,".."), out=resolve(root,"evidence/native-solver-test");
mkdirSync(resolve(root,"evidence"),{recursive:true});
const compiler=process.platform==="darwin"?"clang++":"c++";
const compile=Bun.spawn([compiler,"-std=c++17","-Wall","-Wextra","-Werror","-O2",resolve(root,"native/solver_test.cpp"),"-o",out],{stdout:"inherit",stderr:"inherit"});
if(await compile.exited!==0)process.exit(1);
const run=Bun.spawn([out],{stdout:"inherit",stderr:"inherit"});process.exit(await run.exited);
