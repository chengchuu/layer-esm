/** @jest-environment node */

const { execFileSync } = require("node:child_process");

test("both published module formats load without a DOM or a layer global", () => {
  execFileSync(process.execPath, [
    "--input-type=module",
    "-e",
    `import { createRequire } from "node:module";
     import assert from "node:assert/strict";
     const esm = await import("layer-esm");
     const cjs = createRequire(import.meta.url)("layer-esm");
     assert.equal(typeof esm.msg, "function");
     assert.equal(typeof cjs.msg, "function");
     assert.equal("layer" in globalThis, false);`,
  ]);
});

test("the package can be imported without browser globals", () => {
  jest.resetModules();
  expect(() => require("../src/index.ts")).not.toThrow();
  const runtime = require("../src/index.ts");
  expect(() => runtime.msg("Unavailable")).toThrow(/browser Document/);
});
