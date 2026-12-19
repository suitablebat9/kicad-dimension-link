import { deflateSync } from "node:zlib";
import { resolve } from "node:path";
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const v of bytes) {
    c ^= v;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name: string, data: Buffer) {
  const tag = Buffer.from(name),
    out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length);
  tag.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([tag, data])), data.length + 8);
  return out;
}
function distance(
  x: number,
  y: number,
  a: number,
  b: number,
  c: number,
  d: number,
) {
  const t = Math.max(
    0,
    Math.min(
      1,
      ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2),
    ),
  );
  return Math.hypot(x - a - t * (c - a), y - b - t * (d - b));
}
const shapes: Record<string, number[][]> = { dimension: [
  [8, 5, 8, 17],
  [24, 5, 24, 17],
  [8, 8, 24, 8],
  [8, 8, 12, 5],
  [8, 8, 12, 11],
  [24, 8, 20, 5],
  [24, 8, 20, 11],
], horizontal: [[6,16,26,16],[6,12,6,20],[26,12,26,20]],
vertical: [[16,6,16,26],[12,6,20,6],[12,26,20,26]],
perpendicular: [[7,5,7,25],[7,25,27,25],[7,18,14,18],[14,18,14,25]] };
for (const [name,segments] of Object.entries(shapes))
for (const theme of ["light", "dark"])
  for (const size of [24, 48, 96]) {
    const raw = Buffer.alloc(size * (1 + size * 4)),
      color = theme === "light" ? [8, 120, 103] : [117, 230, 197];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let hits = 0;
        for (let sy = 0; sy < 4; sy++)
          for (let sx = 0; sx < 4; sx++) {
            const xx = ((x + (sx + 0.5) / 4) * 32) / size,
              yy = ((y + (sy + 0.5) / 4) * 32) / size;
            let inside = segments.some(
              (s) =>
                distance(xx, yy, ...(s as [number, number, number, number])) <
                0.85,
            );
            inside ||= name === "dimension" && [8, 24].some(
              (cx) => Math.abs(Math.hypot(xx - cx, yy - 23) - 4) < 0.95,
            );
            if (inside) hits++;
          }
        const i = y * (1 + size * 4) + 1 + x * 4;
        raw[i] = hits ? color[0] : 0;
        raw[i + 1] = hits ? color[1] : 0;
        raw[i + 2] = hits ? color[2] : 0;
        raw[i + 3] = Math.round((hits / 16) * 255);
      }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    await Bun.write(
      resolve(import.meta.dir, `../icons/${name}-${theme}-${size}.png`),
      Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(raw)),
        chunk("IEND", Buffer.alloc(0)),
      ]),
    );
  }
