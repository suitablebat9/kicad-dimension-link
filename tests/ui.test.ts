import { test, expect } from "bun:test";
import { Window } from "happy-dom";
import { page } from "../src/ui";
import { solve } from "../src/solver";
async function setup() {
  const window = new Window({
    url: "http://127.0.0.1:23456",
    settings: { enableJavaScriptEvaluation: true },
  });
  const html = page("test"),
    script = html.match(/<script>([\s\S]*)<\/script>/)![1];
  const state = {
    board: "/test/demo.kicad_pcb",
    points: [
      { id: "a", ref: "H1", x: 80, y: 80 },
      { id: "b", ref: "H2", x: 120, y: 80 },
    ],
    constraints: [],
    canUndo: false,
  };
  let pending: any,
    applies = 0;
  (window as any).structuredClone = structuredClone;
  window.fetch = (async (url: any, options: any) => {
    let body = JSON.parse(options.body),
      out: any;
    try {
      if (url === "/api/state") out = state;
      if (url === "/api/preview") {
        pending = { id: "preview", ...solve(state.points, body.constraints) };
        out = pending;
      }
      if (url === "/api/apply") {
        applies++;
        out = {
          ...state,
          points: pending.points,
          constraints: [
            { id: "saved", kind: "dx", items: ["a", "b"], value: 45 },
          ],
          moved: 1,
        };
      }
      return { ok: true, json: async () => out };
    } catch (e) {
      return { ok: false, json: async () => ({ error: (e as Error).message }) };
    }
  }) as any;
  window.document.write(html.replace(/<script>[\s\S]*<\/script>/, ""));
  window.eval(script);
  const idle = async () => {
    for (let i = 0; i < 8; i++) await Bun.sleep(1);
  };
  await idle();
  return { window, doc: window.document, idle, applies: () => applies };
}
test("panel pick → dimension → preview → apply interaction", async () => {
  const { window, doc, idle, applies } = await setup();
  expect(doc.getElementById("board-name")!.textContent).toBe(
    "/test/demo.kicad_pcb",
  );
  (doc.querySelector('.pick[data-id="a"]') as any).click();
  (doc.querySelector('.pick[data-id="b"]') as any).click();
  const value = doc.getElementById("value") as any;
  expect(Number(value.value)).toBe(40);
  value.value = "45";
  (doc.getElementById("add") as any).click();
  await idle();
  expect(doc.querySelectorAll(".constraint").length).toBe(1);
  expect(doc.getElementById("status")!.textContent).toContain(
    "1 footprint(s) will move",
  );
  expect((doc.getElementById("apply") as any).disabled).toBe(false);
  expect(doc.getElementById("moves")!.textContent).toContain("125.000");
  (doc.getElementById("apply") as any).click();
  await idle();
  expect(applies()).toBe(1);
  expect(doc.getElementById("status")!.textContent).toContain(
    "Applied 1 footprint",
  );
  await window.happyDOM.close();
});
test("editing a dimension previews again; deleting invalidates apply", async () => {
  const { window, doc, idle } = await setup();
  for (const id of ["a", "b"])
    (doc.querySelector('.pick[data-id="' + id + '"]') as any).click();
  (doc.getElementById("add") as any).click();
  await idle();
  const input = doc.querySelector("[data-edit]") as any;
  input.value = "45";
  input.dispatchEvent(new window.Event("input"));
  expect((doc.getElementById("apply") as any).disabled).toBe(true);
  input.dispatchEvent(new window.Event("change"));
  await idle();
  expect(doc.getElementById("moves")!.textContent).toContain("125.000");
  (doc.querySelector("[data-remove]") as any).click();
  expect(doc.querySelectorAll(".constraint").length).toBe(0);
  expect((doc.getElementById("apply") as any).disabled).toBe(true);
  await window.happyDOM.close();
});
