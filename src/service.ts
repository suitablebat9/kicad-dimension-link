import {
  existsSync,
  readFileSync,
  renameSync,
  unlinkSync,
  lstatSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { IPC, moveFootprint, unpack } from "./ipc";
import { solve, validate, type Constraint } from "./solver";

export type Snapshot = ReturnType<IPC["snapshot"]>;
export interface BoardPort {
  snapshot(): Snapshot;
  selection(header: any): string[];
  call(command: string, data?: any): any;
}
export function fingerprint(s: Snapshot) {
  const items = s.raw
    .map((r: any) => [
      r.data.id.value,
      r.any.type_url,
      Buffer.from(r.any.value).toString("base64"),
    ])
    .sort((a: any, b: any) => a[0].localeCompare(b[0]));
  return createHash("sha256")
    .update(JSON.stringify([s.document, items]))
    .digest("hex");
}
export function boardPath(s: Snapshot) {
  const filename = s.document.boardFilename;
  if (!filename || !filename.endsWith(".kicad_pcb"))
    throw Error("Save the PCB in KiCad before adding constraints.");
  const path = isAbsolute(filename)
    ? filename
    : join(s.document.project?.path || "", filename);
  if (!isAbsolute(path) || !existsSync(path))
    throw Error("Save the PCB in KiCad before adding constraints.");
  return resolve(path);
}
export class Service {
  private pending?: {
    id: string;
    baseline: string;
    sidecar: string;
    constraints: Constraint[];
    solution: ReturnType<typeof solve>;
    snapshot: Snapshot;
  };
  private history?: {
    before: Snapshot;
    after: string;
    constraints: Constraint[];
  };
  constructor(public board: BoardPort) {}
  read(s: Snapshot): Constraint[] {
    const path = boardPath(s) + ".dimension-link.json";
    if (!existsSync(path)) return [];
    if (lstatSync(path).isSymbolicLink())
      throw Error("Constraint file must not be a symlink.");
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (data.version !== 1 || data.board !== boardPath(s))
      throw Error("Constraint file belongs to another board.");
    validate(s.points, data.constraints);
    return data.constraints;
  }
  state() {
    const s = this.board.snapshot();
    let constraints: Constraint[] = [],
      warning = "";
    try {
      constraints = this.read(s);
    } catch (e) {
      warning = String((e as Error).message);
    }
    return {
      board: boardPath(s),
      points: s.points,
      constraints,
      warning,
      canUndo: !!this.history && this.history.after === fingerprint(s),
    };
  }
  selection() {
    const s = this.board.snapshot();
    return this.board.selection(s.header);
  }
  private sidecar(s: Snapshot) {
    const path = boardPath(s) + ".dimension-link.json";
    return existsSync(path)
      ? createHash("sha256").update(readFileSync(path)).digest("hex")
      : "absent";
  }
  preview(constraints: Constraint[]) {
    const s = this.board.snapshot();
    boardPath(s);
    const solution = solve(s.points, constraints);
    const id = crypto.randomUUID();
    this.pending = {
      id,
      baseline: fingerprint(s),
      sidecar: this.sidecar(s),
      constraints: structuredClone(constraints),
      solution,
      snapshot: s,
    };
    return { id, ...solution };
  }
  private stage(s: Snapshot, constraints: Constraint[]) {
    const path = boardPath(s) + ".dimension-link.json";
    if (existsSync(path) && lstatSync(path).isSymbolicLink())
      throw Error("Constraint file must not be a symlink.");
    const temp = path + "." + crypto.randomUUID() + ".tmp";
    const data =
      JSON.stringify(
        { version: 1, board: boardPath(s), constraints },
        null,
        2,
      ) + "\n";
    return { path, temp, data };
  }
  private transaction(s: Snapshot, items: any[], message: string) {
    if (!items.length) return;
    const id = this.board.call("BeginCommit", { header: s.header }).id;
    if (!id?.value) throw Error("KiCad did not start an undo transaction.");
    try {
      const r = this.board.call("UpdateItems", { header: s.header, items });
      if (
        r.status !== 1 ||
        r.updatedItems?.length !== items.length ||
        r.updatedItems.some((i: any) => i.status?.code !== 1)
      )
        throw Error("KiCad rejected one or more footprint updates.");
      this.board.call("EndCommit", {
        id,
        action: 1,
        message,
        header: s.header,
      });
    } catch (e) {
      try {
        this.board.call("EndCommit", { id, action: 2, header: s.header });
      } catch (drop) {
        throw Error(
          `Update failed and rollback could not be confirmed: ${String(e)}; ${String(drop)}`,
        );
      }
      throw e;
    }
  }
  async apply(id: string) {
    const p = this.pending;
    if (!p || p.id !== id) throw Error("Preview again before applying.");
    this.pending = undefined;
    const current = this.board.snapshot();
    if (fingerprint(current) !== p.baseline)
      throw Error(
        "The board changed after preview. Preview again; nothing was moved.",
      );
    if (this.sidecar(current) !== p.sidecar)
      throw Error(
        "Saved constraints changed after preview. Refresh the panel before applying.",
      );
    // Translate and validate every footprint before opening the transaction.
    const items = p.solution.moves.map((m) => {
      const raw = current.raw.find((r: any) => r.data.id.value === m.id)!.any;
      return moveFootprint(
        raw,
        Math.round((m.to[0] - m.from[0]) * 1e6),
        Math.round((m.to[1] - m.from[1]) * 1e6),
      );
    });
    const saved = this.read(current),
      stage = this.stage(current, p.constraints);
    await Bun.write(stage.temp, stage.data, { mode: 0o600 });
    let committed = false;
    try {
      this.transaction(current, items, "Dimension Link: apply constraints");
      committed = true;
      const after = this.board.snapshot();
      for (const target of p.solution.points) {
        const actual = after.points.find((q) => q.id === target.id);
        if (
          !actual ||
          Math.hypot(actual.x - target.x, actual.y - target.y) > 0.0000015
        )
          throw Error(
            "KiCad readback differs from the solved layout. Use native Undo to restore geometry.",
          );
      }
      renameSync(stage.temp, stage.path);
      this.history = {
        before: current,
        after: fingerprint(after),
        constraints: saved,
      };
      return {
        moved: items.length,
        residual: p.solution.residual,
        ...this.state(),
      };
    } catch (e) {
      if (existsSync(stage.temp)) unlinkSync(stage.temp);
      throw Error(
        `${(e as Error).message}${committed ? " The board transaction completed; constraint saving/readback may need recovery." : ""}`,
      );
    }
  }
  async undo() {
    const h = this.history;
    if (!h) throw Error("No plugin apply to undo in this panel session.");
    const s = this.board.snapshot();
    if (fingerprint(s) !== h.after)
      throw Error(
        "Board changed since Apply. Use KiCad’s native Undo; this panel will not overwrite newer edits.",
      );
    const changed = h.before.raw
      .filter((r: any) => {
        const live = s.raw.find(
          (x: any) => x.data.id.value === r.data.id.value,
        );
        return JSON.stringify(live?.data) !== JSON.stringify(r.data);
      })
      .map((r: any) => r.any);
    const stage = this.stage(s, h.constraints);
    await Bun.write(stage.temp, stage.data, { mode: 0o600 });
    try {
      this.transaction(
        s,
        changed,
        "Dimension Link: restore previous placement",
      );
      const after = this.board.snapshot();
      if (fingerprint(after) !== fingerprint(h.before))
        throw Error("Undo readback did not match original footprint state.");
      renameSync(stage.temp, stage.path);
      this.history = undefined;
      return this.state();
    } catch (e) {
      if (existsSync(stage.temp)) unlinkSync(stage.temp);
      throw e;
    }
  }
}
