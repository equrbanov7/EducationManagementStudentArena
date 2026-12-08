/* power_art.js — güc rejimlərinin SAF rəsmləri (2026-11-10): import YOXDUR, ona görə oyunçu
 * qrafından (../host_lobby/) da yüklənə bilər (stage_logic.js / code_text.js kimi — host CONFIG-i yox). */

/** Fitilli bomba (120×120): gövdə, qapaq, fitil və qığılcım (`.hx-bomb__spark` CSS-də yanıb-sönür). */
export const BOMB_SVG =
    '<svg class="hx-bomb__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
    '<defs><radialGradient id="hxBombBody" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#5b6478"/><stop offset=".55" stop-color="#1c2131"/><stop offset="1" stop-color="#05070f"/></radialGradient></defs>' +
    '<path class="hx-bomb__fuse" d="M78 30 C86 18 96 14 108 16" fill="none" stroke="#c9a46a" stroke-width="5" stroke-linecap="round"/>' +
    '<circle class="hx-bomb__cap" cx="76" cy="36" r="9" fill="#9aa3b8"/>' +
    '<circle class="hx-bomb__body" cx="56" cy="68" r="42" fill="url(#hxBombBody)"/>' +
    '<ellipse cx="40" cy="52" rx="11" ry="7" fill="#fff" opacity=".22" transform="rotate(-30 40 52)"/>' +
    '<g class="hx-bomb__spark"><circle cx="108" cy="16" r="6" fill="#ffd166"/><circle cx="108" cy="16" r="2.6" fill="#fff"/>' +
    '<path d="M108 3v6M108 23v6M95 16h6M115 16h6M99 7l4 4M113 25l4 4M117 7l-4 4M103 25l-4 4" stroke="#ffb703" stroke-width="2.4" stroke-linecap="round"/></g>' +
    '</svg>';

/** 2026-12-08: «×4 və ya sıfır» — qum saatı (cavab ver, yoxsa sıfır!) + böyük «×4» (120×120).
 *  `.hx-quad__sand` CSS-də axır; rəng: elektrik firuzəyi + qızıl (bomba qırmızısı / ×2 sikkəsindən fərqli). */
export const QUAD_SVG =
    '<svg class="hx-quad__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
    '<circle cx="60" cy="60" r="54" fill="#0b1636" stroke="#22d3ee" stroke-width="5"/>' +
    '<circle cx="60" cy="60" r="46" fill="none" stroke="#a78bfa" stroke-width="2" stroke-dasharray="4 7" opacity=".8"/>' +
    '<g class="hx-quad__glass">' +
    '<path d="M28 28h30M28 92h30" stroke="#e0f2fe" stroke-width="6" stroke-linecap="round"/>' +
    '<path d="M32 28c0 18 11 22 11 32S32 74 32 92M54 28c0 18-11 22-11 32s11 14 11 32" fill="none" stroke="#e0f2fe" stroke-width="4" stroke-linejoin="round"/>' +
    '<path class="hx-quad__sand" d="M36 36h14c-1.5 8-5 11.5-7 13.5-2-2-5.5-5.5-7-13.5z" fill="#fbbf24"/>' +
    '<path class="hx-quad__stream" d="M43 50v30" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 4"/>' +
    '<path d="M35 88h16l-8-10z" fill="#fbbf24"/>' +
    '</g>' +
    '<text class="hx-quad__x4" x="84" y="73" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-weight="900" font-size="36" fill="#fde047" stroke="#0b1636" stroke-width="1.5" paint-order="stroke">×4</text>' +
    '</svg>';
