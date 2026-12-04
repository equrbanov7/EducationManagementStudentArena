// İT laboratoriyası — fiziki qatın tapşırıq yoxlamaları (lab.checks):
//   mounted   {dev, rack?, u?, side?}        cihaz rəfdədir (istəyə görə konkret rəf / alt vahid / tərəf)
//   powered   {dev, redundant?: true}        cihaz yandırılıb və qidalıdır; redundant → iki PSU müstəqil mənbələrdədir
//   rackok    {rack}                         üst-üstə düşmə yox, qida limiti aşılmayıb, hava axını qaydaları keçir
//   cablekind {link | a, b, cable}           a↔b arasında göstərilən növ kabel var (a/b: "dev:port" və ya devId)
//   labeled   {a, b} | {link}                kabelin etiketi yazılıb
import * as R from "./physical_rack.js";
import {parseEnd} from "./world.js";

/** a↔b arasındakı linklər (a/b: "dev:port" | devId | {dev,port}); patch paneldən keçən kanal da sayılır. */
export function linksBetween(lab, a, b) {
    const ea = parseEnd(a), eb = parseEnd(b);
    const hit = (end, want) => end.dev === want.dev && (!want.port || end.port === want.port);
    const out = [];
    for (const link of Object.values(lab.world.links)) {
        if ((hit(link.a, ea) && hit(link.b, eb)) || (hit(link.a, eb) && hit(link.b, ea))) out.push(link);
    }
    if (out.length || !lab.physical) return out;
    const from = lab.world.devices[ea.dev];
    for (const port of from?.ports || []) {                         // birbaşa link yoxdur → patch panel kanalı
        if (ea.port && port.id !== ea.port) continue;
        if (!port.link) continue;
        const tr = lab.physical.trace(ea.dev, port.id);
        if (tr.end && hit(tr.end, eb) && tr.links.length > 1) for (const id of tr.links) out.push(lab.world.links[id]);
    }
    return out;
}

export function registerChecks(lab) {
    const name = id => lab.world.devices[id]?.name || id;

    lab.checks.register("mounted", (_, c) => {
        const dev = lab.world.devices[c.dev];
        if (!dev) return {ok: false, detail: `Cihaz yoxdur: ${c.dev}`};
        if (!R.isMounted(dev)) return {ok: false, detail: `${dev.name} rəfə quraşdırılmayıb.`};
        if (c.rack && dev.place.rack !== c.rack) return {ok: false, detail: `${dev.name} başqa rəfdədir.`};
        if (c.u !== undefined && dev.place.u !== c.u) return {ok: false, detail: `${dev.name} U${dev.place.u}-dədir, U${c.u} gözlənilir.`};
        if (c.side && (dev.place.side || "front") !== c.side) return {ok: false, detail: `${dev.name} rəfin o biri tərəfindədir.`};
        if (c.maxU !== undefined && dev.place.u > c.maxU) return {ok: false, detail: `${dev.name} çox yuxarıdadır (U${dev.place.u}).`};
        return {ok: true, detail: `${dev.name}: ${lab.world.racks[dev.place.rack]?.name || dev.place.rack}, U${dev.place.u}`};
    });

    lab.checks.register("powered", (_, c) => {
        const dev = lab.world.devices[c.dev];
        if (!dev) return {ok: false, detail: `Cihaz yoxdur: ${c.dev}`};
        lab.physical.recompute();
        if (dev.power.fed !== true) return {ok: false, detail: `${dev.name}: qida gəlmir — güc kabelini, PDU-nu və xətti yoxlayın.`};
        if (!dev.power.on) return {ok: false, detail: `${dev.name}: qida var, amma cihaz yandırılmayıb.`};
        if (c.redundant) {
            const paths = lab.physical.powerPath(c.dev).filter(p => !p.poe);
            if (paths.length < 2) return {ok: false, detail: `${dev.name}: cihazın cəmi bir qida bloku var.`};
            if (!lab.physical.redundant(c.dev)) {
                const live = paths.filter(p => p.live && !p.implicit);
                return {ok: false, detail: live.length < 2
                    ? `${dev.name}: yalnız bir qida bloku canlıdır — ikincisini müstəqil mənbəyə taxın.`
                    : `${dev.name}: iki qida bloku eyni mənbədən (PDU/UPS/xətt) qidalanır — bu ehtiyat sayılmır.`};
            }
        }
        return {ok: true, detail: `${dev.name}: qidalıdır${c.redundant ? " (ehtiyatlı)" : ""}.`};
    });

    lab.checks.register("rackok", (_, c) => {
        const rackId = c.rack || Object.keys(lab.world.racks)[0];
        const rack = lab.world.racks[rackId];
        if (!rack) return {ok: false, detail: `Rəf yoxdur: ${rackId}`};
        lab.physical.recompute();
        const over = R.overlaps(lab, rackId);
        if (over.length) return {ok: false, detail: `${rack.name}: ${name(over[0][0])} və ${name(over[0][1])} üst-üstə düşür.`};
        for (const dev of R.devicesIn(lab, rackId)) {
            if (dev.kind !== "pdu" && dev.kind !== "ups") continue;
            const l = lab.physical.load(dev.id);
            if (dev.power.tripped) return {ok: false, detail: `${dev.name}: avtomat açılıb.`};
            if (l.pct > 100) return {ok: false, detail: `${dev.name}: yük ${l.pct} % — limit aşılıb.`};
            if (c.maxLoadPct && l.pct > c.maxLoadPct) return {ok: false, detail: `${dev.name}: yük ${l.pct} % (hədd ${c.maxLoadPct} %).`};
        }
        const th = lab.physical.thermal(rackId);
        if (th.level !== "ok") return {ok: false, detail: `${rack.name}: giriş havası ${String(th.inletC).replace(".", ",")} °C — boşluqları boş panellə bağlayın / yükü azaldın.`};
        if (th.hotspots.length) return {ok: false, detail: `${name(th.hotspots[0].dev)}: ${th.hotspots[0].tempC} °C — qızır.`};
        for (const dev of R.devicesIn(lab, rackId)) {
            if (dev.faults?.some(f => f.type === "thermal-shutdown" || f.type === "fan-fail" || f.type === "airflow-blocked")) {
                return {ok: false, detail: `${dev.name}: soyutma nasazlığı var.`};
            }
            if (c.heavyLow !== false && R.heavyTooHigh(lab, dev)) {
                return {ok: false, detail: `${dev.name}: ağır cihaz yuxarıdadır (U${dev.place.u}) — aşağı vahidlərə köçürün.`};
            }
        }
        return {ok: true, detail: `${rack.name}: qaydasındadır.`};
    });

    lab.checks.register("cablekind", (_, c) => {
        const links = c.link ? [lab.world.links[c.link]].filter(Boolean) : linksBetween(lab, c.a, c.b);
        if (!links.length) return {ok: false, detail: "Bu iki nöqtə arasında kabel yoxdur."};
        const want = [].concat(c.cable);
        const bad = links.find(l => !want.includes(l.cable));
        if (bad) return {ok: false, detail: `Kabel növü səhvdir: ${lab.cables[bad.cable]?.title || bad.cable}.`};
        if (c.ok) {
            const issues = links.flatMap(l => lab.physical.cableIssues(l.id));
            if (issues.length) return {ok: false, detail: lab.physical.issueText(issues[0])};
        }
        return {ok: true, detail: lab.cables[links[0].cable]?.title || links[0].cable};
    });

    lab.checks.register("labeled", (_, c) => {
        const links = c.link ? [lab.world.links[c.link]].filter(Boolean) : linksBetween(lab, c.a, c.b);
        if (!links.length) return {ok: false, detail: "Bu iki nöqtə arasında kabel yoxdur."};
        const bare = links.find(l => !String(l.label || "").trim());
        if (bare) return {ok: false, detail: "Kabelin etiketi yazılmayıb."};
        if (c.matches && !links.some(l => new RegExp(c.matches, "i").test(l.label))) return {ok: false, detail: `Etiket gözlənilən formata uyğun deyil: ${links[0].label}`};
        return {ok: true, detail: `Etiket: ${links[0].label}`};
    });
}
