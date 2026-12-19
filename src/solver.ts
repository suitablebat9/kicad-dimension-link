export type Point = {
  id: string;
  ref: string;
  x: number;
  y: number;
  locked?: boolean;
};
export type Constraint = {
  id: string;
  kind:
    | "fixed"
    | "dx"
    | "dy"
    | "distance"
    | "alignX"
    | "alignY"
    | "horizontal"
    | "vertical"
    | "perpendicular"
    | "equalX"
    | "equalY";
  items: string[];
  value?: number;
  x?: number;
  y?: number;
};
export type Solution = {
  points: Point[];
  residual: number;
  moves: {
    id: string;
    ref: string;
    from: [number, number];
    to: [number, number];
  }[];
};
const kinds = [
  "fixed",
  "dx",
  "dy",
  "distance",
  "alignX",
  "alignY",
  "horizontal",
  "vertical",
  "perpendicular",
  "equalX",
  "equalY",
];
export function validate(points: Point[], constraints: Constraint[]) {
  if (!Array.isArray(constraints) || constraints.length > 200)
    throw Error("Use at most 200 constraints.");
  const ids = new Set(points.map((p) => p.id)),
    seen = new Set<string>();
  for (const p of points)
    if (![p.x, p.y].every(Number.isFinite))
      throw Error("Invalid footprint coordinates.");
  for (const c of constraints) {
    if (
      !c ||
      typeof c.id !== "string" ||
      seen.has(c.id) ||
      !kinds.includes(c.kind)
    )
      throw Error("Invalid or duplicate constraint.");
    seen.add(c.id);
    const n = c.kind === "fixed" ? 1 : c.kind.startsWith("equal") ? 3 : 2;
    if (
      !Array.isArray(c.items) ||
      (c.kind === "perpendicular" ? ![3,4].includes(c.items.length) : c.kind.startsWith("equal")
        ? c.items.length < n
        : c.items.length !== n) ||
      c.items.length > 100 ||
      new Set(c.items).size !== c.items.length
    )
      throw Error(`${c.id}: invalid footprint count.`);
    if (c.items.some((id) => !ids.has(id)))
      throw Error(
        `${c.id}: a referenced footprint is missing. Remove or repair this constraint.`,
      );
    if (c.kind === "perpendicular") {
      const ps = c.items.map(id => points.find(p => p.id === id)!);
      const [a,b] = ps, d = ps.at(-1)!, start = ps.length === 3 ? a : ps[2];
      if (Math.min(Math.hypot(b.x-a.x,b.y-a.y),Math.hypot(d.x-start.x,d.y-start.y)) < 0.00001)
        throw Error(`${c.id}: perpendicular segments must have nonzero length (at least 0.00001 mm).`);
    }
    if (
      ["dx", "dy", "distance"].includes(c.kind) &&
      (typeof c.value !== "number" ||
        !Number.isFinite(c.value) ||
        Math.abs(c.value) > 2000 ||
        (c.kind === "distance" && c.value! < 0))
    )
      throw Error(
        `${c.id}: enter a finite dimension in mm (0–2000 for distance).`,
      );
    if (
      c.kind === "fixed" &&
      ![c.x, c.y].every(
        (v) =>
          typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 2000,
      )
    )
      throw Error(`${c.id}: invalid anchor coordinates.`);
  }
}
// Damped least squares, with hard anchors removed from the free variables. Starting at
// the current layout and taking minimum-norm steps preserves unconstrained freedoms.
export function solve(input: Point[], constraints: Constraint[]): Solution {
  validate(input, constraints);
  const points = input.map((p) => ({ ...p })),
    byId = new Map(points.map((p) => [p.id, p]));
  // Three anchors describe AB and AC; four describe AB and CD. An explicit
  // distance drives its segment length; otherwise retain the original length.
  // Length rows prevent collapse from satisfying a right angle.
  const segmentLength = (a: Point, b: Point) => {
    const distance = constraints.find(c => c.kind === "distance" &&
      c.items.includes(a.id) && c.items.includes(b.id));
    const length = distance ? distance.value! : Math.hypot(b.x-a.x,b.y-a.y);
    if (length < 0.00001)
      throw Error("Constraints conflict: perpendicular segments require nonzero length.");
    return length;
  };
  const perpendicular = constraints.filter(c => c.kind === "perpendicular").map(c => {
    const ps = c.items.map(id => byId.get(id)!);
    const [a,b] = ps, d = ps.at(-1)!, start = ps.length === 3 ? a : ps[2];
    return {a,b,start,d,l1:segmentLength(a,b),l2:segmentLength(start,d)};
  });
  const fixed = new Map<string, [number, number]>();
  for (const p of points) if (p.locked) fixed.set(p.id, [p.x, p.y]);
  for (const c of constraints.filter((c) => c.kind === "fixed")) {
    const old = fixed.get(c.items[0]);
    if (old && Math.hypot(old[0] - c.x!, old[1] - c.y!) > 1e-9)
      throw Error(`Conflicting anchor: ${byId.get(c.items[0])!.ref}.`);
    if (!old) fixed.set(c.items[0], [c.x!, c.y!]);
  }
  // Ground each otherwise-floating connected component at its first referenced item.
  const adjacency = new Map<string, Set<string>>();
  for (const c of constraints)
    for (const id of c.items) {
      if (!adjacency.has(id)) adjacency.set(id, new Set());
      for (const other of c.items) adjacency.get(id)!.add(other);
    }
  const visited = new Set<string>();
  for (const id of adjacency.keys()) {
    if (visited.has(id)) continue;
    const group: string[] = [],
      queue = [id];
    while (queue.length) {
      const v = queue.pop()!;
      if (visited.has(v)) continue;
      visited.add(v);
      group.push(v);
      queue.push(...adjacency.get(v)!);
    }
    if (!group.some((v) => fixed.has(v))) {
      const p = byId.get(id)!;
      fixed.set(id, [p.x, p.y]);
    }
  }
  for (const [id, [x, y]] of fixed) Object.assign(byId.get(id)!, { x, y });
  const free = points.filter((p) => adjacency.has(p.id) && !fixed.has(p.id));
  if (free.length > 150)
    throw Error("Constrain at most 150 movable footprints per solve.");
  const residuals = () => {
    const rows: number[] = [];
    for (const c of constraints) {
      const ps = c.items.map((id) => byId.get(id)!);
      const [a, b] = ps;
      if (c.kind === "fixed") continue;
      if (c.kind === "dx" || c.kind === "alignX" || c.kind === "vertical")
        rows.push(b.x - a.x - (c.kind === "dx" ? c.value! : 0));
      if (c.kind === "dy" || c.kind === "alignY" || c.kind === "horizontal")
        rows.push(b.y - a.y - (c.kind === "dy" ? c.value! : 0));
      if (c.kind === "distance")
        rows.push(Math.hypot(b.x - a.x, b.y - a.y) - c.value!);
      if (c.kind === "equalX" || c.kind === "equalY") {
        const axis = c.kind === "equalX" ? "x" : "y";
        for (let i = 2; i < ps.length; i++)
          rows.push(ps[i][axis] - 2 * ps[i - 1][axis] + ps[i - 2][axis]);
      }
    }
    for (const {a,b,start,d,l1,l2} of perpendicular) {
      const ux=b.x-a.x, uy=b.y-a.y, vx=d.x-start.x, vy=d.y-start.y;
      const u=Math.hypot(ux,uy),v=Math.hypot(vx,vy);
      // Normalized cosine times the shorter original length gives a mm
      // residual independent of coordinate origin and segment length ratio.
      rows.push((ux*vx+uy*vy)/Math.max(u*v,1e-20)*Math.min(l1,l2),u-l1,v-l2);
    }
    return rows;
  };
  // Parallel segments are a stationary point of the angular residual.
  // Break that symmetry deterministically using only an available endpoint.
  for (const {a,b,start,d,l1,l2} of perpendicular) {
    const ux=b.x-a.x,uy=b.y-a.y,vx=d.x-start.x,vy=d.y-start.y;
    if (Math.abs(ux*vy-uy*vx) < 1e-9*l1*l2) {
      if (!fixed.has(d.id)) {d.x-=uy/l1*l2*0.01;d.y+=ux/l1*l2*0.01;}
      else if (!fixed.has(start.id)) {start.x+=uy/l1*l2*0.01;start.y-=ux/l1*l2*0.01;}
      else if (!fixed.has(b.id)) {b.x-=vy/l2*l1*0.01;b.y+=vx/l2*l1*0.01;}
      else if (!fixed.has(a.id)) {a.x+=vy/l2*l1*0.01;a.y-=vx/l2*l1*0.01;}
    }
  }
  // Coincident centers have an undefined radial gradient; choose deterministic +X.
  for (const c of constraints.filter(
    (c) => c.kind === "distance" && c.value! > 0,
  )) {
    const a = byId.get(c.items[0])!,
      b = byId.get(c.items[1])!;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) {
      if (!fixed.has(b.id)) b.x += 0.00001;
      else if (!fixed.has(a.id)) a.x -= 0.00001;
    }
  }
  let lambda = 1e-6;
  for (let iter = 0; iter < 160; iter++) {
    const r = residuals();
    if (Math.max(0, ...r.map(Math.abs)) < 0.0000001) break;
    const n = free.length * 2;
    if (!n) break;
    const j = r.map(() => Array(n).fill(0));
    const h = 1e-5;
    for (let k = 0; k < n; k++) {
      const p = free[k >> 1],
        axis = k % 2 ? "y" : "x",
        v = p[axis];
      p[axis] = v + h;
      const rr = residuals();
      p[axis] = v;
      for (let i = 0; i < r.length; i++) j[i][k] = (rr[i] - r[i]) / h;
    }
    const a = Array.from({ length: n }, (_, k) =>
      Array.from({ length: n + 1 }, (_, l) =>
        l === n
          ? -j.reduce((s, row, i) => s + row[k] * r[i], 0)
          : j.reduce((s, row) => s + row[k] * row[l], 0) +
            (k === l ? lambda : 0),
      ),
    );
    for (let k = 0; k < n; k++) {
      let pivot = k;
      for (let i = k + 1; i < n; i++)
        if (Math.abs(a[i][k]) > Math.abs(a[pivot][k])) pivot = i;
      [a[k], a[pivot]] = [a[pivot], a[k]];
      const d = a[k][k];
      if (Math.abs(d) < 1e-20) continue;
      for (let l = k; l <= n; l++) a[k][l] /= d;
      for (let i = 0; i < n; i++) {
        if (i === k) continue;
        const f = a[i][k];
        for (let l = k; l <= n; l++) a[i][l] -= f * a[k][l];
      }
    }
    const before = free.map((p) => [p.x, p.y]);
    for (let k = 0; k < n; k++) free[k >> 1][k % 2 ? "y" : "x"] += a[k][n];
    const score = (v: number[]) => v.reduce((s, x) => s + x * x, 0);
    if (score(residuals()) >= score(r)) {
      free.forEach((p, i) => {
        p.x = before[i][0];
        p.y = before[i][1];
      });
      lambda *= 10;
    } else lambda = Math.max(1e-12, lambda / 3);
  }
  for (const p of points) {
    p.x = Math.round(p.x * 1e6) / 1e6;
    p.y = Math.round(p.y * 1e6) / 1e6;
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      Math.abs(p.x) > 2000 ||
      Math.abs(p.y) > 2000
    )
      throw Error("Solution outside supported board coordinates.");
  }
  const residual = Math.max(0, ...residuals().map(Math.abs));
  if (residual > 0.0000015)
    throw Error(
      `Constraints conflict or could not converge (largest error ${residual.toFixed(6)} mm). Check dimensions, anchors and locked footprints. Nothing was moved.`,
    );
  return {
    points,
    residual,
    moves: points.flatMap((p, i) =>
      Math.hypot(p.x - input[i].x, p.y - input[i].y) > 0.0000005
        ? [
            {
              id: p.id,
              ref: p.ref,
              from: [input[i].x, input[i].y] as [number, number],
              to: [p.x, p.y] as [number, number],
            },
          ]
        : [],
    ),
  };
}
