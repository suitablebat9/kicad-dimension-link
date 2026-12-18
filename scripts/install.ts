import {
  cpSync,
  existsSync,
  mkdirSync,
  chmodSync,
  readFileSync,
  renameSync,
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
const staged = join(parent, ".dimension-link-stage-" + crypto.randomUUID());
cpSync(src, staged, { recursive: true, errorOnExist: true, force: false });
chmodSync(join(staged, "dimension-link"), 0o755);
let backup: string | undefined;
if (existsSync(dest)) {
  const backups = resolve(parent, "../plugin-backups");
  mkdirSync(backups, { recursive: true });
  backup = join(backups, "dimension-link-" + Date.now());
  renameSync(dest, backup);
}
try {
  renameSync(staged, dest);
} catch (error) {
  if (backup) renameSync(backup, dest);
  throw error;
}
console.log(
  "Plugin files installed at " +
    dest +
    "\nEnable Preferences → Plugins → Enable KiCad API in the running app. Restart the entire KiCad application if necessary, including its project manager.",
);
console.log(JSON.stringify(checkInstallation(), null, 2));
