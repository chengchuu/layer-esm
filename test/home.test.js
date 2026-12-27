/** @jest-environment jsdom */
/* eslint-disable no-undef */

const { readFileSync } = require("node:fs");
const path = require("node:path");
const project = require("../project.config.cjs");

beforeEach(() => {
  jest.useFakeTimers();
  const html = readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  document.body.innerHTML = html
    .slice(html.indexOf("<main"), html.indexOf("</main>"))
    .replaceAll("<%= PACKAGE_NAME %>", project.package.name)
    .replaceAll("<%= CDN_ESM_URL %>", project.urls.cdnEsm)
    .replaceAll("<%= CDN_GLOBAL_URL %>", project.urls.cdnGlobal)
    .replaceAll("<%= INSTALL_COMMAND %>", project.package.installCommand);
  jest.isolateModules(() => require("../site/index.ts"));
});

afterEach(() => {
  delete navigator.clipboard;
  jest.useRealTimers();
});

test("homepage examples copy the displayed code without running CDN scripts", async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  expect(document.querySelector("#usage script")).toBeNull();
  const panels = document.querySelectorAll(".code-panel");
  expect(panels).toHaveLength(4);
  for (const panel of panels) {
    const code = panel.querySelector("code").textContent;
    panel.querySelector("button").click();
    await Promise.resolve();
    expect(writeText).toHaveBeenLastCalledWith(code);
    expect(panel.querySelector('[role="status"]').textContent).toBe("Copied");
  }
  const snippets = Array.from(writeText.mock.calls, ([code]) => code);
  expect(snippets[0]).toBe(project.package.installCommand);
  expect(snippets[1]).toContain('import { msg } from "layer-esm"');
  expect(snippets[2]).toContain(`from "${project.urls.cdnEsm}"`);
  expect(snippets[3]).toBe(`<script src="${project.urls.cdnGlobal}"></script>
<script>
  layer.msg("Saved", { icon: "success" });
</script>`);
  for (const file of ["README.md", "README.zh-CN.md"]) {
    expect(readFileSync(path.join(__dirname, "..", file), "utf8")).toContain(
      snippets[3]
    );
  }
  for (const snippet of snippets.slice(1)) {
    expect(snippet).toContain('msg("Saved", { icon: "success" });');
  }
});

test("an older clipboard request cannot overwrite the latest result", async () => {
  let rejectFirst;
  const first = new Promise((_, reject) => {
    rejectFirst = reject;
  });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: jest
        .fn()
        .mockReturnValueOnce(first)
        .mockResolvedValue(undefined),
    },
  });
  const button = document.querySelector("#usage [data-copy-code]");
  button.click();
  button.click();
  await Promise.resolve();
  rejectFirst(new Error("Permission denied"));
  await Promise.resolve();
  const status = button.parentElement.querySelector('[role="status"]');
  expect(status.textContent).toBe("Copied");
});

test("a blocked clipboard reports failure only in the selected panel", async () => {
  const button = document.querySelector("#usage [data-copy-code]");
  button.click();
  await Promise.resolve();
  const status = button.parentElement.querySelector('[role="status"]');
  expect(status.textContent).toBe("Copy failed");
  expect(
    document.querySelector("#installation [role=status]").textContent
  ).toBe("");
  jest.runOnlyPendingTimers();
  expect(status.textContent).toBe("");
});
