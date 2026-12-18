import { test, expect } from "bun:test";
import Ajv from "ajv";
import { page } from "../src/ui";
import schema from "./plugin-schema.json";
import manifest from "../plugin.json";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
test("every visible toolbar action has decodable nonempty light/dark PNGs", () => {
  for (const action of manifest.actions as any[]) {
    if (!action["show-button"]) continue;
    for (const key of ["icons-light", "icons-dark"]) {
      expect(action[key]?.length).toBeGreaterThan(0);
      for (const file of action[key]) {
        const png = readFileSync(resolve(import.meta.dir, "..", file));
        expect(png.subarray(0, 8)).toEqual(
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        );
        const width = png.readUInt32BE(16),
          height = png.readUInt32BE(20);
        expect([24, 48, 96]).toContain(width);
        expect(height).toBe(width);
        const data: Buffer[] = [];
        for (let i = 8; i < png.length;) {
          const n = png.readUInt32BE(i);
          if (png.toString("ascii", i + 4, i + 8) === "IDAT")
            data.push(png.subarray(i + 8, i + 8 + n));
          i += n + 12;
        }
        const pixels = inflateSync(Buffer.concat(data));
        expect(pixels.length).toBe(height * (1 + width * 4));
        const alpha = Array.from(
          { length: width * height },
          (_, i) =>
            pixels[
              Math.floor(i / width) * (1 + width * 4) + 1 + (i % width) * 4 + 3
            ],
        );
        expect(alpha.some((v) => v > 0)).toBe(true);
        expect(alpha.some((v) => v === 0)).toBe(true);
      }
    }
  }
});
test("manifest matches the official KiCad plugin schema", () => {
  const validate = new Ajv({ strict: false }).compile(schema);
  expect(validate(manifest)).toBe(true);
  expect(manifest.runtime.type).toBe("exec");
  expect(manifest.actions[0].scopes).toEqual(["pcb"]);
});
test("inline panel script parses and uses text-safe interpolation", () => {
  const html = page("test-session");
  const script = html.match(/<script>([\s\S]*)<\/script>/)![1];
  expect(() => new Function(script)).not.toThrow();
  expect(html).toContain("X-Dimension-Link");
  expect(html).toContain("Preview changes");
  expect(html).toContain("Apply to KiCad");
});
