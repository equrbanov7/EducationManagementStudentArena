// «Kilidli otaq» — üç pilləli ipucular: harada axtarmalı → hansı qanun → hesabın son addımı.
import {FILTERS, GEMS, lengthFor, nth, solveMirrors} from "./det_escape_model.js";
import {SYM} from "./det_escape_room.js";

const HIDE = [["filters", "Rəngli şüşələr", "yazı masasında", "Masanın dəstəkli siyirməsini açın."], ["weights", "Daşlar", "kitab rəfində", "Rəfdə cərgədən seçilən qırmızı kitabı çəkin."], ["magnet", "Maqnit", "döşəmədə duran yumru əşyada", "Qlobusu açın: o, iki yarımkürədən ibarətdir."]];
export const HINTS = 3;

/** Baxışa və pilləyə (1…3) uyğun ipucu. */
export function hintFor(view, level, {room, found, solved}, fmt) {
    if (view === "light") {
        const a = solveMirrors(room.light.mirrors), c = room.light;
        return ["Şüa üç güzgüyə növbə ilə dəyməlidir: 1, 2, 3, sonra rəsmin qarşısındakı dəlik. Hansı şüşənin lazım olduğunu çərçivənin altındakı yazı deyir.", "Düşmə bucağı qayıtma bucağına bərabərdir. Əvvəl 1-ci güzgünü çevirin ki, şüa 2-cinin ortasına düşsün, sonra növbəti güzgüyə keçin.", `Güzgülərin bucağı təxminən ${a.map(v => fmt(v, 0) + "°").join(", ")}. ${GEMS[c.key][0].toUpperCase() + GEMS[c.key].slice(1)} daşının rəngi: ${FILTERS[c.key].label.toLowerCase()}.`][level - 1];
    }
    if (view === "balance") return ["Sağ qoldan daş asın. Daş dayaqdan uzaqlaşdıqca qolu daha güclü əyir.", "Tarazlıqda sol və sağ momentlər bərabərdir: qutunun kütləsi × onun deşiyi = hər daşın kütləsi × öz deşiyi, sonra toplam.", `Qutu ${nth(room.balance.arm)} deşikdədir. Sağdakı «q × deşik» cəmini qutunun deşiyinə (${room.balance.arm}) bölün: qutunun kütləsi qramla alınır. Rəqəm neçə yüz qram olmasıdır.`][level - 1];
    if (view === "water") return ["Fiqur boyalıdır, metalı rəngindən tanımaq olmaz. Onu əvvəl havada, sonra tam suya batırıb çəkin.", "Suda çəki azalır, çünki fiqur öz həcmi qədər suyu sıxışdırır. Bu fərq həmin suyun çəkisidir.", "Sıxlıq = 1000 kq/m³ × (havada göstərici) ÷ (havada göstərici − suda göstərici). Alınan ədədə ən yaxın metalın rəqəmini yazın."][level - 1];
    if (view === "magnet") return [found.magnet ? "Maqniti kürənin düz altına gətirin, sonra yavaş aparın." : HIDE[2][1] + " hələ tapılmayıb: otaqda, " + HIDE[2][2] + " axtarın.", "Maqnit qüvvəsi məsafə ilə çox tez azalır. Kürə arxada qalsa, geri qayıdıb onu yenidən tutun.", "Yuva sağ alt küncdədir. Yolu yuvadan başlanğıca doğru geriyə izləyin: beləcə çıxılmaz dalanlar dərhal görünür."][level - 1];
    if (view === "clock") return ["Rəqqas qısaldıqca saat tez, uzandıqca yavaş tıqqıldayır. Lazım olan tempi lövhə deyir.", "Bir tam rəqsdə iki tıqqıltı var. Period T = 2π√(L/g), dəqiqədəki tıqqıltı isə 120 / T-dir.", `Lövhədəki tempdən T = 120 / ${room.clock.beats} = ${fmt(120 / room.clock.beats, 2)} s. Onda L = g·(T / 2π)² ≈ ${fmt(lengthFor(room.clock.beats) * 100, 0)} sm.`][level - 1];
    if (view === "door") return ["Hər çarxın üstündə bir işarə var. O işarə rəqəmi hansı tapmacadan götürəcəyinizi göstərir.", "Dəftərçədəki rəqəmləri işarələrin kilid üzərindəki sırası ilə düzün.", `Sıra belədir: ${room.order.map(k => SYM[k]).join(", ")}.`][level - 1];
    const miss = HIDE.find(h => !found[h[0]]);
    if (!miss) return ["Bütün gizli əşyalar tapılıb. Həll olunmamış tapmacalara baxın: aşağıda sual işarəsi qalan rəqəmlər.", !found.key ? "Saatın açarı labirint qutusunun içindədir. Qutu rəfdədir." : "Açar saatın qapısını açır.", Object.keys(SYM).every(k => solved[k]) ? "Dörd rəqəm də hazırdır: qapıya keçin." : "Növbəti rəqəm: " + SYM[Object.keys(SYM).find(k => !solved[k])] + "."][level - 1];
    return [`${miss[1]} hələ tapılmayıb. Otaqda seçilən, qaydadan kənar duran əşyalara diqqət edin.`, `${miss[1]} ${miss[2]} gizlədilib.`, miss[3]][level - 1];
}
/** Oyanan pişik tapılmamış əşyanın yerinə baxır. */
export const catGaze = found => { const m = HIDE.find(h => !found[h[0]]); return m ? `Pişik oyandı və maraqla o yana baxır: «${{filters: "yazı masası", weights: "kitab rəfi", magnet: "qlobus"}[m[0]]}».` : "Pişik əsnədi və yenidən yatdı. Gizli əşyaların hamısı artıq sizdədir."; };
