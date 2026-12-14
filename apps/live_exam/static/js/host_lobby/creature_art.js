/* creature_art.js — səhnə personajlarının ORİJİNAL cizgi rəsmləri (sahib 2026-12-14: «dinozavr, əjdaha əlavə et»).
 *
 * Hər ikisi SAĞA baxır (sola gedəndə `.cr-actor__flip` güzgüləyir). Animasiya olunan hissələr ayrıca
 * qruplardır (`cr-*__leg`, `__tail`, `__head`, `__jaw`, `__wing`, `__eye`) — hərəkət yalnız CSS transform-dur
 * (host_lobby/_creatures*.css). Qradiyent / id yoxdur (səhnədə bir neçə nüsxə ola bilər — id toqquşmasın).
 * Xarici fayl / şrift yoxdur; rəsm tamamilə bu sətirlərdir. */

const DINO_LINE = 'stroke="#14532d" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
const DRAGON_LINE = 'stroke="#2e1065" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';

/** Yaşıl, iri gözlü, kürəyi narıncı tikanlı balaca T-rex (200×170). */
export const DINO_SVG = `
<svg class="cr-art cr-dino" viewBox="0 0 200 170" aria-hidden="true" focusable="false">
  <ellipse class="cr-shadow" cx="104" cy="162" rx="62" ry="6" fill="rgba(0,0,0,0.28)"/>
  <g class="cr-dino__tail">
    <path d="M76 102 C54 100 30 108 8 126 C5 129 8 132 12 131 C36 125 56 123 80 126 Z" fill="#34c26a" ${DINO_LINE}/>
    <path d="M44 112 L40 102 L52 108 Z M26 120 L20 112 L32 116 Z" fill="#ff9f43" ${DINO_LINE} stroke-width="2"/>
  </g>
  <g class="cr-dino__leg cr-dino__leg--back">
    <path d="M80 116 C78 132 78 146 80 156 L101 156 C103 150 101 146 96 144 L99 118 Z" fill="#26a457" ${DINO_LINE}/>
  </g>
  <g class="cr-dino__torso">
    <ellipse cx="104" cy="104" rx="45" ry="38" fill="#3ccf72" ${DINO_LINE}/>
    <ellipse cx="119" cy="112" rx="24" ry="26" fill="#c9f7d6"/>
    <path d="M102 102 h32 M99 114 h38 M103 126 h30" stroke="#93deaa" stroke-width="3" stroke-linecap="round"/>
    <path d="M64 92 L67 74 L79 88 Z M77 78 L84 59 L94 75 Z M93 69 L103 50 L111 69 Z" fill="#ff9f43" ${DINO_LINE} stroke-width="2.5"/>
    <circle cx="86" cy="112" r="4" fill="#2aa35a"/><circle cx="74" cy="104" r="3" fill="#2aa35a"/><circle cx="92" cy="96" r="2.5" fill="#2aa35a"/>
  </g>
  <g class="cr-dino__leg cr-dino__leg--front">
    <path d="M112 128 C110 140 110 148 112 156 L133 156 C135 150 133 146 128 144 L131 128 Z" fill="#2fb862" ${DINO_LINE}/>
    <path d="M114 156 v-4 M121 156 v-4 M128 156 v-4" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
  </g>
  <g class="cr-dino__arm">
    <path d="M136 102 C147 104 154 111 151 118 C146 119 141 115 135 112 Z" fill="#2aa35a" ${DINO_LINE} stroke-width="2.5"/>
  </g>
  <g class="cr-dino__head">
    <path d="M127 54 L121 40 L135 47 Z" fill="#ff9f43" ${DINO_LINE} stroke-width="2.5"/>
    <path d="M141 76 L187 73 L185 81 L143 84 Z" fill="#7f1d1d"/>
    <g class="cr-dino__jaw">
      <path d="M138 77 L187 74 C189 83 183 91 171 91 L147 91 C140 89 136 83 138 77 Z" fill="#26a457" ${DINO_LINE}/>
      <path d="M156 80 l3 -5 l3 5 Z M170 79 l3 -5 l3 5 Z" fill="#fff"/>
    </g>
    <path d="M118 84 C113 57 132 38 158 38 C181 38 197 48 197 62 C197 70 191 75 183 75 L141 77 C133 85 122 92 118 84 Z" fill="#3ccf72" ${DINO_LINE}/>
    <path d="M150 75 l4 6 l4 -6 Z M162 75 l4 6 l4 -6 Z M174 74 l4 6 l4 -6 Z" fill="#fff" stroke="#14532d" stroke-width="1.5" stroke-linejoin="round"/>
    <ellipse cx="175" cy="65" rx="6" ry="3.5" fill="#ff8fab" opacity="0.75"/>
    <circle cx="189" cy="55" r="2.2" fill="#14532d"/>
    <path d="M149 42 Q160 36 171 43" fill="none" stroke="#14532d" stroke-width="3" stroke-linecap="round"/>
    <g class="cr-dino__eye">
      <circle cx="160" cy="54" r="9.5" fill="#fff" stroke="#14532d" stroke-width="2.5"/>
      <circle cx="163" cy="55" r="5" fill="#0f172a"/>
      <circle cx="165" cy="52.5" r="1.8" fill="#fff"/>
    </g>
  </g>
</svg>`;

/** Bənövşəyi, sarı qarınlı, buynuzlu, qanadlı balaca əjdaha (220×170). Ağız ≈ (203, 74). */
export const DRAGON_SVG = `
<svg class="cr-art cr-dragon" viewBox="0 0 220 170" aria-hidden="true" focusable="false">
  <ellipse class="cr-shadow" cx="110" cy="162" rx="58" ry="6" fill="rgba(0,0,0,0.26)"/>
  <g class="cr-dragon__wing cr-dragon__wing--back">
    <path d="M104 84 C92 54 74 30 46 18 C54 34 56 44 52 52 C42 46 30 44 20 46 C32 56 38 66 38 76 C54 72 74 76 96 96 Z" fill="#6d28d9" ${DRAGON_LINE}/>
  </g>
  <g class="cr-dragon__tail">
    <path d="M84 106 C62 112 42 128 27 122 C16 118 18 106 28 104 C24 112 30 116 38 114 C54 110 66 104 80 97 Z" fill="#a78bfa" ${DRAGON_LINE}/>
    <path d="M29 104 L9 95 L18 113 Z" fill="#f472b6" ${DRAGON_LINE} stroke-width="2.5"/>
  </g>
  <g class="cr-dragon__leg cr-dragon__leg--back">
    <path d="M86 124 C84 138 84 146 86 154 L105 154 C107 148 105 144 100 142 L102 124 Z" fill="#8b5cf6" ${DRAGON_LINE}/>
  </g>
  <g class="cr-dragon__torso">
    <ellipse cx="108" cy="110" rx="40" ry="32" fill="#a78bfa" ${DRAGON_LINE}/>
    <ellipse cx="123" cy="118" rx="20" ry="22" fill="#fde68a"/>
    <path d="M108 110 h28 M106 121 h32 M110 132 h24" stroke="#f5b942" stroke-width="3" stroke-linecap="round"/>
    <path d="M76 98 L78 82 L89 93 Z M89 87 L95 71 L102 85 Z" fill="#f472b6" ${DRAGON_LINE} stroke-width="2.5"/>
  </g>
  <g class="cr-dragon__leg cr-dragon__leg--front">
    <path d="M116 132 C114 142 114 148 116 154 L135 154 C137 148 135 144 130 142 L132 132 Z" fill="#9370f8" ${DRAGON_LINE}/>
    <path d="M118 154 v-4 M125 154 v-4 M132 154 v-4" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
  </g>
  <g class="cr-dragon__head">
    <path d="M123 106 C129 87 138 76 151 69 L162 84 C151 90 143 98 139 111 Z" fill="#a78bfa" ${DRAGON_LINE}/>
    <path d="M137 96 l8 -3 M141 88 l8 -3" stroke="#f472b6" stroke-width="3" stroke-linecap="round"/>
    <path d="M151 53 L137 31 L160 46 Z M166 48 L163 26 L175 46 Z" fill="#fef3c7" ${DRAGON_LINE} stroke-width="2.5"/>
    <path d="M161 76 L204 72 L202 79 L163 83 Z" fill="#7f1d1d"/>
    <g class="cr-dragon__jaw">
      <path d="M157 79 L203 74 C205 83 197 91 185 91 L167 91 C160 89 155 85 157 79 Z" fill="#8b5cf6" ${DRAGON_LINE}/>
    </g>
    <path d="M143 67 C143 50 158 42 175 44 C191 46 205 54 207 64 C209 72 203 76 195 76 L157 80 C148 80 143 75 143 67 Z" fill="#a78bfa" ${DRAGON_LINE}/>
    <path d="M176 76 l3 5 l3 -5 Z M189 75 l3 5 l3 -5 Z" fill="#fff" stroke="#2e1065" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M199 61 q4 -3 6 1" fill="none" stroke="#2e1065" stroke-width="2.5" stroke-linecap="round"/>
    <ellipse cx="190" cy="68" rx="5.5" ry="3" fill="#f9a8d4" opacity="0.8"/>
    <path d="M166 50 Q176 45 186 51" fill="none" stroke="#2e1065" stroke-width="3" stroke-linecap="round"/>
    <g class="cr-dragon__eye">
      <circle cx="176" cy="59" r="8.5" fill="#fff" stroke="#2e1065" stroke-width="2.5"/>
      <ellipse cx="178" cy="59" rx="2.8" ry="5.6" fill="#0f172a"/>
      <circle cx="179.5" cy="56" r="1.5" fill="#fff"/>
    </g>
  </g>
  <g class="cr-dragon__wing cr-dragon__wing--front">
    <path d="M112 88 C104 60 92 38 70 26 C76 40 76 50 72 58 C64 54 52 52 42 54 C54 62 60 72 60 82 C76 80 92 84 108 102 Z" fill="#c4b5fd" ${DRAGON_LINE}/>
    <path d="M107 95 C96 77 85 64 73 59 M103 92 C91 81 76 72 61 68" fill="none" stroke="#8b5cf6" stroke-width="2" stroke-linecap="round"/>
  </g>
</svg>`;

export const FLAME_PUFFS = 9;

/** Alov şırnağı: ağızdan çıxan «puf»lar (CSS nth-child ilə gecikmə/yayılma) + istilik parıltısı. */
export function flameMarkup() {
    let puffs = "";
    for (let i = 0; i < FLAME_PUFFS; i += 1) puffs += '<i class="cr-flame__puff"></i>';
    return `<span class="cr-flame" aria-hidden="true"><span class="cr-flame__glow"></span>${puffs}</span>`;
}

/** Nərə: ağızdan yayılan üç qövs (mətn yoxdur — tərcümə tələb etmir). */
export function roarMarkup() {
    return (
        '<span class="cr-roar" aria-hidden="true">' +
        '<svg viewBox="0 0 60 60" focusable="false"><path d="M10 18 Q22 30 10 42" /><path d="M24 10 Q42 30 24 50" /><path d="M38 4 Q60 30 38 56" /></svg>' +
        "</span>"
    );
}

/** Ayaq döyəndə yerdən qalxan toz buludları. */
export function dustMarkup() {
    return '<span class="cr-dust" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
}
