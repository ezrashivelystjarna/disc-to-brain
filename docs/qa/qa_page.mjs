// SPDX-License-Identifier: Apache-2.0
// QA's own page run: feed the container's labels.nii.gz to the page, check canvas, STL download, outside requests.
// usage: node qa_page.mjs <labels.nii.gz> <out.stl>
const { chromium } = await import("file:///C:/dev/GitHub/disc-to-brain/page/node_modules/playwright-core/index.mjs");
import { pathToFileURL } from "node:url";
const [nii, outStl] = process.argv.slice(2);
const INDEX = pathToFileURL("C:/dev/GitHub/disc-to-brain/page/index.html").href;
const DIR = INDEX.replace(/index\.html$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? "PASS " : "FAIL ") + m); if (!ok) fails++; };
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--use-angle=swiftshader"] });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 800 } });
const page = await ctx.newPage();
const reqs = []; page.on("request", (r) => reqs.push(r.url()));
const errs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
await page.goto(INDEX);
const text = await page.locator("#disclaimer").innerText();
check(text === "For education and display only. Not a medical device. Not for diagnosis or treatment.", "disclaimer exact");
await page.setInputFiles("#file", nii);
await page.waitForFunction(() => window.__d2b && (window.__d2b.ready || window.__d2b.error), null, { timeout: 180000, polling: 250 });
const st = await page.evaluate(() => ({ e: window.__d2b.error, t: window.__d2b.timings, tri: window.__d2b.triangles }));
check(!st.e, "file opened " + (st.e || "")); console.log("timings", JSON.stringify(st.t), "triangles", st.tri);
await sleep(3000);
const px = await page.evaluate(() => {
  const c = document.getElementById("view"); const t = document.createElement("canvas"); t.width = c.width; t.height = c.height;
  const g = t.getContext("2d"); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data;
  let n = 0, s = 0, s2 = 0; for (let i = 0; i < d.length; i += 16) { const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++; s += v; s2 += v * v; }
  const m = s / n; return { variance: s2 / n - m * m, w: c.width, h: c.height };
});
console.log("canvas", px.w, px.h, "variance", px.variance.toFixed(1)); check(px.variance > 50, "canvas not blank");
const dl = page.waitForEvent("download", { timeout: 60000 }); await page.click("#export"); const d = await dl;
check(d.suggestedFilename() === "brain.stl", "download brain.stl"); await d.saveAs(outStl);
const out = reqs.filter((u) => !(u.startsWith(DIR) || u.startsWith("blob:") || u.startsWith("data:")));
check(out.length === 0, `no outside requests (${reqs.length} seen)`); check(errs.length === 0, "no page/console errors " + errs.join("|"));
await browser.close(); process.exit(fails ? 1 : 0);
