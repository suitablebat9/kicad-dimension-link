import {
  cpSync,
  existsSync,
  mkdirSync,
  chmodSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { checkInstallation } from "./check-install";
if (process.platform !== "darwin")
  throw Error(
    "This installer currently supports macOS. See README for other platforms.",
  );
const src = resolve(import.meta.dir, "../dist/dimension-link");
if (!existsSync(join(src, "dimension-link")))
  throw Error("Run bun run build first.");
const parent = join(homedir(), "Documents/KiCad/10.0/plugins"),
  dest = join(parent, "org.dimensionlink.kicad");
if (existsSync(dest)) {
  if (!process.argv.includes("--update"))
    throw Error(
      "A plugin already exists at " +
        dest +
        ". Use --update to replace this plugin while keeping a backup.",
    );
  const manifest = JSON.parse(readFileSync(join(dest, "plugin.json"), "utf8"));
  if (manifest.identifier !== "org.dimensionlink.kicad")
    throw Error(
      "Existing plugin identity does not match; refusing to overwrite it.",
    );
}
mkdirSync(parent, { recursive: true });
const local=join(homedir(),"Library/Application Support/Dimension Link");
mkdirSync(local,{recursive:true});
const runtime=join(local,"runtime");
const staged = join(local, "stage-" + crypto.randomUUID());
cpSync(src, staged, { recursive: true, errorOnExist: true, force: false });
chmodSync(join(staged, "dimension-link"), 0o755);
let backup: string | undefined;
let runtimeBackup: string | undefined;
if (existsSync(dest)) {
  const backups = resolve(parent, "../plugin-backups");
  mkdirSync(backups, { recursive: true });
  backup = join(backups, "dimension-link-" + Date.now());
  renameSync(dest, backup);
}
try {
  if(existsSync(runtime)){
    runtimeBackup=join(local,"backup-"+Date.now());
    renameSync(runtime,runtimeBackup);
  }
  renameSync(staged, runtime);
  symlinkSync(runtime,dest,"dir");
} catch (error) {
  if(runtimeBackup){
    if(existsSync(runtime))renameSync(runtime,join(local,"failed-"+Date.now()));
    renameSync(runtimeBackup,runtime);
  }
  if(existsSync(dest))unlinkSync(dest);
  if (backup) renameSync(backup, dest);
  throw error;
}
console.log(
  "Plugin files installed at " +
    dest +
    "\nEnable Preferences → Plugins → Enable KiCad API in the running app. Restart the entire KiCad application if necessary, including its project manager.",
);
const legacyParent=join(homedir(),"Documents/KiCad/10.0/scripting/plugins");
mkdirSync(legacyParent,{recursive:true});
const adapter=join(legacyParent,"dimension_link");
if(existsSync(adapter)) {
  const file=join(adapter,"__init__.py");
  if(!existsSync(file) || !readFileSync(file,"utf8").includes("class DimensionLink(pcbnew.ActionPlugin)"))throw Error("Foreign legacy plugin at destination; refusing to replace.");
  const backups=resolve(parent,"../plugin-backups");mkdirSync(backups,{recursive:true});
  renameSync(adapter,join(backups,"dimension-link-adapter-"+Date.now()));
}
symlinkSync(join(runtime,"legacy/dimension_link"),adapter,"dir");
console.log("Stock KiCad toolbar/startup adapter installed. Restart the PCB Editor to load it.");
console.log(JSON.stringify(checkInstallation(!process.argv.includes("--offline")), null, 2));
