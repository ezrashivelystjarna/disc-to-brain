// Headless Chrome check of the private admin page against a running scripts/admin_server.py (on a throwaway copy).
// Usage: node tests/e2e_admin.mjs http://127.0.0.1:PORT [screenshot.png]   Exit code 0 = all passed.
// SPDX-License-Identifier: Apache-2.0
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "..", "page", "package.json"));
const { chromium } = require("playwright-core");
const BASE = process.argv[2];
const ORIGIN = new URL(BASE).origin;
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "PASS " : "FAIL ") + msg); if (!ok) failures++; };
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const off = [], seen = [];
ctx.on("request", (r) => { const u = r.url(); seen.push(u); if (!u.startsWith(ORIGIN) && !u.startsWith("data:") && !u.startsWith("blob:") && !u.startsWith("about:")) off.push(u); });
const page = await ctx.newPage();
const accent = () => page.evaluate(() => getComputedStyle(document.getElementById("preview").contentDocument.documentElement).getPropertyValue("--fr-accent").trim());
const inline = () => page.evaluate(() => document.getElementById("preview").contentDocument.documentElement.style.length);

await page.goto(BASE + "/walkthrough-admin/");
await page.waitForFunction(() => document.getElementById("preview").contentDocument?.readyState === "complete");
check(await page.isHidden("#drawer"), "drawer is closed at first");
check(!seen.some((u) => u.endsWith("/steps.js")), "panel scripts are not loaded until the drawer opens");
const before = await accent();

await page.click("#fournee-btn");
check(await page.isVisible("#drawer"), "button opens the drawer");
check((await page.getAttribute("#fournee-btn", "title")) === "Fournee settings", "button is titled Fournee settings");
const dw = Math.round((await page.locator("#drawer").boundingBox()).width); check(dw === 840, "drawer opens 840px wide (" + dw + ")");
await page.waitForSelector(".mise-shell__tab");
const tabs = await page.locator(".mise-shell__label").allTextContents();
check(JSON.stringify(tabs) === JSON.stringify(["Frosting", "Fontdant", "Spec", "Expo"]), "the four steps are present: " + tabs.join(", "));
check(seen.some((u) => u.endsWith("/steps.js")), "panel scripts load once the drawer opens");

// Fournee 1.8, point at it: hovering the page in the preview labels its colour role; right-click opens that role's popover here
await page.waitForFunction(() => !!document.getElementById("preview").contentWindow.KitchenPoint, null, { timeout: 15000 });
const h1 = await page.frameLocator("#preview").locator("h1").boundingBox();
await page.mouse.move(h1.x + 10, h1.y + h1.height / 2); await page.waitForTimeout(150);
await page.mouse.move(h1.x + 14, h1.y + h1.height / 2); await page.waitForTimeout(300);
const plabel = await page.evaluate(() => { const l = document.getElementById("preview").contentDocument.querySelector(".mise-pointlabel"); return l && l.getClientRects().length ? l.textContent : ""; });
check(plabel !== "", "hovering the page labels its colour role (" + plabel + ")");
check(await page.evaluate(() => getComputedStyle(document.getElementById("preview").contentDocument.querySelector(".mise-pointlabel")).position) === "fixed", "the label is styled (shell.css reached the preview)");
await page.mouse.click(h1.x + 14, h1.y + h1.height / 2, { button: "right" }); await page.waitForTimeout(300);
const menuItems = page.frameLocator("#preview").locator(".mise-pointmenu [data-pointrole]");
if (await menuItems.count()) { await menuItems.first().click(); await page.waitForTimeout(300); }
const pk = await page.evaluate(() => { const e = [...document.querySelectorAll("[data-fr-picker]")].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top }; });
check(!!pk, "right-click on the page opens the colour popover");
check(!!pk && Math.abs(pk.y - (h1.y + h1.height / 2)) < 500, "the popover opens near the pointer (" + JSON.stringify(pk) + ")");
await page.keyboard.press("Escape");
await page.waitForFunction(() => ![...document.querySelectorAll("[data-fr-picker]")].some((x) => x.getClientRects().length), null, { timeout: 5000 }).catch(() => {});
if (await page.isHidden("#drawer")) { await page.click("#fournee-btn"); await page.waitForSelector(".fr-pal__lucky"); }

// closing without Publish restores the look
await page.click(".fr-pal__lucky");
await page.waitForFunction(() => document.getElementById("preview").contentDocument.documentElement.style.length > 0);
const drafted = await accent();
check(drafted !== before || (await inline()) > 0, "a draft shows live on the page behind the drawer");
await page.click("#close-btn");
check(await page.isHidden("#drawer"), "Close hides the drawer");
await page.waitForFunction(() => document.getElementById("preview").contentDocument?.readyState === "complete" && document.getElementById("preview").contentDocument.documentElement.style.length === 0);
check((await accent()) === before && (await inline()) === 0, "closing without Publish puts the published look back");

// Publish persists across reload
await page.click("#fournee-btn");
await page.waitForSelector(".fr-pal__lucky");
await page.click(".fr-pal__lucky");
const chosen = await page.evaluate(() => document.getElementById("preview").contentDocument.documentElement.style.getPropertyValue("--fr-accent").trim());
await page.click('[data-tab="expo"]');
await page.click("[data-pub]");
await page.waitForFunction(() => document.body.hasAttribute("data-published"), null, { timeout: 15000 });
check((await page.textContent("#status")).includes("Published to walkthrough/look.css"), "Publish reports it wrote look.css");
await page.screenshot({ path: process.argv[3] || join(here, "..", "tmp", "admin-drawer.png") });
const css = await (await page.request.get(BASE + "/walkthrough/look.css")).text();
check(css.includes("--fr-accent:") && css.includes("fd-"), "walkthrough/look.css now holds the colour and type look");
await page.reload();
await page.waitForFunction(() => document.getElementById("preview").contentDocument?.readyState === "complete");
const after = await accent();
check(chosen !== "" && after.toLowerCase() === chosen.toLowerCase(), `published look survives a reload (${after})`);

// the public page: readable with scripts off, no button, no script
const nojs = await browser.newContext({ javaScriptEnabled: false });
const p2 = await nojs.newPage();
await p2.goto(BASE + "/walkthrough/index.html");
check((await p2.locator("h1").innerText()).includes("Disc to Brain"), "public page is readable with scripts off");
check((await p2.locator("script, button").count()) === 0, "public page has no script and no button");
const fs = await p2.evaluate(() => Math.min(...[...document.querySelectorAll("p,li,a,figcaption,h1,h2,h3")].map((e) => parseFloat(getComputedStyle(e).fontSize))));
check(fs >= 12, `smallest type on the public page is ${fs}px (>= 12)`);

check(off.length === 0, "no off-origin requests" + (off.length ? ": " + off.join(", ") : ""));
await browser.close();
process.exit(failures ? 1 : 0);
