// Film girişinin slaydı: «Bu kabinetdə nələr edə bilərsiniz». Kabinet çəkilişindən sonra işləyir və
// slaydın kadrlarını həmin `shots.json`-a əlavə edir (`bar: null` — kadr bütöv ekrandır, çərçivəsiz).
// Ssenaridə: "slide": {"title","lead","role","cards":[{"mark","icon","title","text"}]} olan fəsil.
// İstifadə: node films/slides.cjs <ssenari.json> <çəkiliş qovluğu>
"use strict";

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { launch } = require("../lib/browser.cjs");

const [scriptFile, dir] = process.argv.slice(2);
const film = JSON.parse(fs.readFileSync(scriptFile, "utf8"));
const shotsFile = path.join(dir, "shots.json");
const shots = JSON.parse(fs.readFileSync(shotsFile, "utf8"));
const STATIC = pathToFileURL(path.resolve(__dirname, "../../../static")).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const STEPS = 12;
const SWEEP = 150; // 20 kadr/san — 7,5 saniyə

(async () => {
  const browser = await launch();
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  let n = 0;
  const shoot = async () => {
    const name = `slide-${String(++n).padStart(3, "0")}.jpg`;
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 95 });
    return name;
  };
  for (const chapter of film.chapters.filter((c) => c.slide)) {
    const { title, lead, role, cards } = chapter.slide;
    const temp = path.join(dir, "slide.html"); // file:// — ikonlar və loqo lokal `static`-dən açılır
    fs.writeFileSync(temp, fs.readFileSync(path.join(__dirname, "slide.html"), "utf8").replaceAll("__STATIC__", STATIC)
      .replace("__ROLE__", esc(role)).replace("__TITLE__", esc(title)).replace("__LEAD__", esc(lead))
      .replace("__CARDS__", cards.map((c) => `<div class="card"><i class="fas ${esc(c.icon)}"></i><div><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div></div>`).join("")));
    await page.goto(pathToFileURL(temp).href);
    await page.evaluate(() => document.fonts.ready.then(() => 1));
    const start = await shoot();
    if (chapter === film.chapters[0] && !shots.cabinet) shots.cabinet = shots.opening.at(-1);
    if (chapter === film.chapters[0]) shots.opening = [{ k: "still", img: start, bar: null, fade: 0 }];
    const marks = chapter.beats.map((b) => new Set([...b.say.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
    chapter.beats.forEach((_, i) => { shots.beats[`${chapter.id}/${i}`] = {}; });
    // Salamlaşma vaxtı slayd donub qalmasın: {o} nişanından kartların üstü ilə yüngül dalğa keçir.
    if (marks[0].has("o")) {
      const imgs = [];
      const reach = cards.length + 2;
      for (let s = 1; s <= SWEEP; s++) {
        await page.evaluate((at) => document.querySelectorAll(".card").forEach((el, j) => {
          const near = Math.max(0, 1 - Math.abs(at - j) / 2);
          el.style.setProperty("--on", (0.45 * near * near * (3 - 2 * near)).toFixed(3));
        }), -2 + ((reach + 2) * s) / SWEEP);
        imgs.push(await shoot());
      }
      shots.beats[`${chapter.id}/0`].o = [{ k: "seq", imgs, fps: 20, bar: null }];
    }
    for (const [index, card] of cards.entries()) {
      const imgs = [];
      for (let s = 1; s <= STEPS; s++) {
        await page.evaluate(([k, t]) => document.querySelectorAll(".card").forEach((el, j) => {
          const e = t * t * (3 - 2 * t);
          if (j === k) { el.style.setProperty("--on", e); el.style.setProperty("--now", e); }
          if (j === k - 1) el.style.setProperty("--now", 1 - e);
        }), [index, s / STEPS]);
        imgs.push(await shoot());
      }
      const beat = marks.findIndex((m) => m.has(card.mark));
      if (beat < 0) throw new Error(`slaydın nişanı mətndə yoxdur: ${card.mark}`);
      shots.beats[`${chapter.id}/${beat}`][card.mark] = [{ k: "seq", imgs, fps: 30, bar: null }];
    }
    fs.rmSync(temp);
  }
  fs.writeFileSync(shotsFile, JSON.stringify(shots));
  await browser.close();
  console.log("slayd kadrı:", n);
})().catch((e) => { console.error("XƏTA:", e.message); process.exit(1); });
