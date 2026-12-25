// Kabinet filmi üçün çəkiliş: ssenarini real interfeysdə icra edir, hər vəziyyətin 1920 px-lik
// kadrını və kursor/klik/sürüşdürmə hadisələrini `shots.json`-a yazır. Səsi və zamanı `render.py` qurur.
// İstifadə: FILM_BASE=http://kabinet.localhost:8047 TUTORIAL_PASSWORD=… node films/capture.cjs <ssenari.json> <qovluq>
"use strict";

const fs = require("fs");
const path = require("path");
const { launch } = require("../lib/browser.cjs");

const [scriptFile, outDir] = process.argv.slice(2);
const BASE = process.env.FILM_BASE;
if (!scriptFile || !outDir || !BASE || !/(^|\.)localhost$|^127\.0\.0\.1$/.test(new URL(BASE).hostname)) {
  throw new Error("FILM_BASE (yalnız lokal), ssenari və çıxış qovluğu lazımdır");
}
const film = JSON.parse(fs.readFileSync(scriptFile, "utf8"));
// 1344×756 CSS px × (10/7) = 1920×1080. Yuxarıdakı 70 px brauzer çərçivəsidir (tablar + ünvan).
const FRAME = { width: 1344, height: 756, bar: 70, scale: 10 / 7 };
const VIEW = { width: FRAME.width, height: FRAME.height - FRAME.bar };
const HOST = "ems.wcu.edu.az";
const FPS = 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = (process.env.FILM_ONLY || "").split(",").filter(Boolean);
const problems = [];
const WAIT = process.env.FILM_DRY ? 5000 : 9000;
const DRY = !!process.env.FILM_DRY; // kadrsız sürətli yoxlama: bütün qüsurları bir dəfəyə göstərir
let failed = 0;

fs.mkdirSync(outDir, { recursive: true });

class Camera {
  constructor(browser, context) {
    this.browser = browser;
    this.context = context;
    this.tabs = [];
    this.pending = new Set();
    this.watch(context);
    this.n = 0;
    this.bars = new Map();
    this.mouse = { x: 700, y: 380 };
  }
  watch(context) {
    context.on("request", (q) => { if (/document|xhr|fetch|script|stylesheet|image/.test(q.resourceType())) this.pending.add(q); });
    for (const done of ["requestfinished", "requestfailed"]) context.on(done, (q) => this.pending.delete(q));
  }
  get page() { return this.tabs[this.tabs.length - 1]; }

  file(prefix) { return `${prefix}-${String(++this.n).padStart(4, "0")}.jpg`; }

  async shoot(prefix = "s") {
    const name = this.file(prefix);
    if (DRY) return name;
    await this.page.screenshot({ path: path.join(outDir, name), type: "jpeg", quality: 95, scale: "device", timeout: 20000 });
    return name;
  }

  // Brauzer çərçivəsi də HTML-dir: açıq tabların real başlıqları və real ünvan yolu.
  async bar() {
    const tabs = [];
    for (const p of this.tabs) tabs.push((await p.title().catch(() => p.waitForLoadState("load").then(() => p.title()))).replace(/\s+/g, " ").trim());
    const url = new URL(this.page.url());
    const section = url.searchParams.get("section");
    const address = HOST + url.pathname + (section ? `?section=${section}` : "");
    const key = JSON.stringify([tabs, address]);
    if (!this.bars.has(key)) {
      if (!this.barPage) {
        const ctx = await this.browser.newContext({ viewport: { width: FRAME.width, height: FRAME.bar }, deviceScaleFactor: FRAME.scale });
        this.barPage = await ctx.newPage();
      }
      const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      await this.barPage.setContent(fs.readFileSync(path.join(__dirname, "browser_bar.html"), "utf8")
        .replace("__TABS__", tabs.map((t, i) => `<span class="tab${i === tabs.length - 1 ? " on" : ""}"><i></i><b>${esc(t)}</b><u>×</u></span>`).join(""))
        .replace("__URL__", `${HOST}<em>${esc(address.slice(HOST.length))}</em>`));
      const name = this.file("bar");
      await this.barPage.screenshot({ path: path.join(outDir, name), type: "jpeg", quality: 96 });
      this.bars.set(key, name);
    }
    return this.bars.get(key);
  }

  locate(selector) {
    // «@» — açıq bölmənin içində axtar.
    const m = (selector = String(selector).replace(/^@/, "[data-profile-section-panel].is-active ")).match(/^(.*?)\s*>>\s*nth=(-?\d+)$/s);
    const loc = this.page.locator(m ? m[1] : selector).filter({ visible: true });
    return !m ? loc.first() : Number(m[2]) < 0 ? loc.last() : loc.nth(Number(m[2]));
  }

  // Səhifə sakitləşənə qədər: skelet, yüklənmə zolağı və şəbəkə bitib.
  async settle() {
    const page = this.page;
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    // `networkidle` bölmə AJAX-la açılanda dərhal qayıdır, ona görə gedən sorğuları özümüz sayırıq: 400 ms sakitlik.
    for (let quiet = Date.now(), end = quiet + 9000; Date.now() < end && Date.now() - quiet < 400; await sleep(40)) if (this.pending.size) quiet = Date.now();
    await page.waitForFunction(() => ![...document.querySelectorAll("[class*=skeleton],.route-loading.is-active,[aria-busy=true]")]
      .some((el) => el.checkVisibility && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().height > 4), null, { timeout: 9000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => 1)).catch(() => {});
    await sleep(350);
  }

  async cursorKind(x, y) {
    return this.page.evaluate(([px, py]) => {
      const el = document.elementFromPoint(px, py);
      const c = el ? getComputedStyle(el).cursor : "default";
      return c === "pointer" ? "hand" : c === "text" ? "text" : "arrow";
    }, [x, y]).catch(() => "arrow");
  }

  // Hər kadrın real kabinetlə eyni olduğunu yoxlayır; qüsur siyahıya düşür.
  async inspect(where) {
    const report = await this.page.evaluate(() => {
      const out = [];
      const seen = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 2;
      const inView = (el) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight; };
      const side = document.querySelector("#profileSidebar");
      if (side && location.pathname.startsWith("/accounts/profile") && !document.querySelector(".profile-page--full")) {
        if (!seen(side)) out.push("yan menyu görünmür");
        const items = [...side.querySelectorAll("a.sidebar-menu-link,summary")].filter((a) => seen(a) && inView(a));
        const low = Math.max(0, ...items.map((a) => a.getBoundingClientRect().bottom));
        if (low < innerHeight * 0.45) out.push(`yan menyu kadrdan çıxıb (son bənd ${Math.round(low)} px)`);
        const blank = [...side.querySelectorAll("svg.ems-nav-icon")].filter((s) => seen(s) && inView(s) && !s.getBBox().width);
        if (blank.length) out.push(`ikonsuz menyu bəndi: ${blank.length}`);
      }
      const native = [...document.querySelectorAll("select")].filter((el) => {
        const b = el.getBoundingClientRect();
        return seen(el) && inView(el) && b.width > 30 && b.height > 12 && getComputedStyle(el).opacity !== "0" && getComputedStyle(el).clipPath === "none";
      });
      for (const el of native) out.push(`brauzerin öz sahəsi: ${el.tagName} ${el.name || el.id} .${el.className}`);
      for (const img of document.images) if (seen(img) && inView(img) && img.complete && !img.naturalWidth) out.push("açılmayan şəkil " + img.src);
      return out;
    }).catch((e) => [String(e.message).split("\n")[0]]);
    for (const text of report) { problems.push(`${where}: ${text}`); console.log("  ⚠︎", where, text); }
  }
}

class Director {
  constructor(camera) { this.cam = camera; this.events = []; }
  emit(event) { this.events.push(event); }

  async still(where, fade = 10) {
    this.emit({ k: "still", img: await this.cam.shoot(), bar: await this.cam.bar(), fade });
    await this.cam.inspect(where);
  }

  // Elementi görünən sahəyə insan kimi, yumşaq sürüşdürüb gətirir.
  async reveal(loc, align = "center") {
    // Açıq pəncərədə (modalda) arxadakı səhifə yox, pəncərənin öz içi sürüşür.
    if (await loc.evaluate((el) => { for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return true; return false; })) {
      return this.innerScroll({ loc, lazy: true });
    }
    const delta = await loc.evaluate((el, mode) => {
      const b = el.getBoundingClientRect();
      const top = 96, bottom = innerHeight - 40;
      // Yan menyu: yalnız lazım olan qədər sürüşür ki, məzmun gözdən itməsin.
      if (mode === "edge") return b.top < top ? b.top - top - 60 : b.bottom > innerHeight - 70 ? b.bottom - innerHeight + 110 : 0;
      if (mode !== "top" && b.top >= top && b.bottom <= bottom) return 0;
      if (mode === "top") return b.top - top - 8;
      if (b.height > bottom - top) return b.top - top;
      return b.top + b.height / 2 - (top + bottom) / 2;
    }, align);
    await this.scrollBy(delta);
    if (align !== "edge") return;
    // Səhifə qısadırsa, pəncərə kifayət qədər sürüşmür: onda yan menyunun öz içi sürüşür.
    const rest = await loc.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const need = b.bottom > innerHeight - 40 ? b.bottom - innerHeight + 110 : b.top < 96 ? b.top - 156 : 0;
      if (!need) return 0;
      let box = el.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (!box || box === document.documentElement || box === document.body) return 0;
      box.dataset.filmScroll = "1";
      return need;
    });
    if (!rest) return;
    const page = this.cam.page;
    const from = await page.evaluate(() => document.querySelector("[data-film-scroll]").scrollTop);
    const frames = DRY ? 1 : Math.round(0.7 * FPS);
    const imgs = [];
    for (let i = 1; i <= frames; i++) {
      const t = i / frames;
      const e = t * t * t * (t * (6 * t - 15) + 10);
      await page.evaluate((y) => { document.querySelector("[data-film-scroll]").scrollTop = y; }, from + rest * e);
      imgs.push(await this.cam.shoot("m"));
    }
    await page.evaluate(() => delete document.querySelector("[data-film-scroll]").dataset.filmScroll);
    this.emit({ k: "seq", imgs, fps: FPS, bar: await this.cam.bar() });
  }

  async scrollBy(delta, seconds) {
    const page = this.cam.page;
    const range = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
    const goal = Math.max(0, Math.min(range[1], range[0] + delta));
    const dist = goal - range[0];
    if (Math.abs(dist) < 6) return;
    const frames = DRY ? 1 : Math.round((seconds || Math.min(1.6, 0.7 + Math.abs(dist) / 1000)) * FPS);
    const imgs = [];
    for (let i = 1; i <= frames; i++) {
      const t = i / frames;
      const e = t * t * t * (t * (6 * t - 15) + 10);
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), range[0] + dist * e);
      imgs.push(await this.cam.shoot("m"));
    }
    this.emit({ k: "seq", imgs, fps: FPS, bar: await this.cam.bar() });
    await sleep(150);
    await this.still("sürüşdürmə", 0);
  }

  // Kursoru elementin üstünə aparır (hover görünüşü də real səhifədəndir).
  // Bənd açıq qrupun içindəki BAĞLI kateqoriyadadırsa (2026-12-25), əvvəlcə həmin kateqoriya açılır.
  async openSubgroupOf(selector) {
    if (typeof selector !== "string" || !selector.includes("sidebar-menu-link")) return;
    const at = await this.cam.page.evaluate((q) => {
      let link = null;
      try { link = document.querySelector(q); } catch { return -1; } // Playwright-a məxsus seçici
      const box = link && link.closest("details.sidebar-subgroup:not([open])");
      return box ? [...document.querySelectorAll("#profileSidebar details.sidebar-subgroup")].indexOf(box) : -1;
    }, selector);
    if (at < 0) return;
    const summary = this.cam.page.locator("#profileSidebar details.sidebar-subgroup").nth(at).locator(":scope > summary");
    if (!(await summary.isVisible())) return; // əsas qrup bağlıdır
    const p = await this.aim(summary, { fx: 0.4, name: "kateqoriya", align: "edge" });
    await this.press(p.x, p.y, "kateqoriya açıldı");
  }
  async aim(selector, opts = {}) {
    await this.openSubgroupOf(selector);
    const loc = typeof selector === "string" ? this.cam.locate(selector) : selector;
    await loc.waitFor({ state: "visible", timeout: opts.timeout || WAIT });
    await this.reveal(loc, opts.align);
    // Enli cədvəlin sağdakı sütunu: cədvəl öz içində yana sürüşür.
    const aside = await loc.evaluate((el) => {
      let box = el.parentElement;
      while (box && !(box.scrollWidth > box.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(box).overflowX))) box = box.parentElement;
      // Sətir cədvəlin özündən enlidirsə, sürüşdürmək lazım deyil: adlar sütunu yerində qalsın.
      if (!box || el.getBoundingClientRect().width > box.clientWidth * 0.8 || el.getBoundingClientRect().right <= box.getBoundingClientRect().right - 4) return false;
      box.scrollTo({ left: box.scrollWidth, behavior: "instant" });
      return true;
    });
    if (aside) { await sleep(150); await this.still("cədvəl yana sürüşdü", 8); }
    // Elementin yalnız görünən hissəsinin üstünə gəlir.
    const b = await loc.evaluate((el) => {
      let { left, top, right, bottom } = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) {
        const c = p.getBoundingClientRect();
        if (c.width > 60) { left = Math.max(left, c.left); right = Math.min(right, c.right); }
      }
      return { x: left, y: top, width: Math.max(4, right - left), height: bottom - top };
    });
    const x = b.x + Math.min(b.width * (opts.fx == null ? 0.5 : opts.fx), opts.dx || 1e9);
    const y = b.y + Math.min(b.height * (opts.fy == null ? 0.5 : opts.fy), opts.dy || 1e9);
    await this.cam.page.mouse.move(x, y);
    await sleep(120);
    this.emit({ k: "move", x, y, cursor: await this.cam.cursorKind(x, y) });
    this.cam.mouse = { x, y };
    if (x < 0 || x > VIEW.width || y < 0 || y > VIEW.height) problems.push(`kursor kadrdan kənardadır: ${opts.name || selector}`);
    await this.still(`hover ${opts.name || selector}`, 4);
    if (opts.ring) this.emit({ k: "ring", x: b.x, y: b.y, w: b.width, h: b.height, s: opts.ring === true ? 1.6 : opts.ring });
    return { loc, x, y, b };
  }

  // Səhifə dəyişəndə sayt birdən başa qayıdır. Əvvəl məzmun yerində dəyişir (menyu tərpənmir), sonra başa yumşaq sürüşür.
  async land(from, where) {
    // Klikdən sonra ardıcıl yönləndirmə gedirsə, kontekst dəyişir: yeni səhifə oturandan sonra təkrar oxunur.
    const now = await this.cam.page.evaluate(() => scrollY).catch(async () => { await sleep(600); await this.cam.settle(); return this.cam.page.evaluate(() => scrollY); });
    if (Math.abs(now - from) < 6) return this.still(where);
    await this.cam.page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), from);
    await sleep(120);
    await this.still(where);
    await this.scrollBy(now - (await this.cam.page.evaluate(() => scrollY)), 0.65);
  }
  async press(x, y, where) {
    const from = await this.cam.page.evaluate(() => scrollY);
    this.emit({ k: "click" });
    await this.cam.page.mouse.down();
    await sleep(40);
    await this.cam.page.mouse.up();
    await this.cam.settle();
    await this.land(from, where);
  }

  // ── Ssenari əməlləri ─────────────────────────────────────────────────────
  summary(title) {
    return this.cam.page.locator("#profileSidebar details.sidebar-group > summary").filter({ hasText: new RegExp(`^\\s*${title}\\s*\\d*\\s*$`) }).first();
  }
  // Menyu qrupunu açmadan göstərir.
  async menu(title) { await this.aim(this.summary(title), { fx: 0.4, name: title, align: "edge" }); }
  // Danışıqla yanaşı yavaş oxu sürüşdürməsi (px).
  async read(px) { await this.scrollBy(px, Math.max(1.4, Math.abs(px) / 75)); }
  async group(title) {
    const summary = this.summary(title);
    if (await summary.evaluate((s) => s.parentElement.open)) return;
    // Əvvəlki qrup bağlanır ki, menyu yığcam qalsın: kadrdadırsa — kliklə, deyilsə — səssiz.
    const others = this.cam.page.locator("#profileSidebar details.sidebar-group[open] > summary");
    for (let i = (await others.count()) - 1; i >= 0; i--) {
      const s = others.nth(i);
      const b = await s.boundingBox();
      if (b && b.y > 100 && b.y + b.height < VIEW.height) {
        const q = await this.aim(s, { fx: 0.4, name: "əvvəlki qrup" });
        await this.press(q.x, q.y, "qrup bağlandı");
      } else {
        await s.evaluate((el) => el.click()); // sayt seçimi yadda saxlayır — səhifə yenilənəndə də bağlı qalsın
      }
    }
    const p = await this.aim(summary, { fx: 0.4, name: title, align: "edge" });
    await this.press(p.x, p.y, `qrup ${title}`);
    // Bağlanan pəncərənin pərdəsi ilk basışı uda bilər: qrup açılmayıbsa, bir də basılır.
    if (!(await summary.evaluate((el) => el.parentElement.open))) {
      await sleep(400);
      await this.press(p.x, p.y, `qrup ${title}, ikinci basış`);
    }
  }
  // Bölmə yan menyunun bağlı qrupundadırsa, əvvəlcə həmin qrup açılır.
  async openGroupOf(sel) {
    const title = await this.cam.page.evaluate((q) => {
      const box = document.querySelector(q)?.closest("details.sidebar-group:not([open])");
      return box ? box.querySelector("summary").textContent.trim().replace(/\s+\d+$/, "") : null;
    }, sel);
    if (title) await this.group(title);
  }
  async nav({ group, section, href, ss }) {
    if (group) await this.group(group);
    const side = "#profileSidebar a.sidebar-menu-link";
    const sel = href ? `${side}[href^="${href}"]` : ss ? `${side}[href*="ss_group=${ss}"]` : `${side}[data-section="${section}"]`;
    if (!group) await this.openGroupOf(sel);
    const page = this.cam.page;
    const aim = () => this.aim(sel, { fx: 0.45, name: section || href, align: "edge" });
    let p = await aim();
    // Yüklü maşında menyu qrupu hələ açılırsa, nöqtənin altında başqa bənd olur: yenidən nişan al.
    for (let i = 0; i < 3; i++) {
      if (await page.evaluate(([q, x, y]) => !!document.elementFromPoint(x, y)?.closest(q), [sel, p.x, p.y])) break;
      await sleep(700);
      p = await aim();
    }
    const target = await p.loc.getAttribute("target");
    let from = await page.evaluate(() => scrollY);
    this.emit({ k: "click" });
    if (target === "_blank") {
      await this.popup(() => page.mouse.click(p.x, p.y));
      from = 0;
    } else {
      await page.mouse.click(p.x, p.y);
      if (section) {
        await page.waitForFunction((key) => {
          const el = document.querySelector(`[data-profile-section-panel="${key}"].is-active`);
          return el && !el.classList.contains("profile-section-placeholder");
        }, section, { timeout: 15000 });
      }
    }
    await this.cam.settle();
    await this.land(from, `bölmə ${section || href}`);
  }
  // Kabinetdən kənar səhifədən bölməyə keçid: menyu varsa, kliklə; yoxdursa, ünvanla.
  async goto(section) {
    if (await this.cam.page.locator(`#profileSidebar a.sidebar-menu-link[data-section="${section}"]`).count()) return this.nav({ section });
    await this.cam.page.goto(`${BASE}/accounts/profile/?section=${section}`, { waitUntil: "domcontentloaded" });
    await this.cam.settle();
    await this.still(`bölmə ${section}`);
  }
  // Səhifənin başına qayıdır; kursor da menyudan məzmuna keçir ki, menyu yazılarını örtməsin.
  async top() {
    await this.scrollBy(-1e6);
    if (await this.cam.page.evaluate(() => scrollY > 0 && (window.scrollTo({ top: 0, behavior: "instant" }), true))) await this.still("yuxarı", 0);
    if (this.cam.mouse.x < 280) await this.glide({ x: 760, y: 236 });
  }
  // Heç nəyi göstərmədən kursoru yerdəyişmə.
  async glide({ x, y }) {
    await this.cam.page.mouse.move(x, y);
    await sleep(120);
    this.emit({ k: "move", x, y, cursor: await this.cam.cursorKind(x, y) });
    this.cam.mouse = { x, y };
    await this.still("kursor", 4);
  }
  async scroll(v) {
    if (typeof v === "number") return this.scrollBy(v);
    const loc = this.cam.locate(v.to || v);
    await loc.waitFor({ state: "visible", timeout: WAIT });
    await this.reveal(loc, v.align || "top");
  }
  async point(v) { const o = typeof v === "string" ? { sel: v } : v; if (/^#profileSidebar a\S*$/.test(o.sel)) await this.openGroupOf(o.sel); await this.aim(o.sel, o); }
  async click(v) { const o = typeof v === "string" ? { sel: v } : v; const p = await this.aim(o.sel, o);
    // Yeni tabda açılan keçid: sonrakı əməllər həmin tabda davam edir.
    if (o.tab || await p.loc.evaluate((el) => { const a = el.closest("a"); return !!a && a.target === "_blank"; })) {
      this.emit({ k: "click" });
      await this.popup(() => this.cam.page.mouse.click(p.x, p.y));
      return this.still(`yeni tab ${o.sel}`);
    }
    await this.press(p.x, p.y, `klik ${o.sel}`);
  }
  async popup(open) {
    const [tab] = await Promise.all([this.cam.context.waitForEvent("page", { timeout: 15000 }), open()]);
    // PDF kimi yüklənən sənəd tabı dərhal bağlanır: fayl endirilir, çəkiliş köhnə tabda davam edir.
    // Yavaş cavabda tab bir müddət «about:blank» qalır: əvvəlcə real ünvan gözlənilir.
    await tab.waitForURL((u) => u.href !== "about:blank", { timeout: 6000, waitUntil: "commit" }).catch(() => {});
    await tab.waitForLoadState("load", { timeout: 4000 }).catch(() => {});
    if (tab.isClosed() || /\.pdf($|\?)/i.test(tab.url()) || tab.url() === "about:blank") {
      if (!tab.isClosed()) await tab.close().catch(() => {});
      await this.cam.settle();
      return;
    }
    this.cam.tabs.push(tab);
    tab.setDefaultTimeout(10000);
    await tab.setViewportSize(VIEW).catch(() => {});
    await this.cam.settle();
  }
  // `$PAROL` — yazı yerində mühitdən gəlir (ssenariyə və jurnala düşmür); `step` — bir kadrda neçə hərf.
  async type({ sel, text, step = 1, after, ...o }) {
    const shown = text;
    text = text.replace("$PAROL", process.env.TUTORIAL_PASSWORD || "").replace("$NUSXE", this.copied || "");
    const p = await this.aim(sel, { fx: 0.3, ...o });
    this.emit({ k: "click" });
    await this.cam.page.mouse.click(p.x, p.y);
    // `after`: hazır mətnin içində, göstərilən sözdən sonra yazılır.
    if (after) await p.loc.evaluate((e, t) => { const i = e.value.indexOf(t) + t.length; e.setSelectionRange(i, i); }, after);
    const imgs = [];
    for (let i = 0; i < text.length; i += step) {
      await this.cam.page.keyboard.type(text.slice(i, i + step));
      imgs.push(await this.cam.shoot("t"));
    }
    this.emit({ k: "seq", imgs, fps: 11, bar: await this.cam.bar() });
    await sleep(700);
    await this.cam.settle();
    // Axtarış siyahısı cavab gələndən sonra yenilənir: səhifə 500 ms dəyişməyəndə davam edilir.
    await this.cam.page.evaluate(() => new Promise((done) => {
      let timer = setTimeout(end, 500);
      const watch = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(end, 500); });
      const limit = setTimeout(end, 4000);
      function end() { watch.disconnect(); clearTimeout(limit); clearTimeout(timer); done(); }
      watch.observe(document.body, { childList: true, subtree: true });
    })).catch(() => this.cam.settle()); // axtarış səhifəni yenidən açırsa, təzə səhifə gözlənilir
    await this.still(`yazı ${shown}`, 4);
  }
  // Layihənin açılan siyahısı: düymə açılır, variant seçilir.
  async pick({ sel, option, ...o }) {
    await this.click({ sel, ...o });
    const menu = this.cam.page.locator(".dropdown-menu.show, [role=listbox]").filter({ visible: true }).last();
    // Səhifə hələ sürüşürsə, siyahı açılan kimi bağlanır: ikinci basış kadrsızdır.
    if (!(await menu.count())) {
      await this.cam.page.mouse.down();
      await this.cam.page.mouse.up();
      await this.cam.settle();
      await this.still("siyahı açıldı");
    }
    const item = menu.locator("button, a, li, [role=option], .dropdown-item").filter({ hasText: option }).filter({ visible: true }).first();
    const p = await this.aim(item, { name: `variant ${option}`, fx: 0.35 });
    await this.press(p.x, p.y, `seçim ${option}`);
  }
  // Fayl seçimi: kompüterin öz pəncərəsi kadrda görünmür, seçilmiş faylın adı görünür.
  async upload({ sel, file, input, ...o }) {
    const p = await this.aim(sel, o);
    this.emit({ k: "click" });
    const target = input ? this.cam.page.locator(input).first() : p.loc;
    await target.setInputFiles(path.resolve(path.dirname(scriptFile), file));
    await this.cam.settle();
    await this.still(`fayl ${file}`);
  }
  // Əməl həqiqətən alınıb: nəticə mətni ekrandadır. Yoxdursa, çəkiliş dayanır.
  async expect(v) {
    const { sel = "body", text, gone } = typeof v === "string" ? { text: v } : v;
    const loc = this.cam.page.locator(String(sel).replace(/^@/, "[data-profile-section-panel].is-active "));
    const hit = text ? loc.getByText(text).filter({ visible: true }).first() : loc.filter({ visible: true }).first();
    await hit.waitFor({ state: gone ? "hidden" : "visible", timeout: 12000 });
    await this.cam.settle();
    await this.still(`nəticə ${text || sel}`);
  }

  async clear(sel) {
    const p = await this.aim(sel, { fx: 0.3 });
    this.emit({ k: "click" });
    await p.loc.fill("");
    await this.cam.settle();
    await this.still("sahə təmizləndi");
  }
  // Pəncərənin (modalın) öz içində sürüşdürmə; `axis: "x"` — enli cədvəl yana sürüşür (jurnalın köhnə dərsləri).
  async innerScroll({ sel, loc = this.cam.locate(sel), lazy = false, axis = "y" }) {
    const imgs = [];
    const dist = await loc.evaluate((el, [lazy, axis]) => {
      const X = axis === "x";
      let box = el.parentElement;
      while (box && !(X ? box.scrollWidth > box.clientWidth + 8 && /auto|scroll/.test(getComputedStyle(box).overflowX)
        : box.scrollHeight > box.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (!box) return 0;
      window.__filmBox = box;
      window.__filmAxis = X ? "left" : "top";
      window.__filmFrom = X ? box.scrollLeft : box.scrollTop;
      const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (X) return Math.max(-box.scrollLeft, Math.min(box.scrollWidth - box.clientWidth - box.scrollLeft, a.left + a.width / 2 - (b.left + b.width / 2)));
      if (lazy && a.top >= b.top + 4 && a.bottom <= b.bottom - 4) return 0;
      return Math.max(-box.scrollTop, Math.min(box.scrollHeight - box.clientHeight - box.scrollTop, a.top + a.height / 2 - (b.top + b.height / 2)));
    }, [lazy, axis]);
    if (Math.abs(dist) < 6) return;
    const frames = DRY ? 1 : Math.round(Math.min(1.4, 0.55 + Math.abs(dist) / 1100) * FPS);
    for (let i = 1; i <= frames; i++) {
      const t = i / frames;
      await this.cam.page.evaluate((v) => window.__filmBox.scrollTo({ [window.__filmAxis]: window.__filmFrom + v, behavior: "instant" }), dist * t * t * t * (t * (6 * t - 15) + 10));
      imgs.push(await this.cam.shoot("m"));
    }
    this.emit({ k: "seq", imgs, fps: FPS, bar: await this.cam.bar() });
    await sleep(150);
    await this.still("pəncərə içində sürüşdürmə", 0);
  }
  async key(name) { await this.cam.page.keyboard.press(name); await this.cam.settle(); await this.still(`düymə ${name}`); }
  async closeTab() {
    if (this.cam.tabs.length < 2) throw new Error("bağlanası tab yoxdur");
    // Tabın «×» işarəsi: çərçivənin içində (mənfi y), sonuncu tab.
    const n = this.cam.tabs.length;
    this.emit({ k: "move", x: 92 + n * 232 - 24, y: -52, cursor: "arrow" });
    this.emit({ k: "click" });
    const old = this.cam.tabs.pop();
    await old.close();
    await this.cam.page.bringToFront();
    await this.still("tab bağlandı");
  }
  // Başqa kompüterin brauzeri (imtahan zalı): girişsiz, öz pəncərəsi; `backHome` kabinetin pəncərəsinə qaytarır.
  async elsewhere(path) {
    this.home = this.cam.tabs;
    const context = await this.cam.another();
    this.cam.watch(context);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    this.cam.tabs = [page];
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await this.cam.settle();
    await this.still(`başqa kompüter ${path}`);
  }
  async backHome() {
    const away = this.cam.page.context();
    this.cam.tabs = this.home;
    await away.close();
    await this.cam.page.bringToFront();
    await this.still("kabinetə qayıdış");
  }
  // Ekrandakı mətni yadda saxlayır; sonra `type` onu `$NUSXE` ilə yazır (məsələn, imtahan PIN-i).
  async copy(sel) { this.copied = (await this.cam.locate(sel).innerText()).trim(); await this.aim(sel, {}); }
  async back(v) {
    this.emit({ k: "move", x: 34, y: -17, cursor: "arrow" });
    this.emit({ k: "click" });
    await this.cam.page.goBack({ waitUntil: "domcontentloaded" });
    await this.cam.settle();
    await this.still("geri");
  }
  async wait(s) { this.emit({ k: "wait", s }); }
  // Canlı imtahanın iştirakçıları: kadrda görünməyən telefon pəncərələri PIN ilə, girişsiz qoşulur.
  async join(names) {
    this.pin = this.cam.page.url().match(/\/live\/host\/([A-Z0-9]+)\//)[1];
    this.players = await Promise.all(names.map(async (name) => {
      const context = await this.cam.browser.newContext({ viewport: { width: 400, height: 820 }, locale: "az-AZ", isMobile: true, hasTouch: true });
      await context.addCookies([{ name: "django_language", value: "az", domain: new URL(BASE).hostname, path: "/" }]);
      const phone = await context.newPage();
      await phone.goto(`${BASE}/live/join/${this.pin}/`, { waitUntil: "networkidle" });
      await phone.fill("#nickname", name);
      await phone.locator("button:has-text('Oyuna Qoşul')").click();
      await phone.waitForURL(/\/live\/(wait|play)\//, { timeout: 15000 });
      return phone;
    }));
    await this.cam.page.getByText(names.at(-1)).filter({ visible: true }).first().waitFor();
    await this.cam.settle();
    await this.still("iştirakçılar qoşuldu");
  }
  // İştirakçılar sualı cavablandırır; nəticə açılanda kadr çəkilir.
  async answers(picks) {
    const state = () => this.cam.page.evaluate((pin) => fetch(`/live/state/${pin}/`).then((r) => r.json()).catch(() => ({})), this.pin);
    const until = async (ok) => { for (let i = 0; i < 100; i++) { if (ok(await state())) return; await sleep(400); } throw new Error("canlı imtahan gözlənilən vəziyyətə keçmədi"); };
    await until((s) => s.state === "question" && (!s.question_started_at || new Date(s.question_started_at) <= new Date(s.server_time)));
    await sleep(900);
    await this.still("sual");
    for (const [i, n] of picks.entries()) await this.players[i].locator(".option-btn:not([disabled])").nth(n).click();
    await until((s) => s.state !== "question");
    await sleep(1500);
    await this.cam.settle();
    await this.still("sualın nəticəsi");
  }
}

async function login(page, username) {
  await page.goto(BASE + (film.loginPath || "/accounts/login/muellim/"), { waitUntil: "domcontentloaded" });
  await page.evaluate(([u, p]) => {
    const f = [...document.querySelectorAll("form")].find((x) => x.elements.username && x.elements.password);
    f.elements.username.value = u; f.elements.password.value = p; f.submit();
  }, [username, process.env.TUTORIAL_PASSWORD]);
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  if (page.url().includes("/complete-profile/")) await page.getByRole("button", { name: "Hələlik keç" }).click();
  await page.goto(BASE + "/accounts/profile/?section=dashboard", { waitUntil: "domcontentloaded" });
}

// Film pəncərəsinin konteksti: dil, sabitləşdirici üslub, ekran xətalarının tutulması.
async function prepare(browser, where) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: FRAME.scale, locale: "az-AZ", timezoneId: "Asia/Baku", reducedMotion: "reduce" });
  await context.addCookies([{ name: "django_language", value: "az", domain: new URL(BASE).hostname, path: "/" }]);
  // Kadrı titrədən iki şey sabitləşir, birdəfəlik parol gizlənir: axan lent öz (bir sətirlik) görünüşündə dayanır, AI ipucu sönülü qalır.
  await context.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(".jd2-kmarquee__track{white-space:nowrap!important;animation:none!important}#ai-bot-tooltip{display:none!important}"
      // Birdəfəlik parol kadrda oxunmamalıdır: dəyəri bulanıqlaşır, yeri görünür qalır.
      + "[data-rimc-done-password],[data-rim-password-value]{filter:blur(9px)!important;user-select:none}");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    // Qısa menyuda bütün qruplar açıq gəlir və menyu məzmundan uzun olur: aşağıdakı bəndə gedəndə səhifə boş qalır.
    // İstifadəçinin qrupları yığdığı hal yaddaşa yazılır; film lazım olan qrupu kadrda özü açır.
    try {
      if (!localStorage.getItem("profileSidebarGroups")) localStorage.setItem("profileSidebarGroups", JSON.stringify(Object.fromEntries(["assessment", "content", "exam-center", "lessons", "management", "my-studies", "people", "quality", "settings", "statistics", "syllabus", "system", "system-settings", "teaching-office", "university-admin", "workload"].map((k) => [k, false]))));
    } catch { /* about:blank */ }
    // Ekrana çıxan xəta mesajı qüsurdur: danışıq «göndərdim» deyə-deyə forma rədd oluna bilər, HTTP isə 200 qalır.
    const ERR = ".app-toast--error,.app-toast--danger,.alert-danger,.alert-error,.hx-toast--error,[role=alert]:not([class*=success]):not([class*=info])";
    const told = new WeakMap();
    const look = () => {
      for (const el of document.querySelectorAll(ERR)) {
        const text = (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 200);
        if (!text || told.get(el) === text || !el.checkVisibility()) continue;
        told.set(el, text);
        console.debug("FILM-XETA " + text);
      }
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class"] });
  });
  context.on("console", (m) => {
    if (!m.text().startsWith("FILM-XETA ")) return;
    problems.push(`ekranda xəta (${where()}): ${m.text().slice(10)}`);
    console.log("  ✗ ekranda xəta", where(), m.text().slice(10));
  });
  context.on("response", async (r) => {
    if (r.status() < 400 || r.url().includes("favicon")) return;
    const body = (r.headers()["content-type"] || "").includes("json") ? await r.text().catch(() => "") : ""; // rədd səbəbi
    problems.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")} ${body.slice(0, 300)}`);
  });
  context.on("page", (p) => p.on("dialog", (d) => {
    problems.push(`brauzerin öz pəncərəsi: ${d.message()}`); // kadrda görünmür — danışıqda adı çəkilməsin
    return film.dialogs === "dismiss" ? d.dismiss() : d.accept();
  }));
  return context;
}

(async () => {
  const browser = await launch();
  let camera;
  const open = () => prepare(browser, () => (camera && camera.where) || "?");
  const context = await open();
  camera = new Camera(browser, context);
  camera.another = open;
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  camera.tabs.push(page);
  // `start`: film girişdən əvvəlki səhifədən açılır, istifadəçi adı və şifrə kadrda yazılır.
  if (film.start && (!only.length || only.includes(film.chapters.find((c) => !c.slide).id))) await page.goto(BASE + film.start, { waitUntil: "domcontentloaded" });
  else await login(page, film.user);
  await camera.settle();
  await page.mouse.move(camera.mouse.x, camera.mouse.y);
  const director = new Director(camera);
  await director.still("açılış", 0);
  const opening = director.events;
  const result = { frame: FRAME, opening, beats: {} };
  let known = 0;
  for (const chapter of film.chapters) {
    if (chapter.slide || (only.length && !only.includes(chapter.id))) continue; // slaydı `slides.cjs` çəkir
    console.log("■", chapter.id, chapter.title);
    if (failed > known) { // sınaqda qırılan fəsil növbətini özü ilə aparmasın: açıq pəncərə və tablar atılır
      while (camera.tabs.length > 1) { const tab = camera.tabs.pop(); await tab.close().catch(() => {}); }
      await camera.page.goto(BASE + "/accounts/profile/?section=dashboard", { waitUntil: "domcontentloaded" });
      await camera.settle();
      known = failed;
    }
    for (const [i, beat] of chapter.beats.entries()) {
      const steps = {};
      for (const [mark, actions] of Object.entries(beat.do || {})) {
        director.events = [];
        camera.where = `${chapter.id}[${i}]{${mark}}`;
        for (const action of [].concat(actions)) {
          const [name, value] = typeof action === "string" ? [action, undefined] : Object.entries(action)[0];
          try {
            await director[name](value);
          } catch (e) {
            await camera.page.screenshot({ path: path.join(outDir, DRY ? `xeta-${String(failed + 1).padStart(2, "0")}.jpg` : "error.jpg"), type: "jpeg" }).catch(() => {});
            if (DRY) { failed++; console.log(`  ✗ ${chapter.id}[${i}]{${mark}} ${name} ${JSON.stringify(value)}: ${e.message.split("\n")[0]}`); continue; }
            throw new Error(`${chapter.id}[${i}]{${mark}} ${name} ${JSON.stringify(value)}: ${e.message.split("\n")[0]}`);
          }
        }
        steps[mark] = director.events;
      }
      result.beats[`${chapter.id}/${i}`] = steps;
    }
  }
  fs.writeFileSync(path.join(outDir, "shots.json"), JSON.stringify(result));
  fs.writeFileSync(path.join(outDir, "problems.txt"), [...new Set(problems)].join("\n") + "\n");
  console.log("kadr:", camera.n, "qüsur:", new Set(problems).size);
  await browser.close();
  if (failed) { console.log("uğursuz əməl:", failed); process.exit(2); }
})().catch((e) => { console.error("XƏTA:", e.message); console.error([...new Set(problems)].join("\n")); process.exit(1); });
