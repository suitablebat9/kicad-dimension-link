import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

// Read-only acceptance probe for the generated four-hole PCB after a real editor save.
const [path, target] = process.argv.slice(2);
const distance = Number(target);
assert(path && Number.isFinite(distance) && distance > 0, "Pass the saved demo PCB and target mm.");
type Expr = string | Expr[];
const tokens = readFileSync(path, "utf8").match(/"(?:\\.|[^"\\])*"|[()]|[^\s()]+/g)!;
let cursor = 0;
function parse(): Expr {
  const token = tokens[cursor++];
  assert(token !== undefined, "Unexpected end of PCB.");
  if (token === "(") {
    const result: Expr[] = [];
    while (tokens[cursor] !== ")") result.push(parse());
    cursor++;
    return result;
  }
  return token.startsWith('"') ? JSON.parse(token) : token;
}
const root = parse() as Expr[];
assert.equal(cursor, tokens.length);
assert.equal(root[0], "kicad_pcb");
const children = (node: Expr[], tag: string) => node.filter((value): value is Expr[] => Array.isArray(value) && value[0] === tag);
const field = (node: Expr[], tag: string) => {
  const value = children(node, tag)[0];
  assert(value, `Missing ${tag}.`);
  return value;
};
const expected: Record<string, number[]> = { H1: [80, 80], H2: [80 + distance, 80], H3: [80, 110], H4: [120, 110] };
const footprints = children(root, "footprint");
assert.equal(footprints.length, 4);
const owners = new Map<string, string>();
for (const fp of footprints) {
  const reference = children(fp, "property").find(p => p[1] === "Reference")?.[2] as string;
  assert(reference in expected, `Unexpected footprint ${reference}.`);
  assert.deepEqual(field(fp, "at").slice(1, 3).map(Number), expected[reference], `${reference} geometry`);
  owners.set(reference, field(fp, "uuid")[1] as string);
}
assert(children(field(root, "layers"), "17").length === 1, "Drawing layer must be enabled.");
const properties = children(root, "property");
const driving = properties.filter(p => String(p[1]).startsWith("dimension-link.v1."));
assert.equal(driving.length, 1, "Saved board must retain exactly one driving reference.");
const id = String(driving[0][1]).slice("dimension-link.v1.".length);
const metadata = JSON.parse(String(driving[0][2]));
assert.equal(metadata.version, 1);
assert.equal(metadata.a.owner, owners.get("H1"));
assert.equal(metadata.b.owner, owners.get("H2"));
for (const anchor of [metadata.a, metadata.b]) {
  const owner = footprints.find(fp => field(fp, "uuid")[1] === anchor.owner)!;
  if (anchor.feature) {
    assert(children(owner, "pad").some(pad => field(pad, "uuid")[1] === anchor.feature), "Saved pad reference must resolve.");
  } else {
    assert.deepEqual(anchor.offset, [0, 0], "Footprint-origin reference must resolve to its origin.");
  }
}
const dims = children(root, "dimension");
assert.equal(dims.length, 1);
assert.equal(field(dims[0], "uuid")[1], id);
assert.deepEqual(children(field(dims[0], "pts"), "xy").map(point => point.slice(1).map(Number)), [[80, 80], [80 + distance, 80]]);
assert.equal(properties.find(p => p[1] === "ASSEMBLY")?.[2], "DEMO", "Project text variables must survive synchronization.");
console.log(JSON.stringify({ board: basename(path), distance_mm: distance, footprints: 4, driving_references: 1, geometry: "passed", anchor_references: "passed", project_text_variables: "passed" }));
