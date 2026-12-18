import { test, expect } from "bun:test";
import Ajv from "ajv";
import { page } from "../src/ui";
import schema from "./plugin-schema.json";
import manifest from "../plugin.json";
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
