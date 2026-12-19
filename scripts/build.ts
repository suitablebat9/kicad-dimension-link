import { mkdirSync, cpSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dir, "..");
const dist = resolve(root, "dist/dimension-link");
mkdirSync(dist, { recursive: true });
const p = Bun.spawn(
  [
    process.execPath,
    "build",
    "--compile",
    resolve(root, "src/direct-main.ts"),
    "--outfile",
    resolve(dist, "dimension-link"),
  ],
  { cwd: root, stdout: "inherit", stderr: "inherit" },
);
if ((await p.exited) !== 0) throw Error("Compilation failed.");
chmodSync(resolve(dist, "dimension-link"), 0o755);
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
