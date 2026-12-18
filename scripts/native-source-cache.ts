import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, utimesSync } from "node:fs";

type Snapshot = Map<string, { hash: string; atime: Date; mtime: Date }>;
const hash = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

export function snapshotSources(paths: string[]): Snapshot {
  const result: Snapshot = new Map();
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const stat = lstatSync(path);
    if (stat.isFile()) result.set(path, { hash: hash(path), atime: stat.atime, mtime: stat.mtime });
  }
  return result;
}

// Restore timestamps only for identical bytes. Changed inputs stay newer than cached objects.
export function restoreUnchangedSources(before: Snapshot): number {
  let unchanged = 0;
  for (const [path, saved] of before) {
    if (existsSync(path) && lstatSync(path).isFile() && hash(path) === saved.hash) {
      utimesSync(path, saved.atime, saved.mtime);
      unchanged++;
    }
  }
  return unchanged;
}
