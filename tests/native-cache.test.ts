import { test, expect } from "bun:test";
import { mkdtempSync, writeFileSync, statSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { snapshotSources, restoreUnchangedSources } from "../scripts/native-source-cache";

test("cache retains old timestamps only for byte-identical source inputs", () => {
  const dir = mkdtempSync(join(tmpdir(), "dimension-link-cache-"));
  try {
    const unchanged = join(dir, "same.h"), changed = join(dir, "changed.h");
    for (const path of [unchanged, changed]) {
      writeFileSync(path, "old source");
      utimesSync(path, 100, 100);
    }
    const before = snapshotSources([unchanged, changed]);
    writeFileSync(unchanged, "old source");
    writeFileSync(changed, "new source");
    for (const path of [unchanged, changed]) utimesSync(path, 200, 200);
    expect(restoreUnchangedSources(before)).toBe(1);
    expect(statSync(unchanged).mtimeMs).toBe(100000);
    expect(statSync(changed).mtimeMs).toBe(200000);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
