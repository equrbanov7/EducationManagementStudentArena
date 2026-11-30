// Riyaziyyat · Xətti funksiya — «Nöqtələrlə qur» rejiminin paneli: qiymətlər cədvəli, yoxlama
// (y = kx + b hər x üçün dəqiq ödənməlidir) və klaviatura alternativi (x sütunu + y sürgüsü).
import {TABLE_FNS, tableXs} from "./linear_cards.js";

export function createTablePanel({ctx, st, D, onSolved, onChange}) {
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    const tfn = () => TABLE_FNS[st.tbl.fn % TABLE_FNS.length];
    const sec = ctx.side.section("Qiymətlər cədvəli", {note: "Hər x sütununa klikləyin və nöqtəni lazımi hündürlüyə sürükləyin. Sonra yoxlayın."});
    const target = sec.note("", "key");
    const table = sec.el("table", "lab-table");
    sec.host.append(table);
    const keys = sec.row();      // klaviatura: sütun seçimi + y sürgüsü
    let sel = 0, ySlider = null, xChips = null;
    const row = sec.row();
    row.button({label: "Yoxla", kind: "primary", onClick: () => check()});
    row.button({label: "Yeni funksiya", onClick: () => { st.tbl.fn = (st.tbl.fn + 1 + Math.floor(Math.random() * (TABLE_FNS.length - 1))) % TABLE_FNS.length; clear(); }});
    row.button({label: "Təmizlə", onClick: () => clear()});

    function render() {
        const f = tfn(), xs = tableXs(f), t = st.tbl;
        target.set(`Funksiya: ${D.eqText(f.k, f.b)}. Cədvəli qrafikdə doldurun.`);
        const mk = (head, cells, colored) => {
            const tr = document.createElement("tr");
            const th = document.createElement("th"); th.textContent = head; tr.append(th);
            cells.forEach((c, i) => {
                const td = document.createElement("td"); td.textContent = c;
                if (colored) { const ok = t.ok[i]; td.style.color = ok === true ? "#166534" : ok === false ? "#b91c1c" : ""; td.style.fontWeight = "750"; }
                tr.append(td);
            });
            return tr;
        };
        table.replaceChildren(mk("x", xs.map(x => D.fmtN(x))),
            mk("y", xs.map((x, i) => (t.ys[i] == null ? "?" : D.fmtN(t.ys[i]) + (t.ok[i] === true ? " ✓" : t.ok[i] === false ? " ✗" : ""))), true));
        sel = Math.min(sel, xs.length - 1);
        if (!xChips || xChips.n !== xs.join()) {
            keys.host.replaceChildren();
            xChips = keys.chips({label: "Sütun (klaviatura ilə)", options: xs.map((x, i) => ({value: i, label: `x = ${D.fmtN(x)}`})), value: sel,
                onChange: v => { sel = v; ySlider.set(st.tbl.ys[v] ?? 0); }});
            xChips.n = xs.join();
            ySlider = keys.slider({label: "Seçilmiş nöqtənin y-i", min: -10, max: 10, step: 0.5, value: st.tbl.ys[sel] ?? 0, format: v => D.fmtN(v),
                onInput: v => { st.tbl.ys[sel] = v; st.tbl.ok[sel] = null; st.tbl.reveal = 0; render(); }, onChange: () => onChange()});
        }
        xChips.set(sel);
    }
    function clear() { Object.assign(st.tbl, {ys: [], ok: [], reveal: 0}); render(); onChange(); }
    function check() {
        const f = tfn(), xs = tableXs(f), t = st.tbl;
        const missing = xs.filter((x, i) => t.ys[i] == null).length;
        if (missing) { ctx.toast(`Hələ ${missing} nöqtə qoyulmayıb — hər x sütununa klikləyin.`, {kind: "warn"}); return; }
        t.ok = xs.map((x, i) => near(t.ys[i], f.k * x + f.b));
        const good = t.ok.filter(Boolean).length;
        render();
        if (good === xs.length) {
            t.reveal = 0.01;
            ctx.toast("Əla! Bütün nöqtələr düzdür — onlar bir düz xətt üzərindədir.", {kind: "ok"});
            ctx.sound?.play("ding");
            onSolved(f);
        } else {
            const i = t.ok.indexOf(false);
            ctx.toast(`${good} / ${xs.length} düzdür. Qırmızı nöqtəni yoxlayın: x = ${D.fmtN(xs[i])} üçün y = ${D.numText(f.k)}·(${D.fmtN(xs[i])}) ${f.b < 0 ? "−" : "+"} ${D.numText(Math.abs(f.b))}.`, {kind: "warn"});
            ctx.sound?.play("error");
        }
        ctx.announce(`${good} nöqtə düzdür`);
        onChange();
    }
    /** Səhnədə nöqtə sürüklənəndə həmin sütunu seçilmiş et. */
    function focus(i) { sel = i; if (ySlider) ySlider.set(st.tbl.ys[i] ?? 0); xChips?.set(i); }
    return {sec, render, clear, check, focus};
}
