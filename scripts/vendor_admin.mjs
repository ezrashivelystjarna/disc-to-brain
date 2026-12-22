// Copies Fournee into this repo and records the version: the four-step panel into walkthrough-admin/vendor/panel/
// (the private admin page; never deployed) with the whole font library, and the public stylesheets and shipped fonts
// into walkthrough/vendor/ and page/vendor/. Also writes the repo NOTICE (font licences).
// Run: node scripts/vendor_admin.mjs   (FOURNEE_DIR overrides the Fournee path). Never edit the copies; change Fournee
// and run this again. Fournee owns the panel's file list (delivery/panel-files.json): its delivery/scripts/vendor-panel.mjs
// copies the files and writes panel/FOURNEE_VERSION ("1.8.0 eb9cfcc") and panel/panel-files.json, which the admin page
// loads with panel/load-panel.js. This repo keeps no list of its own.
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const fournee = resolve(process.env.FOURNEE_DIR ?? "C:/dev/GitHub/fournee");
const out = join(root, "walkthrough-admin", "vendor");
// the public pages' own Fournee files (stylesheets; fonts only for the families each page already ships)
const PUBLIC = ["walkthrough/vendor", "page/vendor"];
const PUBLIC_CSS = ["frosting/dist/frosting.css", "fontdant/dist/fontdant.css", "fontdant/dist/fontdant-fonts.css"];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!existsSync(join(fournee, "delivery/scripts/vendor-panel.mjs"))) { console.error(`Fournee 1.8 or later not found at ${fournee}`); process.exit(1); }
  const git = (...a) => execFileSync("git", ["-C", fournee, ...a], { encoding: "utf8", windowsHide: true }).trim();
  const { vendor } = await import(pathToFileURL(join(fournee, "delivery/scripts/vendor-panel.mjs")).href);
  const r = vendor(join(out, "panel"));
  rmSync(join(out, "fontdant"), { recursive: true, force: true });
  cpSync(join(fournee, "fontdant/fonts"), join(out, "fontdant/fonts"), { recursive: true });
  const full = git("rev-parse", "HEAD");
  const dirty = git("status", "--porcelain", "--", "frosting", "fontdant", "kitchen", "delivery");
  const stamp = `fournee ${r.version} commit ${full.slice(0, 7)} (full: ${full})\n`;
  const warn = dirty ? `warning: Fournee had uncommitted changes under frosting/fontdant/kitchen/delivery:\n${dirty}\n` : "";
  writeFileSync(join(out, "FOURNEE-VERSION.txt"), stamp +
    `copied unmodified from ${fournee.replace(/\\/g, "/")}: the four-step panel by Fournee's delivery/scripts/vendor-panel.mjs into panel/ ` +
    `(its list in panel/panel-files.json, version in panel/FOURNEE_VERSION), and the whole font library fontdant/fonts with each licence\n` + warn);

  for (const pub of PUBLIC) {
    const dst = join(root, pub);
    for (const f of PUBLIC_CSS) { mkdirSync(dirname(join(dst, f)), { recursive: true }); copyFileSync(join(fournee, f), join(dst, f)); }
    const shipped = existsSync(join(dst, "fontdant/fonts")) ? readdirSync(join(dst, "fontdant/fonts")) : [];
    for (const fam of shipped) {
      for (const file of readdirSync(join(dst, "fontdant/fonts", fam))) {
        const src = join(fournee, "fontdant/fonts", fam, file);
        if (existsSync(src)) copyFileSync(src, join(dst, "fontdant/fonts", fam, file));
      }
    }
    copyFileSync(join(fournee, "LICENSE"), join(dst, "FOURNEE-LICENSE.txt"));
    copyFileSync(join(fournee, "NOTICE"), join(dst, "FOURNEE-NOTICE.txt"));
    writeFileSync(join(dst, "FOURNEE-VERSION.txt"), stamp +
      `copied unmodified from ${fournee.replace(/\\/g, "/")} by scripts/vendor_admin.mjs: ${PUBLIC_CSS.join(", ")}, ` +
      `the font files already shipped here (fontdant/fonts/{${shipped.join(",")}}), LICENSE and NOTICE\n` + warn);
  }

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
    "Colour and type system: Fournee " + r.version + " (frosting, fontdant, kitchen), Apache License 2.0, copied unmodified; see walkthrough/vendor/FOURNEE-LICENSE.txt and FOURNEE-NOTICE.txt.\n" +
    "Other notices: LEGAL.md, page/THIRD-PARTY.md.\n");
  console.log(`vendor: panel (${r.files} files), ${PUBLIC.join(" and ")}, ${rows.length} font licences, Fournee ${r.version} ${r.commit}`);
}
