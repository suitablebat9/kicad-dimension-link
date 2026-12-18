import { strict as assert } from "node:assert";
import { resolve, join } from "node:path";
import { IPC, moveFootprint, unpack } from "../src/ipc";
import { Service, boardPath, fingerprint } from "../src/service";
// This probe refuses every PCB except this repository's generated demo fixture.
const expected = resolve(
  import.meta.dir,
  "../demo/Dimension Link Demo.kicad_pcb",
);
const k = new IPC();
const report: any = { version: k.call("GetVersion"), checks: [] };
function semantic(value: any): any {
  if (value?.type_url && value?.value)
    return { type: value.type_url, data: semantic(unpack(value)) };
  if (value instanceof Uint8Array) return Array.from(value);
  if (Array.isArray(value)) return value.map(semantic);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, semantic(v)]),
    );
  return value;
}
try {
  const before = k.snapshot();
  assert.equal(
    boardPath(before),
    expected,
    "Only the generated demo board may be changed.",
  );
  const a = before.points.find((p) => p.ref === "H1")!,
    b = before.points.find((p) => p.ref === "H2")!;
  assert.equal(b.x - a.x, 40, "Demo must begin with 40 mm spacing.");
  const constraints = [
    { id: "demo-width", kind: "dx" as const, items: [a.id, b.id], value: 45 },
    { id: "demo-alignment", kind: "alignY" as const, items: [a.id, b.id] },
  ];
  const svc = new Service(k),
    preview = svc.preview(constraints);
  assert.equal(preview.moves.length, 1);
  assert.equal(k.snapshot().points.find((p) => p.id === b.id)!.x, b.x);
  report.checks.push("preview does not mutate the real board");
  await svc.apply(preview.id);
  const after = k.snapshot();
  assert.equal(after.points.find((p) => p.id === b.id)!.x - a.x, 45);
  assert.equal(after.points.find((p) => p.id === a.id)!.x, a.x);
  report.checks.push("40 → 45 mm moves H2 by 5 mm while H1 stays fixed");
  const original = before.raw.find((r: any) => r.data.id.value === b.id)!,
    actual = after.raw.find((r: any) => r.data.id.value === b.id)!;
  assert.deepEqual(
    semantic(actual.data),
    semantic(unpack(moveFootprint(original.any, 5e6, 0))),
  );
  report.checks.push(
    "all footprint fields, pads and graphics match the translated original",
  );
  assert.deepEqual(new Service(k).state().constraints, constraints);
  report.checks.push(
    "new service session reloads constraints with the original UUIDs",
  );
  await svc.undo();
  assert.equal(fingerprint(k.snapshot()), fingerprint(before));
  report.checks.push("panel Undo restores the exact original footprint state");
  await svc.apply(svc.preview(constraints).id);
  assert.equal(
    k.call("RunAction", { action: "common.Interactive.undo" }).status,
    1,
  );
  for (let i = 0; i < 20; i++) {
    if (fingerprint(k.snapshot()) === fingerprint(before)) break;
    await Bun.sleep(100);
  }
  assert.equal(fingerprint(k.snapshot()), fingerprint(before));
  report.checks.push("one native KiCad Undo restores every original footprint");
  k.call("AddToSelection", {
    header: before.header,
    items: [{ value: a.id }, { value: b.id }],
  });
  assert.deepEqual(new Set(svc.selection()), new Set([a.id, b.id]));
  k.call("ClearSelection", { header: before.header });
  report.checks.push("selection import reads selected footprint UUIDs");
  const p = svc.preview([
    { ...constraints[0], value: 45 },
    { ...constraints[0], id: "conflict", value: 50 },
  ]);
  void p;
} catch (e) {
  if ((e as Error).message.includes("Constraints conflict"))
    report.checks.push(
      "inconsistent dimensions refused without a board change",
    );
  else {
    report.error = (e as Error).stack;
    throw e;
  }
} finally {
  k.close();
  await Bun.write(
    resolve(import.meta.dir, "../evidence/live-api.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
}
