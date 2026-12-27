/** @jest-environment node */
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  buildPages,
  normalizeHeadingOrder,
  transformApiHtml,
} = require("../scripts/build-pages.cjs");
const projectConfig = require("../project.config.cjs");
const webpackConfig = require("../scripts/webpack.config.dev.cjs");

const { displayName } = projectConfig.brand;
const { pages } = projectConfig.site;

test("HtmlWebpackPlugin remains the only owner of generated site HTML", () => {
  expect(webpackConfig.experiments.html).toBe(false);
});

const typeDocHtml = `<!doctype html><html><head><title>${displayName}</title><meta name="description" content="old"><link rel="canonical" href="https://example.com/"><link rel="icon" href="old.png"></head><body><script>document.body.style.display="none"</script><header><div class="tsd-toolbar-contents container"><button id="tsd-search-trigger" aria-label="Search"></button><dialog id="tsd-search"><input id="tsd-search-input"><ul id="tsd-search-results"></ul></dialog></div></header><div class="tsd-page-title"><h1>${displayName}</h1></div><main><h1>${displayName}</h1><h2>API</h2><p>Public API documentation content.</p></main></body></html>`;

test("API metadata transformation is complete and idempotent", () => {
  const transformed = transformApiHtml(typeDocHtml, "index.html");
  expect(transformApiHtml(transformed, "index.html")).toBe(transformed);
  expect(transformed).toContain(
    `<link rel="canonical" href="${pages.api.url}"/>`
  );
  expect(transformed).toContain(
    `<link rel="icon" href="${projectConfig.assets.faviconUrl}" type="image/png"/>`
  );
  expect(transformed).toContain(`<a href="${pages.home.url}">Project home</a>`);
  expect(transformed).toContain(
    `href="${pages.home.url}#install" data-pwa-install-help`
  );
  expect(transformed).toContain(
    `<meta property="og:image" content="${projectConfig.seo.openGraphImage.url}"/>`
  );
  expect(transformed).toContain(
    '<meta name="twitter:card" content="summary_large_image"/>'
  );
  expect(transformed).toContain('href="../assets/api.css"');
  expect(transformed).toContain('<script src="../assets/theme.js"></script>');
  expect(transformed).toContain('src="../assets/api.js"');
  expect(transformed).not.toContain("localStorage.getItem");
  expect(transformed).not.toMatch(/<button\b[^>]*data-pwa-install\b/);
  expect(transformed.match(/<h1\b/g)).toHaveLength(1);
  expect(transformed).toContain('id="tsd-search-trigger"');
  expect(transformed).toContain('<dialog id="tsd-search"');
  expect(transformed).toContain('id="tsd-search-input"');
  expect(transformed).toContain('id="tsd-search-results"');
  expect(transformed).not.toContain('document.body.style.display="none"');
  expect(() =>
    JSON.parse(
      transformed.match(
        /<script type="application\/ld\+json">([^<]+)<\/script>/
      )[1]
    )
  ).not.toThrow();
});

test("API subpages receive self-referencing canonical URLs", () => {
  const source = `<html><head><title>open | ${displayName}</title></head><body><header><div class="tsd-toolbar-contents container"></div></header><main><h1>open</h1></main></body></html>`;
  const transformed = transformApiHtml(source, "functions/open.html");
  expect(transformed).toContain(
    `href="${new URL("functions/open.html", pages.api.url).href}"`
  );
  expect(transformed).toContain('href="../../assets/api.css"');
  expect(transformed).toContain(`open | ${displayName} API Reference`);
  expect(transformed).not.toContain("data-pwa-update");
});

test("API guide links resolve to the handwritten GitHub source", () => {
  const source = typeDocHtml.replace(
    "</main>",
    '<a href="../guides/README.md">Release notes</a></main>'
  );
  const transformed = transformApiHtml(source, "index.html");
  expect(transformed).toContain(
    `href="${projectConfig.urls.guidesSource}README.md"`
  );
  expect(transformed).not.toContain('href="../guides/README.md"');
});

test("generated TypeDoc headings are normalized without changing content", () => {
  expect(
    normalizeHeadingOrder(
      '<main><h1 id="entry">Entry</h1><h4 id="signature">Signature</h4><h5>Returns</h5></main>'
    )
  ).toBe(
    '<main><h1 id="entry">Entry</h1><h2 id="signature">Signature</h2><h3>Returns</h3></main>'
  );
});

test("site templates use maintained code panel and section classes", () => {
  const root = path.resolve(__dirname, "..");
  const homepage = readFileSync(path.join(root, "site", "index.html"), "utf8");
  const playground = readFileSync(
    path.join(root, "examples", "index.html"),
    "utf8"
  );
  const playgroundScript = readFileSync(
    path.join(root, "examples", "index.ts"),
    "utf8"
  );
  const stylesheet = readFileSync(path.join(root, "site", "site.css"), "utf8");

  for (const template of [homepage, playground]) {
    expect(template).not.toContain("data-pwa-update");
    expect(template).not.toContain("section-band-muted");
  }
  expect(homepage).toContain("section-band--muted");
  expect(playground).not.toContain("Continue exploring");
  for (const destination of [
    "../",
    "../api/",
    "<%= GITHUB_URL %>",
    "<%= NPM_URL %>",
  ])
    expect(playground).toContain(`href="${destination}"`);
  expect(homepage).toContain('class="code-panel"');
  expect(playground).toContain('class="playground-demo-gallery"');
  for (const template of [homepage, playground]) {
    expect(template).not.toContain("data-pwa-install-container");
    expect(template).not.toContain("data-pwa-install>");
    expect(template).not.toContain(">Basic usage<");
    expect(template).toContain(">Usage<");
    expect(template).toContain(
      '<script src="<%= THEME_SCRIPT_URL %>"></script>'
    );
    expect(template).not.toContain("localStorage.getItem");
  }
  expect(homepage).not.toContain('href="#features">Features</a>');
  expect(homepage).toContain('href="#install">Install</a>');
  expect(homepage).toMatch(/<section\b[^>]*\bid="install"/);
  expect(playground).toContain('href="../#install">Install</a>');
  expect(homepage.indexOf(">Home</a>")).toBeLessThan(
    homepage.indexOf(">Playground</a>")
  );
  expect(playgroundScript).not.toContain("bg-white");
  expect(playgroundScript).not.toContain("btn-outline-dark");
  const demoIds = new Set(
    Array.from(
      playgroundScript.matchAll(/data-demo="([^"]+)"/g),
      (match) => match[1]
    )
  );
  const sourceBlock = playgroundScript.match(
    /const demoSource: Record<string, string> = \{([\s\S]*?)\n\};\n\nif \(app\)/
  )?.[1];
  expect(sourceBlock).toBeDefined();
  const sourceIds = new Set(
    Array.from(sourceBlock.matchAll(/^ {2}"([^"]+)": `/gm), (match) => match[1])
  );
  expect(sourceIds).toEqual(demoIds);
  expect(playgroundScript).toContain("code.textContent = source;");
  expect(playgroundScript).toContain(
    'panel.className = "code-panel playground-code-panel mt-3";'
  );
  expect(playgroundScript).toContain("copyButton.dataset.demoSourceCopy");
  expect(playgroundScript).toContain("copyStatus.dataset.demoSourceCopyStatus");
  expect(playgroundScript).toContain("language.dataset.demoSourceLanguage");
  expect(stylesheet).toContain(".playground-demo-grid .card");
  expect(stylesheet).toContain(".playground-demo-grid .btn-outline-secondary");
  expect(stylesheet).toContain(".playground-code-panel pre");
  const playgroundCopyButtonStyles = stylesheet.match(
    /\.playground-code-panel \.btn-outline-secondary \{([^}]*)\}/
  )?.[1];
  expect(playgroundCopyButtonStyles).toContain(
    "--bs-btn-color: var(--mn-code-text)"
  );
  expect(playgroundCopyButtonStyles).toContain(
    "--bs-btn-border-color: #9ca3af"
  );
  expect(playgroundCopyButtonStyles).toContain(
    "--bs-btn-hover-bg: var(--mn-code-text)"
  );
  const playgroundCodeStyles = stylesheet.match(
    /\.playground-code-panel pre \{([^}]*)\}/
  )?.[1];
  expect(playgroundCodeStyles).toContain("overflow-x: hidden");
  expect(playgroundCodeStyles).toContain("white-space: pre-wrap");
  expect(playgroundCodeStyles).toContain("overflow-wrap: anywhere");
  expect(stylesheet).toMatch(
    /@media \(max-width: 575\.98px\) \{[\s\S]*?\.playground-code-panel \.code-panel-header \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) max-content;/
  );
  expect(stylesheet).toMatch(
    /@media \(max-width: 575\.98px\) \{[\s\S]*?\[data-demo-source-label\] \{[^}]*grid-column: 1 \/ -1;[^}]*grid-row: 2;/
  );
  expect(stylesheet).toMatch(
    /@media \(max-width: 575\.98px\) \{[\s\S]*?\[data-demo-source-copy\] \{[^}]*grid-column: 2;[^}]*grid-row: 1;/
  );
  expect(stylesheet).toContain(".site-footer nav");
  expect(stylesheet).toContain("gap: 0.75rem 1.25rem");
  expect(stylesheet).toContain(".code-panel {");
  expect(stylesheet).toContain(".code-panel-header {");
  expect(stylesheet).not.toContain(".pwa-update-notice");
  expect(stylesheet).toContain(".section-band--muted {");
  const featureCardStyles = stylesheet.match(/\.feature-card \{([^}]*)\}/)?.[1];
  expect(featureCardStyles).toContain("padding: 1.5rem");
  expect(featureCardStyles).toContain("border: 1px solid var(--mn-border)");
  expect(stylesheet).not.toMatch(/\[data-bs-theme="dark"\]\s+\.layer-esm/);
});

test("Pages assembly fails clearly for missing sources", () => {
  const rootDir = mkdtempSync(
    path.join(os.tmpdir(), "layer-esm-pages-missing-")
  );
  try {
    expect(() => buildPages({ rootDir })).toThrow(
      /Required Pages source is missing/
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("Pages assembly is repeatable without duplicating API metadata", () => {
  const rootDir = mkdtempSync(
    path.join(os.tmpdir(), "layer-esm-pages-repeat-")
  );
  const files = {
    "docs/api/index.html": typeDocHtml,
    "dist-dev/index.html": "<html><body><h1>Home</h1></body></html>",
    "dist-dev/playground/index.html":
      "<html><body><h1>Playground</h1></body></html>",
    "dist-dev/assets/api.css": "body {}",
    "dist-dev/assets/api.js": "void 0;",
    "dist-dev/assets/theme.js": "void 0;",
    [`dist-dev/images/${projectConfig.seo.openGraphImage.file}`]:
      "open graph image",
    "site/service-worker.js":
      'const base = "__PWA_PROJECT_BASE__"; const prefix = "__PWA_CACHE_PREFIX__"; const version = "__PWA_CACHE_VERSION__";\n',
    ...Object.fromEntries(
      projectConfig.pwa.icons.map((icon) => [`images/${icon.file}`, icon.sizes])
    ),
  };
  try {
    for (const [relative, contents] of Object.entries(files)) {
      const file = path.join(rootDir, relative);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, contents);
    }
    buildPages({ rootDir });
    const first = readFileSync(
      path.join(rootDir, "docs/api/index.html"),
      "utf8"
    );
    const firstWorker = readFileSync(
      path.join(rootDir, "docs/service-worker.js"),
      "utf8"
    );
    buildPages({ rootDir });
    const second = readFileSync(
      path.join(rootDir, "docs/api/index.html"),
      "utf8"
    );
    expect(second).toBe(first);
    expect(
      readFileSync(path.join(rootDir, "docs/service-worker.js"), "utf8")
    ).toBe(firstWorker);
    expect(
      second.match(
        new RegExp(`${projectConfig.site.markerPrefix}-seo:start`, "g")
      )
    ).toHaveLength(1);
    expect(
      second.match(
        new RegExp(`${projectConfig.site.markerPrefix}-pwa-ui:start`, "g")
      )
    ).toBeNull();
    expect(second).not.toContain("data-pwa-update");
    expect(firstWorker).not.toMatch(/__PWA_[A-Z_]+__/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});
