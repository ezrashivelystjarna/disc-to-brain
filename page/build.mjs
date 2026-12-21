// SPDX-License-Identifier: Apache-2.0
// Bundles src/main.js and labels.json into one classic script (dist/app.js) so index.html
// works when double-clicked (file:// pages cannot load modules or fetch files).
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [join(here, "src", "main.js")],
  outfile: join(here, "dist", "app.js"),
  bundle: true,
  format: "iife",
  minify: true,
  target: "chrome120",
  legalComments: "none",
  logLevel: "info",
});
