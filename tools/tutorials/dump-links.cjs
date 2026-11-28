// Ssenari yazmaq üçün: sidebar linkləri (mətn + href) və hər bölmənin ekran şəkli. USER_NAME=…  node dump-links.cjs [/yol ...]
"use strict";
const fs = require("fs"), path = require("path");
const { ROOT, loadDefaults, launch, authState } = require("./lib/browser.cjs");
(async () => {
  const d = loadDefaults(); const user = process.env.USER_NAME || d.user;
  const browser = await launch(); const state = await authState(browser, d, user);
  const ctx = await browser.newContext({ viewport: d.viewport, storageState: state, locale: "az-AZ" });
  const page = await ctx.newPage(); const out = path.join(ROOT, "out", "dump", user); fs.mkdirSync(out, { recursive: true });
  await page.goto(d.baseUrl + "/accounts/profile/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.querySelectorAll("details.sidebar-group").forEach(d => { d.open = true; }));
  await page.waitForTimeout(1500);
  const links = await page.evaluate(() => [...document.querySelectorAll("aside a[href], .sidebar a[href], nav a[href]")].map(a => ({ g: (a.closest("details.sidebar-group")?.querySelector("summary")?.innerText || "").replace(/\s+\d+\s*$/, "").replace(/\s+/g, " ").trim(), t: a.innerText.replace(/\s+/g, " ").trim(), h: a.getAttribute("href") })).filter(x => x.t && x.h && !x.h.startsWith("#")));
  const seen = new Set(); const uniq = links.filter(l => !seen.has(l.h) && seen.add(l.h));
  console.log(JSON.stringify(uniq, null, 0));
  const routes = process.argv.slice(2);
  let i = 0;
  for (const r of routes) {
    await page.goto(d.baseUrl + r, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(700);
    const head = await page.evaluate(() => ({ h: [...document.querySelectorAll("h1,h2,h3")].map(e => e.innerText.trim()).filter(Boolean).slice(0, 14), b: [...document.querySelectorAll("button,a.btn,[role=tab]")].filter(e => e.offsetWidth).map(e => e.innerText.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 25) }));
    console.log("\n== " + r + " " + JSON.stringify(head));
    await page.screenshot({ path: path.join(out, `${String(++i).padStart(2, "0")}.png`) });
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
