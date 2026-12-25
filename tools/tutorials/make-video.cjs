// Bir ssenaridən bir səsli, subtitrli mp4.
// İstifadə: node make-video.cjs scenarios/01-muraciet/01-muraciet-gonder.json
//
// Axın: 1) hər addımın mətni → mp3 (edge-tts, keşlə), müddəti ffprobe ilə
//       2) Playwright brauzeri yazır; hər addım hərəkətlərini edir, sonra öz səsi bitənə qədər gözləyir
//       3) ffmpeg klipləri adelay ilə zaman xəttinə düzür, mp4 + soft subtitr + yanında .srt
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { ROOT, loadDefaults, launch, authState, setAzerbaijani, password } = require("./lib/browser.cjs");

const OUT = path.join(ROOT, "out");
const TTS_CACHE = path.join(OUT, "tts-cache");
const EDGE_TTS = process.env.EDGE_TTS || path.join(ROOT, ".venv", "bin", "edge-tts");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ── 1. TTS ──────────────────────────────────────────────────────────────────
function probeDuration(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return parseFloat(String(out).trim());
}

function tts(text, voice, rate) {
  fs.mkdirSync(TTS_CACHE, { recursive: true });
  const key = crypto.createHash("sha1").update(`${voice}|${rate}|${text}`).digest("hex");
  const file = path.join(TTS_CACHE, key + ".mp3");
  if (!fs.existsSync(file) || fs.statSync(file).size < 1000) {
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        execFileSync(EDGE_TTS, ["--voice", voice, `--rate=${rate}`, "--text", text, "--write-media", file], { stdio: "pipe" });
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        execFileSync("sleep", [String(2 * (attempt + 1))]);
      }
    }
    if (lastErr) throw new Error("TTS alınmadı: " + String(lastErr.stderr || lastErr));
  }
  return { file, duration: probeDuration(file) };
}

// ElevenLabs: açar ELEVENLABS_API_KEY env-dən və ya macOS Keychain-dən
// (`security add-generic-password -a "$USER" -s wcu-tutorials-elevenlabs -w`). Fayla yazılmır.
const KEYCHAIN_SERVICE = "wcu-tutorials-elevenlabs";
function elevenKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  try {
    return String(execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"], { stdio: ["ignore", "pipe", "ignore"] })).trim();
  } catch (e) {
    throw new Error(`ElevenLabs açarı yoxdur: ELEVENLABS_API_KEY və ya Keychain «${KEYCHAIN_SERVICE}»`);
  }
}

async function ttsEleven(text, voiceId, models) {
  fs.mkdirSync(TTS_CACHE, { recursive: true });
  const raw = text;
  for (const model of models) {
    // Teqləri yalnız v3/v4 ifa edir; köhnə modellər onları söz kimi oxuyur.
    text = /eleven_v[34]/.test(model) ? raw : stripTags(raw);
    const key = crypto.createHash("sha1").update(`eleven|${voiceId}|${model}|${text}`).digest("hex");
    const file = path.join(TTS_CACHE, key + ".mp3");
    if (fs.existsSync(file) && fs.statSync(file).size > 1000) return { file, duration: probeDuration(file), model };
    let lastErr = "";
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": elevenKey(), "content-type": "application/json", accept: "audio/mpeg" },
        body: JSON.stringify({ text, model_id: model, language_code: "az" }),
      });
      if (res.ok) {
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        return { file, duration: probeDuration(file), model };
      }
      lastErr = `${res.status} ${(await res.text()).slice(0, 300)}`;
      // Model/parametr rədd edilirsə növbəti modelə keç; limit/server xətasında gözləyib təkrarla.
      if (res.status === 400 || res.status === 404 || res.status === 422) break;
      if (res.status === 401 || res.status === 403) throw new Error("ElevenLabs icazə xətası: " + lastErr);
      await sleep(2000 * (attempt + 1));
    }
    log(`  ElevenLabs ${model} alınmadı: ${lastErr}`);
  }
  throw new Error("ElevenLabs TTS alınmadı (bütün modellər)");
}

// Subtitrdə səs teqləri ([warmly] və s.) görünməsin.
const stripTags = (s) => String(s).replace(/\[[^\]]*\]\s*/g, "").replace(/…/g, "").replace(/\s+/g, " ").trim();

// Hazır səs faylları: voiceover/<ssenari-adı>/<addım-id>.mp3 (ElevenLabs saytından, öz səsiniz və s.).
// Fayl varsa həmin addım üçün o işlənir; yoxdursa seçilmiş TTS mühərriki.
function prerecorded(sc, step) {
  const dir = path.join(ROOT, "voiceover", sc.name);
  for (const ext of [".mp3", ".m4a", ".wav"]) {
    const f = path.join(dir, step.id + ext);
    if (fs.existsSync(f)) return { file: f, duration: probeDuration(f), model: "voiceover" };
  }
  return null;
}

async function speak(text, d, sc) {
  const engine = process.env.TTS_ENGINE || sc.engine || d.engine || "edge";
  if (engine === "elevenlabs") {
    return ttsEleven(text, sc.elevenVoice || d.elevenVoice, [].concat(sc.elevenModel || d.elevenModel || ["eleven_v3"]));
  }
  return tts(stripTags(text), sc.voice || d.voice, sc.rate || d.rate);
}

// ── 2. Brauzer hərəkətləri ─────────────────────────────────────────────────
function fill(str, ctx) {
  return String(str)
    .replace(/\{\{password\}\}/g, () => password())
    .replace(/\{\{rand\}\}/g, () => ctx.rand)
    .replace(/\{\{pin\}\}/g, () => ctx.pin || "")
    // {{tomorrow}} — sabahın tarixi (gg.aa.iiii), gələcək imtahan vaxtı üçün.
    .replace(/\{\{tomorrow\}\}/g, () => {
      const t = new Date(); t.setDate(t.getDate() + 1);
      return `${String(t.getDate()).padStart(2, "0")}.${String(t.getMonth() + 1).padStart(2, "0")}.${t.getFullYear()}`;
    })
    // {{lastThursday}} — ən yaxın keçmiş cümə axşamı (gg.aa.iiii), keçmiş tarixə dərs nümunəsi üçün.
    .replace(/\{\{lastThursday\}\}/g, () => {
      const t = new Date();
      const back = ((t.getDay() - 4 + 7) % 7) || 7;
      t.setDate(t.getDate() - back);
      return `${String(t.getDate()).padStart(2, "0")}.${String(t.getMonth() + 1).padStart(2, "0")}.${t.getFullYear()}`;
    })
    .replace(/\{\{lastThursdayDay\}\}/g, () => {
      const t = new Date();
      t.setDate(t.getDate() - (((t.getDay() - 4 + 7) % 7) || 7));
      return String(t.getDate());
    });
}

class Actor {
  constructor(page, ctx, defaults, states, browser) {
    this.browser = browser;
    this.players = [];
    this.pin = "";
    this.page = page;
    this.ctx = ctx;
    this.d = defaults;
    this.states = states;
    this.pos = { x: defaults.viewport.width / 2, y: defaults.viewport.height / 2 };
    this.rand = String(Date.now()).slice(-6);
    this.skipped = [];
  }

  locate(sel) {
    // Gizli əkizlər (mobil drawer, şablonlar): həmişə görünənlər arasından seç.
    const m = String(sel).match(/^(.*?)\s*>>\s*nth=(-?\d+)$/);
    const base = fill(m ? m[1] : sel, this);
    const loc = this.page.locator(base).filter({ visible: true });
    if (!m) return loc.first();
    return Number(m[2]) < 0 ? loc.last() : loc.nth(Number(m[2]));
  }

  // Menyu bəndi qrupun içindəki BAĞLI kateqoriyadadırsa (2026-12-25), əvvəlcə həmin kateqoriya açılır.
  async openSubgroupOf(sel, timeout) {
    if (!/sidebar|aside/.test(String(sel))) return;
    const base = fill(String(sel).replace(/\s*>>\s*nth=-?\d+$/, ""), this);
    const sum = this.page.locator(base).locator('xpath=ancestor::details[contains(@class,"sidebar-subgroup")][not(@open)]/summary').filter({ visible: true }).first();
    if (!(await sum.count()) || (await this.page.locator(base).filter({ visible: true }).count())) return;
    const b = await sum.boundingBox();
    await this.moveTo(b.x + b.width / 2, b.y + b.height / 2);
    await sum.click({ timeout });
    await sleep(400);
  }

  async box(sel, timeout) {
    await this.openSubgroupOf(sel, timeout);
    const loc = this.locate(sel);
    await loc.waitFor({ state: "visible", timeout });
    await loc.scrollIntoViewIfNeeded({ timeout }).catch(() => {});
    await sleep(120);
    const b = await loc.boundingBox();
    if (!b) throw new Error("boundingBox yoxdur: " + sel);
    return { loc, b };
  }

  async moveTo(x, y, ms = 650) {
    const steps = Math.max(8, Math.round(ms / 16));
    const from = { ...this.pos };
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
      await this.page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
      await sleep(ms / steps);
    }
    this.pos = { x, y };
  }

  async ring(b, ms) {
    await this.page.evaluate(([x, y, w, h, t]) => window.__tut && window.__tut.ring(x, y, w, h, t), [b.x, b.y, b.width, b.height, ms || 1800]);
  }

  async settle() {
    await this.page.waitForLoadState("domcontentloaded").catch(() => {});
    await this.page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    await this.page.mouse.move(this.pos.x, this.pos.y);
  }

  async run(action) {
    const [type] = Object.keys(action).filter((k) => !["pause", "optional", "timeout"].includes(k));
    const v = action[type];
    const timeout = action.optional ? 2500 : action.timeout || 10000;
    try {
      await this[`do_${type}`](v, timeout);
    } catch (e) {
      if (!action.optional) throw e;
      this.skipped.push(`${type} ${JSON.stringify(v).slice(0, 80)}`);
      log("  skipped optional:", type, JSON.stringify(v).slice(0, 80), "—", String(e.message).split("\n")[0]);
    }
    await sleep(action.pause == null ? 250 : action.pause);
  }

  async do_goto(url) {
    await this.page.goto(this.d.baseUrl + fill(url, this), { waitUntil: "domcontentloaded" });
    await this.settle();
  }
  async do_wait(ms) { await sleep(ms); }
  async do_card(c) {
    if (!c) return this.page.evaluate(() => window.__tut.cardHide());
    await this.page.evaluate((d) => window.__tut.card(d), { brand: this.d.brand, ...c });
    if (c.ms) {
      await sleep(c.ms);
      await this.page.evaluate(() => window.__tut.cardHide());
      await sleep(450);
    }
  }
  async do_chapter(text) { await this.page.evaluate((t) => window.__tut.chapter(t), text || ""); }
  async do_hover(sel, timeout) {
    const spec = typeof sel === "string" ? { sel } : sel;
    const { b } = await this.box(spec.sel, timeout);
    await this.moveTo(b.x + Math.min(b.width / 2, spec.dx || 9999), b.y + b.height / 2);
    await this.ring(b, spec.ms);
    if (spec.hold) await sleep(spec.hold);
  }
  async do_highlight(sel, timeout) {
    const spec = typeof sel === "string" ? { sel } : sel;
    const { b } = await this.box(spec.sel, timeout);
    await this.ring(b, spec.ms || 2200);
    if (spec.hold) await sleep(spec.hold);
  }
  // Sidebar qrupunu (details) AÇIQ vəziyyətə gətirir — artıq açıqdırsa klikləmir (klik bağlayardı).
  async do_openGroup(text, timeout) {
    const sel = `details.sidebar-group > summary:has-text("${text}")`;
    const sum = this.page.locator(sel).first();
    if (!(await this.page.locator(sel).count())) return; // düz menyu (müəllim / tələbə kabineti) — qrup yoxdur
    const open = await sum.evaluate((s) => s.parentElement.open);
    if (!open) { await this.do_click({ sel, ring: false }, timeout); await sleep(400); }
  }
  // Sidebar bölməsi: qrupu aç + linki bas (data-section və ya href).
  async do_nav(spec, timeout) {
    const sp = typeof spec === "string" ? { section: spec } : spec;
    if (sp.group) await this.do_openGroup(sp.group, timeout);
    const sel = sp.href ? `.sidebar a[href="${sp.href}"], aside a[href="${sp.href}"]` : `.sidebar-menu-link[data-section="${sp.section}"]`;
    await this.do_click({ sel, ring: true }, timeout);
    await sleep(sp.wait || 1800);
  }
  async do_click(sel, timeout) {
    const spec = typeof sel === "string" ? { sel } : sel;
    const { b } = await this.box(spec.sel, timeout);
    const x = b.x + Math.min(b.width / 2, spec.dx || 9999);
    const y = b.y + b.height / 2;
    await this.moveTo(x, y);
    if (spec.ring) { await this.ring(b, 900); await sleep(500); }
    await this.page.mouse.down();
    await sleep(70);
    await this.page.mouse.up();
    await sleep(200);
    await this.settle();
  }
  async do_type(spec, timeout) {
    const { b } = await this.box(spec.sel, timeout);
    await this.moveTo(b.x + Math.min(40, b.width / 2), b.y + Math.min(20, b.height / 2));
    await this.page.mouse.down();
    await this.page.mouse.up();
    // Klik anında düzülüş dəyişibsə (autosave, sayğac) fokus başqa yerə düşməsin.
    await this.locate(spec.sel).focus({ timeout }).catch(() => {}); // gizli uyğunluqda sonsuz gözləməsin
    await this.page.keyboard.press("ControlOrMeta+A");
    if (!spec.text) { await this.page.keyboard.press("Backspace"); return; }
    await this.page.keyboard.type(fill(spec.text, this), { delay: spec.delay == null ? 28 : spec.delay });
  }
  // Sürətli doldurma (hərf-hərf yazmadan): uzun siyahının qalan sətirləri üçün.
  async do_fill(spec, timeout) {
    const loc = this.locate(spec.sel);
    await loc.waitFor({ state: "visible", timeout });
    const b = await loc.boundingBox();
    if (b) await this.moveTo(b.x + Math.min(40, b.width / 2), b.y + b.height / 2, 300);
    await loc.fill(fill(spec.text, this));
    await loc.dispatchEvent("input");
    await loc.dispatchEvent("change");
  }
  async do_key(key) { await this.page.keyboard.press(key); }
  // Gizli (native) <select>-in dəyərini seçir — ekranda artıq görünən defoltu formaya da yazmaq üçün.
  async do_select(spec, timeout) {
    const loc = this.page.locator(fill(spec.sel, this)).first();
    await loc.waitFor({ state: "attached", timeout });
    await loc.selectOption(spec.label ? { label: spec.label } : spec.value);
    await loc.dispatchEvent("change");
  }
  // Sürüşdür-burax: kursor `from` elementindən `to` elementinə yavaş aparılır.
  async do_drag(spec, timeout) {
    await this.box(spec.to, timeout); // hədəfi görünən sahəyə gətir
    await sleep(500); // yumşaq sürüşmə bitsin
    const a = await this.locate(spec.from).boundingBox();
    const b = await this.locate(spec.to).boundingBox();
    if (!a || !b) throw new Error("drag: element tapılmadı");
    await this.moveTo(a.x + a.width / 2, a.y + a.height / 2);
    await this.page.mouse.down();
    await sleep(250);
    await this.moveTo(b.x + b.width / 2, b.y + b.height / 2, spec.ms || 1200);
    await sleep(250);
    await this.page.mouse.up();
    await sleep(300);
    await this.settle();
  }
  // Səhifəni yenilə (serverdə render olunan yoxlama siyahıları təzələnsin).
  async do_reload() { await this.page.reload({ waitUntil: "domcontentloaded" }); await this.settle(); }
  async do_upload(spec) {
    const files = [].concat(spec.file).map((f) => path.join(ROOT, "assets", f));
    await this.page.locator(spec.sel).first().setInputFiles(files);
  }
  async do_scroll(spec) {
    const dy = typeof spec === "number" ? spec : spec.dy;
    await this.page.mouse.wheel(0, dy);
    await sleep(600);
  }
  async do_scrollTop() { await this.page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await sleep(600); }
  // Element qutunun (modal, siyahı) içində yumşaq sürüşdürmə.
  async do_scrollInto(sel, timeout) {
    const loc = this.locate(sel);
    await loc.waitFor({ state: "attached", timeout });
    await loc.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
    await sleep(700);
  }
  async do_waitFor(sel, timeout) { await this.locate(sel).waitFor({ state: "visible", timeout: Math.max(timeout, 8000) }); }
  // Balon: elementin yanında izah; `from` verilsə mətni ekrandakı elementdən oxuyur (real məlumat).
  async do_callout(spec, timeout) {
    if (!spec) return this.page.evaluate(() => window.__tut.calloutHide());
    const { b } = await this.box(spec.near, timeout);
    let text = spec.text || "";
    if (spec.from) text = (await this.locate(spec.from).innerText({ timeout })).replace(/\s+/g, " ").trim();
    if (spec.strip) text = text.replace(new RegExp(spec.strip), "").trim();
    await this.page.evaluate(([box, t, x, s]) => window.__tut.callout(box, t, x, s),
      [{ x: b.x, y: b.y, w: b.width, h: b.height }, spec.title || "", text, spec.side || "right"]);
  }
  // ── Canlı imtahan: PIN, arxa plan oyunçuları (videoya yazılmır), telefon pəncərəsi ──
  // `livePin`: PIN-i ünvandan (/live/host/<PIN>/) oxuyur → {{pin}}.
  async do_livePin() {
    const m = this.page.url().match(/\/live\/host\/([A-Z0-9]+)\//);
    if (!m) throw new Error("PIN tapılmadı: " + this.page.url());
    this.pin = m[1];
    log("  PIN", this.pin);
  }
  // `players`: {join:[adlar]} — hər ad üçün ayrıca (girişsiz) mobil kontekst PIN ilə qoşulur;
  // {answer:[1,0,…], correct:[düzgün variant mətnləri]} — hər oyunçu düzgün/səhv variantı basır.
  async do_players(spec, timeout) {
    if (spec.join) {
      for (const name of spec.join) {
        const c = await this.browser.newContext({ viewport: { width: 400, height: 820 }, locale: "az-AZ", isMobile: true, hasTouch: true });
        await setAzerbaijani(c, this.d);
        const pg = await c.newPage();
        await pg.goto(this.d.baseUrl + "/live/join/" + this.pin + "/", { waitUntil: "networkidle" });
        await pg.fill("#nickname", name);
        await pg.locator("button:has-text('Oyuna Qoşul')").click();
        await pg.waitForURL(/\/live\/(wait|play)\//, { timeout: 15000 });
        this.players.push(pg);
        await sleep(spec.gap || 900);
      }
      return;
    }
    if (spec.answer) {
      const ok = new Set(spec.correct || []);
      const st = () => this.page.evaluate((pin) => fetch("/live/state/" + pin + "/", { credentials: "same-origin" }).then((r) => r.json()).catch(() => ({})), this.pin);
      // Proyektor sual fazasında və sual həqiqətən başlayıb (giriş ekranı bitib) olana qədər gözlə.
      for (let w = 0; w < 80; w++) {
        const s0 = await st();
        if (process.env.LIVE_DEBUG) log("  state", JSON.stringify({ st: s0.state, i: s0.current_index, qs: s0.question_started_at, now: s0.server_time, err: s0.error || s0.detail }));
        if (s0.state === "question" && (!s0.question_started_at || new Date(s0.question_started_at) <= new Date(s0.server_time))
            && (!spec.q || Number(s0.current_index) === spec.q - 1)) break;
        await sleep(400);
      }
      await sleep(spec.delay || 900);
      const tap = async (i) => {
        const pg = this.players[i];
        const tiles = pg.locator(".option-btn:not([disabled])");
        await tiles.first().waitFor({ state: "visible", timeout: Math.max(timeout, 20000) });
        const n = await tiles.count();
        let pick = 0;
        for (let j = 0; j < n; j++) {
          const t = (await tiles.nth(j).innerText()).replace(/^[A-E]\s*/, "").trim();
          if (ok.has(t) === !!spec.answer[i]) { pick = j; break; }
        }
        await tiles.nth(pick).click({ timeout: 3000 }).catch(() => {});
      };
      const n = Math.min(this.players.length, spec.answer.length);
      for (let i = 0; i < n; i++) { await tap(i); await sleep(spec.gap || 700); }
      // Hamı cavab verəndə proyektor özü «reveal»-a keçir; keçmədisə (qəbul olunmayan toxunuş) bir də bas.
      for (let r = 0; r < 3; r++) {
        let revealed = false;
        for (let w = 0; w < 10; w++) { if ((await st()).state !== "question") { revealed = true; break; } await sleep(400); }
        if (revealed) break;
        for (let i = 0; i < n; i++) await tap(i).catch(() => {});
      }
    }
  }
  // `phone`: {player:0, title} — oyunçunun ekran şəklini telefon çərçivəsində sağda göstərir; null → gizlət.
  async do_phone(spec) {
    if (!spec) return this.page.evaluate(() => { const e = document.getElementById("__tut_phone"); if (e) e.remove(); });
    const pg = this.players[spec.player || 0];
    if (!pg) throw new Error("oyunçu yoxdur");
    await sleep(spec.settle || 600);
    const png = (await pg.screenshot()).toString("base64");
    await this.page.evaluate(([b64, title, side]) => {
      let w = document.getElementById("__tut_phone");
      if (!w) {
        w = document.createElement("div");
        w.id = "__tut_phone";
        w.style.cssText = "position:fixed;z-index:2147483600;top:50%;transform:translateY(-50%);width:300px;padding:10px;border-radius:36px;background:#0b0f19;box-shadow:0 24px 60px rgba(0,0,0,.55),0 0 0 2px #2b3445;pointer-events:none;font:600 13px system-ui;color:#fff;text-align:center;transition:opacity .3s";
        document.body.appendChild(w);
      }
      w.style.left = side === "left" ? "28px" : "";
      w.style.right = side === "left" ? "" : "28px";
      w.innerHTML = (title ? '<div style="padding:2px 0 8px;opacity:.85">' + title + "</div>" : "") +
        '<img style="display:block;width:100%;border-radius:24px" src="data:image/png;base64,' + b64 + '">';
    }, [png, spec.title || "", spec.side || "right"]);
  }
  // Başqa istifadəçiyə keçid: kukilər dəyişir, giriş ekranı videoda görünmür.
  async do_switchUser(spec) {
    const state = this.states[spec.user];
    if (!state) throw new Error("Naməlum istifadəçi: " + spec.user);
    await this.ctx.clearCookies();
    await this.ctx.addCookies(state.cookies);
    await setAzerbaijani(this.ctx, this.d);
    if (spec.goto) await this.do_goto(spec.goto);
  }
}

// ── 3. Subtitr ──────────────────────────────────────────────────────────────
function srtTime(s) {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

function cues(timeline) {
  const out = [];
  for (const seg of timeline) {
    const sentences = seg.caption.split(/(?<=[.!?…][»"]?)\s+/u);
    const chunks = [];
    for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
      if (chunks.length && (chunks[chunks.length - 1] + " " + s).length <= 110) chunks[chunks.length - 1] += " " + s;
      else chunks.push(s);
    }
    const total = chunks.reduce((n, c) => n + c.length, 0) || 1;
    let t = seg.start;
    for (const c of chunks) {
      const d = (seg.duration * c.length) / total;
      out.push({ start: t, end: t + d - 0.05, text: c });
      t += d;
    }
  }
  return out;
}

function writeSrt(file, list) {
  fs.writeFileSync(file, list.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n"));
}

// ── Əsas axın ──────────────────────────────────────────────────────────────
async function main() {
  const scenarioPath = path.resolve(process.argv[2] || "");
  if (!fs.existsSync(scenarioPath)) throw new Error("Ssenari tapılmadı: " + scenarioPath);
  const d = loadDefaults();
  const sc = JSON.parse(fs.readFileSync(scenarioPath, "utf8"));
  const voice = sc.voice || d.voice;
  const rate = sc.rate || d.rate;
  const work = path.join(OUT, sc.name);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  log("TTS:", sc.steps.length, "addım");
  const audio = [];
  for (const s of sc.steps) audio.push(s.say ? prerecorded(sc, s) || (await speak(s.say, d, sc)) : { file: null, duration: 0 });
  const models = [...new Set(audio.map((a) => a.model).filter(Boolean))];
  if (models.length) log("Səs mənbəyi:", models.join(", "));

  const browser = await launch();
  const users = [...new Set([sc.user || d.user, ...(sc.users || [])])];
  const states = {};
  for (const u of users) states[u] = await authState(browser, d, u);

  const ctx = await browser.newContext({
    viewport: d.viewport,
    locale: "az-AZ",
    bypassCSP: true, // yalnız overlay-in <style>-ı üçün; tətbiqin özü dəyişmir
    storageState: sc.anonymous ? undefined : states[sc.user || d.user], // anonymous: giriş ekranından başlayır
    recordVideo: { dir: work, size: d.viewport },
  });
  await setAzerbaijani(ctx, d);
  await ctx.addInitScript({ path: path.join(ROOT, "lib", "overlay.js") });
  if (sc.privacy) {
    await ctx.addInitScript((cfg) => { window.__tutPrivacy = cfg; }, sc.privacy);
    await ctx.addInitScript({ path: path.join(ROOT, "lib", "privacy.js") });
  }
  // Ssenarinin `hide` siyahısı: videoda lazımsız üzən elementlər (məs. AI köməkçi düyməsi) gizlədilir.
  // `css`: ssenariyə xas overlay düzəlişi (məs. fəsil nişanını yuxarı qaldırmaq).
  const extraCss = (sc.hide && sc.hide.length ? sc.hide.join(",") + "{display:none!important}" : "") + (sc.css || "");
  if (extraCss) {
    await ctx.addInitScript((css) => {
      const add = () => { const st = document.createElement("style"); st.textContent = css; (document.head || document.documentElement).appendChild(st); };
      if (document.documentElement) add(); else document.addEventListener("DOMContentLoaded", add);
    }, extraCss);
  }
  const t0 = Date.now(); // video təxminən burada başlayır (newPage)
  const page = await ctx.newPage();
  const actor = new Actor(page, ctx, d, states, browser);
  const timeline = [];
  let offset = 0;
  let failure = null;
  try {
    await page.goto(d.baseUrl + sc.start, { waitUntil: "domcontentloaded" });
    await actor.settle();
    await page.evaluate(() => { sessionStorage.removeItem("__tutCard"); sessionStorage.removeItem("__tutChapter"); });
    await page.mouse.move(actor.pos.x, actor.pos.y);
    offset = (Date.now() - t0) / 1000;
    for (let i = 0; i < sc.steps.length; i++) {
      const step = sc.steps[i];
      const start = (Date.now() - t0) / 1000 - offset;
      log(`#${i + 1} ${step.id || ""} @${start.toFixed(1)}s (${audio[i].duration.toFixed(1)}s)`);
      for (const a of step.actions || []) await actor.run(a);
      const remain = start + audio[i].duration + (step.gap == null ? 0.5 : step.gap) - ((Date.now() - t0) / 1000 - offset);
      if (remain > 0) await sleep(remain * 1000);
      if (step.say) timeline.push({ start, duration: audio[i].duration, file: audio[i].file, caption: stripTags(step.caption || step.say) });
    }
    await sleep(800);
  } catch (e) {
    failure = e;
    await page.screenshot({ path: path.join(work, "error.png") }).catch(() => {});
  }
  const total = (Date.now() - t0) / 1000 - offset;
  const video = page.video();
  const realLen = (Date.now() - t0) / 1000;
  await ctx.close();
  await browser.close();
  if (failure) throw failure;
  const webm = await video.path();
  // Playwright videosu yük altında real vaxtdan tədricən «uzanır» (kadrlar gec gəlir).
  // Səs real vaxta bağlıdır, ona görə görüntünü xətti olaraq real müddətə sıxırıq.
  const videoLen = probeDuration(webm);
  const k = Number.isFinite(videoLen) && videoLen > 0 ? videoLen / realLen : 1;
  log(`video ${videoLen.toFixed(1)}s / real ${realLen.toFixed(1)}s → əmsal ${k.toFixed(4)}`);

  // ── ffmpeg ──
  const srt = path.join(work, sc.name + ".srt");
  writeSrt(srt, cues(timeline));
  const mixInputs = timeline.flatMap((t) => ["-i", t.file]);
  const filters = [`[0:v]trim=start=${(offset * k).toFixed(3)},setpts=(PTS-STARTPTS)/${k.toFixed(6)},fps=30[vout]`];
  filters.push(...timeline.map((t, i) => `[${i + 1}:a]adelay=${Math.round(t.start * 1000)}|${Math.round(t.start * 1000)}[a${i}]`));
  filters.push(`${timeline.map((_, i) => `[a${i}]`).join("")}amix=inputs=${timeline.length}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`);
  const mp4 = path.join(work, sc.name + ".mp4");
  const subIndex = timeline.length + 1;
  execFileSync("ffmpeg", [
    "-y", "-v", "error",
    "-i", webm,
    ...mixInputs,
    "-i", srt,
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]", "-map", `${subIndex}:s`,
    "-t", total.toFixed(3),
    "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-c:s", "mov_text", "-metadata:s:s:0", "language=aze",
    "-movflags", "+faststart",
    mp4,
  ], { stdio: "inherit" });
  if (!process.env.KEEP_WEBM) fs.unlinkSync(webm);

  const meta = {
    name: sc.name, section: sc.section, order: sc.order, audience: sc.audience || "Müəllim üçün", title: sc.title, summary: sc.summary,
    duration: probeDuration(mp4), mp4, srt, videoStretch: k, skipped: actor.skipped, builtAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(work, "meta.json"), JSON.stringify(meta, null, 2));
  log("OK", mp4, meta.duration.toFixed(1) + "s", actor.skipped.length ? `skipped=${actor.skipped.length}` : "");
}

main().catch((e) => { console.error("XƏTA:", e.message); process.exit(1); });
