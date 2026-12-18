import { test, expect } from "bun:test";
import { solve, type Point, type Constraint } from "../src/solver";
const pts: Point[] = [
  { id: "a", ref: "H1", x: 80, y: 80 },
  { id: "b", ref: "H2", x: 120, y: 80 },
  { id: "c", ref: "H3", x: 80, y: 110 },
  { id: "d", ref: "H4", x: 120, y: 110 },
];
const c = (
  kind: Constraint["kind"],
  items: string[],
  value?: number,
): Constraint => ({ id: crypto.randomUUID(), kind, items, value });
test("40 → 45 mm moves the dependent hole while grounding A", () => {
  const s = solve(pts, [c("dx", ["a", "b"], 45), c("alignY", ["a", "b"])]);
  expect(s.points[0]).toEqual(pts[0]);
  expect(s.points[1].x).toBeCloseTo(125, 6);
  expect(s.points[1].y).toBe(80);
  expect(s.moves).toHaveLength(1);
  expect(pts[1].x).toBe(120);
});
test("rectangle propagates dimensions through connected corners", () => {
  const cs = [
    c("dx", ["a", "b"], 45),
    c("dy", ["a", "c"], 35),
    c("alignY", ["a", "b"]),
    c("alignX", ["a", "c"]),
    c("alignX", ["b", "d"]),
    c("alignY", ["c", "d"]),
  ];
  const s = solve(pts, cs);
  expect(s.points[3].x).toBe(125);
  expect(s.points[3].y).toBe(115);
  expect(s.residual).toBeLessThan(1e-6);
});
test("signed dimensions support negative and zero values", () => {
  const s = solve(pts, [c("dx", ["a", "b"], -15), c("dy", ["a", "b"], 0)]);
  expect(s.points[1].x).toBe(65);
  expect(s.points[1].y).toBe(80);
});
test("radial dimension changes radius and keeps bearing nearby", () => {
  const input = [
    { id: "a", ref: "A", x: 0, y: 0 },
    { id: "b", ref: "B", x: 3, y: 4 },
  ];
  const s = solve(input, [c("distance", ["a", "b"], 10)]);
  expect(Math.hypot(s.points[1].x, s.points[1].y)).toBeCloseTo(10, 5);
  expect(s.points[1].x).toBeCloseTo(6, 3);
});
test("coincident centers can separate", () => {
  const s = solve(
    [
      { id: "a", ref: "A", x: 0, y: 0 },
      { id: "b", ref: "B", x: 0, y: 0 },
    ],
    [c("distance", ["a", "b"], 5)],
  );
  expect(s.residual).toBeLessThan(1e-6);
});
test("native lock anchors the moving system", () => {
  const s = solve(
    pts.map((p) => ({ ...p, locked: p.id === "b" })),
    [c("dx", ["a", "b"], 45)],
  );
  expect(s.points[1].x).toBe(120);
  expect(s.points[0].x).toBe(75);
});
test("an explicit anchor cannot nudge a locked footprint even by one nanometer", () => {
  expect(() =>
    solve(
      pts.map((p) => ({ ...p, locked: true })),
      [{ ...c("fixed", ["a"]), x: 80.000001, y: 80 }],
    ),
  ).toThrow("Conflicting anchor");
});
test("fixed anchor can move to explicitly specified position", () => {
  const s = solve(pts, [
    { ...c("fixed", ["a"]), x: 60, y: 70 },
    c("dx", ["a", "b"], 45),
  ]);
  expect(s.points[0].x).toBe(60);
  expect(s.points[1].x).toBe(105);
});
test("equal spacing distributes three and four items between anchors", () => {
  for (const axis of ["X", "Y"] as const) {
    const input = pts.map((p, i) => ({ ...p, x: i * 9, y: i * 9 }));
    const s = solve(input, [
      c(axis === "X" ? "dx" : "dy", ["a", "d"], 60),
      c(axis === "X" ? "equalX" : "equalY", ["a", "b", "c", "d"]),
    ]);
    const key = axis === "X" ? "x" : "y";
    expect(s.points.map((p) => p[key])).toEqual([0, 20, 40, 60]);
  }
});
test("contradictory dimensions and locked anchors refuse", () => {
  expect(() =>
    solve(pts, [c("dx", ["a", "b"], 40), c("dx", ["a", "b"], 45)]),
  ).toThrow("conflict");
  expect(() =>
    solve(
      pts.map((p) => ({ ...p, locked: true })),
      [c("dx", ["a", "b"], 45)],
    ),
  ).toThrow();
  expect(() =>
    solve(
      pts.map((p) => ({ ...p, locked: true })),
      [{ ...c("fixed", ["a"]), x: 0, y: 0 }],
    ),
  ).toThrow("Conflicting anchor");
});
test("missing, duplicate, nonfinite, negative radius and invalid counts refuse", () => {
  for (const bad of [
    c("dx", ["a", "missing"], 5),
    c("dx", ["a", "a"], 5),
    c("distance", ["a", "b"], -5),
    c("dx", ["a", "b"], NaN),
    c("equalX", ["a", "b"]),
    { ...c("fixed", ["a"]), x: NaN, y: 0 },
  ])
    expect(() => solve(pts, [bad])).toThrow();
});
test("disconnected groups retain their own grounding and unused items stay put", () => {
  const s = solve(pts, [c("dx", ["a", "b"], 45), c("dy", ["c", "d"], 10)]);
  expect(s.points[0]).toEqual(pts[0]);
  expect(s.points[2]).toEqual(pts[2]);
  expect(s.points[3].y).toBe(120);
});
test("sampled dimension chains satisfy all equations without input mutation", () => {
  for (let t = 0; t < 25; t++) {
    const points = Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      ref: "H" + i,
      x: i * (t + 1),
      y: 10,
    }));
    const before = JSON.stringify(points);
    const cs = points
      .slice(1)
      .flatMap((p, i) => [
        c("dx", [String(i), p.id], (t + 1) * 1.25),
        c("alignY", [String(i), p.id]),
      ]);
    const s = solve(points, cs);
    for (let i = 1; i < 6; i++)
      expect(s.points[i].x - s.points[i - 1].x).toBeCloseTo((t + 1) * 1.25, 5);
    expect(JSON.stringify(points)).toBe(before);
  }
});
