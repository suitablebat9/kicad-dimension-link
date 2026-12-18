import { test, expect, beforeEach, afterEach } from "bun:test";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  existsSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pack, unpack, moveFootprint } from "../src/ipc";
import {
  Service,
  fingerprint,
  type Snapshot,
  type BoardPort,
} from "../src/service";
let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "dimension-link-test-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
function fp(id: string, x: number) {
  return pack("kiapi.board.types.FootprintInstance", {
    id: { value: id },
    position: { xNm: x * 1e6, yNm: 80e6 },
    locked: 1,
    referenceField: {
      text: { text: { text: id, position: { xNm: x * 1e6, yNm: 76e6 } } },
    },
    definition: {
      items: [
        pack("kiapi.board.types.Pad", {
          id: { value: id + "pad" },
          position: { xNm: x * 1e6, yNm: 80e6 },
          number: "1",
        }),
        pack("kiapi.board.types.BoardGraphicShape", {
          shape: {
            segment: {
              start: { xNm: x * 1e6, yNm: 80e6 },
              end: { xNm: (x + 3) * 1e6, yNm: 80e6 },
            },
          },
        }),
      ],
    },
  });
}
class Fake implements BoardPort {
  document: any;
  items = [fp("H1", 80), fp("H2", 120)];
  calls: string[] = [];
  backup: any;
  fail = false;
  constructor() {
    const path = join(dir, "demo.kicad_pcb");
    writeFileSync(path, "test");
    this.document = { type: 3, boardFilename: path };
  }
  snapshot(): Snapshot {
    const raw = this.items.map((any) => ({ any, data: unpack(any) }));
    return {
      document: this.document,
      header: { document: this.document },
      raw,
      points: raw.map(({ data: f }) => ({
        id: f.id.value,
        ref: f.referenceField.text.text.text,
        x: f.position.xNm / 1e6,
        y: f.position.yNm / 1e6,
        locked: false,
      })),
    };
  }
  selection() {
    return ["H1", "H2"];
  }
  call(cmd: string, data: any) {
    this.calls.push(cmd);
    if (cmd === "BeginCommit") {
      this.backup = this.items;
      return { id: { value: "commit" } };
    }
    if (cmd === "UpdateItems") {
      this.items = this.items.map(
        (i) =>
          data.items.find(
            (v: any) => unpack(v).id.value === unpack(i).id.value,
          ) || i,
      );
      return {
        status: 1,
        updatedItems: data.items.map((item: any) => ({
          item,
          status: { code: this.fail ? 7 : 1 },
        })),
      };
    }
    if (cmd === "EndCommit" && data.action === 2) this.items = this.backup;
    return {};
  }
}
const constraints = [
  { id: "width", kind: "dx" as const, items: ["H1", "H2"], value: 45 },
];
test("preview is read-only; apply moves, persists and a new session reloads", async () => {
  const b = new Fake(),
    s = new Service(b);
  const p = s.preview(constraints);
  expect(b.calls).toHaveLength(0);
  expect(b.snapshot().points[1].x).toBe(120);
  await s.apply(p.id);
  expect(b.snapshot().points[1].x).toBe(125);
  expect(b.calls).toEqual(["BeginCommit", "UpdateItems", "EndCommit"]);
  expect(new Service(b).state().constraints).toEqual(constraints);
  expect(existsSync(b.document.boardFilename + ".dimension-link.json")).toBe(
    true,
  );
});
test("undo restores exact geometry and the earlier constraints", async () => {
  const b = new Fake(),
    s = new Service(b),
    before = JSON.stringify(b.snapshot());
  await s.apply(s.preview(constraints).id);
  await s.undo();
  expect(JSON.stringify(b.snapshot())).toBe(before);
  expect(s.state().constraints).toEqual([]);
});
test("stale board and replaced preview refuse without transaction", async () => {
  const b = new Fake(),
    s = new Service(b),
    p = s.preview(constraints);
  b.items[0] = fp("H1", 90);
  await expect(s.apply(p.id)).rejects.toThrow("board changed");
  expect(b.calls).toHaveLength(0);
  const q = s.preview(constraints);
  s.preview(constraints);
  await expect(s.apply(q.id)).rejects.toThrow("Preview again");
});
test("partial update is dropped and not saved", async () => {
  const b = new Fake(),
    s = new Service(b);
  b.fail = true;
  await expect(s.apply(s.preview(constraints).id)).rejects.toThrow("rejected");
  expect(b.snapshot().points[1].x).toBe(120);
  expect(b.calls).toEqual(["BeginCommit", "UpdateItems", "EndCommit"]);
  expect(existsSync(b.document.boardFilename + ".dimension-link.json")).toBe(
    false,
  );
});
test("conflict and missing IDs never enter a transaction", () => {
  const b = new Fake(),
    s = new Service(b);
  expect(() =>
    s.preview([...constraints, { ...constraints[0], id: "other", value: 55 }]),
  ).toThrow();
  expect(() =>
    s.preview([{ ...constraints[0], items: ["H1", "missing"] }]),
  ).toThrow();
  expect(b.calls).toHaveLength(0);
});
test("child pad and field translate without mutating original bytes", () => {
  const raw = fp("H2", 120),
    before = unpack(raw),
    after = unpack(moveFootprint(raw, 5e6, -3e6));
  expect(after.position.xNm).toBe(125e6);
  expect(after.referenceField.text.text.position.yNm).toBe(73e6);
  expect(unpack(after.definition.items[0]).position.xNm).toBe(125e6);
  expect(unpack(after.definition.items[1]).shape.segment.end.xNm).toBe(128e6);
  expect(unpack(raw)).toEqual(before);
});
test("unsupported footprint zone fails before beginning transaction", async () => {
  const b = new Fake(),
    s = new Service(b);
  const f = unpack(b.items[1]);
  f.definition.items.push(pack("kiapi.board.types.Zone", {}));
  b.items[1] = pack("kiapi.board.types.FootprintInstance", f);
  await expect(s.apply(s.preview(constraints).id)).rejects.toThrow(
    "unsupported Zone",
  );
  expect(b.calls).toHaveLength(0);
});
test("sidecar for a different board refuses", () => {
  const b = new Fake(),
    s = new Service(b);
  writeFileSync(
    b.document.boardFilename + ".dimension-link.json",
    JSON.stringify({ version: 1, board: "/wrong", constraints }),
  );
  expect(s.state().warning).toContain("another board");
  expect(() => s.read(b.snapshot())).toThrow();
});
test("newer edits prevent panel undo", async () => {
  const b = new Fake(),
    s = new Service(b);
  await s.apply(s.preview(constraints).id);
  b.items[0] = fp("H1", 91);
  await expect(s.undo()).rejects.toThrow("Board changed");
});
test("saved constraints changed by another panel invalidate preview", async () => {
  const b = new Fake(),
    s = new Service(b),
    p = s.preview(constraints);
  writeFileSync(
    b.document.boardFilename + ".dimension-link.json",
    JSON.stringify({
      version: 1,
      board: b.document.boardFilename,
      constraints: [],
    }),
  );
  await expect(s.apply(p.id)).rejects.toThrow("Saved constraints changed");
  expect(b.calls).toHaveLength(0);
});
test("board fingerprint ignores item enumeration order, but detects content changes", () => {
  const b = new Fake(),
    before = fingerprint(b.snapshot());
  b.items.reverse();
  expect(fingerprint(b.snapshot())).toBe(before);
  b.items[0] = fp("H2", 125);
  expect(fingerprint(b.snapshot())).not.toBe(before);
});
