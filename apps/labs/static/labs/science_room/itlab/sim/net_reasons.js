// İT laboratoriyası — səbəb kodları və onların Azərbaycan dilində izahı (iz paneli, ipucu, CLI mesajları üçün).
// Hər nəticə `reason` (kod) + `detail` (HARADA və NİYƏ alınmadığını deyən cümlə) daşıyır.
import {nth} from "./nth.js";

export const REASONS = {
    "ok": "Uğurlu",
    // L1
    "power-off": "Cihaz sönülüdür və ya qidası yoxdur",
    "not-booted": "Əməliyyat sistemi işləmir (yüklənməyib)",
    "link-down": "Link yoxdur (kabel / port)",
    "port-shutdown": "Port inzibati söndürülüb (shutdown)",
    "no-cable": "Kabel taxılmayıb",
    "open": "Kabelin o biri ucu boşdadır",
    "cable-damaged": "Kabel zədəlidir",
    "cable-mismatch": "Kabel növü porta uyğun deyil",
    "no-sfp": "SFP modulu taxılmayıb",
    "sfp-mismatch": "SFP modulları və ya optik kabel uyğun gəlmir",
    "sfp-fail": "SFP modulu sıradan çıxıb",
    "cage-occupied": "DAC kabel üçün SFP yuvası boş olmalıdır",
    "too-long": "Kabel icazə verilən uzunluqdan uzundur",
    "peer-off": "Qarşı cihaz sönülüdür",
    "peer-shutdown": "Qarşı port söndürülüb (shutdown)",
    "no-port": "Belə port yoxdur",
    // Wi-Fi
    "wifi-down": "Wi-Fi bağlantısı yoxdur",
    "wifi-off": "Simsiz adapter sönülüdür",
    "wifi-unset": "Wi-Fi şəbəkəsi (SSID) seçilməyib",
    "wifi-no-ssid": "Belə adlı Wi-Fi şəbəkəsi görünmür",
    "wifi-psk": "Wi-Fi açarı (parol) səhvdir",
    "wifi-isolated": "Qonaq şəbəkəsində müştəri izolyasiyası",
    // L2
    "vlan-mismatch": "VLAN uyğunsuzluğu",
    "loop": "L2 dövrəsi — yayım fırtınası (broadcast storm)",
    "dup-ip": "IP ünvan toqquşması (eyni ünvan iki cihazda)",
    "arp-fail": "ARP cavabı yoxdur (host tapılmadı)",
    // L3
    "no-ip": "IP ünvanı qurulmayıb",
    "no-gateway": "Standart şlüz (default gateway) yoxdur və ya əlçatmazdır",
    "no-route": "Marşrut yoxdur",
    "ttl": "TTL bitdi (marşrut dövrəsi)",
    "mtu": "Paket MTU-dan böyükdür",
    // süzgəclər
    "acl-deny": "ACL paketi rədd etdi",
    "fw-deny": "Firewall siyasəti qadağan etdi",
    "host-fw": "Hostun öz firewall-u blokladı",
    "nat-missing": "NAT yoxdur — özəl ünvan internetdə marşrutlaşdırılmır",
    // xidmətlər
    "service-down": "Xidmət işləmir / port bağlıdır",
    "dns-fail": "DNS adı həll olunmadı",
    "dhcp-no-server": "DHCP server cavab vermədi",
    "dhcp-pool-empty": "DHCP hovuzunda boş ünvan qalmayıb",
    "dhcp-no-pool": "DHCP serverdə bu şəbəkə üçün hovuz yoxdur",
    "dhcp-not-client": "Bu portda DHCP müştərisi işləyə bilmir",
    "bad-target": "Hədəf ünvanı yanlışdır",
};

const L1_TEXT = {
    "no-cable": "kabel taxılmayıb", "open": "kabelin o biri ucu heç yerə taxılmayıb", "cable-damaged": "kabel zədəlidir",
    "cable-mismatch": "kabel növü bu porta uyğun deyil", "no-sfp": "SFP modulu taxılmayıb",
    "sfp-mismatch": "SFP modulları (növ/sürət) və ya optik kabel bir-birinə uyğun gəlmir", "sfp-fail": "SFP modulu sıradan çıxıb", "too-long": "kabel icazə verilən uzunluqdan uzundur",
    "cage-occupied": "DAC kabelin öz ucluğu birbaşa SFP+ yuvasına girir, yuvada isə SFP modulu qalıb — modulu çıxarın (yuva boş olmalıdır)",
    "peer-off": "qarşı cihaz sönülüdür", "peer-shutdown": "qarşı tərəfdəki port söndürülüb (shutdown)", "power-off": "cihaz sönülüdür",
    "port-shutdown": "port söndürülüb (shutdown)", "link-down": "link düşüb",
    "wifi-off": "simsiz adapter sönülüdür", "wifi-unset": "Wi-Fi şəbəkəsi seçilməyib", "wifi-no-ssid": "belə adlı şəbəkəni yayan giriş nöqtəsi yoxdur",
    "wifi-psk": "Wi-Fi açarı səhvdir",
};

export const l1Text = code => L1_TEXT[code] || REASONS[code] || String(code || "naməlum səbəb");
export const reasonTitle = code => REASONS[code] || String(code || "");

const NAT_GAP = {
    "no-nat": d => `${d.dev} cihazında NAT ümumiyyətlə qurulmayıb.`,
    "inside-unset": d => `${d.dev}: ${d.inIf} interfeysi «ip nat inside» kimi işarələnməyib.`,
    "outside-unset": d => `${d.dev}: ${d.outIf} interfeysi «ip nat outside» kimi işarələnməyib.`,
    "no-overload": d => `${d.dev}: NAT overload (PAT) qaydası yoxdur.`,
    "wrong-outif": d => `${d.dev}: PAT qaydası başqa çıxış interfeysinə bağlanıb (${d.outIf} deyil).`,
    "acl-miss": d => `${d.dev}: NAT-ın ACL-i bu mənbə ünvanını əhatə etmir.`,
};

function vlanText(i) {
    switch (i.why) {
        case "not-allowed": return `${i.dev} kommutatorunun ${i.port} trunk portunda VLAN ${i.vlan} icazəli siyahıda deyil`;
        case "vlan-missing": return `${i.dev} kommutatorunda VLAN ${i.vlan} yaradılmayıb — kadr atılır`;
        case "tag-on-access": return `${i.dev} ${i.port} portu access rejimindədir (VLAN ${i.portVlan}), ona isə VLAN ${i.vlan} teqli kadr gəlir — bu port trunk olmalıdır`;
        case "egress": return i.mode === "trunk"
            ? `${i.dev} kommutatorunun ${i.port} trunk portu VLAN ${i.vlan}-ı buraxmır`
            : `kadr VLAN ${i.vlan}-dədir, ${i.dev} ${i.port} portu isə VLAN ${i.portVlan}-dədir — eyni VLAN-da deyillər`;
        case "need-trunk": return `${i.dev} ${i.port} portu access rejimindədir (VLAN ${i.portVlan}), ${i.target} ${i.if} alt-interfeysi isə VLAN ${i.want} teqli kadr gözləyir — bu port trunk olmalıdır`;
        case "end-tag":
            if (i.want === null) return `${i.dev} teqsiz kadr gözləyir, kadr isə VLAN ${i.got} teqi ilə gəlir (qarşıdakı port trunk-dır)`;
            if (i.got === null) return `${i.dev} ${i.if} interfeysi VLAN ${i.want} teqli kadr gözləyir, kommutator isə teqsiz göndərir — kommutator portu trunk olmalıdır`;
            return `${i.dev} ${i.if} VLAN ${i.want} gözləyir, kadr isə VLAN ${i.got} teqi ilə gəlir`;
        case "svi-vlan": return `kadr VLAN ${i.vlan}-ə düşür, ünvan isə ${i.dev} cihazının Vlan${i.want} interfeysindədir`;
        case "phone-tag": return `${i.dev} telefonunun keçid portu VLAN ${i.vlan} teqli kadrı kompüterə ötürmür`;
        default: return "mənbə və hədəf fiziki olaraq bağlıdır, amma fərqli VLAN-lardadır (port VLAN-larını və trunk-ları yoxlayın)";
    }
}

/** Addım nəticəsini (walk / roundtrip) cümləyə çevirir. */
export function explain(reason, info = {}) {
    const i = info || {}, node = i.node || i.dev || "Cihaz";
    switch (reason) {
        case "ok": return "Bağlantı işləyir.";
        case "power-off":
            return i.side === "target" ? `${i.ip} ünvanının sahibi ${i.dev} sönülüdür və ya qidası yoxdur.` : `${i.dev || node} sönülüdür və ya qidası yoxdur — paket göndərə bilmir.`;
        case "not-booted":
            return i.side === "target" ? `${i.ip} ünvanının sahibi ${i.dev} cihazında əməliyyat sistemi işləmir — şəbəkədə cavab vermir.`
                : `${i.dev || node} cihazında əməliyyat sistemi işləmir (yüklənməyib).`;
        case "link-down":
            return i.side === "target" ? `Hədəf ${i.dev} cihazının ${i.if} interfeysində link yoxdur: ${l1Text(i.l1)}.`
                : `${i.dev || node} cihazının ${i.if || i.outIf} interfeysində link yoxdur: ${l1Text(i.l1)}.`;
        case "port-shutdown": return `${i.dev || node} cihazının ${i.if || i.outIf} interfeysi inzibati olaraq söndürülüb (shutdown) — «no shutdown» lazımdır.`;
        case "wifi-down": return `${i.dev || node} Wi-Fi şəbəkəsinə qoşulmayıb: ${l1Text(i.l1)}.`;
        case "no-ip": return i.side === "target" ? `Hədəf ${i.dev} cihazında IP ünvanı qurulmayıb.` : `${i.dev || node} cihazında IP ünvanı qurulmayıb.`;
        case "no-gateway":
            return i.why === "off-subnet" ? `${node}: standart şlüz ${i.gw} cihazın öz şəbəkəsində deyil — ona çatmaq mümkün deyil.`
                : `${node}: ${i.dst} başqa şəbəkədədir, amma standart şlüz (default gateway) göstərilməyib.`;
        case "no-route":
            if (i.why === "not-router") return `${node} marşrutlaşdırıcı deyil (IP routing söndürülüb) — başqasına ünvanlanmış paketi ötürmür.`;
            if (i.why === "wrong-host") return `Cavab paketi səhv cihaza (${i.got}) çatdı — ünvan tərcüməsini (NAT) yoxlayın.`;
            return `${node} cihazının marşrut cədvəlində ${i.dst} üçün marşrut yoxdur (standart marşrut da yoxdur).`;
        case "arp-fail":
            if (i.why === "isolated") return `${node}: ${i.ip} (${i.target}) ilə eyni yayım domenində deyil — aradakı kabelləri və portları yoxlayın.`;
            return i.direct === false ? `${node}: növbəti hop ${i.ip} ARP sorğusuna cavab vermir — bu ünvanlı cihaz şəbəkədə yoxdur.`
                : `${node}: ${i.ip} eyni şəbəkədə olmalıdır, amma ARP sorğusuna cavab verən yoxdur — belə ünvanlı host yoxdur.`;
        case "wifi-isolated":
            return `${node} və ${i.target} eyni «${i.ssid}» Wi-Fi şəbəkəsindədir, amma ${i.ap} giriş nöqtəsində müştəri izolyasiyası (client isolation) ` +
                "açıqdır — qonaq cihazları bir-birini görmür, yalnız şlüzə və internetə çıxa bilir.";
        case "vlan-mismatch": return `${node} → ${i.ip}: ${vlanText(i)}.`;
        case "acl-deny":
            return `${node}: «${i.acl}» ACL-i paketi rədd etdi (${i.if} interfeysi, ${i.dir === "in" ? "giriş" : "çıxış"} istiqaməti; ` +
                `${i.implicit ? "siyahının sonundakı gizli «deny any» qaydası" : `${nth(i.index + 1)} sətir`}).`;
        case "fw-deny":
            if (i.why === "no-zone") return `${node}: ${i.iface} interfeysi heç bir zonaya aid deyil — firewall bu trafiki buraxmır.`;
            if (i.self) return `${node}: «${i.from || "?"}» zonasından firewall-un özünə gələn trafik qayda ilə qadağandır.`;
            if (i.why === "default-deny") return `${node}: «${i.from}» → «${i.to}» zonaları arasında icazə verən qayda yoxdur (standart: hər şey qadağan).`;
            return `${node}: ${nth(i.index + 1)} qayda («${i.from}» → «${i.to}») bu trafiki qadağan edir.`;
        case "host-fw": return `${i.dev || node}: hostun öz firewall-u ${i.proto}${i.port ? `/${i.port}` : ""} ilə gələn bağlantını bloklayır.`;
        case "nat-missing": {
            const gap = i.gap && NAT_GAP[i.gap.gap] ? ` ${NAT_GAP[i.gap.gap](i.gap)}` : " Sərhəd marşrutlaşdırıcısında NAT (PAT) qurun.";
            return `Provayder özəl ünvanlı (${i.src}) paketi atdı — özəl ünvanlar internetdə marşrutlaşdırılmır.${gap}`;
        }
        case "service-down":
            return i.stopped ? `${i.dev}: «${i.name}» xidməti (${i.proto}/${i.port}) dayandırılıb.` : `${i.dev}: ${i.proto}/${i.port} portunda dinləyən xidmət yoxdur (bağlantı rədd edildi).`;
        case "dup-ip": return `${i.ip} ünvanı eyni şəbəkədə iki cihazda qurulub (${(i.devs || []).join(" və ")}) — ünvan toqquşması.`;
        case "ttl": return `${node}: paketin TTL-i bitdi — marşrut dövrəsi var (marşrutlar paketi dairədə fırladır).`;
        case "loop": return "Şəbəkədə L2 dövrəsi var və STP söndürülüb — yayım fırtınası (broadcast storm) bütün trafiki boğur.";
        case "mtu": return `${node}: paket MTU-dan böyükdür və parçalanmağa icazə yoxdur.`;
        default: return REASONS[reason] ? `${REASONS[reason]}.` : `Naməlum səbəb: ${reason}`;
    }
}

/** L1 vəziyyətinin (linkState/portState) AZ izahı. */
export function explainLink(state) {
    if (!state) return "";
    if (state.up) return `Link yuxarıdır (${state.speed >= 1000 ? `${state.speed / 1000} Gbit/s` : `${state.speed} Mbit/s`}).`;
    return `Link aşağıdır: ${l1Text(state.reason)}.`;
}
