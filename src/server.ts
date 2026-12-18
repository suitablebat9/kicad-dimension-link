import { IPC } from "./ipc";
import { Service } from "./service";
import { page } from "./ui";
import { spawn } from "node:child_process";
const session = crypto.randomUUID(),
  cookie = `dimension_link=${session}`;
let ipc: IPC | undefined,
  service: Service | undefined,
  busy = false,
  lastActive = Date.now();
function getService() {
  if (!service) {
    ipc = new IPC();
    service = new Service(ipc);
  }
  return service;
}
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  maxRequestBodySize: 256 * 1024,
  async fetch(req) {
    lastActive = Date.now();
    const url = new URL(req.url),
      origin = `http://127.0.0.1:${server.port}`;
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    };
    if (req.headers.get("host") !== `127.0.0.1:${server.port}`)
      return new Response("Invalid host", { status: 403 });
    if (req.headers.get("sec-fetch-site") === "cross-site")
      return new Response("Cross-site requests refused", { status: 403 });
    if (url.pathname === "/" && req.method === "GET")
      return new Response(page(session), {
        headers: {
          ...headers,
          "Content-Type": "text/html; charset=utf-8",
          "Set-Cookie": `${cookie}; HttpOnly; SameSite=Strict; Path=/`,
        },
      });
    if (!url.pathname.startsWith("/api/") || req.method !== "POST")
      return new Response("Not found", { status: 404 });
    if (
      req.headers.get("origin") !== origin ||
      req.headers.get("x-dimension-link") !== session ||
      !req.headers.get("cookie")?.split("; ").includes(cookie)
    )
      return new Response("Unauthorized", { status: 403 });
    if (busy)
      return Response.json(
        { error: "Another operation is in progress." },
        { status: 409, headers },
      );
    busy = true;
    try {
      const body = (await req.json()) as any;
      const svc = getService();
      let result: any;
      if (url.pathname === "/api/state") result = svc.state();
      else if (url.pathname === "/api/selection") result = svc.selection();
      else if (url.pathname === "/api/preview")
        result = svc.preview(body.constraints);
      else if (url.pathname === "/api/apply") result = await svc.apply(body.id);
      else if (url.pathname === "/api/undo") result = await svc.undo();
      else throw Error("Unknown action.");
      return Response.json(result, { headers });
    } catch (e) {
      return Response.json(
        { error: (e as Error).message },
        { status: 400, headers },
      );
    } finally {
      busy = false;
    }
  },
});
const address = `http://127.0.0.1:${server.port}`;
console.log(`Dimension Link panel: ${address}`);
if (!process.env.DIMENSION_LINK_NO_OPEN)
  spawn(
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "explorer.exe"
        : "xdg-open",
    [address],
    { stdio: "ignore" },
  ).on("error", () => {});
setInterval(() => {
  if (Date.now() - lastActive > 30 * 60 * 1000) {
    ipc?.close();
    server.stop();
    process.exit(0);
  }
}, 60000).unref();
process.on("SIGTERM", () => {
  ipc?.close();
  server.stop();
  process.exit(0);
});
