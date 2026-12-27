const { readFileSync } = require("node:fs");
const path = require("node:path");
const { BannerPlugin, DefinePlugin } = require("webpack");
const MinimizerPlugin = require("minimizer-webpack-plugin");
const pkg = require("../package.json");

// Bundle the published ESM entry, not the website or its runtime configuration.
module.exports = {
  mode: "production",
  context: path.resolve(__dirname, ".."),
  entry: pkg.module,
  output: {
    path: path.resolve(__dirname, "../dist"),
    filename: path.basename(pkg.jsdelivr),
    library: { type: "window", name: "layer", export: "default" },
  },
  optimization: {
    minimizer: [new MinimizerPlugin({ extractComments: false })],
  },
  plugins: [
    // Isolate styled-components hydration from the host page. Its SC_ATTR
    // check also requires process and process.env, absent in plain browsers.
    new DefinePlugin({
      process: { env: { SC_ATTR: JSON.stringify("data-layer-esm-styled") } },
    }),
    new BannerPlugin(
      readFileSync(
        path.resolve(__dirname, "../guides/THIRD_PARTY_NOTICES.md"),
        "utf8"
      )
    ),
    new BannerPlugin({
      raw: true,
      banner: `if ("layer" in window || (() => {
        try {
          void layer;
          return true;
        } catch {
          // An unbound name is safe; a lexical binding still in its TDZ throws.
          return typeof layer !== "undefined";
        }
      })()) {
        throw new Error("layer-esm: layer already exists. Use the ES module instead.");
      }`,
    }),
  ],
  performance: {
    hints: "error",
    maxAssetSize: 300000,
    maxEntrypointSize: 300000,
  },
};
