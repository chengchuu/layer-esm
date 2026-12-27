/** @jest-environment jsdom */

const { readFileSync } = require("node:fs");
const path = require("node:path");
const { createContext, runInContext } = require("node:vm");
const pkg = require("../package.json");
const bundle = readFileSync(
  path.resolve(__dirname, "..", pkg.jsdelivr),
  "utf8"
);

afterEach(() => {
  delete window.layer;
});

test("the standalone script exposes the default API synchronously", () => {
  window.eval(bundle);
  const { layer } = window;
  expect(Object.keys(layer).sort()).toEqual(
    Object.keys(require("../dist/index.cjs").default).sort()
  );
  expect(document.querySelector("[data-layer-esm-host]")).toBeNull();
  expect(layer.config({ styleNonce: "example", theme: "dark" })).toBe(layer);
  const index = layer.msg("Saved", {
    icon: "success",
    time: 0,
    isOutAnim: false,
  });
  expect(typeof index).toBe("number");
  expect(document.querySelector('[role="status"]').textContent).toBe("Saved");
  expect(document.querySelector('[data-icon="check-lg"]')).not.toBeNull();
  expect(document.querySelector("style[nonce]").nonce).toBe("example");
  const closed = jest.fn();
  layer.close(index, closed);
  expect(closed).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[role="status"]')).toBeNull();
  layer.destroy();
  expect(document.querySelector("[data-layer-esm-host]")).toBeNull();
});

test("the standalone script leaves the page's server-rendered styles intact", () => {
  const pageStyle = document.createElement("style");
  pageStyle.dataset.styled = "true";
  pageStyle.dataset.styledVersion = require("styled-components").version;
  pageStyle.textContent = ".app { color: red; }";
  document.head.appendChild(pageStyle);
  try {
    window.eval(bundle);
    expect(pageStyle.isConnected).toBe(true);
    window.layer.msg("Saved");
    expect(document.head.querySelectorAll("style")).toHaveLength(2);
    window.layer.destroy();
    expect(Array.from(document.head.querySelectorAll("style"))).toEqual([
      pageStyle,
    ]);
  } finally {
    pageStyle.remove();
  }
});

test("the standalone script never overwrites another layer global", () => {
  const existing = {};
  window.layer = existing;
  expect(() => window.eval(bundle)).toThrow(/layer already exists/);
  expect(window.layer).toBe(existing);
});

test("the standalone script rejects an undefined global lexical layer", () => {
  const page = createContext();
  runInContext("globalThis.window = globalThis; let layer;", page);

  expect(() => runInContext(bundle, page)).toThrow(/layer already exists/);
  expect(Object.hasOwn(page, "layer")).toBe(false);
});
