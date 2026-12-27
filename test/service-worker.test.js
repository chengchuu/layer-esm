/** @jest-environment node */

const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const projectConfig = require("../project.config.cjs");
const {
  createManifest,
  renderServiceWorker,
} = require("../scripts/build-pages.cjs");
const {
  manifestMetadataFailures,
  pngDimensions,
} = require("../scripts/validate-pwa.cjs");

const root = path.resolve(__dirname, "..");
const siteOrigin = new URL(projectConfig.site.url).origin;
const projectUrl = (relative = "") =>
  new URL(relative, projectConfig.site.url).href;

function evaluateWorker() {
  const listeners = {};
  const deleted = [];
  const runtimeCache = {
    delete: jest.fn(),
    keys: jest.fn(async () => []),
    put: jest.fn(),
  };
  const fetch = jest.fn();
  const caches = {
    delete: jest.fn(async (name) => {
      deleted.push(name);
      return true;
    }),
    keys: jest.fn(async () => [
      `${projectConfig.pwa.cachePrefix}old`,
      `${projectConfig.pwa.cachePrefix}test-version`,
      "unrelated-cache",
    ]),
    match: jest.fn(),
    open: jest.fn(async () => runtimeCache),
  };
  const self = {
    addEventListener: (name, listener) => (listeners[name] = listener),
    clients: { claim: jest.fn(async () => undefined) },
    location: { origin: siteOrigin },
  };
  const source = renderServiceWorker(
    readFileSync(path.join(root, "site", "service-worker.js"), "utf8"),
    "test-version"
  );
  vm.runInNewContext(source, {
    URL,
    caches,
    fetch,
    Promise,
    self,
  });
  return { caches, deleted, fetch, listeners, runtimeCache, self };
}

test("manifest icon dimensions match their declarations", () => {
  const manifest = createManifest();
  expect(manifest.id).toBe(projectConfig.site.basePath);
  expect(manifest.start_url).toBe(projectConfig.site.basePath);
  expect(manifest.scope).toBe(projectConfig.site.basePath);
  expect(manifest.display).toBe("standalone");
  for (const configuredIcon of projectConfig.pwa.icons) {
    const icon = manifest.icons.find((item) => item.src === configuredIcon.src);
    const file = path.join(root, "images", configuredIcon.file);
    const dimensions = pngDimensions(file);
    expect(`${dimensions.width}x${dimensions.height}`).toBe(icon.sizes);
  }
});

test("manifest validation rejects invalid metadata independently of configuration", () => {
  const manifest = {
    ...createManifest(),
    short_name: " ",
    display: "native-window",
    theme_color: "purple-ish",
    background_color: "#fff",
  };
  expect(manifestMetadataFailures(manifest)).toEqual(
    expect.arrayContaining([
      "Manifest short_name must be a non-empty string",
      "Manifest display mode is invalid: native-window",
      "Manifest theme_color must be a six-digit hex color",
      "Manifest background_color must be a six-digit hex color",
    ])
  );
});

test("activation removes only obsolete project caches", async () => {
  const { caches, listeners, self } = evaluateWorker();
  let activation;
  listeners.activate({ waitUntil: (promise) => (activation = promise) });
  await activation;
  expect(caches.delete).toHaveBeenCalledTimes(1);
  expect(caches.delete).toHaveBeenCalledWith(
    `${projectConfig.pwa.cachePrefix}old`
  );
  expect(self.clients.claim).toHaveBeenCalledTimes(1);
});

test("activation still claims clients if Cache Storage is blocked", async () => {
  const { caches, listeners, self } = evaluateWorker();
  caches.keys.mockRejectedValue(new Error("Storage disabled"));
  let activation;
  listeners.activate({ waitUntil: (promise) => (activation = promise) });
  await activation;
  expect(self.clients.claim).toHaveBeenCalledTimes(1);
});

test("updates use the browser service-worker lifecycle", () => {
  const { listeners } = evaluateWorker();
  expect(listeners.message).toBeUndefined();
});

test("the app shell precaches the early theme bootstrap", async () => {
  const { fetch, listeners, runtimeCache } = evaluateWorker();
  const response = {
    ok: true,
    status: 200,
    type: "basic",
  };
  fetch.mockResolvedValue(response);
  let installation;

  listeners.install({ waitUntil: (promise) => (installation = promise) });
  await installation;

  const themeScript = `${projectConfig.site.basePath}assets/theme.js`;
  expect(fetch).toHaveBeenCalledWith(themeScript, { cache: "reload" });
  expect(runtimeCache.put).toHaveBeenCalledWith(themeScript, response);
});

test("fetch handling ignores non-GET, cross-origin, and out-of-scope requests", () => {
  const { listeners } = evaluateWorker();
  const respondWith = jest.fn();
  const request = (url, method = "GET") => ({
    destination: "document",
    method,
    mode: "navigate",
    url,
  });

  listeners.fetch({
    request: request(projectConfig.site.url, "POST"),
    respondWith,
  });
  listeners.fetch({
    request: request(`https://cdn.example.com${projectConfig.site.basePath}`),
    respondWith,
  });
  listeners.fetch({
    request: request(`${siteOrigin}/another-project/`),
    respondWith,
  });
  expect(respondWith).not.toHaveBeenCalled();
});

test.each([
  ["document", "navigate"],
  ["script", "no-cors"],
])(
  "a failed cache write does not discard a successful %s response",
  async (destination, mode) => {
    const { caches, fetch, listeners, runtimeCache } = evaluateWorker();
    const response = {
      clone: jest.fn(() => ({ cached: true })),
      ok: true,
      status: 200,
      type: "basic",
    };
    caches.match.mockRejectedValue(new Error("Cache unavailable"));
    runtimeCache.put.mockRejectedValue(new Error("Quota exceeded"));
    fetch.mockResolvedValue(response);
    let responsePromise;

    listeners.fetch({
      request: {
        destination,
        method: "GET",
        mode,
        url: projectUrl(
          `assets/example.${destination === "script" ? "js" : "html"}`
        ),
      },
      respondWith: (promise) => (responsePromise = promise),
    });

    await expect(responsePromise).resolves.toBe(response);
  }
);

test.each([
  ["script", "js"],
  ["style", "css"],
])(
  "unversioned %s assets prefer the network over an older cached response",
  async (destination, extension) => {
    const { caches, fetch, listeners } = evaluateWorker();
    const cachedResponse = { source: "old cache" };
    const networkResponse = {
      clone: jest.fn(() => ({ source: "new cache" })),
      ok: true,
      source: "network",
      status: 200,
      type: "basic",
    };
    caches.match.mockResolvedValue(cachedResponse);
    fetch.mockResolvedValue(networkResponse);
    let responsePromise;

    listeners.fetch({
      request: {
        destination,
        method: "GET",
        mode: "no-cors",
        url: projectUrl(`assets/shared.${extension}`),
      },
      respondWith: (promise) => (responsePromise = promise),
    });

    await expect(responsePromise).resolves.toBe(networkResponse);
    expect(fetch).toHaveBeenCalledTimes(1);
  }
);

test("local images remain cache-first", async () => {
  const { caches, fetch, listeners } = evaluateWorker();
  const cachedResponse = { source: "cache" };
  caches.match.mockResolvedValue(cachedResponse);
  let responsePromise;

  listeners.fetch({
    request: {
      destination: "image",
      method: "GET",
      mode: "no-cors",
      url: projectConfig.pwa.icons[0].src.startsWith("/")
        ? `${siteOrigin}${projectConfig.pwa.icons[0].src}`
        : projectConfig.pwa.icons[0].src,
    },
    respondWith: (promise) => (responsePromise = promise),
  });

  await expect(responsePromise).resolves.toBe(cachedResponse);
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ["image", "no-cors"],
  ["script", "no-cors"],
  ["document", "navigate"],
])(
  "%s cache reads stay within the active worker version",
  async (destination, mode) => {
    const { caches, fetch, listeners } = evaluateWorker();
    const current = { source: "current worker" };
    const unrelated = { source: "another cache" };
    caches.match.mockImplementation(async (_request, options) =>
      options?.cacheName === `${projectConfig.pwa.cachePrefix}test-version`
        ? current
        : unrelated
    );
    fetch.mockRejectedValue(new Error("Offline"));
    let responsePromise;
    listeners.fetch({
      request: {
        destination,
        mode,
        method: "GET",
        url: projectUrl("assets/example"),
      },
      respondWith: (promise) => (responsePromise = promise),
    });
    await expect(responsePromise).resolves.toBe(current);
  }
);
