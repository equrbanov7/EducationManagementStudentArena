// İT laboratoriyası — cihaz pəncərəsinin «Fiziki» tabı: ön/arxa panelin yaxın planı və əl ilə görülən işlər:
// güc düyməsi, SFP modulu taxmaq/çıxarmaq, disk və qida bloku (isti dəyişmə), rəfdə yer, qida mənbəyi, pasport.
import {h, s, clear, disposer} from "./dom.js";
import * as K from "./faceplate_parts.js";
import {drawFaceplate} from "./faceplate.js";
import {serialOf} from "./faceplate_rear.js";
import {applyState, describePort} from "./faceplate_state.js";
import {drawOffice} from "./rack_office.js";
import {chip, SFP_SHORT} from "./room_view_kit.js";
import {cablePanel} from "./cabling_draw.js";
import {nth} from "../sim/nth.js";

let uidSeq = 0;
const num = (n, d = 0) => Number(n).toFixed(d).replace(".", ",");
const DISKS = [{sizeGB: 480, type: "ssd", label: "SSD 480 GB"}, {sizeGB: 960, type: "ssd", label: "SSD 960 GB"}, {sizeGB: 2000, type: "hdd", label: "HDD 2 TB"}, {sizeGB: 4000, type: "hdd", label: "HDD 4 TB"}];
const LEGEND = [["g", "yaşıl — işləyir / link var"], ["gb", "yanıb-sönən yaşıl — məlumat ötürülür"], ["a", "kəhrəba — xəbərdarlıq, gözləmə və ya girişsiz qida bloku"],
    ["r", "qırmızı — nasazlıq"], ["bb", "mavi — yer göstərici (seçilmiş cihaz)"], ["off", "sönülü — qida və ya link yoxdur"]];

function structSig(dev, lab) {
    const out = [dev.name, dev.place?.rack || "", dev.place?.u ?? "", dev.place?.side || ""];
    for (const [k, v] of Object.entries(dev.power.psus || {})) out.push(k, v.present === false ? 0 : 1);
    for (const b of dev.hw?.bays || []) out.push(b.disk ? `${b.disk.id || 1}:${b.disk.sizeGB}:${b.disk.ok}` : "-");
    for (const p of dev.ports) out.push(p.link ? `${p.link}:${lab.world.links[p.link]?.cable}` : "", p.sfp || "");
    return out.join("|");
}

export function renderPhysicalTab(ui, container, dev0) {
    const lab = ui.lab, d = disposer(), uid = `itlt${++uidSeq}`, ctx = {lab, uid, stubs: true};
    const devId = dev0.id;
    const dev = () => lab.dev(devId);
    const P = () => lab.physical;
    let sig = "", sideSig = "", selPort = null, roots = [], alive = true, mountRack = null, swapping = false;
    const faces = h("div", {class: "itl-rack-tab__faces"});
    const side = h("div", {class: "itl-rack-tab__side"});
    const root = h("div", {class: "itl-rack-tab"}, faces, side);
    container.append(root);
    const say = (text, kind) => ui.toast?.(text, kind);
    const done = (res, okText) => { say(res?.ok === false ? res.detail || "Əməliyyat alınmadı." : okText, res?.ok === false ? "warn" : "ok"); refresh(); };

    function faceSvg(face, caption) {
        const fp = drawFaceplate(ctx, dev(), face);
        const svg = s("svg", {class: "itl-rack-svg itl-rack-svg--tab", viewBox: `-5 -5 ${fp.w + 10} ${fp.h + 22}`, role: "group", "aria-label": caption, "data-lod": "near"}, K.defs(uid));
        const g = s("g", {class: "itl-rack-dev", "data-dev": devId}, fp.node);
        svg.append(g);
        roots.push(g);
        return h("figure", {class: "itl-rack-tab__face"}, h("figcaption", null, caption), svg);
    }
    function buildFaces() {
        clear(faces);
        roots = [];
        const dv = dev(), model = lab.model(dv);
        if (model?.rack) {
            faces.append(faceSvg("front", "Ön panel"), faceSvg("rear", "Arxa panel"));
        } else {                                                     // masaüstü / divar cihazı: ofis rəsmi + port lövhəsi
            const scene = {anchors: new Map(), devNodes: new Map()};
            const office = drawOffice(ctx, [dv], 0, 900, scene);
            const it = scene.devNodes.get(`${devId}@office`);
            const b = it.box;
            const svg = s("svg", {class: "itl-rack-svg itl-rack-svg--tab itl-rack-svg--office", viewBox: `${b.x - 10} ${b.y - 10} ${b.w + 20} ${b.h + 30}`, role: "group", "aria-label": dv.name, "data-lod": "near"}, K.defs(uid), it.node);
            void office;
            roots.push(it.node);
            faces.append(h("figure", {class: "itl-rack-tab__face is-office"}, h("figcaption", null, model?.title || dv.model), svg));
        }
        for (const n of faces.querySelectorAll(".itl-rack-port")) n.setAttribute("tabindex", "0");
        for (const n of faces.querySelectorAll("[data-act], [data-bay], [data-psu]")) n.setAttribute("tabindex", "0");
    }

    // ── yan panel bölmələri ──
    const sec = (title, ...kids) => h("section", {class: "itl-rack-tab__sec"}, h("h5", null, title), ...kids);
    const row = (...kids) => h("div", {class: "itl-rack-tab__row"}, ...kids);
    const kv = (k, v) => h("div", {class: "itl-rack-kv"}, h("span", null, k), h("strong", null, v));

    function powerSec(dv) {
        const model = lab.model(dv) || {}, provider = dv.kind === "pdu" || dv.kind === "ups";
        const out = [];
        const state = dv.power.fed === false ? "Qida yoxdur" : dv.power.on ? "İşləyir" : "Söndürülüb (qida var)";
        const poeOnly = !dv.ports.some(p => p.media === "power") && dv.ports.some(p => p.poe);        // telefon / AP: düyməsi yoxdur
        if (poeOnly) out.push(row(h("span", {class: ["itl-rack-state", dv.power.fed === false ? "is-err" : "is-ok"]}, dv.power.fed === false ? "PoE qidası yoxdur — PoE verən porta taxın" : "PoE ilə qidalanır")));
        else if (dv.kind !== "pdu" && ((model.watts?.max || 0) > 0 || dv.kind === "ups")) {
            out.push(row(h("button", {type: "button", class: ["itl-rack-btn", "itl-rack-btn--power", dv.power.on && "is-on"], "aria-pressed": String(!!dv.power.on),
                onClick: () => { P().press(devId); ui.flag?.("power-button"); refresh(); }}, "⏻ Güc düyməsi"), h("span", {class: ["itl-rack-state", dv.power.fed === false ? "is-err" : dv.power.on ? "is-ok" : ""]}, state)));
        }
        if (dv.faults?.some(f => f.type === "thermal-shutdown")) out.push(h("p", {class: "itl-rack-note is-bad"}, "Cihaz qızdığı üçün özünü söndürüb. Səbəbi aradan qaldırın, soyumasını gözləyin və yenidən yandırın."));
        if (!provider && P()) {
            const w = P().watts(devId);
            out.push(kv("Hazırkı sərf", `${num(w)} Vt · ${num(w * 3.412)} BTU/saat`), kv("Maksimum", `${num((model.watts?.max || 0))} Vt`));
            const t = P().temp(devId);
            if (t !== null && model.rack && (model.watts?.max || 0) > 0) out.push(kv("Daxili temperatur", `${num(t)} °C`));
        }
        if (provider && P()) {
            const l = P().load(devId);
            out.push(kv("Yük", `${num(l.watts)} / ${num(l.maxWatts)} Vt (${l.pct} %)`));
            if (dv.kind === "ups") out.push(kv("Batareya", `${l.battPct} % · ≈ ${l.runtimeMin} dəq`));
            if (dv.power.tripped) out.push(row(h("span", {class: "itl-rack-state is-err"}, "Avtomat açılıb — həddən artıq yük"), h("button", {type: "button", class: "itl-rack-btn", onClick: () => { const r = P().press(devId); done({ok: !r.tripped, detail: "Yük hələ də çoxdur — avtomat yenə açıldı."}, "Avtomat qoşuldu."); }}, "Yenidən qoş")));
            const inlet = dv.ports.find(p => p.media === "power");
            const feeds = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "Giriş hansı xəttə qoşulub"});
            for (const [key, label] of [["A", "Xətt A"], ["B", "Xətt B"], [null, "Qoşulmayıb"]]) {
                feeds.append(chip(label, !inlet?.link && (dv.cfg?.feed || null) === key, () => { P().setFeed(devId, key); refresh(); }, {disabled: !!inlet?.link}));
            }
            out.push(h("p", {class: "itl-rack-note"}, inlet?.link ? "Giriş kabellə başqa mənbəyə (UPS/PDU) taxılıb." : "Giriş kabeli divardakı xəttə taxılır:"), feeds);
        }
        const psus = Object.keys(dv.power.psus || {});
        if (!provider && psus.length && P()) {
            const paths = P().powerPath(devId);
            const list = h("ul", {class: "itl-rack-list"});
            for (const id of psus) {
                const st = dv.power.psus[id], path = paths.find(p => p.psu === id);
                const bad = st.ok === false || dv.faults?.some(f => f.type === "psu-fail" && (!f.psu || f.psu === id));
                const src = path?.implicit ? "bina şəbəkəsi" : [path?.pdu && lab.dev(path.pdu)?.name, path?.ups && lab.dev(path.ups)?.name, path?.feed && `Xətt ${path.feed}`].filter(Boolean).join(" → ");
                const text = st.present === false ? "çıxarılıb" : bad ? "nasazdır" : path?.live ? `işləyir · ${src}` : src ? `giriş yoxdur · ${src}` : "kabel taxılmayıb";
                list.append(h("li", null, h("span", {class: ["itl-rack-dot", st.present === false ? "" : bad ? "is-err" : path?.live ? "is-ok" : "is-warn"]}), h("strong", null, id.toUpperCase()), h("span", null, text),
                    st.present === false
                        ? h("button", {type: "button", class: "itl-rack-btn", onClick: () => done(P().insertPsu(devId, id), `${id.toUpperCase()}: yeni qida bloku taxıldı.`)}, "Yenisini tax")
                        : h("button", {type: "button", class: "itl-rack-btn", onClick: () => done(P().pullPsu(devId, id), `${id.toUpperCase()} çıxarıldı.`)}, "Çıxar")));
            }
            out.push(list);
            if (psus.length >= 2) out.push(h("p", {class: ["itl-rack-note", P().redundant(devId) ? "is-ok" : ""]}, P().redundant(devId) ? "Ehtiyatlı qida: iki blok müstəqil mənbələrdədir." : "Ehtiyat üçün iki bloku FƏRQLİ PDU və xətlərə (A və B) taxın."));
        }
        return out.length ? sec("Qida", ...out) : null;
    }

    /** Soyutma nasazlıqları: ventilyator modulunun isti dəyişməsi (köhnə modul çıxır, yenisi yerinə oturur). */
    function swapFan() {
        if (swapping) return;
        const fans = [...faces.querySelectorAll(".itl-rack-fan--sys")];
        const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
        const finish = () => {
            swapping = false;
            const res = P().replaceFan(devId);
            ui.flag?.("fan-replace");
            done(res, res.shutdown ? "Ventilyator modulu dəyişdirildi. Cihaz soyuyandan sonra güc düyməsi ilə yandırın." : "Ventilyator modulu dəyişdirildi — hava axını bərpa olundu.");
        };
        if (!fans.length || reduce) return finish();
        swapping = true;
        for (const n of fans) n.classList.add("is-swapping");
        setTimeout(finish, 380);                                     // köhnə modul çıxdı → yenisi girərkən nasazlıq silinir
        setTimeout(() => { for (const n of fans) n.classList.remove("is-swapping"); }, 800);
    }
    function coolSec(dv) {
        const has = t => dv.faults?.some(f => f.type === t);
        if (!P() || (!has("fan-fail") && !has("airflow-blocked"))) return null;
        const out = [];
        if (has("fan-fail")) out.push(h("p", {class: "itl-rack-note is-bad"}, "Ventilyator modulu dayanıb (arxa paneldə FAN LED-i qırmızıdır) — cihaz qızır və bir azdan qoruyucu rejimdə sönəcək."),
            row(h("button", {type: "button", class: "itl-rack-btn is-primary", "data-fk": "fan", onClick: swapFan}, "Ventilyatoru dəyiş"), h("span", {class: "itl-rack-state"}, "isti dəyişmə — cihazı söndürmək lazım deyil")));
        if (has("airflow-blocked")) out.push(h("p", {class: "itl-rack-note is-bad"}, "Hava yolu bağlıdır: ön barmaqlığın qarşısı tutulub."),
            row(h("button", {type: "button", class: "itl-rack-btn", onClick: () => done({ok: P().clearFault({type: "airflow-blocked", dev: devId})}, "Hava yolu açıldı.")}, "Hava yolunu aç")));
        return sec("Soyutma", ...out);
    }

    function portSec(dv) {
        const port = selPort ? dv.ports.find(p => p.id === selPort) : null;
        if (!port) return sec("Port", h("p", {class: "itl-rack-note"}, ui.cable?.type ? "Kabeli taxmaq üçün paneldə porta klikləyin." : "Paneldə porta klikləyin: vəziyyəti, modulu və kabeli burada görünəcək."));
        const info = describePort(lab, dv, port);
        const kids = [h("strong", null, info.title), h("ul", {class: "itl-rack-pop__lines"}, info.lines.map(l => h("li", null, l)))];
        if ((port.media === "sfp" || port.media === "sfp+") && P()) {
            if (port.sfp) kids.push(row(h("button", {type: "button", class: "itl-rack-btn", onClick: () => done(P().removeSfp(devId, port.id), "Modul çıxarıldı.")}, "Modulu çıxar")));
            else if (!port.link) {
                const chips = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "Taxılacaq modul"});
                for (const [key, spec] of Object.entries(lab.sfps)) chips.append(chip(SFP_SHORT[key] || spec.title, false, () => done(P().insertSfp(devId, port.id, key), `${spec.title} taxıldı.`), {plain: true, title: spec.title}));
                kids.push(h("p", {class: "itl-rack-note"}, "Modul tax:"), chips);
            }
        }
        if (port.link) {
            kids.push(cablePanel(ui, port.link, () => refresh(), id => { ui.cable?.unplug ? ui.cable.unplug(id) : lab.disconnect(id); refresh(); }));
        }
        return sec("Port", ...kids);
    }

    function diskSec(dv) {
        const bays = dv.hw?.bays;
        if (!bays?.length) return null;
        const list = h("ul", {class: "itl-rack-list"});
        const srv = lab.server || {};
        const pull = slot => {
            const fn = srv.pullDisk || srv.hw?.pullDisk || srv.disk?.pull;
            if (fn) { const r = fn(devId, slot); lab.changed("disk", {dev: devId, slot}); return r; }
            const bay = bays.find(b => b.slot === slot);
            bay.disk = null;
            lab.log(`${dv.name}: ${nth(slot)} yuvadan disk çıxarıldı.`, {level: "warn", dev: devId});
            lab.changed("disk", {dev: devId, slot});
            return {ok: true};
        };
        const insert = (slot, spec) => {
            const fn = srv.insertDisk || srv.hw?.insertDisk || srv.disk?.insert;
            if (fn) { const r = fn(devId, slot, {sizeGB: spec.sizeGB, type: spec.type}); lab.changed("disk", {dev: devId, slot}); return r; }
            const bay = bays.find(b => b.slot === slot);
            bay.disk = {id: `disk${lab.world.seq++}`, sizeGB: spec.sizeGB, type: spec.type, ok: true};
            lab.log(`${dv.name}: ${nth(slot)} yuvaya ${spec.label} taxıldı.`, {dev: devId});
            lab.changed("disk", {dev: devId, slot});
            return {ok: true};
        };
        for (const bay of bays) {
            const dk = bay.disk;
            const li = h("li", null, h("span", {class: ["itl-rack-dot", !dk ? "" : dk.ok === false ? "is-err" : "is-ok"]}), h("strong", null, `Yuva ${bay.slot}`));
            if (dk) {
                li.append(h("span", null, `${dk.type === "ssd" ? "SSD" : "HDD"} ${dk.sizeGB >= 1000 ? `${num(dk.sizeGB / 1000, dk.sizeGB % 1000 ? 1 : 0)} TB` : `${dk.sizeGB} GB`}${dk.ok === false ? " — nasaz" : ""}`),
                    h("button", {type: "button", class: "itl-rack-btn", onClick: () => done(pull(bay.slot), `Yuva ${bay.slot}: disk çıxarıldı.`)}, "Çıxar"));
            } else {
                const chips = h("span", {class: "itl-rack-chips", role: "group", "aria-label": `Yuva ${bay.slot}-a disk tax`});
                for (const spec of DISKS) chips.append(chip(spec.label, false, () => done(insert(bay.slot, spec), `Yuva ${bay.slot}: ${spec.label} taxıldı.`), {plain: true}));
                li.append(h("span", null, "boş"), chips);
            }
            list.append(li);
        }
        return sec("Disk yuvaları (isti dəyişmə)", list, h("p", {class: "itl-rack-note"}, "İşləyən serverdən disk çıxarmaq olar — RAID massivi buna necə reaksiya verəcək, «Ekran» və «BMC» tablarında görünür."));
    }

    function mountSec(dv) {
        const model = lab.model(dv);
        if (!model?.rack || !P()) return null;
        const racks = Object.values(lab.world.racks);
        if (!racks.length) return sec("Rəfdə yeri", h("p", {class: "itl-rack-note"}, "Otaqda rəf yoxdur."));
        const kids = [];
        const cur = dv.place?.rack ? `${lab.world.racks[dv.place.rack]?.name || dv.place.rack}, ${dv.place.u ? `U${dv.place.u}${model.rack.u > 1 ? `–U${dv.place.u + model.rack.u - 1}` : ""}` : "yan dirək (0U)"}${model.rack.depth === "short" ? (dv.place.side === "rear" ? " · arxa tərəf" : dv.place.u ? " · ön tərəf" : "") : ""}` : "quraşdırılmayıb (stenddədir)";
        kids.push(kv("Hazırkı yer", cur), kv("Ölçü", `${model.rack.u}U · ${model.rack.depth === "short" ? "qısa" : "tam dərinlik"}${model.weightKg ? ` · ${num(model.weightKg, 1)} kq` : ""}`));
        if (!mountRack || !lab.world.racks[mountRack]) mountRack = dv.place?.rack || racks[0].id;
        if (racks.length > 1) {
            const rc = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "Rəf"});
            for (const r of racks) rc.append(chip(r.name, mountRack === r.id, () => { mountRack = r.id; sideSig = ""; refresh(); }));
            kids.push(rc);
        }
        const sides = model.rack.depth === "short" ? [["front", "ön"], ["rear", "arxa"]] : [["front", ""]];
        for (const [sd, label] of sides) {
            const free = P().freeUnits(mountRack, {h: model.rack.u, side: model.rack.depth === "short" ? sd : "both", ignore: devId});
            const box = h("div", {class: "itl-rack-ulist", role: "listbox", "aria-label": `Boş vahidlər${label ? ` (${label} tərəf)` : ""}`});
            for (const u of [...free].reverse()) {
                const here = dv.place?.rack === mountRack && dv.place.u === u && (dv.place.side || "front") === sd;
                box.append(h("button", {type: "button", role: "option", class: ["itl-rack-ubtn", here && "is-on"], "aria-selected": String(here), disabled: here ? true : null,
                    onClick: () => { const res = P().mount(devId, mountRack, u, {side: sd}); done(res, `${dv.name} → U${u}`); for (const w of res.warnings || []) say(P().issueText(w), "warn"); ui.flag?.("mount"); }}, `U${u}`));
            }
            kids.push(h("p", {class: "itl-rack-note"}, `Boş vahidlər${label ? ` — ${label} tərəf` : ""} (yuxarıdan aşağı):`), free.length ? box : h("p", {class: "itl-rack-note is-bad"}, "Bu rəfdə uyğun boş yer yoxdur."));
        }
        if (dv.kind === "pdu") {
            kids.push(row(...["left", "right"].map(sd => h("button", {type: "button", class: "itl-rack-btn", disabled: P().fits(devId, mountRack, 0, {side: sd}).ok ? null : true,
                onClick: () => done(P().mount(devId, mountRack, 0, {side: sd}), `${dv.name} → ${sd === "left" ? "sol" : "sağ"} yan dirək`)}, `Şaquli: ${sd === "left" ? "sol" : "sağ"} dirək (0U)`))));
        }
        if (dv.place?.rack) kids.push(row(h("button", {type: "button", class: "itl-rack-btn", onClick: () => { const res = P().unmount(devId); done(res, `${dv.name} rəfdən çıxarıldı.`); for (const w of res.warnings || []) say(P().issueText(w), "warn"); }}, "Rəfdən çıxar"),
            h("button", {type: "button", class: "itl-rack-btn", onClick: () => { ui.showView?.("room"); ui.room?.focus(devId); }}, "Otaqda göstər")));
        return sec("Rəfdə yeri", ...kids);
    }

    function passportSec(dv) {
        const model = lab.model(dv) || {};
        const mac = dv.ports.find(p => p.mac)?.mac;
        return sec("Pasport", kv("Model", model.title || dv.model), kv("Seriya №", serialOf(dv)), mac ? kv("MAC (ilk port)", mac) : null,
            h("ul", {class: "itl-rack-legend", "aria-label": "LED-lərin mənası"}, LEGEND.map(([st, text]) => h("li", null, h("span", {class: "itl-rack-dot", "data-s": st}), text))));
    }

    function buildSide() {
        const dv = dev();
        const held = side.contains(document.activeElement) ? document.activeElement.getAttribute("data-fk") : null;   // fokus itməsin
        clear(side);
        for (const part of [powerSec(dv), coolSec(dv), portSec(dv), diskSec(dv), mountSec(dv), passportSec(dv)]) if (part) side.append(part);
        if (held) [...side.querySelectorAll("[data-fk]")].find(n => n.getAttribute("data-fk") === held)?.focus?.();
    }

    function refresh() {
        const dv = dev();
        if (!alive || !dv) return;
        const next = structSig(dv, lab);
        if (next !== sig) { sig = next; buildFaces(); }
        for (const g of roots) applyState(g, lab, dv, {selected: false});
        for (const n of faces.querySelectorAll(".itl-rack-port[data-sel]")) n.removeAttribute("data-sel");
        if (selPort) for (const n of faces.querySelectorAll(".itl-rack-port")) if (n.getAttribute("data-port") === selPort) n.setAttribute("data-sel", "1");
        const c = ui.cable;
        for (const n of faces.querySelectorAll(".itl-rack-port[data-armed]")) n.removeAttribute("data-armed");
        if (c?.from?.dev === devId) for (const n of faces.querySelectorAll(".itl-rack-port")) if (n.getAttribute("data-port") === c.from.port) n.setAttribute("data-armed", "1");
        const sp = selPort ? dv.ports.find(p => p.id === selPort) : null;
        const ss = [next, selPort, dv.power.on, dv.power.fed, dv.power.tripped, JSON.stringify(dv.faults), dv.cfg?.feed, c?.type, P()?.watts(devId), P()?.temp(devId), mountRack,
            sp ? describePort(lab, dv, sp).lines.join("/") : "", sp?.link ? JSON.stringify(lab.world.links[sp.link]) : "", JSON.stringify(P()?.powerPath(devId) || []),
            P() ? JSON.stringify(P().load(devId)) : "", Object.keys(lab.world.racks).map(r => P()?.freeUnits(r).length).join(",")].join("|");
        const typing = document.activeElement?.matches?.("input") && side.contains(document.activeElement);
        if (ss !== sideSig && !typing) { sideSig = ss; buildSide(); }
    }

    function activate(target) {
        const port = target.closest(".itl-rack-port");
        if (port) {
            const pid = port.getAttribute("data-port");
            if (ui.cable?.type || ui.cable?.sfp) { ui.cable.click(devId, pid); return refresh(); }
            selPort = selPort === pid ? null : pid;
            return refresh();
        }
        if (target.closest("[data-act]")) { P()?.press(devId); ui.flag?.("power-button"); return refresh(); }
        const psu = target.closest("[data-psu]");
        if (psu && P()) {
            const id = psu.getAttribute("data-psu"), out = dev().power.psus?.[id]?.present === false;
            return done(out ? P().insertPsu(devId, id) : P().pullPsu(devId, id), out ? `${id.toUpperCase()}: yeni blok taxıldı.` : `${id.toUpperCase()} çıxarıldı.`);
        }
    }
    d.on(faces, "click", ev => activate(ev.target));
    d.on(faces, "keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); activate(ev.target); } });
    d.add(ui.on ? ui.on("cable", () => refresh()) : ui.cable?.subscribe?.(() => refresh()));
    refresh();
    return {refresh, focus() { faces.querySelector(".itl-rack-port")?.focus?.(); }, dispose() { alive = false; d.dispose(); root.remove(); }};
}
