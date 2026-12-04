// İT laboratoriyası · «Virtuallaşdırma: hypervisor və VM-lər» (səviyyə 3, server).
// SRV-2U (HV-01, 128 GB RAM, RAID 10 hazırdır) rəfdədir, amma BIOS-da VT söndürülüb — vHost quraşdırıcısı realist
// səhvlə dayanır. Hostun uplink portu kommutatorda access VLAN 99-dadır (yalnız idarəetmə). Tələbə VT-ni açır, vHost-u
// quraşdırır, statik idarəetmə ünvanı verir, VLAN 10/20 üçün port qrupları yaradır və kommutator portunu trunk edir,
// resurs limitləri daxilində (təchizatçının «128 GB RAM» tələbi tələdir) WEB01 və DB01 yaradır, WEB01-ə Linux qurur,
// ona WEB VLAN-ında ünvan verir və yeniləmədən əvvəl snapshot götürür.
const HV = "hv1", CORE = "core", PC = "pcIt";
const MGMT_IP = "10.50.99.11", MGMT_GW = "10.50.99.1", HV_PASS = "Sirvan2026hv";
const WEB_IP = "10.50.10.21", WEB_GW = "10.50.10.1", DNS = "198.51.100.53";
const SPEC = {web: {name: "WEB01", vlan: 10, vcpu: 4, ramGB: 16, diskGB: 80}, db: {name: "DB01", vlan: 20, vcpu: 8, ramGB: 64, diskGB: 500}};
const MIN_FREE_GB = 16;

const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (r, text, ping) => ({ok: !!r.ok, text, detail: r.ok ? "" : r.detail || text, ...(ping && !r.ok ? {ping} : {})});
const vmsOf = lab => Object.values(lab.world.devices).filter(d => d.kind === "vm" && d.place?.host === HV);
const vmNamed = (lab, name) => vmsOf(lab).find(v => v.name.toLowerCase() === name.toLowerCase()) || null;
const hvUp = lab => lab.dev(HV)?.os?.distro === "vhost" && lab.dev(HV)?.os?.state === "running";
/** VM-in port qrupunun VLAN-ı (qrup tapılmasa null). */
function vmVlan(lab, vm) {
    const vnet = vm.ports[0]?.vnet;
    const vs = (lab.dev(HV)?.cfg?.vswitches || []).find(v => v.id === vnet?.vswitch);
    const g = vs?.groups.find(x => x.name === vnet?.group);
    return g ? Number(g.vlan) : null;
}
const allowsVlan = (l2, v) => l2.allowed === "all" || l2.allowed === undefined || (Array.isArray(l2.allowed) && l2.allowed.map(Number).includes(v));

const RT_CLI = ["enable", "configure terminal", "hostname RT-SIRVAN",
    "interface gi0/0", "description Provayder", "ip address 203.0.113.40 255.255.255.0", "ip nat outside", "no shutdown",
    "interface gi0/1", "description CORE-SIRVAN", "ip address 10.50.0.1 255.255.255.252", "ip nat inside", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "ip route 10.50.0.0 255.255.0.0 10.50.0.2",
    "access-list 1 permit 10.50.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload", "end", "write memory"];
const CORE_CLI = ["enable", "configure terminal", "hostname CORE-SIRVAN", "ip routing",
    "vlan 10", "name WEB", "vlan 20", "name DB", "vlan 30", "name IT", "vlan 99", "name MGMT", "exit",
    "interface gi0/1", "description PC-IT", "switchport mode access", "switchport access vlan 30", "exit",
    "interface gi0/10", "description HV-01 eno1", "switchport mode access", "switchport access vlan 99", "exit",
    "interface gi0/22", "description HV-01 BMC", "switchport mode access", "switchport access vlan 99", "exit",
    "interface vlan 10", "ip address 10.50.10.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 20", "ip address 10.50.20.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 30", "ip address 10.50.30.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 99", "ip address 10.50.99.1 255.255.255.0", "no shutdown", "exit",
    "interface gi0/24", "no switchport", "ip address 10.50.0.2 255.255.255.252", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 10.50.0.1", "end", "write memory"];
const TRUNK_CLI = ["enable", "configure terminal", "interface gi0/10", "switchport mode trunk", "switchport trunk native vlan 99",
    "switchport trunk allowed vlan 10,20,99", "end", "write memory", "show interfaces trunk"];
const WEB_INSTALL = {hostname: "web01", user: "admin", pass: "Web2026parol", addr: `${WEB_IP}/24`, gw: WEB_GW, dns: DNS};

export default {
    id: "it_virtualization",
    title: "Virtuallaşdırma: hypervisor və VM-lər",
    goal: "Güclü serverdə virtuallaşdırmanı aktivləşdirib vHost hipervizorunu quraşdırın, idarəetmə şəbəkəsini və VLAN port qruplarını qurun, resurs limitləri daxilində iki VM yaradın, birinə Linux quraşdırıb şəbəkəyə çıxarın və yeniləmədən əvvəl snapshot götürün.",
    level: 3, minutes: 55, track: "server", mode: "build", startView: "room",
    brief: [
        "«Şirvan Logistika Mərkəzi» köhnə iki serverini (sayt və anbar bazası) bir güclü serverdə virtual maşınlara köçürür. Rəfdə HV-01 (SRV-2U: 2 × 16 nüvə, 128 GB RAM, səkkiz 1,2 TB disk; təchizatçı RAID 10 virtual diskini artıq yaradıb) qoşulub dayanır. BMC 10.50.99.12-dədir (admin / admin), vHost 8 ISO-su BMC-nin virtual mediasındadır.",
        `Şəbəkə: CORE-SIRVAN kommutatorunda VLAN 10 WEB (10.50.10.0/24), VLAN 20 DB (10.50.20.0/24), VLAN 30 IT (PC-IT), VLAN 99 MGMT (10.50.99.0/24); şlüzlər .1-dir, internetə RT-SIRVAN çıxarır, DNS ${DNS}. HV-01-in eno1 portu Gi0/10-a qoşulub. Hipervizorun idarəetmə ünvanı: ${MGMT_IP}/24, şlüz ${MGMT_GW}; root parolu ${HV_PASS}.`,
        `Virtual maşınlar: WEB01 — veb sayt, WEB VLAN-ında ${WEB_IP} (${SPEC.web.vcpu} vCPU, ${SPEC.web.ramGB} GB RAM, ${SPEC.web.diskGB} GB disk); DB01 — anbar bazası, DB VLAN-ında. Baza proqramının təchizatçısı məktubunda DB01 üçün «32 vCPU, 128 GB RAM, 500 GB disk» yazıb. İT rəhbəri Fərid Hacıyevin cavabı: «Host da 128 GB-dır. DB01-ə ən azı ${SPEC.db.vcpu} vCPU və ${SPEC.db.ramGB} GB verin, amma hər iki VM işləyəndə hostda ən azı ${MIN_FREE_GB} GB boş RAM qalsın — gələn ay üçüncü VM gəlir.»`,
        "WEB01-ə Linux Server 24 quraşdırıldıqdan sonra ilk iş sistem yeniləməsidir. Fərid müəllimin qaydası: «Yeniləmədən əvvəl həmişə snapshot — bir şey sınarsa, beş dəqiqəyə geri qayıdırıq.»",
    ],
    inventory: [{model: "srv-1u", count: 1}, {model: "sw-8", count: 1}],
    build(lab) {
        const S = lab.server;
        lab.rack("rack1", {name: "RƏF-DC", units: 24});
        lab.add("isp", {id: "isp1", name: "İnternet", pos: {x: 0, y: -380}});
        lab.add("rt-4g", {id: "rt1", name: "RT-SIRVAN", on: true, pos: {x: 0, y: -265}});
        lab.add("sw-l3-24x", {id: CORE, name: "CORE-SIRVAN", on: true, pos: {x: 0, y: -150}});
        lab.add("srv-2u", {id: HV, name: "HV-01", pos: {x: 0, y: 20}});
        lab.add("pc", {id: PC, name: "PC-IT", on: true, pos: {x: -280, y: 20}});
        lab.physical.mount("rt1", "rack1", 23);
        lab.physical.mount(CORE, "rack1", 22);
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: CORE, port: "Gi0/24"}, "cat6");
        lab.physical.mount(HV, "rack1", 8);
        lab.connect({dev: PC, port: "eth0"}, {dev: CORE, port: "Gi0/1"}, "cat6");
        lab.connect({dev: HV, port: "eno1"}, {dev: CORE, port: "Gi0/10"}, "cat6");
        lab.connect({dev: HV, port: "bmc"}, {dev: CORE, port: "Gi0/22"}, "cat6");
        lab.run("rt1", RT_CLI);
        lab.run(CORE, CORE_CLI);
        lab.pc.setStatic(PC, {ip: "10.50.30.50", mask: 24, gateway: "10.50.30.1", dns: [DNS]});
        // təchizatçıdan: disklər + RAID 10, BMC ünvanı; VT zavoddan söndürülüb, OS yoxdur
        S.provision(HV, {os: null, raid: {level: 10, disks: [0, 1, 2, 3]}, vt: false, bmc: {ip: "10.50.99.12", mask: "255.255.255.0", gateway: MGMT_GW}, iso: "vhost-8"});
        lab.log("HV-01: RAID 10 hazırdır, vHost 8 ISO-su BMC virtual mediasına qoşulub. Server sönülüdür.", {level: "info"});
    },
    fns: {
        mgmt(lab) {
            const m = lab.dev(HV)?.os?.hv?.mgmt;
            return verdict([
                {ok: hvUp(lab), text: "vHost işləyir", detail: hvUp(lab) ? "" : "HV-01-də vHost hələ işləmir."},
                {ok: !!m && !m.dhcp && m.ip === MGMT_IP && Number(m.mask) === 24 && m.gateway === MGMT_GW, text: `İdarəetmə: statik ${MGMT_IP}/24, şlüz ${MGMT_GW}`,
                    detail: !m ? "vHost quraşdırılmayıb." : m.dhcp ? "İdarəetmə şəbəkəsi DHCP-dədir (MGMT VLAN-ında DHCP server yoxdur) — DCUI-də (F2) statik ünvan verin." : `İdarəetmə ünvanı ${m.ip || "boş"}/${m.mask}, şlüz ${m.gateway || "yoxdur"} — ${MGMT_IP}/24, şlüz ${MGMT_GW} olmalıdır.`},
                item(lab.checks.run({type: "ping", from: PC, to: MGMT_IP}), `PC-IT → ${MGMT_IP} (ping)`, {from: PC, to: MGMT_IP}),
            ]);
        },
        net(lab) {
            const host = lab.dev(HV), items = [];
            if (!hvUp(lab)) return {ok: false, detail: "Əvvəlcə vHost-u quraşdırın — port qrupları hipervizorun virtual kommutatorundadır."};
            const linked = host.ports.filter(p => p.link && p.media !== "power" && p.role !== "bmc").map(p => p.id);
            for (const v of [SPEC.web.vlan, SPEC.db.vlan]) {
                const vs = (host.cfg.vswitches || []).find(x => x.groups.some(g => Number(g.vlan) === v));
                const up = vs && vs.uplinks.some(u => linked.includes(u));
                items.push({ok: !!up, text: `VLAN ${v} üçün port qrupu (uplink kommutatora qoşulub)`,
                    detail: !vs ? `Heç bir virtual kommutatorda VLAN ID ${v} olan port qrupu yoxdur.` : `«${vs.name}» virtual kommutatorunun uplink-i (${vs.uplinks.join(", ") || "yoxdur"}) fiziki kommutatora qoşulmayıb.`});
            }
            const up = (host.cfg.vswitches || []).flatMap(v => v.uplinks).find(u => linked.includes(u));
            const peer = up ? lab.peer({dev: HV, port: up}) : null;
            const l2 = peer?.port?.l2;
            const trunk = !!l2 && l2.mode === "trunk" && allowsVlan(l2, SPEC.web.vlan) && allowsVlan(l2, SPEC.db.vlan);
            items.push({ok: trunk, text: "Kommutator portu VLAN 10 və 20-ni teqli (trunk) ötürür",
                detail: trunk ? "" : !peer ? "Hostun uplink portu kommutatora qoşulmayıb." : `${peer.dev.name} ${peer.port.id} ${l2?.mode === "trunk" ? `trunk-dır, amma icazəli VLAN-lar: ${Array.isArray(l2.allowed) ? l2.allowed.join(",") : l2.allowed}` : `access portdur (VLAN ${l2?.vlan || 1})`} — VM-lərin teqli kadrları (VLAN 10, 20) ondan keçməyəcək.`});
            return verdict(items);
        },
        vms(lab) {
            if (!hvUp(lab)) return {ok: false, detail: "Əvvəlcə vHost-u quraşdırın."};
            const items = [];
            for (const key of ["web", "db"]) {
                const s = SPEC[key], vm = vmNamed(lab, s.name);
                if (!vm) { items.push({ok: false, text: `${s.name} yaradılıb`, detail: `HV-01-də «${s.name}» adlı VM yoxdur.`}); continue; }
                const hw = vm.hw, disk = hw.raid?.arrays?.[0]?.sizeGB || 0, vlan = vmVlan(lab, vm);
                const low = key === "db" ? (hw.cpu.cores < s.vcpu ? `${hw.cpu.cores} vCPU (ən azı ${s.vcpu})` : hw.ramGB < s.ramGB ? `${hw.ramGB} GB RAM (ən azı ${s.ramGB})` : disk < s.diskGB ? `${disk} GB disk (ən azı ${s.diskGB})` : "")
                    : (hw.cpu.cores < s.vcpu ? `${hw.cpu.cores} vCPU (${s.vcpu} lazımdır)` : hw.ramGB < s.ramGB ? `${hw.ramGB} GB RAM (${s.ramGB} lazımdır)` : disk < s.diskGB ? `${disk} GB disk (${s.diskGB} lazımdır)` : "");
                items.push({ok: !low, text: `${s.name}: resurslar`, detail: low ? `${s.name}: ${low}.` : ""});
                items.push({ok: vlan === s.vlan, text: `${s.name}: VLAN ${s.vlan} port qrupunda`, detail: vlan === s.vlan ? "" : `${s.name} «${vm.ports[0]?.vnet?.group || "?"}» port qrupundadır (VLAN ${vlan ?? "?"}) — VLAN ${s.vlan} olmalıdır.`});
                items.push({ok: !!vm.power.on && vm.os.state !== "off", text: `${s.name}: işə salınıb`, detail: vm.power.on && vm.os.state !== "off" ? "" : `${s.name} sönülüdür.`});
            }
            const st = lab.server.hv.stats(HV);
            if (st) items.push({ok: st.ram.freeGB >= MIN_FREE_GB, text: `Hostda ≥ ${MIN_FREE_GB} GB boş RAM`, detail: `İşləyən VM-lər ${st.ram.runningGB} GB RAM tutur, hostda ${st.ram.freeGB} GB boş qalır — ən azı ${MIN_FREE_GB} GB ehtiyat lazımdır.`});
            return verdict(items);
        },
        webos(lab) {
            const vm = vmNamed(lab, SPEC.web.name);
            if (!vm) return {ok: false, detail: "WEB01 virtual maşını yoxdur."};
            const nic = vm.ports[0];
            return verdict([
                item(lab.checks.run({type: "os", dev: vm.id, state: "running", distro: "linux"}), "WEB01-də Linux Server işləyir"),
                {ok: nic?.l3?.ip === WEB_IP && !nic.l3.dhcp, text: `WEB01: statik ${WEB_IP}`, detail: `WEB01-in ünvanı ${nic?.l3?.ip || "yoxdur"}${nic?.l3?.dhcp ? " (DHCP)" : ""} — statik ${WEB_IP}/24 olmalıdır.`},
                item(lab.checks.run({type: "ping", from: PC, to: WEB_IP}), `PC-IT → WEB01 ${WEB_IP} (ping)`, {from: PC, to: WEB_IP}),
            ]);
        },
        snap(lab) {
            const vm = vmNamed(lab, SPEC.web.name);
            if (!vm) return {ok: false, detail: "WEB01 virtual maşını yoxdur."};
            const snaps = lab.dev(HV)?.os?.hv?.snaps?.[vm.id] || [];
            const good = snaps.find(s => s.state?.os?.installed?.distro === "linux");
            return {ok: !!good, detail: good ? `WEB01: «${good.name}» snapshot-u var.` : snaps.length ? "WEB01-in snapshot-u OS quraşdırılmamışdan əvvəl götürülüb — ondan qayıtmaq boş diskə qayıtmaq deməkdir. Quraşdırmadan sonra yenisini götürün." : "WEB01-in heç bir snapshot-u yoxdur."};
        },
    },
    tasks: [
        {id: "vhost", text: "HV-01-də vHost 8 hipervizoru quraşdırılsın və diskdən işə düşsün", check: {type: "os", dev: HV, state: "running", distro: "vhost"}, hints: [
            "Hipervizor prosessorun aparat virtuallaşdırma genişlənmələrinə (VT) ehtiyac duyur. Onlar BIOS-da söndürülübsə quraşdırıcı «HARDWARE_VIRTUALIZATION ERROR» verir.",
            "BMC-də ISO artıq qoşulub. Serveri yandırın, «Ekran»da quraşdırıcının səhvini oxuyun; POST zamanı F2 → BIOS → Advanced → Virtualization Extensions.",
            "F2 → VT: Enabled → Save & Exit → quraşdırıcı: Continue → Accept → RAID 10 virtual diski → us → root parolu → Install (F11) → bitəndə BMC → Virtual media → Çıxar → Reboot.",
        ]},
        {id: "mgmt", text: `vHost-un idarəetmə ünvanı statik ${MGMT_IP}/24 olsun və PC-IT-dən əlçatan olsun`, check: {type: "fn", id: "mgmt"}, hints: [
            "Yüklənmiş hipervizor konsolda (DCUI) idarəetmə ünvanını göstərir. MGMT VLAN-ında DHCP server yoxdur — ünvanı əllə verməlisiniz.",
            "HV-01 «Ekran»: F2 → root parolu → «Configure Management Network» → IPv4: statik ünvan, maska, şlüz. Sonra PC-IT-dən ping və brauzerdə vHost veb-interfeysi.",
            `IPv4: Static, ${MGMT_IP} / 255.255.255.0, gateway ${MGMT_GW}; VLAN boş qalır (idarəetmə portu teqsizdir — native VLAN 99).`,
        ]},
        {id: "net", text: "Hipervizorda VLAN 10 (WEB) və VLAN 20 (DB) üçün port qrupları olsun və fiziki kommutator bu VLAN-ları hosta ötürsün", check: {type: "fn", id: "net"}, hints: [
            "VM-lər fiziki şəbəkəyə hostun virtual kommutatoru (vSwitch) vasitəsilə çıxır. Port qrupunun VLAN ID-si kadrlara teq kimi yazılır — fiziki kommutator portu bu teqləri qəbul etməlidir.",
            "vHost veb-interfeysi → «Şəbəkə»: vSwitch0-ın uplink-i eno1-dir, port qrupu əlavə etmək olar. CORE-SIRVAN-da «show interfaces gi0/10 switchport» və «show interfaces trunk» — Gi0/10 indi access VLAN 99-dadır.",
            "vSwitch0-a «WEB» (VLAN 10) və «DB» (VLAN 20) port qrupları. CORE-SIRVAN Gi0/10: switchport mode trunk, switchport trunk native vlan 99 (idarəetmə teqsiz qalsın!), allowed vlan 10,20,99.",
        ]},
        {id: "vms", text: `WEB01 (VLAN 10) və DB01 (VLAN 20) yaradılıb işə salınsın; ölçülər tələbə uyğun olsun və hostda ən azı ${MIN_FREE_GB} GB boş RAM qalsın`, check: {type: "fn", id: "vms"}, hints: [
            "Hipervizor host RAM-ının bir hissəsini özü üçün saxlayır; işləyən VM-lərin RAM cəmi qalan yaddaşa sığmalıdır. Təchizatçının «maksimum» tələbi həmişə realist deyil.",
            "vHost → «Host» səhifəsi resursları göstərir (RAM: cəmi / ayrılmış / boş). «Virtual maşınlar» → «Yeni VM»: ad, vCPU, RAM, disk, port qrupu, ISO.",
            `WEB01: ${SPEC.web.vcpu} vCPU, ${SPEC.web.ramGB} GB, ${SPEC.web.diskGB} GB, «WEB», ISO linux-server-24. DB01: ${SPEC.db.vcpu} vCPU, ${SPEC.db.ramGB} GB, ${SPEC.db.diskGB} GB, «DB». 128 − 2 (hipervizor) − ${SPEC.web.ramGB} − ${SPEC.db.ramGB} = 46 GB boş qalır. Hər ikisini «İşə sal».`,
        ]},
        {id: "webos", text: `WEB01-də Linux Server 24 işləsin, statik ${WEB_IP}/24 ünvanı olsun və PC-IT-dən ping getsin`, check: {type: "fn", id: "webos"}, hints: [
            "VM fiziki server kimi quraşdırılır: virtual CD-yə ISO, quraşdırıcı, sonra ISO-nu çıxarmaq. Ünvan VM-in port qrupunun VLAN-ından olmalıdır.",
            "vHost → WEB01 → «Konsol»: Linux quraşdırıcısı. Şəbəkə addımında interfeys ens3 (virtual NIC). Bitəndə VM-in CD-sindən ISO-nu çıxarın, sonra Reset — yoxsa quraşdırıcı yenə açılacaq.",
            `Manual: ${WEB_IP}/24, gateway ${WEB_GW}, DNS ${DNS}; hostname web01. Ping getmirsə — trunk və port qrupunun VLAN-ını yoxlayın (tapşırıq 3).`,
        ]},
        {id: "snap", text: "Yeniləmədən əvvəl WEB01-in (quraşdırılmış sistemlə) snapshot-u götürülsün", check: {type: "fn", id: "snap"}, hints: [
            "Snapshot VM-in diskinin və ayarlarının həmin anki vəziyyətini saxlayır — yeniləmə uğursuz olsa, VM bir kliklə ona qaytarılır. Ehtiyat nüsxənin (backup) əvəzi deyil!",
            "vHost → «Virtual maşınlar» → WEB01 → «Snapshot». Siyahıda snapshot-un adı və vaxtı görünür; «Qaytar» düyməsi geri dönmək üçündür.",
            "Linux quraşdırılıb WEB01 işə düşəndən SONRA «Snapshot» basın, sonra konsolda «sudo apt update && sudo apt upgrade».",
        ]},
    ],
    solution: {
        summary: "Aparat (VT) → hipervizor → idarəetmə şəbəkəsi → virtual şəbəkə (port qrupları + trunk) → VM-lər (resurs hesabı) → qonaq OS → snapshot. Hər addımda vHost-un «Host» və «Şəbəkə» səhifələrində nəticəyə baxın.",
        steps: [
            {text: "HV-01-i yandırın (Fiziki tab və ya BMC → Qida). Quraşdırıcı «Confirm Install» addımında HARDWARE_VIRTUALIZATION ERROR verir. «Reboot» → POST-da F2 → Advanced → Virtualization Extensions (VT): Enabled → Save & Exit."},
            {text: `vHost quraşdırıcısı: Continue → Accept → disk VD0 (RAID 10) → us → root parolu ${HV_PASS} → Install (F11). «Installation Complete»: BMC → Virtual media → Çıxar → Reboot.`, note: "Bu serverdə disk yüklənmə sırasında birincidir, amma ISO-nu çıxarmaq yenə də yaxşı vərdişdir."},
            {text: `DCUI (HV-01 «Ekran»): F2 → root/${HV_PASS} → Configure Management Network → IPv4 Static: ${MGMT_IP}, 255.255.255.0, ${MGMT_GW}. PC-IT-dən yoxlayın.`, dev: PC, cli: [`ping ${MGMT_IP}`]},
            {text: "CORE-SIRVAN: hostun portunu trunk edin; idarəetmə VLAN-ı native (teqsiz) qalır.", dev: CORE, cli: TRUNK_CLI},
            {text: "vHost veb-interfeysi → Şəbəkə → vSwitch0 → port qrupu «WEB» VLAN 10, «DB» VLAN 20."},
            {text: `Virtual maşınlar → Yeni VM: WEB01 (${SPEC.web.vcpu} vCPU, ${SPEC.web.ramGB} GB, ${SPEC.web.diskGB} GB, WEB, ISO linux-server-24), DB01 (${SPEC.db.vcpu} vCPU, ${SPEC.db.ramGB} GB, ${SPEC.db.diskGB} GB, DB). Hər ikisini işə salın.`,
                note: "128 GB-lıq DB01 yaradılmır (hipervizora 2 GB lazımdır); 120 GB-lıq DB01 yaradılır, amma WEB01 ilə birlikdə işə düşmür (Insufficient memory) — həm də ehtiyat qalmır."},
            {text: `WEB01 → Konsol: Linux quraşdırıcısı — ens3 Manual ${WEB_IP}/24, gw ${WEB_GW}, DNS ${DNS}; hostname web01, istifadəçi admin. Bitəndə: VM-in CD-sindən ISO-nu çıxarın → Reset.`},
            {text: "PC-IT-dən WEB01-i yoxlayın (ping getmirsə: port qrupunun VLAN-ı və Gi0/10 trunk-ı).", dev: PC, cli: [`ping ${WEB_IP}`, `ping ${MGMT_IP}`]},
            {text: "vHost → Virtual maşınlar → WEB01 → «Snapshot» (məs. «yenilemeden-evvel»). Sonra WEB01 konsolunda (admin) yeniləmə:", cli: ["sudo apt update", "sudo apt upgrade -y"],
                note: "Yeniləmə nəyisə sındırsa: WEB01 → snapshot → «Qaytar». Hər şey qaydasındadırsa, bir neçə gündən sonra snapshot-u silin — böyüdükcə datastore-u doldurur."},
        ],
        why: "Hipervizor CPU-nun VT genişlənmələri olmadan VM işlədə bilməz — bu, BIOS ayarıdır. VM-lər fiziki şəbəkəyə virtual kommutator vasitəsilə çıxır: port qrupunun VLAN ID-si kadra teq yazır, ona görə hostun fiziki portu trunk olmalıdır, idarəetmə isə native VLAN-da teqsiz qala bilər. Resurs planlaması real riyaziyyatdır: hipervizorun öz payı var, işləyən VM-lərin RAM cəmi fiziki yaddaşa sığmalıdır, və gələcək üçün ehtiyat saxlanılır. Snapshot riskli dəyişiklikdən əvvəl sürətli geri dönüş nöqtəsidir, ehtiyat nüsxə deyil.",
    },
    solve(lab) {
        const S = lab.server;
        S.power(HV, "on");
        S.fastForward(HV);                                                     // → quraşdırıcı (ISO qoşulu)
        if (S.install(HV, {pass: HV_PASS}).ok) throw new Error("it_virtualization: VT söndürülü ikən quraşdırma alınmamalı idi");
        S.bios.set(HV, {vt: true});
        S.power(HV, "reset");
        S.fastForward(HV);
        const inst = S.install(HV, {pass: HV_PASS});
        if (!inst.ok) throw new Error(`it_virtualization: vHost quraşdırılmadı — ${inst.detail || inst.error}`);
        S.bmc.eject(HV);
        S.power(HV, "reset");
        S.fastForward(HV);
        S.hv.setMgmt(HV, {dhcp: false, ip: MGMT_IP, mask: 24, gateway: MGMT_GW});
        lab.run(CORE, TRUNK_CLI);
        const vs = S.vswitch.list(HV)[0].id;
        S.vswitch.addGroup(HV, vs, {name: "WEB", vlan: SPEC.web.vlan});
        S.vswitch.addGroup(HV, vs, {name: "DB", vlan: SPEC.db.vlan});
        const web = S.vm.create(HV, {...SPEC.web, group: "WEB", iso: "linux-server-24"});
        const db = S.vm.create(HV, {...SPEC.db, group: "DB"});
        if (!web.ok || !db.ok) throw new Error("it_virtualization: VM yaradılmadı");
        S.vm.start(web.vm.id);
        S.vm.start(db.vm.id);
        S.fastForward(web.vm.id);
        const os = S.install(web.vm.id, WEB_INSTALL);
        if (!os.ok) throw new Error(`it_virtualization: WEB01-ə Linux quraşdırılmadı — ${os.detail || os.error}`);
        S.vm.mount(web.vm.id, null);
        S.vm.reset(web.vm.id);
        S.fastForward(web.vm.id);
        S.vm.snapshot(web.vm.id, "yenilemeden-evvel");
        S.sh(web.vm.id, ["apt update", "apt upgrade -y"]);
        lab.changed("server", {dev: HV});
    },
    learn: [
        "Hipervizor (1-ci tip, «bare-metal») birbaşa dəmirə quraşdırılır və CPU-nun VT genişlənmələrini tələb edir (BIOS → Virtualization Extensions).",
        "DCUI — hostun birbaşa konsolu: idarəetmə ünvanı, şəbəkə adapteri, yenidən yükləmə. Qalan idarəetmə veb-interfeysdən aparılır.",
        "vSwitch — host içindəki virtual kommutator; uplink — fiziki adapter. Port qrupu VM-lərin qoşulduğu «port dəsti»dir və VLAN ID daşıyır (0 = teqsiz).",
        "VLAN ID-li port qrupu kadrlara 802.1Q teqi yazır → hostun fiziki portu trunk olmalıdır; teqsiz idarəetmə trafiki native VLAN-a düşür.",
        "Resurslar: bir VM-ə hostun məntiqi nüvələrindən çox vCPU vermək olmaz; işləyən VM-lərin RAM cəmi + hipervizor payı fiziki RAM-a sığmalıdır. vCPU overcommit mümkündür, RAM-ınki təhlükəlidir.",
        "Snapshot — VM-in anlıq vəziyyəti: riskli dəyişiklikdən əvvəl götürülür, sonra silinir. Ehtiyat nüsxə deyil: host diski itsə, snapshot da itir.",
        "VM-ə OS fiziki server kimi qurulur: virtual CD-yə ISO, quraşdırıcı, sonra ISO-nu çıxarmaq.",
    ],
    cheats: [
        {cmd: "F2 (POST) → Advanced → VT", text: "Aparat virtuallaşdırmasını açmaq"},
        {cmd: "F2 (DCUI)", text: "vHost: idarəetmə şəbəkəsini tənzimləmək"},
        {cmd: "vHost → Host", text: "CPU / RAM / datastore istifadəsi"},
        {cmd: "vHost → Şəbəkə", text: "vSwitch, uplink, port qrupları (VLAN ID)"},
        {cmd: "vHost → Virtual maşınlar → Yeni VM", text: "VM yaratmaq: vCPU, RAM, disk, port qrupu, ISO"},
        {cmd: "vHost → VM → Snapshot / Qaytar", text: "Snapshot götürmək / ona qayıtmaq"},
        {cmd: "switchport mode trunk", text: "Kommutator portunu trunk etmək"},
        {cmd: "switchport trunk native vlan 99", text: "Teqsiz trafikin VLAN-ı"},
        {cmd: "switchport trunk allowed vlan 10,20,99", text: "Trunk-da icazəli VLAN-lar"},
        {cmd: "show interfaces trunk", text: "Trunk portlar və VLAN-ları"},
        {cmd: "lscpu", text: "Linux-da CPU və virtuallaşdırma dəstəyi"},
        {cmd: "sudo apt update && sudo apt upgrade", text: "Qonaq sistemin yenilənməsi"},
    ],
};
