import { existsSync, accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { IPC } from "../src/ipc";

export function checkInstallation(probeAPI=true) {
  const dir = join(homedir(), "Documents/KiCad/10.0/plugins/org.dimensionlink.kicad");
  const adapter = join(homedir(), "Documents/KiCad/10.0/scripting/plugins/dimension_link/__init__.py");
  let filesInstalled = existsSync(join(dir, "plugin.json")) && existsSync(adapter) && existsSync(join(dir,"proto/board/board_commands.proto"));
  try { accessSync(join(dir, "dimension-link"), constants.X_OK); }
  catch { filesInstalled = false; }
  let apiAvailable = false;
  let ipc: IPC | undefined;
  try { if(probeAPI){ipc = new IPC(); apiAvailable = !!ipc.call("GetVersion").version;} }
  catch { /* Offline or disabled is setup-incomplete, never a successful activation. */ }
  finally { ipc?.close(); }
  return { filesInstalled, apiAvailable, toolbarDiscovery: "unverified" };
}

if (import.meta.main) {
  const status = checkInstallation();
  console.log(JSON.stringify(status, null, 2));
  if (!status.apiAvailable) console.log("Activation incomplete: enable Preferences → Plugins → Enable KiCad API in the running app. Restart the entire KiCad application if necessary; closing only the PCB window may leave the manager running with old settings.");
  process.exitCode = status.filesInstalled && status.apiAvailable ? 0 : 2;
}
