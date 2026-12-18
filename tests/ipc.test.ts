import { test, expect } from "bun:test";
import { pack, unpack, type, decodeOwnedResponse } from "../src/ipc";
test("nested response payload remains valid after native buffer release/reuse", () => {
  const envelope = type("kiapi.common.ApiResponse"),
    version = pack("kiapi.common.commands.GetVersionResponse", {
      version: { major: 10, patch: 5, fullVersion: "10.0.5" },
    });
  const nativeBuffer = envelope
    .encode(envelope.fromObject({ status: { status: 1 }, message: version }))
    .finish();
  const decoded: any = decodeOwnedResponse(nativeBuffer);
  nativeBuffer.fill(0);
  expect(unpack(decoded.message).version.fullVersion).toBe("10.0.5");
});
test("standard empty response payload decodes", () => {
  expect(unpack(pack("google.protobuf.Empty", {}))).toEqual({});
});
