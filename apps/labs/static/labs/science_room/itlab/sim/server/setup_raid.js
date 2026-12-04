// SERVER — RAID kontrollerinin konfiqurasiya utiliti (POST-da F10). Dəyişikliklər DƏRHAL tətbiq olunur (real
// kontroller utilitləri kimi); çıxışda sistem yenidən başlayır.
import {openDialog, newState} from "./tui.js";
import * as R from "./raid.js";
import {startPost, volumeLoss} from "./boot.js";
import {gb} from "./util.js";

const LEVEL_OPTS = [0, 1, 5, 6, 10].map(v => ({v, label: R.LEVELS[v].name}));
const TOLERANCE = {0: "none — any disk failure destroys the volume", 1: "1 disk", 5: "1 disk", 6: "2 disks", 10: "1 disk per mirror pair"};

export function openRaid(lab, dev) {
    const st = newState(RAIDUTIL, "main");
    st.values = {level: 1};
    dev.os.ui = {app: "raid", st};
}

function pdRows(dev) {
    return dev.hw.bays.map(b => {
        const role = R.diskRole(dev, b.slot);
        return [`Bay ${b.slot}`, b.disk ? `${gb(b.disk.sizeGB)} ${b.disk.type.toUpperCase()}` : "—", b.disk ? b.disk.model : "", role.label];
    });
}
function vdRows(dev) {
    return dev.hw.raid.arrays.map(a => [a.name, R.LEVELS[a.level]?.name || String(a.level), gb(a.sizeGB), `Bays ${a.disks.join(",")}`,
        a.state === "rebuilding" ? `Rebuilding ${Math.floor(a.progress)}%` : a.state[0].toUpperCase() + a.state.slice(1)]);
}
const selectedSlots = (dev, st) => dev.hw.bays.filter(b => st.values[`d${b.slot}`]).map(b => b.slot);

export const RAIDUTIL = {
    theme: "raid", nav: "menu",
    title: () => "StorCore RAID Configuration Utility v4.20",
    order: ["main", "create", "delete", "spare", "pd"],
    pages: {
        main: {
            title: "Main Menu", help: "Create a virtual disk before installing an operating system — the OS sees virtual disks, not physical drives.",
            widgets: ctx => {
                const {dev} = ctx, rows = vdRows(dev);
                return [
                    {t: "info", lines: [`Controller: StorCore H740 (2 GB cache, battery OK)    Physical disks: ${dev.hw.bays.filter(b => b.disk).length}/${dev.hw.bays.length}    Virtual disks: ${rows.length}`]},
                    rows.length ? {t: "table", head: ["VD", "Level", "Capacity", "Members", "State"], rows} : {t: "info", lines: ["No virtual disks configured."], cls: "warn"},
                    {t: "sep"},
                    {t: "action", id: "go-create", label: "Create Virtual Disk"},
                    {t: "action", id: "go-delete", label: "Delete Virtual Disk", disabled: !rows.length},
                    {t: "action", id: "go-spare", label: "Manage Hot Spares"},
                    {t: "action", id: "go-pd", label: "View Physical Disks"},
                    {t: "sep"},
                    {t: "action", id: "exit", label: "Exit and Restart"},
                ];
            },
        },
        create: {
            title: "Create Virtual Disk", help: "Space selects a disk. Usable capacity is limited by the smallest member disk.",
            widgets: (ctx, st) => {
                const {dev} = ctx, free = new Set(R.freeSlots(dev));
                const slots = selectedSlots(dev, st).filter(s => free.has(s));
                const sizes = slots.map(s => dev.hw.bays.find(b => b.slot === s).disk.sizeGB);
                const err = R.validate(st.values.level, slots.length);
                return [
                    {t: "choice", id: "level", label: "RAID Level", options: LEVEL_OPTS, value: st.values.level, hint: R.LEVELS[st.values.level].note},
                    {t: "sep"},
                    {t: "info", lines: ["Physical disks:"]},
                    ...dev.hw.bays.map(b => {
                        const role = R.diskRole(dev, b.slot);
                        return {t: "check", id: `d${b.slot}`, label: `Bay ${b.slot}  ${b.disk ? `${gb(b.disk.sizeGB)} ${b.disk.type.toUpperCase()}`.padEnd(14) : "— empty —".padEnd(14)} ${role.label}`, value: !!st.values[`d${b.slot}`] && free.has(b.slot), disabled: !free.has(b.slot)};
                    }),
                    {t: "sep"},
                    {t: "info", cls: err ? "warn" : "ok", lines: [
                        `Selected: ${slots.length} disk(s)`,
                        err ? err.text : `Usable capacity: ${gb(R.capacity(st.values.level, sizes))}  (raw ${gb(sizes.reduce((a, b) => a + b, 0))})`,
                        `Fault tolerance: ${TOLERANCE[st.values.level]}`,
                    ]},
                    {t: "button", id: "create", label: "Create"},
                    {t: "button", id: "back", label: "Cancel"},
                ];
            },
        },
        delete: {
            title: "Delete Virtual Disk", help: "Deleting a virtual disk destroys ALL data on it, including an installed operating system.",
            widgets: ctx => [
                ...ctx.dev.hw.raid.arrays.map(a => ({t: "action", id: `del:${a.id}`, label: `${a.name}  ${R.LEVELS[a.level]?.name}  ${gb(a.sizeGB)}`, right: a.state})),
                !ctx.dev.hw.raid.arrays.length && {t: "info", lines: ["No virtual disks."]},
                {t: "sep"},
                {t: "button", id: "back", label: "Back"},
            ],
        },
        spare: {
            title: "Manage Hot Spares", help: "A global hot spare automatically replaces a failed member and starts the rebuild.",
            widgets: ctx => {
                const {dev} = ctx, free = new Set(R.freeSlots(dev)), spares = dev.hw.raid.spares;
                const list = dev.hw.bays.filter(b => free.has(b.slot) || spares.includes(b.slot));
                return [
                    ...list.map(b => ({t: "check", id: `s${b.slot}`, label: `Bay ${b.slot}  ${gb(b.disk.sizeGB)} ${b.disk.type.toUpperCase()}  — global hot spare`, value: spares.includes(b.slot)})),
                    !list.length && {t: "info", lines: ["No unconfigured good disks available."], cls: "warn"},
                    {t: "sep"},
                    {t: "button", id: "back", label: "Back"},
                ];
            },
        },
        pd: {
            title: "Physical Disks", help: "FAILED disks must be replaced (hot-swap). The rebuild starts automatically.",
            widgets: ctx => [
                {t: "table", head: ["Slot", "Size", "Model", "State"], rows: pdRows(ctx.dev)},
                {t: "sep"},
                {t: "button", id: "back", label: "Back"},
            ],
        },
    },
    keys: () => [{key: "up", label: "↑"}, {key: "down", label: "↓ Move"}, {key: "space", label: "Space Select"}, {key: "enter", label: "Enter OK"}, {key: "esc", label: "Esc Back"}],
    onChange(ctx, st, id, value) {
        const m = /^s(\d+)$/.exec(id);
        if (!m) return false;
        const res = R.setSpare(ctx.lab, ctx.dev, Number(m[1]), !!value);
        if (!res.ok) st.error = res.text || "";
        R.reconcile(ctx.lab, ctx.dev);
        return true;
    },
    onAction(ctx, st, id) {
        const {lab, dev} = ctx;
        if (id.startsWith("go-")) { st.page = id.slice(3); st.focus = null; return; }
        if (id === "back") { st.page = "main"; st.focus = null; return; }
        if (id === "exit") { openDialog(st, "exit", "Exit", ["Exit the RAID utility and restart the system?"], [{id: "yes", label: "Yes"}, {id: "no", label: "No"}]); return; }
        if (id === "create") {
            const res = R.create(lab, dev, {level: st.values.level, disks: selectedSlots(dev, st)});
            if (!res.ok) { st.error = res.text; return; }
            for (const b of dev.hw.bays) delete st.values[`d${b.slot}`];
            lab.log(`${dev.name}: ${res.array.name} yaradıldı — ${R.LEVELS[res.array.level].name}, ${gb(res.array.sizeGB)}`, {dev: dev.id});
            openDialog(st, "created", "Virtual Disk Created", [`${res.array.name}: ${R.LEVELS[res.array.level].name}, ${gb(res.array.sizeGB)} usable.`, "Fast initialization completed. The disk is ready for use."]);
            st.page = "main"; st.focus = null;
            return;
        }
        if (id.startsWith("del:")) {
            const arr = dev.hw.raid.arrays.find(a => a.id === id.slice(4));
            if (!arr) return;
            const hasOs = dev.os.installed?.vol === arr.id;
            openDialog(st, id, "Delete Virtual Disk", [`All data on ${arr.name} will be permanently lost.`, hasOs ? "WARNING: this virtual disk contains the installed operating system!" : "Continue?"], [{id: "yes", label: "Delete"}, {id: "no", label: "Cancel"}], {focus: 1});
        }
    },
    onDialog(ctx, st, dlg, button) {
        const {lab, dev} = ctx;
        if (button !== "yes") return;
        if (dlg === "exit") { startPost(lab, dev); return; }
        if (dlg.startsWith("del:")) {
            const res = R.remove(lab, dev, dlg.slice(4));
            if (res.ok) volumeLoss(lab, dev, [res.array.id]);
            st.page = "main"; st.focus = null;
        }
    },
    onKey(ctx, st, key) {
        if (key !== "esc") return false;
        if (st.page === "main") RAIDUTIL.onAction(ctx, st, "exit");
        else { st.page = "main"; st.focus = null; }
        return true;
    },
};
