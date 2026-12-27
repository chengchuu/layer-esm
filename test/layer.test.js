/**
 * @jest-environment jsdom
 */
/* eslint-disable no-undef */

let runtime;

const loadLayer = () => {
  jest.resetModules();
  runtime = require("../src/index.ts");
  return runtime;
};

const queryLayer = (index) =>
  document.querySelector(`.layer-esm[data-index="${index}"]`);

// JSDOM does not compute clamp() widths; inspect rules matching this layer.
const declaredWidths = (element) =>
  Array.from(element.ownerDocument.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter(
      (rule) =>
        rule.type === CSSRule.STYLE_RULE && element.matches(rule.selectorText)
    )
    .map((rule) => rule.style.getPropertyValue("width"))
    .filter(Boolean);

beforeEach(() => {
  document.documentElement.innerHTML = "<head></head><body></body>";
  jest.useRealTimers();
});

afterEach(() => runtime?.destroy());

test("unrelated host updates preserve live HTML controls and listeners", () => {
  const { open, msg, title } = loadLayer();
  const index = open({ content: '<input value="initial">' });
  const input = queryLayer(index).querySelector("input");
  const onInput = jest.fn();
  input.addEventListener("input", onInput);
  input.value = "draft";
  input.focus();
  msg("Saved");
  title("Edit", index);
  expect(queryLayer(index).querySelector("input") === input).toBe(true);
  expect(document.activeElement === input).toBe(true);
  expect(input.value).toBe("draft");
  queryLayer(index).querySelector("input").dispatchEvent(new Event("input"));
  expect(onInput).toHaveBeenCalledTimes(1);
});

test("minimizing a window keeps focus in the next available dialog", () => {
  const { open, min } = loadLayer();
  const first = open();
  const second = open({ maxmin: true });
  min(second);
  expect(queryLayer(first).contains(document.activeElement)).toBe(true);
});

test("an inner control can consume Escape before the dialog handles it", () => {
  const { open } = loadLayer();
  const root = queryLayer(open({ content: "<input>", isOutAnim: false }));
  const input = root.querySelector("input");
  input.addEventListener("keydown", (event) => event.preventDefault());
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(root.isConnected).toBe(true);
});

test("prompts honor configured maximum length and local overrides", () => {
  const { config, prompt } = loadLayer();
  const submit = jest.fn();
  config({ maxlength: 3 });
  const first = queryLayer(prompt({ value: "abcd" }, submit));
  first.querySelector(".layer-esm__button").click();
  expect(submit).not.toHaveBeenCalled();
  expect(document.querySelector(".layer-esm__tips").textContent).toContain("3");
  const second = queryLayer(prompt({ value: "abcd", maxlength: 4 }, submit));
  second.querySelector(".layer-esm__button").click();
  expect(submit).toHaveBeenCalledTimes(1);
});

test("a custom skin containing the prompt name does not replace page content", () => {
  const { open } = loadLayer();
  const root = queryLayer(
    open({ skin: "layui-layer-prompt-help", content: "Help text" })
  );
  expect(root.textContent).toContain("Help text");
  expect(root.querySelector("input")).toBeNull();
});

test("a custom theme supplies colors when per-layer options override global tuples", () => {
  const { config, open, tips } = loadLayer();
  config({
    theme: { shade: "rgb(1, 2, 3)", tooltipBackground: "rgb(4, 5, 6)" },
    shade: [0.4, "blue"],
    tips: [1, "blue"],
  });
  const root = queryLayer(open({ shade: 0.2 }));
  tips("Tip", root, { tips: 2 });
  expect(
    getComputedStyle(document.querySelector(".layer-esm-shade")).backgroundColor
  ).toBe("rgb(1, 2, 3)");
  expect(
    getComputedStyle(document.querySelector(".layer-esm__tips")).backgroundColor
  ).toBe("rgb(4, 5, 6)");
});

test("a target document without a window cannot leave an unclosable layer", () => {
  const { open } = loadLayer();
  const targetDocument = document.implementation.createHTMLDocument("Detached");
  expect(() => open({ targetDocument })).toThrow(/browser Document/);
  expect(targetDocument.querySelector(".layer-esm-host")).toBeNull();
  expect(document.querySelector(".layer-esm-host")).toBeNull();
});

test("detached content can be reused without retaining the closed layer", () => {
  const { open, close } = loadLayer();
  const content = document.createElement("button");
  for (let i = 0; i < 2; i++) {
    const index = open({ content, isOutAnim: false });
    expect(queryLayer(index).contains(content)).toBe(true);
    close(index);
    expect(content.parentNode).toBeNull();
  }
});

test("setTop resolves the owning layer even with nested data indexes", () => {
  const { open, setTop } = loadLayer();
  const firstIndex = open();
  const first = queryLayer(firstIndex);
  const second = queryLayer(
    open({ content: '<button data-index="0">Raise</button>' })
  );
  setTop(firstIndex);
  const initial = first.style.zIndex;
  setTop(second.querySelector("[data-index]"));
  expect(first.style.zIndex).toBe(initial);
  expect(Number(second.style.zIndex)).toBeGreaterThan(Number(initial));
});

test("raising and closing an older dialog keeps focus in the remaining dialog", () => {
  const { open, close, setTop } = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  const first = open({ isOutAnim: false });
  const second = open({ isOutAnim: false });
  setTop(first);
  close(first);
  expect(queryLayer(second).contains(document.activeElement)).toBe(true);
  close(second);
  expect(document.activeElement).toBe(trigger);
});

test.each([true, false])(
  "focus skips a parent still exiting when its child closes (animated: %s)",
  (isOutAnim) => {
    jest.useFakeTimers();
    const { open, close } = loadLayer();
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    const first = open();
    const second = open({ isOutAnim });
    close(first);
    close(second);
    expect(document.activeElement).toBe(trigger);
    const next = open({ isOutAnim: false });
    jest.runOnlyPendingTimers();
    close(next);
    expect(document.activeElement).toBe(trigger);
  }
);

test("a nested dialog restores programmatic focus without adding a Tab stop", () => {
  const { open, close } = loadLayer();
  const parent = queryLayer(
    open({
      closeBtn: false,
      content: '<button tabindex="-1">Details</button><button>Next</button>',
    })
  );
  const [trigger, next] = parent.querySelectorAll("button");
  expect(document.activeElement).toBe(next);
  trigger.focus();
  close(open({ isOutAnim: false }));
  expect(document.activeElement).toBe(trigger);
  const tab = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    cancelable: true,
    bubbles: true,
  });
  trigger.dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(next);
});

test("a closing dialog returns focus without overriding the user's next choice", () => {
  jest.useFakeTimers();
  const { open, close } = loadLayer();
  const first = open({ content: "<input><input>" });
  const [trigger, next] = queryLayer(first).querySelectorAll("input");
  trigger.focus();
  const second = open();
  close(second);
  expect(document.activeElement === trigger).toBe(true);
  next.focus();
  jest.runOnlyPendingTimers();
  expect(document.activeElement === next).toBe(true);
});

test.each([false, true])(
  "an animated close restores focus before the layer disappears (minimized: %s)",
  (minimized) => {
    jest.useFakeTimers();
    const { open, min, close } = loadLayer();
    const trigger = document.createElement("button");
    const next = document.createElement("button");
    document.body.append(trigger, next);
    trigger.focus();
    const index = open({ maxmin: true });
    if (minimized) min(index);
    close(index);
    expect(document.activeElement === trigger).toBe(true);
    next.focus();
    jest.runOnlyPendingTimers();
    expect(document.activeElement === next).toBe(true);
  }
);

test("closing a passive status does not steal focus from a dialog input", () => {
  const { prompt, open, close } = loadLayer();
  const index = prompt();
  const status = open({ title: false, shade: false, isOutAnim: false });
  const input = queryLayer(index).querySelector("input");
  input.focus();
  close(status);
  expect(document.activeElement === input).toBe(true);
});

test("closing dialogs ignore repeated button and shade activation", () => {
  const { confirm, close } = loadLayer();
  const yes = jest.fn((index) => close(index));
  const cancel = jest.fn();
  const index = confirm("Continue?", { shadeClose: true, cancel }, yes);
  const button = queryLayer(index).querySelector(".layer-esm__button");
  button.click();
  button.click();
  document.querySelector(".layer-esm-shade").click();
  expect(yes).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
});

test("an empty title keeps the header but uses the supplied accessible name", () => {
  const { open } = loadLayer();
  const root = queryLayer(open({ title: "", ariaLabel: "Details" }));
  expect(root.querySelector(".layer-esm__title")).not.toBeNull();
  expect(root.getAttribute("aria-label")).toBe("Details");
  expect(root.hasAttribute("aria-labelledby")).toBe(false);
});

test("closing tab dialogs ignore further tab activation", () => {
  const { tab, close } = loadLayer();
  const change = jest.fn();
  const index = tab({
    tab: [
      { title: "One", content: "First" },
      { title: "Two", content: "Second" },
    ],
    change,
    maxmin: true,
  });
  const root = queryLayer(index);
  const tabs = root.querySelectorAll('[role="tab"]');
  close(index);
  const width = root.style.width;
  root.querySelector('[aria-label="Maximize"]').click();
  expect(root.style.width).toBe(width);
  tabs[1].click();
  tabs[0].dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(change).not.toHaveBeenCalled();
});

test("custom drag handles follow the active tab", () => {
  const { tab } = loadLayer();
  const content = '<span class="handle">Drag</span>';
  const index = tab({
    tab: [
      { title: "One", content },
      { title: "Two", content },
    ],
    move: ".handle",
  });
  const root = queryLayer(index);
  const initial = root.querySelector(".handle");
  root.querySelectorAll('[role="tab"]')[1].click();
  const drag = (handle) => {
    handle.dispatchEvent(new MouseEvent("mousedown"));
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 40 }));
    document.dispatchEvent(new MouseEvent("mouseup"));
  };
  const left = root.style.left;
  drag(initial);
  expect(root.style.left).toBe(left);
  drag(root.querySelector(".handle"));
  expect(root.style.left).toBe("40px");
});

test("every tab controls a real panel and empty content remains empty", () => {
  const { tab } = loadLayer();
  const root = queryLayer(
    tab({
      tab: [
        { title: "One", content: "First" },
        { title: "Two", content: "" },
      ],
    })
  );
  const tabs = root.querySelectorAll('[role="tab"]');
  for (const trigger of tabs) {
    expect(
      document.getElementById(trigger.getAttribute("aria-controls"))
    ).not.toBeNull();
  }
  tabs[1].click();
  const panel = root.querySelector('[role="tabpanel"]:not([hidden])');
  expect(panel.getAttribute("aria-labelledby")).toBe(tabs[1].id);
  expect(panel.textContent).toBe("");
});

test("tips follow a target scrolled inside a container", () => {
  const { tips } = loadLayer();
  const container = document.createElement("div");
  const target = document.createElement("button");
  container.appendChild(target);
  document.body.appendChild(container);
  let top = 200;
  target.getBoundingClientRect = () => ({ top, right: 200, height: 20 });
  const root = queryLayer(tips("Hint", target));
  expect(root.style.top).toBe("210px");
  top = 100;
  container.dispatchEvent(new Event("scroll"));
  expect(root.style.top).toBe("110px");
});

test("open renders a dialog and close removes it", () => {
  jest.useFakeTimers();
  const { open, close } = loadLayer();

  const index = open({
    content: "<strong>Hello</strong>",
    title: "Greeting",
    btn: ["OK"],
  });

  const layer = queryLayer(index);
  expect(layer).not.toBeNull();
  expect(layer.textContent).toContain("Greeting");
  expect(layer.textContent).toContain("Hello");

  close(index);
  jest.advanceTimersByTime(250);
  expect(queryLayer(index)).toBeNull();
});

test("open uses an English default title", () => {
  const { open, close } = loadLayer();

  const index = open({
    content: "Default title",
  });

  expect(queryLayer(index).textContent).toContain("Information");

  close(index);
});

test("title controls header and close button rendering", () => {
  const { confirm } = loadLayer();
  const emptyTitleIndex = confirm("Empty title", {
    title: "",
    closeBtn: 1,
  });
  const titlelessIndex = confirm("No title", {
    title: false,
    closeBtn: 1,
  });
  const emptyTitleLayer = queryLayer(emptyTitleIndex);
  const titlelessLayer = queryLayer(titlelessIndex);

  expect(emptyTitleLayer.querySelector(".layer-esm__title")).not.toBeNull();
  expect(
    emptyTitleLayer.querySelector(".layer-esm__toolbar-button--close")
  ).not.toBeNull();
  expect(titlelessLayer.querySelector(".layer-esm__title")).toBeNull();
  expect(
    titlelessLayer.querySelector(".layer-esm__toolbar-button--close")
  ).toBeNull();
  expect(titlelessLayer.getAttribute("aria-label")).toBe("Dialog");
});

test("titleless buttonless open layers use non-modal status semantics", () => {
  const { open } = loadLayer();
  const index = open({ title: false, btn: false, content: "Updated" });
  const root = queryLayer(index);

  expect(root.getAttribute("role")).toBe("status");
  expect(root.getAttribute("aria-live")).toBe("polite");
  expect(root.getAttribute("aria-modal")).toBeNull();
});

test("shade dismissal calls cancel and honors a false result", () => {
  const { open } = loadLayer();
  const cancel = jest.fn().mockReturnValueOnce(false);
  const index = open({
    content: "Dismiss",
    shadeClose: true,
    cancel,
    isOutAnim: false,
  });
  const shade = document.querySelector(
    `.layer-esm-shade[data-index="${index}"]`
  );

  shade.click();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(queryLayer(index)).not.toBeNull();

  shade.click();
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(queryLayer(index)).toBeNull();
});

test("confirm triggers callbacks for both buttons", () => {
  const { confirm } = loadLayer();
  const yes = jest.fn();
  const no = jest.fn();

  const index = confirm("Continue?", {}, yes, no);
  const buttons = document.querySelectorAll(
    `.layer-esm[data-index="${index}"] .layer-esm__button`
  );

  buttons[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(yes).toHaveBeenCalledTimes(1);

  buttons[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(no).toHaveBeenCalledTimes(1);
});

test("msg auto closes after its timeout", () => {
  jest.useFakeTimers();
  const { msg } = loadLayer();

  const index = msg("Saved");
  expect(queryLayer(index)).not.toBeNull();

  jest.advanceTimersByTime(3200);
  expect(queryLayer(index)).toBeNull();
});

test("msg bottom offset does not stretch from the default center position", () => {
  const { applyOffset } = require("../src/utils/position.ts");
  // This jsdom version drops valid "auto" length values from CSSStyleDeclaration.
  const style = {};
  applyOffset({ style }, "b", true);

  expect(style.top).toBe("auto");
  expect(style.bottom).toBe("0");

  const { msg } = loadLayer();
  const index = msg("Saved", { offset: "b", time: 0 });
  const root = queryLayer(index);

  expect(root.style.bottom).toBe("0px");
  expect(root.style.left).toBe("calc(50% + 0px)");
  expect(root.style.transform).toBe("translateX(-50%)");
});

test("top messages keep their placement transform during entrance animation", () => {
  const { msg } = loadLayer();
  const index = msg("Hi, Welcome to the layer-esm Example Page", {
    offset: "top",
    anim: 6,
    time: 0,
  });
  const root = queryLayer(index);
  const styleText = Array.from(document.querySelectorAll("style[data-styled]"))
    .map((styleElement) => styleElement.textContent)
    .join("\n");

  expect(root.style.top).toBe("0px");
  expect(root.style.left).toBe("calc(50% + 0px)");
  expect(root.style.transform).toBe("translateX(-50%)");
  expect(styleText).toContain("translate:-6px 0");
  expect(styleText).not.toContain("transform:translate(-50%,-50%)");
});

test("msg keeps icon, button, and callback customizations on its lightweight path", () => {
  const { msg } = loadLayer();
  const yes = jest.fn();
  const index = msg("Choose", {
    icon: 5,
    time: 0,
    btn: ["Confirm", "Close"],
    yes,
  });
  const root = queryLayer(index);

  expect(root.querySelector(".layer-esm__icon--5")).not.toBeNull();
  expect(root.getAttribute("role")).toBe("dialog");
  expect(root.querySelectorAll(".layer-esm__button")).toHaveLength(2);
  root.querySelector(".layer-esm__button").click();
  expect(yes).toHaveBeenCalledWith(index, root);
});

test("messages retain the public dialog type and closeAll category", () => {
  jest.useFakeTimers();
  const { closeAll, msg, open } = loadLayer();
  const messageIndex = msg("Message", { time: 0 });
  const dialogIndex = open({ content: "Dialog" });
  const messageRoot = queryLayer(messageIndex);

  expect(messageRoot.dataset.type).toBe("dialog");
  expect(messageRoot.classList).toContain("layer-esm--dialog");
  expect(messageRoot.classList).toContain("layer-esm--message");
  expect(messageRoot.classList).toContain("layui-layer-dialog");

  closeAll("dialog");
  jest.advanceTimersByTime(250);
  expect(queryLayer(messageIndex)).toBeNull();
  expect(queryLayer(dialogIndex)).toBeNull();
});

test("status messages do not block the active dialog keyboard handler", () => {
  const { msg, open } = loadLayer();
  const index = open({ content: "Dialog", isOutAnim: false });
  msg("Background status", { time: 0 });

  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  expect(queryLayer(index)).toBeNull();
});

test("msg rolls back scroll and DOM state when its success callback throws", () => {
  const { msg } = loadLayer();
  document.documentElement.style.overflow = "clip";

  expect(() =>
    msg("Failure", {
      scrollbar: false,
      success: () => {
        throw new Error("success failed");
      },
    })
  ).toThrow("success failed");
  expect(document.documentElement.style.overflow).toBe("clip");
  expect(document.querySelector(".layer-esm")).toBeNull();
});

test("a timed message closed by success does not leave a stale timer", () => {
  jest.useFakeTimers();
  const { close, msg } = loadLayer();
  const end = jest.fn();

  const index = msg("Close during success", {
    isOutAnim: false,
    end,
    success: (_layer, currentIndex) => close(currentIndex),
  });

  expect(queryLayer(index)).toBeNull();
  expect(end).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(5000);
  expect(end).toHaveBeenCalledTimes(1);
});

test("numeric and named icons render the same embedded Bootstrap SVGs", () => {
  const { open, close } = loadLayer();
  const mappings = [
    [0, "warning", "exclamation-lg"],
    [1, "success", "check-lg"],
    [2, "error", "x-lg"],
    [3, "question", "question-lg"],
    [4, "lock", "lock-fill"],
    [5, "sad", "emoji-frown"],
    [6, "smile", "emoji-smile"],
  ];

  mappings.forEach(([numericIcon, alias, bootstrapName]) => {
    const numericIndex = open({
      content: `Icon ${numericIcon}`,
      icon: numericIcon,
    });
    const aliasIndex = open({ content: `Icon ${alias}`, icon: alias });
    const numericNode = queryLayer(numericIndex).querySelector(
      `.layer-esm__icon--${numericIcon}`
    );
    const aliasNode = queryLayer(aliasIndex).querySelector(
      `.layer-esm__icon--${alias}`
    );
    const numericSvg = numericNode.querySelector("svg");
    const aliasSvg = aliasNode.querySelector("svg");

    expect(numericNode.dataset.icon).toBe(bootstrapName);
    expect(aliasNode.dataset.icon).toBe(bootstrapName);
    expect(numericSvg.outerHTML).toBe(aliasSvg.outerHTML);
    expect(numericSvg.getAttribute("aria-hidden")).toBe("true");
    expect(numericSvg.getAttribute("focusable")).toBe("false");
    expect(numericSvg.getAttribute("fill")).toBe("currentColor");
    expect(numericSvg.querySelectorAll("path").length).toBeGreaterThan(0);
    expect(getComputedStyle(numericNode).backgroundColor).toBe(
      getComputedStyle(aliasNode).backgroundColor
    );

    close(numericIndex);
    close(aliasIndex);
  });
});

test("unknown icon names fail before host, index, and config mutation", () => {
  jest.useFakeTimers();
  const runtime = loadLayer();

  expect(() =>
    runtime.open({ content: "Invalid", icon: "unknown", time: 2 })
  ).toThrow(TypeError);
  expect(() => runtime.load("unknown", { icon: "success" })).toThrow(TypeError);
  expect(document.querySelector("[data-layer-esm-host]")).toBeNull();
  expect(jest.getTimerCount()).toBe(0);

  runtime.config({ icon: "success", theme: "light" });
  expect(() => runtime.config({ icon: "unknown", theme: "dark" })).toThrow(
    TypeError
  );
  const index = runtime.open({ content: "Valid" });

  expect(index).toBe(0);
  expect(
    queryLayer(index).querySelector(".layer-esm__icon--success")
  ).not.toBeNull();
  expect(getComputedStyle(queryLayer(index)).backgroundColor).toBe(
    "rgb(255, 255, 255)"
  );
});

test("numeric icons retain legacy missing and out-of-range behavior", () => {
  const { open } = loadLayer();
  const hiddenIndex = open({ content: "Hidden", icon: -1 });
  const nanIndex = open({ content: "NaN", icon: Number.NaN });
  const fractionalIndex = open({ content: "Fractional", icon: 1.5 });
  const highIndex = open({ content: "High", icon: 99 });

  expect(queryLayer(hiddenIndex).querySelector(".layer-esm__icon")).toBeNull();
  expect(queryLayer(nanIndex).querySelector(".layer-esm__icon")).toBeNull();
  expect(
    queryLayer(fractionalIndex).querySelector('[data-icon="exclamation-lg"]')
  ).not.toBeNull();
  expect(
    queryLayer(highIndex).querySelector('[data-icon="emoji-smile"]')
  ).not.toBeNull();
});

test("message and dialog icons use balanced dimensions", () => {
  const { msg, open } = loadLayer();
  const messageIndex = msg("Common Notice", { icon: 5, time: 0 });
  const dialogIndex = open({ content: "Dialog Notice", icon: 5 });
  const messageIcon = queryLayer(messageIndex).querySelector(
    ".layer-esm__icon--5"
  );
  const dialogIcon = queryLayer(dialogIndex).querySelector(
    ".layer-esm__icon--5"
  );
  const messageRow = messageIcon.parentElement;

  expect(getComputedStyle(messageIcon).width).toBe("26px");
  expect(getComputedStyle(messageIcon).height).toBe("26px");
  expect(getComputedStyle(messageIcon).fontSize).toBe("16px");
  expect(getComputedStyle(messageRow).alignItems).toBe("center");
  expect(getComputedStyle(dialogIcon).width).toBe("22px");
  expect(getComputedStyle(dialogIcon).height).toBe("22px");
  expect(getComputedStyle(dialogIcon).fontSize).toBe("14px");
});

test("numeric animation options select distinct entrance animations", () => {
  const { open } = loadLayer();
  const scale = queryLayer(open({ content: "Scale", anim: 0 }));
  const fade = queryLayer(open({ content: "Fade", anim: 5 }));
  const styleText = Array.from(document.querySelectorAll("style[data-styled]"))
    .map((styleElement) => styleElement.textContent)
    .join("\n");
  const animationClass = (element) =>
    Array.from(element.classList).find((className) =>
      new RegExp(`\\.${className}\\{[^}]*animation:`).test(styleText)
    );

  expect(animationClass(scale)).toBeTruthy();
  expect(animationClass(fade)).toBeTruthy();
  expect(animationClass(scale)).not.toBe(animationClass(fade));
});

test("load uses one styled-components sheet and renders CSS spinner", () => {
  const { load, close } = loadLayer();

  const first = load(1, { content: "Loading" });
  const second = load(2, { content: "Still loading" });

  expect(document.querySelectorAll("style[data-styled]")).toHaveLength(1);
  expect(
    document.querySelector(
      `.layer-esm[data-index="${first}"] .layer-esm__spinner--1`
    )
  ).not.toBeNull();
  expect(
    document.querySelector(
      `.layer-esm[data-index="${second}"] .layer-esm__spinner--2`
    )
  ).not.toBeNull();

  close(first);
  close(second);
});

test("named load icons are static while numeric variants remain spinners", () => {
  const { load } = loadLayer();
  const spinnerIndex = load(0, { content: "Loading" });
  const staticIndex = load("success", { content: "Saved" });

  expect(
    queryLayer(spinnerIndex).querySelector(".layer-esm__spinner--0")
  ).not.toBeNull();
  expect(queryLayer(spinnerIndex).querySelector("svg")).toBeNull();
  expect(
    queryLayer(staticIndex).querySelector(".layer-esm__spinner")
  ).toBeNull();
  expect(
    queryLayer(staticIndex).querySelector('[data-bootstrap-icon="check-lg"]')
  ).not.toBeNull();
});

test("style injection supports CSP nonces and rejects the obsolete preloaded-style mode", () => {
  const runtime = loadLayer();
  runtime.config({ styleNonce: "test-nonce" });
  runtime.open({ content: "Nonce styles" });
  expect(document.querySelector("style[data-styled]").nonce).toBe("test-nonce");
  expect(() => runtime.config({ injectStyles: false })).toThrow(
    /incompatible with styled-components/
  );
  expect(runtime.layerStyles).toContain("styled-components");
});

test("prompt supports a custom maxlength message", () => {
  const { prompt } = loadLayer();
  const yes = jest.fn();

  const index = prompt(
    {
      maxlength: 3,
      maxlengthMessage: (maxlength, value) =>
        `Please keep this within ${maxlength} chars. Current: ${value.length}.`,
    },
    yes
  );
  const layer = queryLayer(index);
  const input = layer.querySelector(".layui-layer-input");
  const okButton = layer.querySelector(".layer-esm__button");

  input.value = "abcd";
  okButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));

  expect(yes).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain(
    "Please keep this within 3 chars. Current: 4."
  );
});

test("prompt controls fill the available dialog content width", () => {
  const { prompt } = loadLayer();
  const index = prompt({ title: "Full-width input" });
  const root = queryLayer(index);
  const input = root.querySelector("input");
  const field = input.parentElement;

  expect(getComputedStyle(field).display).toBe("block");
  expect(getComputedStyle(field).width).toBe("100%");
  expect(getComputedStyle(input).width).toBe("100%");
});

test("prompt renders a custom maxlength message as text", () => {
  const { prompt } = loadLayer();
  const inputValue = `<img data-proof="raw">& "'`;
  const index = prompt({
    maxlength: 1,
    maxlengthMessage: (_maxlength, value) => `Too long: ${value}`,
  });
  const layer = queryLayer(index);
  const input = layer.querySelector(".layui-layer-input");

  input.value = inputValue;
  layer.querySelector(".layer-esm__button").click();

  const tip = document.querySelector(".layer-esm__tips");
  expect(tip.querySelector("img")).toBeNull();
  expect(tip.textContent).toContain(inputValue);
});

test("close is idempotent while its exit animation is running", () => {
  jest.useFakeTimers();
  const { close, open } = loadLayer();
  const end = jest.fn();
  const firstCallback = jest.fn();
  const ignoredCallback = jest.fn();
  const index = open({ content: "Close once", end });

  close(index, firstCallback);
  close(index, ignoredCallback);
  jest.advanceTimersByTime(250);

  expect(end).toHaveBeenCalledTimes(1);
  expect(firstCallback).toHaveBeenCalledTimes(1);
  expect(ignoredCallback).not.toHaveBeenCalled();
});

test("close completes queued callbacks and focus cleanup when end throws", () => {
  const { close, open } = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  const callback = jest.fn();
  const index = open({
    content: "Throwing callback",
    btn: "OK",
    isOutAnim: false,
    end: () => {
      throw new Error("end failed");
    },
  });

  expect(() => close(index, callback)).toThrow("end failed");
  expect(callback).toHaveBeenCalledTimes(1);
  expect(queryLayer(index)).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test("closeAll waits for records that are already closing", () => {
  jest.useFakeTimers();
  const { close, closeAll, open } = loadLayer();
  const done = jest.fn();
  const first = open({ content: "First" });
  open({ content: "Second" });

  close(first);
  closeAll(done);

  expect(done).not.toHaveBeenCalled();
  jest.advanceTimersByTime(250);
  expect(done).toHaveBeenCalledTimes(1);
  expect(document.querySelectorAll(".layer-esm")).toHaveLength(0);
});

test("closeAll continues closing records when an end callback throws", () => {
  const { closeAll, open } = loadLayer();
  const done = jest.fn();
  const first = open({
    content: "First",
    isOutAnim: false,
    end: () => {
      throw new Error("end failed");
    },
  });
  const second = open({ content: "Second", isOutAnim: false });

  expect(() => closeAll(done)).toThrow("end failed");
  expect(queryLayer(first)).toBeNull();
  expect(queryLayer(second)).toBeNull();
  expect(done).toHaveBeenCalledTimes(1);
});

test("closeAll restores focus through the dialog stack", () => {
  const { closeAll, open } = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  open({ content: "First", btn: "OK", isOutAnim: false });
  open({ content: "Second", btn: "OK", isOutAnim: false });

  closeAll();

  expect(document.activeElement).toBe(trigger);
});

test("scroll locking restores existing inline overflow after full and close", () => {
  const { close, full, open, restore } = loadLayer();
  document.documentElement.style.overflow = "clip";
  const index = open({ content: "Locked", scrollbar: false, isOutAnim: false });

  full(index);
  restore(index);
  close(index);

  expect(document.documentElement.style.overflow).toBe("clip");
});

test("moved content is safely restored and cannot be owned by two layers", () => {
  const { close, open } = loadLayer();
  const host = document.createElement("div");
  const content = document.createElement("button");
  host.appendChild(content);
  document.body.appendChild(host);
  const index = open({ type: 1, content, isOutAnim: false });

  expect(() => open({ type: 1, content, isOutAnim: false })).toThrow(
    /already mounted/
  );
  host.firstChild.remove();
  expect(() => close(index)).not.toThrow();
  expect(content.parentNode).toBe(host);
});

test("dialogs expose modal semantics, trap focus, close on Escape, and restore focus", () => {
  const { open } = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  const index = open({
    content: "Accessible",
    btn: ["OK", "Cancel"],
    isOutAnim: false,
  });
  const root = queryLayer(index);
  const buttons = root.querySelectorAll("button");

  expect(root.getAttribute("role")).toBe("dialog");
  expect(root.getAttribute("aria-modal")).toBe("true");
  expect(root.getAttribute("aria-labelledby")).toBeTruthy();
  buttons[buttons.length - 1].focus();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
  );
  expect(document.activeElement).toBe(buttons[0]);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  expect(queryLayer(index)).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test("focus management ignores hidden controls and recaptures escaped focus", () => {
  const { open } = loadLayer();
  const outside = document.createElement("button");
  const content = document.createElement("div");
  const hidden = document.createElement("button");
  const visible = document.createElement("button");
  hidden.hidden = true;
  hidden.textContent = "Hidden";
  visible.textContent = "Visible";
  content.append(hidden, visible);
  document.body.append(outside, content);

  open({ type: 1, content, closeBtn: false });
  expect(document.activeElement).toBe(visible);

  outside.focus();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
  );
  expect(document.activeElement).toBe(visible);
});

test("toolbar minimize and maximize controls toggle their corresponding states", () => {
  const { open } = loadLayer();
  const index = open({
    type: 1,
    content: "Window",
    maxmin: true,
    isOutAnim: false,
  });
  const root = queryLayer(index);
  const minButton = root.querySelector(".layer-esm__toolbar-button--min");
  const maxButton = root.querySelector(".layer-esm__toolbar-button--max");

  minButton.click();
  expect(root.style.bottom).toBe("0px");
  expect(document.activeElement).toBe(root);
  expect(root.getAttribute("aria-modal")).toBeNull();
  minButton.click();
  expect(root.style.bottom).toBe("");
  maxButton.click();
  expect(root.style.width).toBe("100vw");
  expect(root.style.maxWidth).toBe("none");
  expect(root.style.maxHeight).toBe("none");
  maxButton.click();
  expect(root.style.width).not.toBe("100vw");
});

test("maximize and minimize restore the current inline geometry", () => {
  const { full, min, open, restore, style } = loadLayer();
  const index = open({ type: 1, content: "Window", isOutAnim: false });
  const root = queryLayer(index);
  style(index, { left: 35, top: 48, width: 520, height: 280 });

  full(index);
  restore(index);
  expect(root.style.left).toBe("35px");
  expect(root.style.top).toBe("48px");
  expect(root.style.width).toBe("520px");
  expect(root.style.height).toBe("280px");

  min(index);
  restore(index);
  expect(root.style.left).toBe("35px");
  expect(root.style.top).toBe("48px");
  expect(root.style.width).toBe("520px");
  expect(root.style.height).toBe("280px");
});

test("minStack false does not offset minimized layers", () => {
  const { min, open } = loadLayer();
  const first = open({ type: 1, content: "First", minStack: false });
  const second = open({ type: 1, content: "Second", minStack: false });

  min(first);
  min(second);

  expect(queryLayer(first).style.left).toBe("0px");
  expect(queryLayer(second).style.left).toBe("0px");
});

test("closing a minimized layer reflows the remaining stack", () => {
  const { close, min, open } = loadLayer();
  const first = open({ type: 1, content: "First", isOutAnim: false });
  const second = open({ type: 1, content: "Second", isOutAnim: false });

  min(first);
  min(second);
  expect(queryLayer(second).style.left).toBe("188px");

  close(first);
  expect(queryLayer(second).style.left).toBe("0px");
});

test("explicit area is not capped by the default maxWidth and zIndex is honored", () => {
  const { open } = loadLayer();
  const index = open({ area: [640, 240], zIndex: 50000000 });
  const root = queryLayer(index);

  expect(root.style.width).toBe("640px");
  expect(declaredWidths(root)).toEqual([]);
  expect(root.style.maxWidth).toBe("calc(100vw - 32px)");
  expect(Number(root.style.zIndex)).toBeGreaterThanOrEqual(50000001);
});

test.each([0, 1, 2])(
  "automatic type %s dialogs use responsive sizing",
  (type) => {
    const { open } = loadLayer();
    const index = open({
      type,
      content: type === 2 ? "about:blank" : "Content",
    });
    const root = queryLayer(index);

    expect(root.style.width).toBe("");
    expect(root.style.maxWidth).toBe("min(calc(100vw - 32px), 560px)");
    expect(declaredWidths(root)).toContain("clamp(280px, 22vw, 560px)");
    expect(getComputedStyle(root).minWidth).toBe("0");
  }
);

test("prompt sizing respects automatic area heights and explicit width limits", () => {
  const { config, prompt } = loadLayer();
  config({ maxWidth: 800 });
  const inherited = queryLayer(prompt({ area: ["auto", 180] }));
  const overridden = queryLayer(prompt({ maxWidth: 200 }));

  expect(declaredWidths(inherited)).toContain("clamp(280px, 22vw, 800px)");
  expect(declaredWidths(overridden)).toContain("clamp(280px, 22vw, 200px)");
  expect(inherited.style.height).toBe("180px");
  expect(overridden.style.maxWidth).toBe("min(calc(100vw - 32px), 200px)");
});

test("compact layers retain content-driven widths alongside a responsive dialog", () => {
  const { load, msg, open, tips } = loadLayer();
  const target = document.createElement("button");
  document.body.appendChild(target);
  const dialog = queryLayer(open({ content: "Dialog" }));
  expect(declaredWidths(dialog)).toContain("clamp(280px, 22vw, 560px)");
  for (const index of [
    msg("Saved", { time: 0 }),
    load(),
    tips("Tip", target),
  ]) {
    expect(declaredWidths(queryLayer(index))).toEqual([]);
    expect(queryLayer(index).style.maxWidth).toBe(
      "min(calc(100vw - 2rem), 360px)"
    );
  }
});

test("window controls restore the responsive width after inline overrides", () => {
  const { full, min, open, restore } = loadLayer();
  const index = open({ type: 1, content: "Window" });
  const root = queryLayer(index);

  min(index);
  expect(root.style.width).toBe("180px");
  expect(getComputedStyle(root).minWidth).toBe("0");
  restore(index);
  expect(root.style.width).toBe("");
  expect(declaredWidths(root)).toContain("clamp(280px, 22vw, 560px)");
  full(index);
  expect(root.style.width).toBe("100vw");
  restore(index);
  expect(root.style.width).toBe("");
  expect(root.style.maxWidth).toBe("min(calc(100vw - 32px), 560px)");
});

test("selector-like move options and cross-origin iframe helpers fail safely", () => {
  const { getChildFrame, iframeAuto, open } = loadLayer();
  expect(() =>
    open({ move: "#missing", content: "No drag handle" })
  ).not.toThrow();
  const index = open({
    type: 2,
    content: "https://example.com",
    isOutAnim: false,
  });
  const iframe = queryLayer(index).querySelector("iframe");
  Object.defineProperty(iframe, "contentDocument", {
    configurable: true,
    get() {
      throw new DOMException("Blocked", "SecurityError");
    },
  });

  expect(getChildFrame("body", index)).toBeNull();
  expect(() => iframeAuto(index)).not.toThrow();
});

test("custom move selectors drag the layer", () => {
  const { open } = loadLayer();
  const content = document.createElement("div");
  const handle = document.createElement("button");
  handle.className = "drag-handle";
  content.appendChild(handle);
  const index = open({ type: 1, content, move: ".drag-handle" });
  const root = queryLayer(index);
  root.getBoundingClientRect = () => ({
    left: 20,
    top: 30,
    width: 300,
    height: 200,
    right: 320,
    bottom: 230,
    x: 20,
    y: 30,
    toJSON: () => ({}),
  });

  handle.dispatchEvent(
    new MouseEvent("mousedown", {
      button: 0,
      clientX: 25,
      clientY: 35,
      bubbles: true,
    })
  );
  document.dispatchEvent(
    new MouseEvent("mousemove", { clientX: 65, clientY: 85, bubbles: true })
  );

  expect(root.style.left).toBe("60px");
  expect(root.style.top).toBe("80px");
});

test("dragging raises a layer even when the handle stops event propagation", () => {
  const { open } = loadLayer();
  const handle = document.createElement("div");
  handle.className = "drag-handle";
  handle.addEventListener("mousedown", (event) => event.stopPropagation());
  const dragged = queryLayer(open({ content: handle, move: ".drag-handle" }));
  const top = queryLayer(open());

  handle.dispatchEvent(
    new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true })
  );
  document.dispatchEvent(new MouseEvent("mouseup"));

  expect(Number(dragged.style.zIndex)).toBeGreaterThan(
    Number(top.style.zIndex)
  );
});

test("tooltip arrows follow viewport-aware direction changes", () => {
  const { tips } = loadLayer();
  const target = document.createElement("button");
  target.getBoundingClientRect = () => ({
    left: 990,
    top: 200,
    width: 20,
    height: 20,
    right: 1010,
    bottom: 220,
    x: 990,
    y: 200,
    toJSON: () => ({}),
  });
  document.body.appendChild(target);
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList?.contains("layer-esm--tips")) {
      return {
        left: 0,
        top: 0,
        width: 120,
        height: 40,
        right: 120,
        bottom: 40,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      };
    }
    return originalRect.call(this);
  };

  try {
    const index = tips("Hint", target, { tips: 2, time: 0 });
    expect(
      queryLayer(index).querySelector(".layer-esm__tip-arrow--4")
    ).not.toBeNull();
  } finally {
    HTMLElement.prototype.getBoundingClientRect = originalRect;
  }
});

test("iframes keep generated lookup identifiers and tuple scrolling behavior", () => {
  const { getFrameIndex, open } = loadLayer();
  const index = open({
    type: 2,
    content: ["https://example.com", "no"],
  });
  const iframe = queryLayer(index).querySelector("iframe");

  expect(iframe.id).toBe(`layui-layer-iframe${index}`);
  expect(iframe.name).toBe(`layui-layer-iframe${index}`);
  expect(iframe.getAttribute("scrolling")).toBe("no");
  expect(getFrameIndex(iframe.name)).toBe(index);
});

test("tab rejects an empty tab list instead of rendering invalid relationships", () => {
  const { tab } = loadLayer();
  expect(() => tab({ tab: [] })).toThrow(/at least one tab item/);
});

test("title updates are text-only and alert renders a default action", () => {
  const { alert, open, title } = loadLayer();
  const index = open({ title: "Before", content: "Body" });
  title("<img src=x onerror=alert(1)>", index);
  expect(
    queryLayer(index).querySelector(".layer-esm__title").innerHTML
  ).toContain("&lt;img");

  const alertIndex = alert("Notice");
  expect(
    queryLayer(alertIndex).querySelectorAll(".layer-esm__button")
  ).toHaveLength(1);
});

test("closing during a drag removes document gesture listeners", () => {
  jest.useFakeTimers();
  const { close, open } = loadLayer();
  const index = open({ content: "Drag" });
  const root = queryLayer(index);
  const handle = root.querySelector(".layer-esm__title");
  handle.dispatchEvent(
    new MouseEvent("mousedown", {
      button: 0,
      clientX: 10,
      clientY: 10,
      bubbles: true,
    })
  );
  close(index);
  const left = root.style.left;
  document.dispatchEvent(
    new MouseEvent("mousemove", { clientX: 200, clientY: 200, bubbles: true })
  );
  expect(root.style.left).toBe(left);
  jest.advanceTimersByTime(250);
});

test("resize handles are only visible while the handle is hovered", () => {
  const { open } = loadLayer();
  const index = open({ content: "Resizable", resize: true });
  const handle = queryLayer(index).querySelector(".layer-esm__resize");
  const styleText = Array.from(document.querySelectorAll("style[data-styled]"))
    .map((styleElement) => styleElement.textContent)
    .join("\n");

  expect(handle).not.toBeNull();

  const hoverClass = Array.from(handle.classList).find((className) =>
    styleText.includes(`.${className}:hover{opacity:1;}`)
  );

  expect(getComputedStyle(handle).opacity).toBe("0");
  expect(hoverClass).toBeTruthy();
  expect(styleText).not.toMatch(/:hover \.layer-esm__resize/);
});

test("resizing a centered layer keeps its top-left position anchored", () => {
  const { open } = loadLayer();
  const index = open({ content: "Resizable", resize: true });
  const root = queryLayer(index);
  const handle = root.querySelector(".layer-esm__resize");
  root.getBoundingClientRect = () => ({
    left: 100,
    top: 80,
    width: 300,
    height: 200,
    right: 400,
    bottom: 280,
    x: 100,
    y: 80,
    toJSON: () => ({}),
  });

  handle.dispatchEvent(
    new MouseEvent("mousedown", {
      button: 0,
      clientX: 400,
      clientY: 280,
      bubbles: true,
    })
  );

  expect(root.style.left).toBe("100px");
  expect(root.style.top).toBe("80px");
  expect(root.style.transform).toBe("");

  document.dispatchEvent(
    new MouseEvent("mousemove", {
      clientX: 420,
      clientY: 310,
      bubbles: true,
    })
  );

  expect(root.style.left).toBe("100px");
  expect(root.style.top).toBe("80px");
  expect(root.style.width).toBe("320px");
  expect(root.style.height).toBe("230px");
});

test("resize listeners are rebound after restoring a maximized layer", () => {
  const { full, open, restore } = loadLayer();
  const index = open({ content: "Resizable", resize: true });
  const root = queryLayer(index);

  full(index);
  restore(index);
  const handle = root.querySelector(".layer-esm__resize");
  root.getBoundingClientRect = () => ({
    left: 100,
    top: 80,
    width: 300,
    height: 200,
    right: 400,
    bottom: 280,
    x: 100,
    y: 80,
    toJSON: () => ({}),
  });
  handle.dispatchEvent(
    new MouseEvent("mousedown", {
      button: 0,
      clientX: 400,
      clientY: 280,
      bubbles: true,
    })
  );
  document.dispatchEvent(
    new MouseEvent("mousemove", {
      clientX: 420,
      clientY: 310,
      bubbles: true,
    })
  );

  expect(root.style.width).toBe("320px");
  expect(root.style.height).toBe("230px");
});

test.each(["alert", "confirm"])(
  "%s preserves option callbacks and positional overrides",
  (name) => {
    const runtime = loadLayer();
    const yes = jest.fn();
    const btn2 = jest.fn(() => false);
    const index = runtime[name]("Options", { yes, btn2, isOutAnim: false });
    const root = queryLayer(index);
    root.querySelector(".layui-layer-btn0").click();
    expect(yes).toHaveBeenCalledWith(index, root);
    expect(queryLayer(index)).toBe(root);
    if (name === "confirm") {
      root.querySelector(".layui-layer-btn1").click();
      expect(btn2).toHaveBeenCalledWith(index, root);
      expect(queryLayer(index)).toBe(root);
    }
    const override = jest.fn();
    const next = runtime[name]("Override", { yes }, override);
    queryLayer(next).querySelector(".layui-layer-btn0").click();
    expect(override).toHaveBeenCalledWith(next, queryLayer(next));
    expect(yes).toHaveBeenCalledTimes(1);
    runtime.destroy();
  }
);

test("closing callbacks can open a dialog without losing its focus", () => {
  const runtime = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  let next;
  const index = runtime.open({
    isOutAnim: false,
    end: () => {
      next = runtime.alert("Next");
    },
  });
  runtime.close(index);
  expect(queryLayer(next).contains(document.activeElement)).toBe(true);
  runtime.destroy();
});

test("focus trapping excludes non-tabbable and concealed controls", () => {
  const runtime = loadLayer();
  const index = runtime.open({
    type: 1,
    closeBtn: false,
    content: `<button tabindex="-1">Programmatic only</button>
      <input type="hidden"><div hidden><button>Hidden ancestor</button></div>
      <div style="display:none"><button>CSS hidden</button></div>
      <fieldset disabled><button>Disabled</button></fieldset>
      <div inert><button>Inert</button></div>
      <button id="first-visible">First</button><button id="last-visible">Last</button>
      <button tabindex="-1">Not a Tab stop</button>`,
  });
  const root = queryLayer(index);
  const first = root.querySelector("#first-visible");
  const last = root.querySelector("#last-visible");
  expect(document.activeElement).toBe(first);
  last.focus();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
  );
  expect(document.activeElement).toBe(first);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true })
  );
  expect(document.activeElement).toBe(last);
  runtime.destroy();
});

test("absolute dialogs keep scroll offsets when dragged", () => {
  const runtime = loadLayer();
  const originalX = window.scrollX;
  const originalY = window.scrollY;
  window.scrollX = 100;
  window.scrollY = 200;
  try {
    const index = runtime.open({ fixed: false });
    const root = queryLayer(index);
    root.getBoundingClientRect = () => ({ left: 20, top: 30 });
    root.querySelector(".layer-esm__title").dispatchEvent(
      new MouseEvent("mousedown", {
        button: 0,
        clientX: 25,
        clientY: 35,
        bubbles: true,
      })
    );
    document.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 65, clientY: 85 })
    );
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(root.style.left).toBe("160px");
    expect(root.style.top).toBe("280px");
  } finally {
    window.scrollX = originalX;
    window.scrollY = originalY;
    runtime.destroy();
  }
});

test("focus trapping follows positive tabindex order before ordinary controls", () => {
  const { open } = loadLayer();
  const index = open({
    type: 1,
    closeBtn: false,
    content:
      '<button id="ordinary">Ordinary</button><button tabindex="2">Second</button><button tabindex="1">First</button>',
  });
  const root = queryLayer(index);
  const first = root.querySelector('[tabindex="1"]');
  const last = root.querySelector("#ordinary");
  expect(document.activeElement).toBe(first);
  last.focus();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
  );
  expect(document.activeElement).toBe(first);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true })
  );
  expect(document.activeElement).toBe(last);
});

test.each(["alert", "confirm"])(
  "%s retains configured callbacks when positional callbacks are omitted",
  (name) => {
    const runtime = loadLayer();
    const yes = jest.fn();
    const btn2 = jest.fn(() => false);
    runtime.config({ yes, btn2 });
    const index = runtime[name]("Configured callbacks");
    const root = queryLayer(index);
    root.querySelector(".layui-layer-btn0").click();
    expect(yes).toHaveBeenCalledWith(index, root);
    if (name === "confirm") {
      root.querySelector(".layui-layer-btn1").click();
      expect(btn2).toHaveBeenCalledWith(index, root);
      expect(queryLayer(index)).toBe(root);
    }
  }
);

test("closing an underlying dialog preserves the remaining dialog's return-focus chain", () => {
  const { alert, close } = loadLayer();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  trigger.focus();
  const first = alert("First", { isOutAnim: false });
  const second = alert("Second", { isOutAnim: false });
  close(first);
  expect(queryLayer(second).contains(document.activeElement)).toBe(true);
  close(second);
  expect(document.activeElement).toBe(trigger);
});

describe.each([true, false])("readable offsets with fixed=%s", (fixed) => {
  test.each([
    ["top", "t"],
    ["right", "r"],
    ["bottom", "b"],
    ["left", "l"],
    ["top-left", "tl"],
    ["top-left", "lt"],
    ["bottom-left", "bl"],
    ["bottom-left", "lb"],
    ["top-right", "tr"],
    ["top-right", "rt"],
    ["bottom-right", "br"],
    ["bottom-right", "rb"],
  ])(
    "%s matches its %s alias with target-document scroll offsets",
    (name, alias) => {
      const { applyOffset } = require("../src/utils/position.ts");
      const ownerDocument = { defaultView: { scrollX: 80, scrollY: 120 } };
      const named = { style: {}, ownerDocument };
      const abbreviated = { style: {}, ownerDocument };

      applyOffset(named, name, fixed);
      applyOffset(abbreviated, alias, fixed);

      expect(named.style).toEqual(abbreviated.style);
      expect(named.style.transform).not.toBe("translate(-50%, -50%)");
      if (name === "top" || name.startsWith("top-")) {
        expect(named.style.top).toBe(fixed ? "0px" : "120px");
      }
      if (name === "bottom" || name.startsWith("bottom-")) {
        expect(named.style.bottom).toBe("0");
      }
    }
  );
});
