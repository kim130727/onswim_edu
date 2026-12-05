import {
  normalizeMathIconConfig,
  type MathIconConfig,
} from "./mathIconCatalog";

const INK = "#1E293B";
const GLASS = "#F8FAFC";
const GLASS_EDGE = "#CBD5E1";
const iconDataUriCache = new Map<string, string>();

function escXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderLabelPill(label: string, y = 148): string {
  if (!label) return "";
  const w = Math.min(144, Math.max(46, label.length * 11 + 20));
  const x = (160 - w) / 2;
  return `<g>
    <rect x="${x.toFixed(1)}" y="${y - 16}" width="${w.toFixed(1)}" height="24" rx="12" fill="#FFFFFF" stroke="${INK}" stroke-width="2.2"/>
    <text x="80" y="${y}" text-anchor="middle" font-family="'Noto Sans KR', sans-serif" font-size="13" font-weight="700" fill="${INK}">${escXml(label)}</text>
  </g>`;
}

function renderIconArtwork(cfg: MathIconConfig): string {
  const { name, color, fillLevel, tilt } = cfg;
  const f = Math.max(0, Math.min(1, fillLevel));

  switch (name) {
    case "water_bottle": {
      const liqH = Math.round(70 * f);
      const liqY = 128 - liqH;
      return `<g>
        <rect x="66" y="18" width="28" height="12" rx="4" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M68,30 L68,42 C54,48 50,58 50,70 L50,124 C50,131 55,134 62,134 L98,134 C105,134 110,131 110,124 L110,70 C110,58 106,48 92,42 L92,30 Z" fill="${GLASS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M53,${liqY} Q80,${liqY + 4} 107,${liqY} L107,124 C107,129 103,131 98,131 L62,131 C57,131 53,129 53,124 Z" fill="${color}" opacity="0.72"/>` : ""}
        <rect x="52" y="76" width="56" height="22" fill="#FFFFFF" opacity="0.88" stroke="${INK}" stroke-width="2"/>
        <line x1="62" y1="87" x2="98" y2="87" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
        <path d="M60,58 L60,118" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      </g>`;
    }
    case "milk_bottle": {
      const liqH = Math.round(68 * f);
      const liqY = 128 - liqH;
      return `<g>
        <rect x="64" y="20" width="32" height="11" rx="4" fill="#3B82F6" stroke="${INK}" stroke-width="3"/>
        <path d="M67,31 L67,46 L52,68 L52,126 C52,131 56,134 62,134 L98,134 C104,134 108,131 108,126 L108,68 L93,46 L93,31 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<rect x="55" y="${liqY}" width="50" height="${liqH}" rx="4" fill="${color}" opacity="0.85"/>` : ""}
        <rect x="55" y="78" width="50" height="24" fill="#EFF6FF" stroke="${INK}" stroke-width="2"/>
        <text x="80" y="95" text-anchor="middle" font-family="'Noto Sans KR', sans-serif" font-size="13" font-weight="800" fill="#1D4ED8">MILK</text>
      </g>`;
    }
    case "beaker": {
      const liqH = Math.round(78 * f);
      const liqY = 128 - liqH;
      return `<g>
        <path d="M36,34 L46,42 L46,124 C46,130 51,134 58,134 L106,134 C113,134 118,130 118,124 L118,34 Z" fill="${GLASS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M49,${liqY} Q82,${liqY + 5} 115,${liqY} L115,124 C115,128 111,131 106,131 L58,131 C53,131 49,128 49,124 Z" fill="${color}" opacity="0.72"/>` : ""}
        <g stroke="${INK}" stroke-width="2.2" stroke-linecap="round">
          <line x1="96" y1="54" x2="112" y2="54"/>
          <line x1="102" y1="72" x2="112" y2="72"/>
          <line x1="96" y1="90" x2="112" y2="90"/>
          <line x1="102" y1="108" x2="112" y2="108"/>
        </g>
        <path d="M56,48 L56,120" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" opacity="0.75"/>
      </g>`;
    }
    case "measuring_cylinder": {
      const liqH = Math.round(92 * f);
      const liqY = 122 - liqH;
      return `<g>
        <rect x="62" y="22" width="36" height="104" rx="4" fill="${GLASS}" stroke="${INK}" stroke-width="3"/>
        ${liqH > 0 ? `<rect x="65" y="${liqY}" width="30" height="${liqH}" fill="${color}" opacity="0.75"/>` : ""}
        <rect x="46" y="124" width="68" height="10" rx="5" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="3"/>
        <g stroke="${INK}" stroke-width="2" stroke-linecap="round">
          <line x1="84" y1="38" x2="94" y2="38"/>
          <line x1="88" y1="52" x2="94" y2="52"/>
          <line x1="84" y1="66" x2="94" y2="66"/>
          <line x1="88" y1="80" x2="94" y2="80"/>
          <line x1="84" y1="94" x2="94" y2="94"/>
          <line x1="88" y1="108" x2="94" y2="108"/>
        </g>
      </g>`;
    }
    case "cup": {
      const liqH = Math.round(64 * f);
      const liqY = 126 - liqH;
      return `<g>
        <path d="M46,42 L54,126 C55,131 60,134 66,134 L94,134 C100,134 105,131 106,126 L114,42 Z" fill="${GLASS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M52,${liqY} Q80,${liqY + 4} 108,${liqY} L103,126 C102,129 99,131 94,131 L66,131 C61,131 58,129 57,126 Z" fill="${color}" opacity="0.72"/>` : ""}
        <ellipse cx="80" cy="42" rx="34" ry="7" fill="#FFFFFF" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
    }
    case "bowl": {
      const liqH = Math.round(36 * f);
      const liqY = 114 - liqH;
      return `<g>
        <path d="M26,64 C26,106 48,124 80,124 C112,124 134,106 134,64 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M36,${liqY} Q80,${liqY + 6} 124,${liqY} C118,108 102,120 80,120 C58,120 42,108 36,${liqY} Z" fill="${color}" opacity="0.7"/>` : ""}
        <ellipse cx="80" cy="64" rx="54" ry="11" fill="#F1F5F9" stroke="${INK}" stroke-width="3"/>
        <rect x="60" y="122" width="40" height="10" rx="4" fill="#E2E8F0" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
    }
    case "shampoo_bottle":
      return `<g>
        <path d="M80,22 L106,22 L106,28 L86,28 L86,44 L74,44 L74,28 C74,24 76,22 80,22 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
        <rect x="68" y="42" width="24" height="10" rx="3" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="2.8"/>
        <rect x="48" y="52" width="64" height="82" rx="16" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <rect x="58" y="72" width="44" height="36" rx="8" fill="#FFFFFF" opacity="0.9" stroke="${INK}" stroke-width="2"/>
        <circle cx="80" cy="86" r="7" fill="${color}" opacity="0.5"/>
        <line x1="68" y1="100" x2="92" y2="100" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    case "shampoo_refill":
      return `<g>
        <path d="M98,26 L112,20 L118,30 L104,36 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M48,38 L98,32 L114,48 L120,124 C120,131 114,134 106,134 L54,134 C46,134 40,131 40,124 L46,44 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="54" y="64" width="52" height="34" rx="8" fill="#FFFFFF" opacity="0.92" stroke="${INK}" stroke-width="2"/>
        <text x="80" y="86" text-anchor="middle" font-family="'Noto Sans KR', sans-serif" font-size="13" font-weight="800" fill="${INK}">REFILL</text>
      </g>`;
    case "thermos":
      return `<g>
        <path d="M62,24 C62,18 68,16 80,16 C92,16 98,18 98,24 L98,42 L62,42 Z" fill="${INK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="56" y="42" width="48" height="90" rx="12" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <rect x="56" y="54" width="48" height="10" fill="#FFFFFF" opacity="0.45"/>
        <path d="M66,52 L66,122" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.4"/>
      </g>`;
    case "juice_bottle": {
      const liqH = Math.round(68 * f);
      const liqY = 128 - liqH;
      return `<g>
        <rect x="66" y="18" width="28" height="12" rx="4" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M68,30 L68,44 L48,66 L48,124 C48,131 54,134 62,134 L98,134 C106,134 112,131 112,124 L112,66 L92,44 L92,30 Z" fill="${GLASS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M51,${liqY} Q80,${liqY + 4} 109,${liqY} L109,124 C109,129 104,131 98,131 L62,131 C56,131 51,129 51,124 Z" fill="${color}" opacity="0.82"/>` : ""}
        <circle cx="80" cy="92" r="14" fill="#FFFFFF" opacity="0.9" stroke="${INK}" stroke-width="2"/>
        <circle cx="76" cy="90" r="4" fill="${color}"/><circle cx="84" cy="90" r="4" fill="${color}"/><circle cx="80" cy="96" r="4" fill="${color}"/>
      </g>`;
    }
    case "pitcher": {
      const liqH = Math.round(64 * f);
      const liqY = 126 - liqH;
      return `<g>
        <path d="M110,54 C132,54 136,88 112,102" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
        <path d="M110,54 C132,54 136,88 112,102" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M34,42 L48,48 L48,124 C48,130 54,134 62,134 L100,134 C108,134 112,130 112,124 L112,42 Z" fill="${GLASS}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<rect x="51" y="${liqY}" width="58" height="${liqH}" rx="4" fill="${color}" opacity="0.72"/>` : ""}
        <rect x="44" y="34" width="72" height="10" rx="5" fill="${color}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
    }
    case "bucket": {
      const liqH = Math.round(58 * f);
      const liqY = 126 - liqH;
      return `<g>
        <path d="M40,56 C40,22 120,22 120,56" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M38,56 L50,126 C51,131 56,134 62,134 L98,134 C104,134 109,131 110,126 L122,56 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${liqH > 0 ? `<path d="M45,${liqY} Q80,${liqY + 5} 115,${liqY} L108,126 L52,126 Z" fill="#FFFFFF" opacity="0.28"/>` : ""}
        <ellipse cx="80" cy="56" rx="42" ry="9" fill="#DBEAFE" stroke="${INK}" stroke-width="3"/>
      </g>`;
    }
    case "balance_scale": {
      const deg = tilt * 12;
      return `<g>
        <path d="M52,134 L108,134 L100,120 L60,120 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="75" y="46" width="10" height="76" rx="4" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="3"/>
        <g transform="rotate(${deg} 80 54)">
          <line x1="28" y1="54" x2="132" y2="54" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
          <line x1="34" y1="54" x2="24" y2="90" stroke="${INK}" stroke-width="2"/>
          <line x1="34" y1="54" x2="44" y2="90" stroke="${INK}" stroke-width="2"/>
          <path d="M18,90 L50,90 C48,100 20,100 18,90 Z" fill="${color}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
          <line x1="126" y1="54" x2="116" y2="90" stroke="${INK}" stroke-width="2"/>
          <line x1="126" y1="54" x2="136" y2="90" stroke="${INK}" stroke-width="2"/>
          <path d="M110,90 L142,90 C140,100 112,100 110,90 Z" fill="${color}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
        </g>
        <circle cx="80" cy="54" r="7" fill="#FFFFFF" stroke="${INK}" stroke-width="3"/>
      </g>`;
    }
    case "spring_scale":
      return `<g>
        <path d="M36,34 L124,34 L116,44 L44,44 Z" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="72" y="44" width="16" height="14" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M40,58 L120,58 L128,128 C128,132 124,134 118,134 L42,134 C36,134 32,132 32,128 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="80" cy="96" r="28" fill="#FFFFFF" stroke="${INK}" stroke-width="3"/>
        <line x1="80" y1="96" x2="96" y2="80" stroke="#EF4444" stroke-width="3" stroke-linecap="round"/>
        <circle cx="80" cy="96" r="4" fill="${INK}"/>
      </g>`;
    case "digital_scale":
      return `<g>
        <rect x="28" y="44" width="104" height="16" rx="8" fill="${GLASS_EDGE}" stroke="${INK}" stroke-width="3"/>
        <rect x="22" y="60" width="116" height="68" rx="14" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <rect x="40" y="76" width="80" height="34" rx="7" fill="#0F172A" stroke="${INK}" stroke-width="2.4"/>
        <text x="80" y="99" text-anchor="middle" font-family="monospace" font-size="16" font-weight="700" fill="#34D399">0.0 g</text>
      </g>`;
    case "weight_block":
      return `<g>
        <circle cx="80" cy="34" r="12" fill="none" stroke="${INK}" stroke-width="4.5"/>
        <path d="M50,48 L110,48 L122,124 C123,130 118,134 112,134 L48,134 C42,134 37,130 38,124 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="54" y="74" width="52" height="28" rx="6" fill="#FFFFFF" opacity="0.9" stroke="${INK}" stroke-width="2"/>
        <text x="80" y="93" text-anchor="middle" font-family="'Noto Sans KR', sans-serif" font-size="14" font-weight="800" fill="${INK}">1 kg</text>
      </g>`;
    case "cherry_box":
      return `<g>
        <rect x="26" y="48" width="108" height="80" rx="12" fill="#FEF2F2" stroke="${INK}" stroke-width="3"/>
        <rect x="26" y="48" width="108" height="22" rx="10" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M72,96 C74,80 82,76 86,74 C90,78 96,84 96,96" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="68" cy="104" r="12" fill="${color}" stroke="${INK}" stroke-width="2.6"/>
        <circle cx="94" cy="104" r="12" fill="${color}" stroke="${INK}" stroke-width="2.6"/>
        <circle cx="64" cy="100" r="3" fill="#FFFFFF" opacity="0.65"/>
        <circle cx="90" cy="100" r="3" fill="#FFFFFF" opacity="0.65"/>
      </g>`;
    case "meat_pack":
      return `<g>
        <rect x="22" y="42" width="116" height="84" rx="16" fill="#F8FAFC" stroke="${INK}" stroke-width="3"/>
        <path d="M38,68 C44,54 78,52 104,58 C122,62 126,86 116,102 C104,116 58,118 42,106 C32,96 34,78 38,68 Z" fill="${color}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M52,72 C68,68 92,72 104,82 M48,90 C68,86 88,92 100,100" fill="none" stroke="#FECACA" stroke-width="3.2" stroke-linecap="round"/>
      </g>`;
    case "sweet_potato":
      return `<g>
        <path d="M30,104 C26,84 44,58 76,46 C106,36 128,44 132,62 C136,80 116,108 82,118 C52,126 34,120 30,104 Z" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M54,74 C70,66 94,62 110,64" fill="none" stroke="#E9D5FF" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
        <circle cx="62" cy="96" r="2.4" fill="${INK}" opacity="0.5"/>
        <circle cx="96" cy="86" r="2.4" fill="${INK}" opacity="0.5"/>
      </g>`;
    case "corn":
      return `<g>
        <ellipse cx="80" cy="72" rx="22" ry="44" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M62,56 L98,56 M59,72 L101,72 M62,88 L98,88 M72,34 L72,106 M88,34 L88,106" stroke="#CA8A04" stroke-width="1.8"/>
        <path d="M56,74 C44,96 52,124 80,130 C72,112 66,94 56,74 Z" fill="#22C55E" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M104,74 C116,96 108,124 80,130 C88,112 94,94 104,74 Z" fill="#16A34A" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
      </g>`;
    case "potato":
      return `<g>
        <path d="M32,88 C30,62 56,44 86,46 C116,48 134,68 128,94 C122,118 94,126 64,122 C40,118 34,106 32,88 Z" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <circle cx="60" cy="74" r="3" fill="#92400E"/>
        <circle cx="96" cy="68" r="2.5" fill="#92400E"/>
        <circle cx="88" cy="100" r="3" fill="#92400E"/>
        <circle cx="58" cy="100" r="2.2" fill="#92400E"/>
      </g>`;
    case "watermelon":
      return `<g>
        <circle cx="80" cy="82" r="46" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M58,42 C48,66 48,98 58,122 M80,36 C74,64 74,100 80,128 M102,42 C112,66 112,98 102,122" fill="none" stroke="#14532D" stroke-width="5" stroke-linecap="round"/>
        <path d="M80,36 C82,26 90,22 96,24" fill="none" stroke="#15803D" stroke-width="3.2" stroke-linecap="round"/>
      </g>`;
    case "apple":
      return `<g>
        <path d="M80,46 C64,34 36,46 38,80 C40,112 62,130 80,124 C98,130 120,112 122,80 C124,46 96,34 80,46 Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M80,46 C80,32 86,24 94,22" fill="none" stroke="#78350F" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M82,36 C96,26 108,32 104,44 C94,46 86,42 82,36 Z" fill="#22C55E" stroke="${INK}" stroke-width="2.4"/>
        <path d="M54,64 C50,74 52,86 58,92" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.55"/>
      </g>`;
    case "notebook":
      return `<g>
        <rect x="40" y="26" width="84" height="106" rx="10" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <rect x="40" y="26" width="16" height="106" rx="4" fill="#1E293B" opacity="0.22"/>
        <rect x="64" y="46" width="46" height="28" rx="5" fill="#FFFFFF" stroke="${INK}" stroke-width="2.2"/>
        <line x1="72" y1="57" x2="102" y2="57" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="72" y1="65" x2="94" y2="65" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    case "pencil_case":
      return `<g>
        <rect x="24" y="54" width="112" height="56" rx="16" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <line x1="28" y1="74" x2="132" y2="74" stroke="${INK}" stroke-width="2.8" stroke-dasharray="6 4"/>
        <circle cx="118" cy="74" r="6" fill="#FACC15" stroke="${INK}" stroke-width="2.4"/>
        <rect x="44" y="84" width="48" height="12" rx="6" fill="#FFFFFF" opacity="0.85"/>
      </g>`;
    case "pencil":
      return `<g transform="rotate(-38 80 80)">
        <rect x="68" y="34" width="24" height="86" rx="3" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <line x1="76" y1="34" x2="76" y2="120" stroke="${INK}" stroke-width="1.8" opacity="0.45"/>
        <line x1="84" y1="34" x2="84" y2="120" stroke="${INK}" stroke-width="1.8" opacity="0.45"/>
        <polygon points="68,120 92,120 80,144" fill="#FDE68A" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <polygon points="75,134 85,134 80,144" fill="${INK}"/>
        <rect x="68" y="20" width="24" height="14" rx="4" fill="#FB7185" stroke="${INK}" stroke-width="3"/>
      </g>`;
    case "backpack":
      return `<g>
        <path d="M64,34 C64,20 96,20 96,34" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
        <rect x="38" y="36" width="84" height="96" rx="22" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <rect x="50" y="76" width="60" height="42" rx="12" fill="#FFFFFF" opacity="0.88" stroke="${INK}" stroke-width="2.6"/>
        <line x1="60" y1="90" x2="100" y2="90" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
      </g>`;
    case "truck":
      return `<g>
        <rect x="18" y="46" width="76" height="58" rx="8" fill="${color}" stroke="${INK}" stroke-width="3"/>
        <path d="M94,60 L124,60 L138,80 L138,104 L94,104 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M102,68 L120,68 L129,82 L102,82 Z" fill="#BAE6FD" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="44" cy="108" r="13" fill="#334155" stroke="${INK}" stroke-width="3"/>
        <circle cx="44" cy="108" r="5" fill="#E2E8F0"/>
        <circle cx="116" cy="108" r="13" fill="#334155" stroke="${INK}" stroke-width="3"/>
        <circle cx="116" cy="108" r="5" fill="#E2E8F0"/>
      </g>`;
    default:
      return `<circle cx="80" cy="80" r="44" fill="${color}" stroke="${INK}" stroke-width="3"/>`;
  }
}

export function renderMathIconSvg(rawConfig: Partial<MathIconConfig>): string {
  const cfg = normalizeMathIconConfig(rawConfig);
  const height = cfg.label ? 168 : 152;
  const art = renderIconArtwork(cfg);
  const pill = renderLabelPill(cfg.label, 154);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 ${height}" width="160" height="${height}">${art}${pill}</svg>`;
}

export function renderMathIconDataUri(rawConfig: Partial<MathIconConfig>): string {
  const svg = renderMathIconSvg(rawConfig);
  const cached = iconDataUriCache.get(svg);
  if (cached) return cached;
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (iconDataUriCache.size > 300) iconDataUriCache.clear();
  iconDataUriCache.set(svg, encoded);
  return encoded;
}
