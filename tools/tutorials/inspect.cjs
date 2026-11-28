// Ssenari yazmaq üçün səhifə «rentgeni».
// İstifadə: node inspect.cjs "/yol@selektor1@selektor2" [...]  (USER=qa.teacher)
"use strict";
const fs = require("fs");
const path = require("path");
const { ROOT, loadDefaults, launch, authState } = require("./lib/browser.cjs");

(async () => {
  const d = loadDefaults();
  const user = process.env.USER_NAME || d.user;
  const browser = await launch();
  const state = await authState(browser, d, user);
  const ctx = await browser.newContext({ viewport: d.viewport, storageState: state, locale: "az-AZ" });
  const page = await ctx.newPage();
  const outDir = path.join(ROOT, "out", "inspect");
  fs.mkdirSync(outDir, { recursive: true });
  let i = 0;
  for (const spec of process.argv.slice(2)) {
    const [route, ...clicks] = spec.split("@");
    await page.goto(d.baseUrl + route, { waitUntil: "networkidle" });
    for (const sel of clicks) {
      try {
        await page.locator(sel).filter({ visible: true }).first().click({ timeout: 5000 });
        await page.waitForTimeout(900);
      } catch (e) { console.log("  ! klik alınmadı:", sel); }
    }
    const info = await page.evaluate(() => {
      const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const txt = (el) => (el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 90);
      const pick = (sel) => [...document.querySelectorAll(sel)].filter(vis).map(txt).filter(Boolean);
      return {
        url: location.href,
        h1: pick("h1"),
        headings: pick("h2,h3,.apx-dlg__title"),
        buttons: [...document.querySelectorAll("button,a.btn,[role=tab]")].filter(vis).map((b) => {
          const attrs = [...b.attributes].filter((a) => a.name.startsWith("data-") || a.name === "id").map((a) => a.name + (a.value ? "=" + a.value : "")).join(" ");
          return txt(b) + "  [" + attrs + "]";
        }).slice(0, 80),
        fields: [...document.querySelectorAll("input,select,textarea")].filter(vis).map((f) => `${f.tagName.toLowerCase()} id=${f.id} name=${f.name} ph=${f.placeholder || ""}`),
      };
    });
    console.log("\n=== " + spec + "\n" + JSON.stringify(info, null, 1));
    await page.screenshot({ path: path.join(outDir, `${++i}.png`) });
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
