import { resolve, dirname } from "node:path";
import {existsSync, renameSync, readdirSync} from "node:fs";
const input=process.argv[2];if(!input)throw Error("Usage: bun scripts/package-native.ts /path/to/KiCad.app");
const app=resolve(input);if(!existsSync(resolve(app,"Contents/MacOS/kicad")))throw Error("Missing built KiCad bundle.");
async function run(args:string[]){const p=Bun.spawn(args,{stdout:"inherit",stderr:"inherit"});if(await p.exited!==0)throw Error("Command failed: "+args[0]);}
const plist=resolve(app,"Contents/Info.plist");
const helpers=resolve(app,"Contents/Applications");
for(const entry of readdirSync(helpers).filter(name=>name.endsWith(".app"))){
    const helper=resolve(helpers,entry), helperPlist=resolve(helper,"Contents/Info.plist");
    const suffix=entry.slice(0,-4);
    await run(["/usr/libexec/PlistBuddy","-c",`Set :CFBundleIdentifier org.dimensionlink.kicad.native.${suffix}`,helperPlist]);
    if(suffix==="pcbnew")await run(["/usr/libexec/PlistBuddy","-c","Set :CFBundleName Dimension Link PCB Editor",helperPlist]);
    await run(["codesign","--force","--sign","-",helper]);
}
await run(["/usr/libexec/PlistBuddy","-c","Set :CFBundleIdentifier org.dimensionlink.kicad.native",plist]);
await run(["/usr/libexec/PlistBuddy","-c","Set :CFBundleName KiCad Dimension Link",plist]);
await run(["codesign","--force","--sign","-",app]);
const named=resolve(dirname(app),"KiCad Dimension Link.app");renameSync(app,named);
await run(["codesign","--verify","--deep","--strict",named]);
await run(["ditto","-c","-k","--keepParent",named,resolve("KiCad-Dimension-Link-arm64.zip")]);
console.log("Separate native app packaged with its own bundle identifier and preference root.");
