/* power_markup.js — güc rejimlərinin (💣 bomba, ×2 xal, ×4 / sıfır) SAF markup köməkçiləri (2026-11-10, 2026-12-08).
 * DOM-a toxunmur; question.js / reveal.js / powerups.js istifadə edir (dövri import yoxdur).
 * Qayda serverdədir: `question.is_bomb` / `is_double` / `is_quad` nəşrdə dondurulmuş bayraqlardır. */
import { icon } from './icons.js?v=lx20261215a';
import { esc, tr } from './utils.js?v=lx20261215a';
import { BOMB_SVG, QUAD_SVG } from './power_art.js?v=lx20261215a';

export const isBombQuestion = (question) => Boolean(question?.is_bomb);
export const isDoubleQuestion = (question) => Boolean(question?.is_double);
export const isQuadQuestion = (question) => Boolean(question?.is_quad);

export { BOMB_SVG, QUAD_SVG };

/** ×4 qaydasının tam mətni (sahib 2026-12-08) — səhnə bannerində, nişanın title-ında, telefonda. */
export const quadRuleText = () => tr("quadRule", "Bu sualda: düz cavab ×4, cavabsız qalan — bal sıfırlanır");

/** Sual başlığındakı nişanlar (proyektor): 💣 Bomba sualı · ×2 Xal. */
export function powerBadgesMarkup(question) {
    const badges = [];
    if (isBombQuestion(question)) {
        badges.push(
            `<span class="hx-badge hx-badge--bomb" title="${esc(tr("bombBadgeHelp", "Səhv cavab bu oyundakı xalı sıfırlayır"))}">${icon("bomb")}${esc(tr("bombBadge", "Bomba sualı"))}</span>`
        );
    }
    if (isDoubleQuestion(question)) {
        badges.push(
            `<span class="hx-badge hx-badge--double" title="${esc(tr("doubleBadgeHelp", "Düzgün cavab ikiqat xal gətirir"))}">${icon("double")}${esc(tr("doubleBadge", "×2 xal"))}</span>`
        );
    }
    if (isQuadQuestion(question)) {
        badges.push(
            `<span class="hx-badge hx-badge--quad" title="${esc(quadRuleText())}">${icon("quad")}${esc(tr("quadBadge", "×4 və ya sıfır"))}</span>`
        );
    }
    return badges.join("");
}

/** ×4 sualı: səhnədə qum saatı + «×4» rəsmi və qayda banneri (axında — sual kartının altında). */
export function quadSceneMarkup(question) {
    if (!isQuadQuestion(question)) return "";
    return `<div class="hx-quad" aria-hidden="true">${QUAD_SVG}<span class="hx-quad__ring"></span></div>`;
}

export function quadBannerMarkup(question) {
    if (!isQuadQuestion(question)) return "";
    return `<p class="hx-quad-banner" role="note">${icon("quad")}<strong>×4</strong><span>${esc(quadRuleText())}</span></p>`;
}

/** Bomba rəsmi (fitil qığılcımı ilə). 2026-12-14: artıq səhnədə «üzmür» — sual səhnəsində öz yuvasındadır
 *  (cavab vaxtı sağ sütunda sayğacın ÜSTÜNDƏ, oxuma vaxtı oxuma zolağında) — kart / halqa / sayğacla kəsişmir. */
export function bombArtMarkup(question) {
    if (!isBombQuestion(question)) return "";
    return (
        `<div class="hx-bomb" data-bomb aria-hidden="true">${BOMB_SVG}` +
        `<span class="hx-bomb__trail"></span><span class="hx-bomb__trail hx-bomb__trail--2"></span></div>`
    );
}

/** Bomba sualında səhnənin qırmızı nəbz vinyeti (tam ekran, kliklənmir). */
export function bombVignetteMarkup(question) {
    return isBombQuestion(question) ? `<div class="hx-bomb-vignette" aria-hidden="true"></div>` : "";
}

/** Geri uyğunluq: rəsm + vinyet birlikdə. */
export function bombSceneMarkup(question) {
    return `${bombArtMarkup(question)}${bombVignetteMarkup(question)}`;
}

/** Səhnədə ×2 «qızıl sikkə» aurası. */
export function doubleSceneMarkup(question) {
    if (!isDoubleQuestion(question)) return "";
    return `<div class="hx-double" aria-hidden="true"><span class="hx-double__coin">${icon("double")}</span><span class="hx-double__ring"></span></div>`;
}

/** Sual səhnəsinin sinif əlavələri (`.hx-question`-a). */
export function powerSceneClass(question) {
    return `${isBombQuestion(question) ? " is-bomb" : ""}${isDoubleQuestion(question) ? " is-double" : ""}${isQuadQuestion(question) ? " is-quad" : ""}`;
}

/** Partlayış qırıntıları (reveal-də bomba partlayanda). Bucaq/məsafə JS-də `style.setProperty`
 *  ilə verilir (powerups.js) — markup-da inline `style=` yoxdur (CSP style-src-attr hədəfi). */
export const EXPLOSION_SHARDS = 18;

export function explosionMarkup(count = EXPLOSION_SHARDS) {
    const shards = Array.from({ length: count }, (_, i) => `<i class="hx-explosion__shard" data-shard="${i}"></i>`).join("");
    return (
        `<div class="hx-explosion" data-explosion aria-hidden="true">` +
        `<span class="hx-explosion__flash"></span><span class="hx-explosion__wave"></span><span class="hx-explosion__wave hx-explosion__wave--2"></span>` +
        `<span class="hx-explosion__core">${icon("bomb")}</span>${shards}</div>`
    );
}

/** Qırıntıların yolu: bucaq, məsafə, ölçü (deterministik — i-yə görə). */
export function shardVars(index, count = EXPLOSION_SHARDS) {
    return {
        "--a": `${Math.round((index / count) * 360 + (index % 2) * 11)}deg`,
        "--d": `${38 + (index % 5) * 9}vmin`,
        "--s": String(0.6 + (index % 4) * 0.25),
        "--t": `${0.55 + (index % 3) * 0.12}s`,
    };
}

/** «N oyunçu cavab vermədi — bal(lar)ı sıfırlandı» (×4 reveal-i: səhnə effekti + statistika). */
export function quadResetText(count) {
    return count === 1
        ? tr("quadResetOne", "1 oyunçu cavab vermədi — balı sıfırlandı")
        : tr("quadResetMany", "{count} oyunçu cavab vermədi — balları sıfırlandı").replace("{count}", String(count));
}

/** Reveal statistikası (×4 sualı): «×4 xal» + neçə oyunçu cavabsız qalıb sıfırlandı (ilk 3 ad). */
export function quadStatMarkup(payload) {
    if (!payload?.is_quad) return "";
    const count = Number(payload?.quad_reset_count || 0);
    const parts = [`<span class="hx-stat hx-stat--quad">${icon("quad")}<strong>×4</strong><span>${esc(tr("quadStatCorrect", "düz cavab ×4 xal"))}</span></span>`];
    if (count > 0) {
        const names = (Array.isArray(payload?.quad_resets) ? payload.quad_resets : []).map((row) => String(row?.nickname || "")).filter(Boolean);
        const shown = names.slice(0, 3).join(", ");
        const more = count > 3 && shown ? ` +${count - 3}` : "";
        parts.push(
            `<span class="hx-stat hx-stat--quad-reset">${icon("quad")}<span>${esc(quadResetText(count))}</span>${shown ? `<em>${esc(shown + more)}</em>` : ""}</span>`
        );
    } else {
        parts.push(`<span class="hx-stat hx-stat--quad-ok">${icon("check")}<span>${esc(tr("quadResetNone", "Heç kimin balı sıfırlanmadı"))}</span></span>`);
    }
    return parts.join("");
}
