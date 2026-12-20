import { mkdirSync, cpSync, chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dir, "..");
const windows=process.argv.includes("--windows");
const dist = resolve(root, windows?"dist/dimension-link-windows-x64":"dist/dimension-link");
mkdirSync(dist, { recursive: true });
const p = Bun.spawn(
  [
    process.execPath,
    "build",
    "--compile",
    ...(windows?["--target=bun-windows-x64-baseline"]:[]),
    resolve(root, "src/direct-main.ts"),
    "--outfile",
    resolve(dist, windows?"dimension-link.exe":"dimension-link"),
  ],
  { cwd: root, stdout: "inherit", stderr: "inherit" },
);
if ((await p.exited) !== 0) throw Error("Compilation failed.");
if(!windows)chmodSync(resolve(dist, "dimension-link"), 0o755);
for (const file of [
  "proto",
  "legacy",
  "docs",
  "icons",
  "plugin.json",
  "README.md",
  "VERIFICATION.md",
  "LICENSE",
  "THIRD_PARTY.md",
])
  cpSync(resolve(root, file), resolve(dist, file), { recursive: true });
console.log("Built " + dist);
mkdirSync(resolve(dist, "demo"), { recursive: true });
cpSync(resolve(root, "demo/Dimension Link Demo.kicad_pcb"), resolve(dist, "demo/Dimension Link Demo.kicad_pcb"));
if(windows) {
  const dll=process.env.DIMENSION_LINK_WINDOWS_NNG;
  if(!dll||!existsSync(dll))throw Error("Set DIMENSION_LINK_WINDOWS_NNG to the Windows x64 NNG DLL. See docs/windows.md.");
  mkdirSync(resolve(dist,"lib"),{recursive:true});cpSync(dll,resolve(dist,"lib/nng.dll"));
  const license=process.env.DIMENSION_LINK_WINDOWS_NNG_LICENSE;
  if(!license||!existsSync(license))throw Error("Set DIMENSION_LINK_WINDOWS_NNG_LICENSE to NNG's LICENSE.txt.");
  cpSync(license,resolve(dist,"lib/NNG-LICENSE.txt"));
  const installer=Bun.spawn([process.execPath,"build","--compile","--target=bun-windows-x64-baseline",resolve(root,"scripts/install-windows.ts"),"--outfile",resolve(dist,"Install Dimension Link.exe")],{cwd:root,stdout:"inherit",stderr:"inherit"});
  if(await installer.exited!==0)throw Error("Windows installer compilation failed.");
  const manifest=JSON.parse(readFileSync(resolve(dist,"plugin.json"),"utf8"));manifest.actions[0].entrypoint="dimension-link.exe";
  writeFileSync(resolve(dist,"plugin.json"),JSON.stringify(manifest,null,2)+"\n");
}
