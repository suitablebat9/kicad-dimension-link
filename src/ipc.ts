import { dlopen, FFIType as T, ptr, toArrayBuffer, CString } from "bun:ffi";
import protobuf from "protobufjs";
import { existsSync } from "node:fs";
import { join, resolve, isAbsolute, dirname } from "node:path";
import type { Point } from "./solver";

export const root = new protobuf.Root();
const protoDir = Bun.main.startsWith("/$bunfs/")
  ? join(dirname(process.execPath), "proto")
  : resolve(import.meta.dir, "../proto");
root.resolvePath = (_origin, target) =>
  target.startsWith("google/") || isAbsolute(target)
    ? target
    : join(protoDir, target);
root
  .loadSync(
    [
      "common/envelope.proto",
      "common/commands/base_commands.proto",
      "common/commands/editor_commands.proto",
      "board/board_types.proto",
      "board/board_commands.proto",
    ].map((p) => join(protoDir, p)),
  )
  .resolveAll();
root.loadSync("google/protobuf/empty.proto").resolveAll();
export function type(name: string) {
  return root.lookupType(name);
}
export function pack(name: string, value: any) {
  const t = type(name);
  return {
    type_url: `type.googleapis.com/${name}`,
    value: t.encode(t.fromObject(value)).finish(),
  };
}
export function unpack(any: any) {
  const name = any.type_url.split("/").pop();
  const t = type(name);
  return t.toObject(t.decode(any.value), { longs: Number, bytes: Buffer });
}
export function decodeOwnedResponse(bytes: Uint8Array) {
  return type("kiapi.common.ApiResponse").decode(Uint8Array.from(bytes));
}

export class IPC {
  private lib: { symbols: Record<string, (...args: any[]) => any> };
  private socket: number;
  private token = process.env.KICAD_API_TOKEN || "";
  private client = `dimension-link-${process.pid}-${crypto.randomUUID()}`;
  constructor(
    socketPath = process.env.KICAD_API_SOCKET ||
      join(
        process.platform === "darwin" ? "/tmp" : process.env.TMPDIR || "/tmp",
        "kicad/api.sock",
      ),
  ) {
    const candidates = [
      process.env.DIMENSION_LINK_NNG,
      "/Applications/KiCad/KiCad.app/Contents/Frameworks/libnng.1.11.0.dylib",
      "/opt/homebrew/lib/libnng.dylib",
      "/usr/local/lib/libnng.dylib",
      "/usr/lib/libnng.so.1",
    ].filter(Boolean) as string[];
    const path = candidates.find(existsSync);
    if (!path)
      throw Error("NNG library not found. Set DIMENSION_LINK_NNG to libnng.");
    this.lib = dlopen(path, {
      nng_req0_open: { args: [T.ptr], returns: T.i32 },
      nng_dial: { args: [T.u32, T.ptr, T.ptr, T.i32], returns: T.i32 },
      nng_socket_set_ms: { args: [T.u32, T.ptr, T.i32], returns: T.i32 },
      nng_send: { args: [T.u32, T.ptr, T.u64, T.i32], returns: T.i32 },
      nng_recv: { args: [T.u32, T.ptr, T.ptr, T.i32], returns: T.i32 },
      nng_free: { args: [T.ptr, T.u64], returns: T.void },
      nng_close: { args: [T.u32], returns: T.i32 },
      nng_strerror: { args: [T.i32], returns: T.ptr },
    });
    const id = new Uint32Array(1);
    this.check(this.lib.symbols.nng_req0_open(ptr(id)) as number);
    this.socket = id[0];
    for (const opt of ["send-timeout", "recv-timeout"])
      this.check(
        this.lib.symbols.nng_socket_set_ms(
          this.socket,
          ptr(Buffer.from(opt + "\0")),
          2500,
        ) as number,
      );
    try {
      this.check(
        this.lib.symbols.nng_dial(
          this.socket,
          ptr(Buffer.from("ipc://" + socketPath + "\0")),
          null,
          0,
        ) as number,
      );
    } catch (e) {
      this.close();
      throw Error(
        "Cannot connect to KiCad. Enable Preferences → Plugins → Enable KiCad API, then open this panel from KiCad. " +
          String(e),
      );
    }
  }
  private check(code: number) {
    if (code !== 0)
      throw Error(
        `KiCad transport: ${new CString(this.lib.symbols.nng_strerror(code) as number)}`,
      );
  }
  close() {
    this.lib.symbols.nng_close(this.socket);
  }
  call(command: string, data: any = {}) {
    const name = command.includes(".")
      ? command
      : `kiapi.common.commands.${command}`;
    const body = type("kiapi.common.ApiRequest")
      .encode(
        type("kiapi.common.ApiRequest").fromObject({
          header: { kicadToken: this.token, clientName: this.client },
          message: pack(name, data),
        }),
      )
      .finish();
    this.check(
      this.lib.symbols.nng_send(
        this.socket,
        ptr(body),
        body.length,
        0,
      ) as number,
    );
    const out = new BigUint64Array(1),
      len = new BigUint64Array(1);
    this.check(
      this.lib.symbols.nng_recv(this.socket, ptr(out), ptr(len), 1) as number,
    );
    let reply: any;
    // Protobuf byte fields are views, so detach the entire response from NNG-owned
    // memory before freeing it. Nested Any payloads are decoded after this block.
    try {
      reply = decodeOwnedResponse(
        new Uint8Array(toArrayBuffer(Number(out[0]), 0, Number(len[0]))),
      );
    } finally {
      this.lib.symbols.nng_free(Number(out[0]), Number(len[0]));
    }
    if (reply.status?.status !== 1)
      throw Error(
        `KiCad API: ${reply.status?.errorMessage || "request failed"} (${reply.status?.status}).`,
      );
    if (this.token && reply.header?.kicadToken !== this.token)
      throw Error("KiCad session changed. Reopen the plugin.");
    if (reply.header?.kicadToken) this.token = reply.header.kicadToken;
    return reply.message?.type_url ? unpack(reply.message) : {};
  }
  snapshot() {
    const docs = this.call("GetOpenDocuments", { type: 3 }).documents || [];
    if (docs.length !== 1)
      throw Error("Open exactly one PCB in this KiCad instance.");
    const document = docs[0];
    const header = { document };
    const result = this.call("GetItems", { header, types: [1] });
    if (result.status !== 1) throw Error("Could not read board footprints.");
    const raw = (result.items || []).map((a: any) => ({
      any: a,
      data: unpack(a),
    }));
    const points: Point[] = raw.map(({ data: f }: any) => ({
      id: f.id.value,
      ref: f.referenceField?.text?.text?.text || f.id.value.slice(0, 8),
      x: (f.position?.xNm || 0) / 1e6,
      y: (f.position?.yNm || 0) / 1e6,
      locked: f.locked === 2,
    }));
    return { document, header, raw, points };
  }
  selection(header: any): string[] {
    return (this.call("GetSelection", { header, types: [1] }).items || []).map(
      (a: any) => unpack(a).id.value,
    );
  }
}

const coordinateNames = new Set([
  "position",
  "start",
  "mid",
  "end",
  "control1",
  "control2",
  "topLeft",
  "bottomRight",
  "center",
  "radiusPoint",
  "point",
]);
// Translate only geometric point fields, never sizes, offsets, angles or 3D models.
function translateTree(value: any, t: protobuf.Type, dx: number, dy: number) {
  for (const f of t.fieldsArray) {
    if (value[f.name] == null) continue;
    const ft = f.resolvedType;
    if (!(ft instanceof protobuf.Type)) continue;
    const values = f.repeated ? value[f.name] : [value[f.name]];
    for (const child of values) {
      if (ft.fullName === ".kiapi.common.types.Vector2") {
        if (coordinateNames.has(f.name)) {
          child.xNm = (child.xNm || 0) + dx;
          child.yNm = (child.yNm || 0) + dy;
        }
      } else if (ft.fullName === ".google.protobuf.Any") {
        throw Error("Unsupported nested item: footprint was not changed.");
      } else translateTree(child, ft, dx, dy);
    }
  }
}
export function moveFootprint(raw: any, dx: number, dy: number) {
  const f = unpack(raw),
    ft = type("kiapi.board.types.FootprintInstance");
  f.position = {
    xNm: (f.position?.xNm || 0) + dx,
    yNm: (f.position?.yNm || 0) + dy,
  };
  for (const key of [
    "referenceField",
    "valueField",
    "datasheetField",
    "descriptionField",
  ])
    if (f[key]) translateTree(f[key], type("kiapi.board.types.Field"), dx, dy);
  for (const item of f.definition?.items || []) {
    const name = item.type_url.split("/").pop();
    // Model transforms use the footprint frame; retain their original Any bytes.
    if (name === "kiapi.board.types.Footprint3DModel") continue;
    // Zones have mixed local and board coordinate frames; refuse rather than corrupt them.
    const supported = [
      "Pad",
      "Field",
      "BoardText",
      "BoardTextBox",
      "BoardGraphicShape",
      "Dimension",
      "ReferenceImage",
      "Barcode",
      "ReferencePoint",
    ];
    if (!supported.includes(name.split(".").pop()))
      throw Error(
        `Footprint contains unsupported ${name.split(".").pop()}; no items were moved.`,
      );
    const child = unpack(item);
    if (name.endsWith(".Pad")) {
      child.position = {
        xNm: (child.position?.xNm || 0) + dx,
        yNm: (child.position?.yNm || 0) + dy,
      };
    } else translateTree(child, type(name), dx, dy);
    Object.assign(item, pack(name, child));
  }
  return pack(ft.fullName.slice(1), f);
}
