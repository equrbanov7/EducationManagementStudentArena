// İT laboratoriyası · «Yekun layihə» — başsız istinad həlli, mərhələlər üzrə (hər mərhələ = bir tapşırıq).
// Hər funksiya yalnız istifadəçinin də edə biləcəyi əməlləri edir: rəfə qoymaq, kabel taxmaq, düymə basmaq,
// CLI / Linux konsolu, ATS və AP panelləri, telefon menyusu. Mərhələlər ayrıca da çağırıla bilir (sınaq skriptləri
// birini buraxıb qalanlarının hələ də keçdiyini yoxlayır).
import * as D from "./it_campus_data.js";

const linkAt = (lab, dev, port) => Object.values(lab.world.links).find(l => (l.a.dev === dev && l.a.port === port) || (l.b.dev === dev && l.b.port === port)) || null;

/** M1 — montaj, A/B qida, UPS, PSU-lar, düymələr, boş panellər. */
export function stepRoom(lab) {
    const P = lab.physical;
    for (const [id, u] of D.MOUNTS) P.mount(id, D.RACK, u);
    P.mount("pdua", D.RACK, 0, {side: "left"});
    P.mount("pdub", D.RACK, 0, {side: "right"});
    P.setFeed("ups1", "A");
    P.setPower("ups1", true);
    lab.connect({dev: "pdua", port: "in"}, {dev: "ups1", port: "out1"}, "power-c13");
    P.setFeed("pdub", "B");
    for (const [dev, psu, pdu, out] of D.POWER) lab.connect({dev, port: psu}, {dev: pdu, port: out}, "power-c13");
    for (const id of ["core", "acc", "fw", "pbx"]) P.setPower(id, true);
    P.fillBlanks(D.RACK);
    P.recompute();
    lab.server.power("srv", "on");                 // RAID hazırdır, ISO qoşulub → quraşdırıcı açılır
    lab.server.fastForward("srv");
    lab.changed("power");
}

/** M2 — kabellər (uplink optika, patch, server) və VLAN/SVI konfiqi. */
export function stepCampus(lab) {
    const P = lab.physical;
    P.insertSfp("core", "Te0/1", "sfp-sx");
    P.insertSfp("acc", "Gi0/25", "sfp-sx");
    lab.connect({dev: "core", port: "Te0/1"}, {dev: "acc", port: "Gi0/25"}, "fiber-mm", {len: 3, label: "CORE-01 Te0/1 ↔ SW-ACC-1 Gi0/25"});
    D.OUTLETS.forEach((o, i) => lab.connect({dev: "pp1", port: String(i + 1)}, {dev: "acc", port: `Gi0/${i + 1}`}, "cat6", {len: 1, label: `PP-01/${i + 1}`}));
    lab.connect({dev: "srv", port: "eno1"}, {dev: "core", port: "Gi0/1"}, "cat6", {len: 2});
    lab.connect({dev: "pbx", port: "lan"}, {dev: "acc", port: "Gi0/20"}, "cat6", {len: 1});
    lab.run("core", D.CLI_CORE_NET);
    lab.run("acc", D.CLI_ACC_NET);
    lab.changed("cfg");
}

/** M3 — Linux quraşdırılması, veb + DNS, işçilər üçün DHCP. */
export function stepServices(lab) {
    const S = lab.server;
    const res = S.install("srv", D.INSTALL);
    if (!res.ok) throw new Error(`it_campus: quraşdırma alınmadı — ${res.detail || res.error}`);
    S.bmc.eject("srv");
    S.power("srv", "reset");
    S.fastForward("srv");
    S.sh("srv", D.SH_SERVICES);
    lab.run("core", D.CLI_CORE_DHCP);
    for (const o of D.STAFF) lab.run(o.id, ["ipconfig /renew"]);
    lab.changed("cfg");
}

/** M4 — provayder xətti, FW-01 (zonalar, PAT, WAN ACL), nüvədən çıxış, SSH yalnız idarəetmədən. */
export function stepInternet(lab) {
    lab.connect({dev: "fw", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6", {len: 5, label: "Provayder xətti"});
    lab.connect({dev: "fw", port: "Gi0/1"}, {dev: "core", port: "Gi0/24"}, "cat6", {len: 1});
    lab.run("fw", D.CLI_FW);
    lab.run("fw", D.CLI_FW_SSH);
    lab.run("core", D.CLI_CORE_EDGE);
    lab.run("acc", D.CLI_ACC_SSH);
    lab.changed("cfg");
}

/** M5 — AP və telefon portları, tələbə/səs hovuzları, tələbə ACL-i, SSID, ATS, telefonlar. */
export function stepWireless(lab) {
    lab.run("acc", D.CLI_ACC_EDGE);
    lab.run("core", D.CLI_CORE_EDGE_SVC);
    lab.pc.ap.setSsid("ap1", {name: D.SSID.name, security: "wpa2", psk: D.SSID.psk, vlan: 20, isolate: true});
    for (const [id] of D.LAPTOPS) lab.pc.wifiConnect(id, D.SSID.name, D.SSID.psk);
    lab.pc.setStatic("pbx", {ip: D.PBX_IP, mask: 24, gateway: D.GW[30]});
    if (!linkAt(lab, "pbx", "fxo1")) lab.connect({dev: "pbx", port: "fxo1"}, {dev: "pstn1", port: "line1"}, "phone-rj11");
    const X = lab.voice.pbx;
    for (const p of D.PHONES) X.addExtension("pbx", {num: p.ext, name: p.who, secret: p.secret});
    X.setGroup("pbx", D.PBX_PLAN.group);
    X.setTrunk("pbx", D.PBX_PLAN.trunk);
    X.setDialplan("pbx", {inbound: D.PBX_PLAN.inbound});
    lab.pc.refresh();
    for (const p of D.PHONES) lab.voice.setSip(p.id, {server: "", ext: p.ext, secret: p.secret});
    lab.voice.settle();
    lab.changed("cfg");
}

/** M6 — hər şəbəkə cihazında write memory, server xidmətləri açılışda qalxır. */
export function stepHandover(lab) {
    for (const id of D.NOS) lab.run(id, D.CLI_SAVE);
    lab.server.sh("srv", D.SH_HANDOVER);
    lab.changed("cfg");
}

export const STEPS = [stepRoom, stepCampus, stepServices, stepInternet, stepWireless, stepHandover];

export function solveAll(lab, skip = -1) {
    STEPS.forEach((fn, i) => { if (i !== skip) fn(lab); });
}
