// SPDX-License-Identifier: Apache-2.0
// End-to-end check: installed Chrome (headless, own temporary profile) opens index.html from file://,
// is fed a labels file, must draw a non-blank canvas, download an STL, make no outside requests.
// Then the STL is checked with trimesh (.venv). Usage: node tests/e2e.mjs
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const page_dir = resolve(here, "..");
const root = resolve(page_dir, "..");
const art = join(here, "artifacts");
mkdirSync(art, { recursive: true });
const PY = join(root, ".venv", "Scripts", "python.exe");
const REAL = join(root, "out", "trials", "labels.nii.gz");
const LABELS_JSON = join(root, "labels.json");
const DISCLAIMER = "For education and display only. Not a medical device. Not for diagnosis or treatment.";
const INDEX_URL = pathToFileURL(join(page_dir, "index.html")).href;
const DIR_URL = pathToFileURL(page_dir).href + "/";

let failures = 0;
const check = (ok, msg) => { console.log((ok ? "PASS " : "FAIL ") + msg); if (!ok) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const py = (args) => {
  const r = spawnSync(PY, args, { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error("python failed: " + r.stderr);
  return r.stdout.trim().split("\n").pop();
};

async function run(browser, name, niiPath) {
  console.log("--- " + name);
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto(INDEX_URL);

  const line = await page.locator("#disclaimer").innerText();
  check(line === DISCLAIMER && await page.locator("#disclaimer").isVisible(), name + ": exact not-for-diagnosis line visible");

  await page.setInputFiles("#file", niiPath);
  await page.waitForFunction(() => window.__d2b && (window.__d2b.ready || window.__d2b.error), null, { timeout: 180000, polling: 250 });
  const st = await page.evaluate(() => ({ error: window.__d2b.error, timings: window.__d2b.timings, triangles: window.__d2b.triangles }));
  check(!st.error, name + ": file opened" + (st.error ? " (" + st.error + ")" : ""));

  // Blank-canvas trap: software WebGL needs real time to paint; wait on the clock, then measure.
  await sleep(3000);
  const px = await page.evaluate(() => {
    const c = document.getElementById("view");
    const t = document.createElement("canvas");
    t.width = c.width; t.height = c.height;
    const g = t.getContext("2d");
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, t.width, t.height).data;
    let n = 0, s = 0, s2 = 0; const seen = new Set();
    for (let i = 0; i < d.length; i += 16) {
      const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
      n++; s += v; s2 += v * v; seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    }
    const mean = s / n;
    return { variance: s2 / n - mean * mean, colours: seen.size, w: c.width, h: c.height };
  });
  console.log("   canvas " + px.w + "x" + px.h + " pixel variance " + px.variance.toFixed(1) + ", " + px.colours + " distinct colours");
  check(px.variance > 50 && px.colours > 20, name + ": canvas is not blank");

  const dl = page.waitForEvent("download", { timeout: 60000 });
  await page.click("#export");
  const d = await dl;
  check(d.suggestedFilename() === "brain.stl", name + ": download is named brain.stl");
  const stl = join(art, name + ".stl");
  await d.saveAs(stl);
  await sleep(300);
  const after = await page.evaluate(() => ({ t: window.__d2b.timings, bytes: window.__d2b.stlBytes }));

  const outside = requests.filter((u) => !(u.startsWith(DIR_URL) || u.startsWith("blob:") || u.startsWith("data:")));
  check(outside.length === 0, name + ": no requests beyond the page's own files (" + requests.length + " seen, " + outside.length + " outside)");
  check(problems.length === 0, name + ": no page errors" + (problems.length ? " " + problems[0] : ""));
  await ctx.close();
  return { stl, timings: after.t, bytes: after.bytes, requests };
}

const launchArgs = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--use-angle=swiftshader", "--hide-scrollbars"];
const browser = await chromium.launch({ channel: "chrome", headless: true, args: launchArgs });
try {
  // 1. Synthetic file: 1.2 mm slices, axes in another order, mirrored affine.
  const syn = join(art, "synthetic.nii.gz");
  py([join(here, "make_synthetic.py"), syn]);
  const expect = JSON.parse(readFileSync(syn + ".expect.json", "utf8"));
  const rs = await run(browser, "synthetic", syn);
  const cs = JSON.parse(py([join(here, "check_stl.py"), rs.stl, syn, LABELS_JSON]));
  check(cs.watertight && cs.winding_consistent, "synthetic: STL watertight");
  check(cs.stl_volume_mm3 > 0, "synthetic: normals point outward (volume positive)");
  const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  check(near(cs.bbox_min_mm, expect.bbox_min_mm, 0.8) && near(cs.bbox_max_mm, expect.bbox_max_mm, 0.8),
    "synthetic: true size in mm (bbox " + cs.bbox_min_mm.map((v) => v.toFixed(1)) + " .. " + cs.bbox_max_mm.map((v) => v.toFixed(1)) +
    " vs expected " + expect.bbox_min_mm.map((v) => v.toFixed(1)) + " .. " + expect.bbox_max_mm.map((v) => v.toFixed(1)) + ")");
  check(near(cs.centroid_mm, expect.centroid_mm, 0.6), "synthetic: left/right not mirrored (centroid " + cs.centroid_mm.map((v) => v.toFixed(2)) + " vs " + expect.centroid_mm.map((v) => v.toFixed(2)) + ")");
  const sd = 100 * (cs.stl_volume_mm3 - expect.voxel_volume_mm3) / expect.voxel_volume_mm3;
  check(Math.abs(sd) < 10, "synthetic: volume within 10% of voxel volume (" + sd.toFixed(1) + "%)");

  // 2. Real sample file.
  if (!existsSync(REAL)) throw new Error("missing " + REAL);
  const rr = await run(browser, "real", REAL);
  const c = JSON.parse(py([join(here, "check_stl.py"), rr.stl, REAL, LABELS_JSON]));
  check(c.watertight && c.winding_consistent, "real: STL watertight");
  check(c.stl_volume_mm3 > 0, "real: normals point outward");
  check(Math.abs(c.diff_vs_meshed_pct) < 10, "real: STL volume within 10% of voxel volume of all non-CSF labels (" + c.diff_vs_meshed_pct.toFixed(2) + "%)");
  console.log("   STL volume                       " + (c.stl_volume_mm3 / 1000).toFixed(1) + " cm3");
  console.log("   voxel volume, all non-CSF labels " + (c.meshed_voxel_volume_mm3 / 1000).toFixed(1) + " cm3  (labels.json mesh:true; ventricles INCLUDED)  <- the acceptance comparison");
  console.log("   brain volume, labels.json brain_volume_labels " + (c.brain_voxel_volume_mm3 / 1000).toFixed(1) + " cm3  (ventricles NOT included; context only)  diff " + c.diff_vs_brain_pct.toFixed(2) + "%");
  console.log("   STL " + rr.bytes + " bytes, " + c.triangles + " triangles");

  const keys = ["load_ms", "parse_ms", "mesh_ms", "first_frame_ms", "export_ms"];
  check(keys.every((k) => Number.isFinite(rr.timings[k])), "real: five step timings recorded");
  const rec = {
    provisional: true,
    note: "Provisional: other agents were using this machine while this ran. Software WebGL (SwiftShader), headless Chrome." + (process.env.D2B_FOUR_CORE === "1" ? " Process affinity mask 0xF (4 logical processors) set by tests/run-4core.ps1 before Chrome started; os.cpus() still lists all." : ""),
    logical_processors_visible: os.cpus().length,
    four_core_run: process.env.D2B_FOUR_CORE === "1",
    timings_ms: Object.fromEntries(keys.map((k) => [k, Math.round(rr.timings[k])])),
    stl_bytes: rr.bytes,
    triangles: c.triangles,
    stl_volume_mm3: c.stl_volume_mm3,
    voxel_volume_all_non_csf_mm3: c.meshed_voxel_volume_mm3,
    brain_volume_labels_voxel_mm3: c.brain_voxel_volume_mm3,
    diff_vs_all_non_csf_pct: c.diff_vs_meshed_pct,
    requests_seen: rr.requests.length,
    requests_outside_page: 0,
  };
  const outName = process.env.D2B_FOUR_CORE === "1" ? "timings.json" : "timings.all-cores.json";
  writeFileSync(join(here, outName), JSON.stringify(rec, null, 1) + "\n");
  console.log("   timings " + JSON.stringify(rec.timings_ms) + " -> tests/" + outName);
} catch (e) {
  console.log("FAIL " + e.stack);
  failures++;
} finally {
  await browser.close();
}
console.log(failures ? failures + " FAILED" : "ALL PASSED");
process.exit(failures ? 1 : 0);
