// Copies Fournee's four-step panel into walkthrough-admin/vendor/ (the private admin page; never deployed),
// records the Fournee commit, and writes the repo NOTICE (font licences). Run: node scripts/vendor_admin.mjs
// (FOURNEE_DIR overrides the Fournee path). Never edit the copies; change Fournee and run this again.
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const fournee = resolve(process.env.FOURNEE_DIR ?? "C:/dev/GitHub/fournee");
const out = join(root, "walkthrough-admin", "vendor");

// Same order the page loads them (matches Front Desk's vendor-panel.mjs).
export const SCRIPTS = [
  ["frosting/dist/tokens.js", "tokens.js"], ["frosting/src/readability.js", "readability.js"],
  ["frosting/src/gallery.js", "gallery.js"], ["frosting/src/fills.js", "fills.js"],
  ["frosting/dist/store.js", "store.js"], ["frosting/src/panel.js", "panel.js"],
  ["fontdant/dist/type-tokens.js", "type-tokens.js"], ["fontdant/dist/library.js", "library.js"],
  ["fontdant/src/fontface.js", "fontface.js"], ["fontdant/src/typecheck.js", "typecheck.js"],
  ["fontdant/src/licence.js", "licence.js"], ["fontdant/src/gallery.js", "fd-gallery.js"],
  ["fontdant/src/emit.js", "emit.js"], ["kitchen/src/recipe.js", "recipe.js"],
  ["fontdant/src/panel.js", "fd-panel.js"], ["kitchen/src/sprinkles.js", "sprinkles.js"],
  ["kitchen/src/standards.js", "standards.js"], ["kitchen/src/pass.js", "pass.js"],
  ["kitchen/src/passview.js", "passview.js"], ["kitchen/src/shell.js", "shell.js"],
  ["kitchen/src/steps.js", "steps.js"],
  ["delivery/src/apply.js", "apply.js"],        // MiseApply: the recipe as CSS, for walkthrough/look.css
];
export const STYLES = [
  ["frosting/src/panel.css", "panel.css"], ["fontdant/src/panel.css", "fd-panel.css"],
  ["kitchen/src/shell.css", "shell.css"], ["kitchen/src/passview.css", "passview.css"],
  ["frosting/dist/frosting.css", "frosting.css"], ["fontdant/dist/fontdant.css", "fontdant.css"],
];
export const EXTRAS = [["fontdant/dist/metrics.js", "metrics.js"]];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!existsSync(join(fournee, "frosting/dist/frosting.css"))) { console.error(`Fournee not found at ${fournee}`); process.exit(1); }
  const git = (...a) => execFileSync("git", ["-C", fournee, ...a], { encoding: "utf8", windowsHide: true }).trim();
  rmSync(join(out, "panel"), { recursive: true, force: true });
  rmSync(join(out, "fontdant"), { recursive: true, force: true });
  mkdirSync(join(out, "panel"), { recursive: true });
  for (const [from, to] of [...SCRIPTS, ...STYLES, ...EXTRAS]) copyFileSync(join(fournee, from), join(out, "panel", to));
  cpSync(join(fournee, "fontdant/fonts"), join(out, "fontdant/fonts"), { recursive: true });
  const full = git("rev-parse", "HEAD");
  const dirty = git("status", "--porcelain", "--", "frosting", "fontdant", "kitchen", "delivery");
  writeFileSync(join(out, "FOURNEE-VERSION.txt"),
    `fournee commit ${full.slice(0, 7)} (full: ${full})\n` +
    `copied unmodified from ${fournee.replace(/\\/g, "/")}: the panel scripts (load order in scripts/vendor_admin.mjs), four panel stylesheets, ` +
    `frosting.css, fontdant.css, fontdant/dist/metrics.js, delivery/src/apply.js, and the whole font library fontdant/fonts with each licence\n` +
    (dirty ? `warning: Fournee had uncommitted changes under frosting/fontdant/kitchen/delivery:\n${dirty}\n` : ""));

  // NOTICE: one line per font family, with its copyright line and licence kind.
  const fonts = join(out, "fontdant/fonts");
  const rows = [];
  for (const id of readdirSync(fonts).sort()) {
    const dir = join(fonts, id);
    if (!existsSync(join(dir, "LICENSE.txt"))) continue;
    const text = readFileSync(join(dir, "LICENSE.txt"), "utf8");
    const kind = /SIL OPEN FONT LICENSE/i.test(text) ? "SIL Open Font License 1.1" : /Apache License/i.test(text) ? "Apache License 2.0" : "see LICENSE.txt";
    const copy = (text.split(/\r?\n/).find((l) => /^\s*copyright\b.*\d{4}/i.test(l)) ?? "").trim().replace(/\s+/g, " ");
    rows.push(`- ${id}: ${kind}. ${copy}`.trim());
  }
  writeFileSync(join(root, "NOTICE"),
    "Disc to Brain: third-party notices\n\n" +
    "Fonts (from the Fournee font library, commit " + full.slice(0, 7) + "). Each family's full licence text is kept beside its files\n" +
    "(walkthrough/vendor/fontdant/fonts/<id>/LICENSE.txt for the fonts the public page ships;\n" +
    "walkthrough-admin/vendor/fontdant/fonts/<id>/LICENSE.txt for the whole library, used only by the private admin page).\n" +
    "The fonts are used unmodified. Reserved Font Names are kept: no font is renamed or sold on its own.\n\n" +
    rows.join("\n") + "\n\n" +
    "Colour and type system: Fournee (frosting, fontdant, kitchen), copied unmodified; see walkthrough/vendor/FOURNEE-LICENSE.txt.\n" +
    "Other notices: LEGAL.md, page/THIRD-PARTY.md.\n");
  console.log(`admin vendor: ${SCRIPTS.length} scripts, ${STYLES.length} styles, ${rows.length} font licences, Fournee ${full.slice(0, 7)}`);
}
