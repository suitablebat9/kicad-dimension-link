import { strict as assert } from "node:assert";
import { resolve } from "node:path";
const binary = process.argv[2];
if (!binary)
  throw Error("Usage: bun scripts/verify-http.ts /path/to/dimension-link");
const child = Bun.spawn([resolve(binary)], {
  env: { ...process.env, DIMENSION_LINK_NO_OPEN: "1" },
  stdout: "pipe",
  stderr: "pipe",
});
const report: string[] = [];
try {
  const reader = child.stdout.getReader();
  const first = await reader.read();
  const text = new TextDecoder().decode(first.value),
    address = text.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(address, "Compiled plugin must start its panel server");
  const response = await fetch(address),
    html = await response.text(),
    session = html.match(/const SESSION="([^"]+)"/)?.[1],
    cookie = response.headers.get("set-cookie")!.split(";")[0];
  assert.ok(session);
  report.push("installed executable starts and serves the panel");
  async function api(action: string, body: any = {}) {
    const r = await fetch(address + "/api/" + action, {
      method: "POST",
      headers: {
        Origin: address!,
        Cookie: cookie,
        "Content-Type": "application/json",
        "X-Dimension-Link": session!,
      },
      body: JSON.stringify(body),
    });
    const data = (await r.json()) as any;
    assert.ok(r.ok, data.error);
    return data;
  }
  const before = await api("state");
  assert.equal(
    before.board,
    resolve(import.meta.dir, "../demo/Dimension Link Demo.kicad_pcb"),
    "Only the generated demo may be changed",
  );
  const a = before.points.find((p: any) => p.ref === "H1"),
    b = before.points.find((p: any) => p.ref === "H2");
  assert.equal(b.x - a.x, 40);
  const p = await api("preview", {
    constraints: [
      { id: "http-width", kind: "dx", items: [a.id, b.id], value: 45 },
    ],
  });
  assert.equal(p.moves.length, 1);
  const applied = await api("apply", { id: p.id });
  assert.equal(applied.points.find((p: any) => p.id === b.id).x - a.x, 45);
  report.push(
    "authenticated panel API applies the 40 → 45 mm move in real KiCad",
  );
  const undone = await api("undo");
  assert.equal(undone.points.find((p: any) => p.id === b.id).x - a.x, 40);
  report.push("panel API undo restores the 40 mm spacing");
  const attack = await fetch(address + "/api/preview", {
    method: "POST",
    headers: {
      Origin: "https://example.invalid",
      Cookie: cookie,
      "Content-Type": "application/json",
      "X-Dimension-Link": session,
    },
    body: "{}",
  });
  assert.equal(attack.status, 403);
  report.push("cross-origin mutation request refused with HTTP 403");
} finally {
  child.kill("SIGTERM");
  await child.exited;
  await Bun.write(
    resolve(import.meta.dir, "../evidence/http.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
}
