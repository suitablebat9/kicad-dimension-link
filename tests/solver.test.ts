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
test("horizontal and vertical constrain anchor axes while preserving locked anchors", () => {
  const input=pts.map(p=>({...p,locked:p.id==="a"}));
  const s=solve(input,[c("horizontal",["a","b"]),c("vertical",["a","c"])]);
  expect(s.points[0]).toEqual(input[0]);
  expect(s.points[1].y).toBe(80);expect(s.points[2].x).toBe(80);
  const rotated=[{...input[0]},{...input[1],y:90},{...input[2],x:90}];
  const result=solve(rotated,[c("horizontal",["a","b"]),c("vertical",["a","c"])]);
  expect(result.points[1].y).toBe(80);expect(result.points[2].x).toBe(80);
  expect(()=>solve(rotated.map(p=>({...p,locked:true})),[c("horizontal",["a","b"])] )).toThrow("conflict");
});
test("perpendicular solves rotated and parallel segments without collapse and is repeatable", () => {
  for(const shared of [true,false]) for(const angle of [0,0.25,1,2.5]) {
    const make=(id:string,x:number,y:number):Point=>({id,ref:id,x:x*Math.cos(angle)-y*Math.sin(angle)+20,y:x*Math.sin(angle)+y*Math.cos(angle)+30});
    const input=shared?[make("a",0,0),make("b",12,0),make("c",7,0)]:[make("a",0,0),make("b",12,0),make("c",30,20),make("d",37,20)];
    const before=structuredClone(input),cs=[c("perpendicular",input.map(p=>p.id))];
    const result=solve(input,cs),[a,b]=result.points,start=shared?a:result.points[2],end=result.points.at(-1)!;
    const ux=b.x-a.x,uy=b.y-a.y,vx=end.x-start.x,vy=end.y-start.y;
    expect(Math.hypot(ux,uy)).toBeCloseTo(12,5);expect(Math.hypot(vx,vy)).toBeCloseTo(7,5);
    expect(Math.abs((ux*vx+uy*vy)/12)).toBeLessThan(0.000002);
    expect(solve(result.points,cs).moves).toHaveLength(0);
    expect(solve(input,cs)).toEqual(result);expect(input).toEqual(before);
  }
});
test("perpendicular preserves locked segment and rejects degenerate or conflicting input", () => {
  const input:Point[]=[{id:"a",ref:"A",x:10,y:10,locked:true},{id:"b",ref:"B",x:13,y:14,locked:true},{id:"c",ref:"C",x:18,y:12}];
  const cs=[c("perpendicular",["a","b","c"])],result=solve(input,cs);
  expect(result.points.slice(0,2)).toEqual(input.slice(0,2));
  expect(result.residual).toBeLessThan(0.0000015);
  expect(()=>solve(input.map(p=>({...p,locked:true})),cs)).toThrow("conflict");
  expect(()=>solve(input.map(p=>p.id==="c"?{...p,x:10,y:10}:p),cs)).toThrow("nonzero");
  expect(()=>solve(input,[c("perpendicular",["a","b"])])).toThrow("count");
  expect(()=>solve(input,[...cs,{...c("fixed",["c"]),x:10,y:10}])).toThrow("conflict");
});
test("perpendicular accommodates unequal lengths and arbitrary initial bearings", () => {
  for (const angle of [0.1,0.7,1.5,2.9,Math.PI]) {
    const input:Point[]=[{id:"a",ref:"A",x:0,y:0,locked:true},{id:"b",ref:"B",x:30,y:40,locked:true},{id:"c",ref:"C",x:10,y:20,locked:true},{id:"d",ref:"D",x:10+0.2*Math.cos(angle),y:20+0.2*Math.sin(angle)}];
    const result=solve(input,[c("perpendicular",["a","b","c","d"])]);
    expect(result.points.slice(0,3)).toEqual(input.slice(0,3));
    const d=result.points[3];
    expect(Math.hypot(d.x-10,d.y-20)).toBeCloseTo(0.2,5);
    expect(Math.abs(30*(d.x-10)+40*(d.y-20))/50).toBeLessThan(0.0000015);
  }
});
test("distance edits drive perpendicular segment lengths in either endpoint order", () => {
  for (const shared of [true,false]) for (const reverse of [true,false]) {
    const input:Point[]=[{id:"a",ref:"A",x:0,y:0},{id:"b",ref:"B",x:3,y:4},
      ...(shared?[]:[{id:"origin",ref:"O",x:20,y:10}]),{id:"c",ref:"C",x:8,y:9}];
    const segment1=reverse?["b","a"]:["a","b"],segment2=reverse?["c",shared?"a":"origin"]:[shared?"a":"origin","c"];
    const cs=[c("perpendicular",input.map(p=>p.id)),c("distance",segment1,10),c("distance",segment2,7)];
    const result=solve(input,cs),[a,b]=result.points,start=shared?a:result.points[2],end=result.points.at(-1)!;
    const ux=b.x-a.x,uy=b.y-a.y,vx=end.x-start.x,vy=end.y-start.y;
    expect(Math.hypot(ux,uy)).toBeCloseTo(10,5);expect(Math.hypot(vx,vy)).toBeCloseTo(7,5);
    expect(Math.abs(ux*vx+uy*vy)/10).toBeLessThan(0.000002);
    expect(solve(result.points,cs).moves).toHaveLength(0);
    expect(()=>solve(input,[...cs,c("distance",["a","b"],11)])).toThrow("conflict");
    expect(()=>solve(input,[cs[0],c("distance",["a","b"],0)])).toThrow("nonzero");
  }
});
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
