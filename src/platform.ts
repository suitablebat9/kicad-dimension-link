import { homedir, tmpdir } from "node:os";
import { dirname, join, win32, posix } from "node:path";
import { createHash } from "node:crypto";

export const compiled = /(?:\$bunfs[\\/]|^[A-Za-z]:[\\/]~BUN[\\/])/i.test(Bun.main);
export const windows = process.platform === "win32";
export const userKey = windows ? (process.env.USERNAME || "current-user") : String(process.getuid!());
export function runtimeRoot(platform=process.platform, home=homedir(), local=process.env.LOCALAPPDATA) {
  return platform === "win32" ? win32.join(local || win32.join(home,"AppData","Local"),"Dimension Link","runtime")
    : posix.join(home,"Library/Application Support/Dimension Link/runtime");
}
export function controlPaths(apiSocket:string) {
  const folder=join(tmpdir(),`dimension-link-${userKey}`);
  const key=createHash("sha256").update(apiSocket).digest("hex").slice(0,24);
  return {folder, endpoint:windows?`\\\\.\\pipe\\dimension-link-${createHash("sha256").update(homedir()+apiSocket).digest("hex").slice(0,32)}`:join(folder,key+".sock"),pidFile:join(folder,key+".sock.pid"),keyFile:join(folder,key+".control-key")};
}
export function nngCandidates() {
  return [process.env.DIMENSION_LINK_NNG,
    ...(windows ? [join(dirname(process.execPath),"lib","nng.dll"),join(process.env.ProgramFiles||"C:\\Program Files","KiCad","10.0","bin","nng.dll")]
      : ["/Applications/KiCad/KiCad.app/Contents/Frameworks/libnng.1.11.0.dylib","/opt/homebrew/lib/libnng.dylib","/usr/local/lib/libnng.dylib","/usr/lib/libnng.so.1"])
  ].filter(Boolean) as string[];
}
