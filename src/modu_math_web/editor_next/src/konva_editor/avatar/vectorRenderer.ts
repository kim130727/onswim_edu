import {
  BACKDROP_PALETTES,
  normalizeAvatarConfig,
  resolveClothPalette,
  resolveHairColorPalette,
  resolveSkinPalette,
  type AvatarAccessory,
  type AvatarConfig,
  type AvatarEyebrows,
  type AvatarEyes,
  type AvatarGlasses,
  type AvatarHairStyle,
  type AvatarMouth,
  type AvatarNose,
  type AvatarPose,
} from "./avatarParts";

const INK = "#1E293B";
const INK_SOFT = "#334155";
const WHITE = "#FFFFFF";

const svgDataUriCache = new Map<string, string>();

function renderBackdrop(backdrop: string, framing: AvatarConfig["framing"]): string {
  if (!backdrop || backdrop === "none") return "";
  const item = BACKDROP_PALETTES.find((b) => b.id === backdrop);
  if (!item || item.color === "transparent") return "";
  if (framing === "head") {
    return `<circle cx="120" cy="120" r="108" fill="${item.color}" stroke="#E2E8F0" stroke-width="2"/>`;
  }
  if (framing === "upper") {
    return `<rect x="12" y="12" width="216" height="256" rx="28" fill="${item.color}" stroke="#E2E8F0" stroke-width="2"/>`;
  }
  return `<rect x="12" y="12" width="216" height="336" rx="28" fill="${item.color}" stroke="#E2E8F0" stroke-width="2"/>`;
}

function renderHairBack(hair: AvatarHairStyle, hairColor: string): string {
  switch (hair) {
    case "afro":
      return `<path d="M52,118 C40,94 46,60 72,44 C88,28 152,28 168,44 C194,60 200,94 188,118 C194,136 184,154 166,154 L74,154 C56,154 46,136 52,118 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    case "bob":
      return `<path d="M62,102 C56,128 56,154 68,168 C78,176 92,174 98,168 L142,168 C148,174 162,176 172,168 C184,154 184,128 178,102 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    case "ponytail":
      return `<g>
        <path d="M150,58 C182,50 204,76 198,114 C194,134 180,144 170,136 C176,118 176,94 160,80 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <ellipse cx="156" cy="68" rx="8" ry="6" fill="#F43F5E" stroke="${INK}" stroke-width="2.4"/>
      </g>`;
    case "twintail":
      return `<g>
        <path d="M68,94 C44,96 32,126 40,162 C44,174 56,174 60,160 C62,140 66,120 74,108 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M172,94 C196,96 208,126 200,162 C196,174 184,174 180,160 C178,140 174,120 166,108 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="67" cy="98" r="6" fill="#F59E0B" stroke="${INK}" stroke-width="2.4"/>
        <circle cx="173" cy="98" r="6" fill="#F59E0B" stroke="${INK}" stroke-width="2.4"/>
      </g>`;
    case "wavy_long":
      return `<path d="M62,92 C52,116 58,136 52,158 C48,176 58,194 74,196 L166,196 C182,194 192,176 188,158 C182,136 188,116 178,92 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    case "braids":
      return `<g fill="${hairColor}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round">
        <ellipse cx="64" cy="134" rx="10" ry="12"/>
        <ellipse cx="62" cy="154" rx="9.5" ry="11"/>
        <ellipse cx="63" cy="173" rx="8.5" ry="10"/>
        <path d="M58,182 L63,198 L69,182 Z"/>
        <ellipse cx="176" cy="134" rx="10" ry="12"/>
        <ellipse cx="178" cy="154" rx="9.5" ry="11"/>
        <ellipse cx="177" cy="173" rx="8.5" ry="10"/>
        <path d="M171,182 L177,198 L182,182 Z"/>
        <rect x="57" y="179" width="12" height="5" rx="2.5" fill="#EC4899"/>
        <rect x="171" y="179" width="12" height="5" rx="2.5" fill="#EC4899"/>
      </g>`;
    case "buns":
      return `<g fill="${hairColor}" stroke="${INK}" stroke-width="3">
        <circle cx="66" cy="60" r="20"/>
        <circle cx="174" cy="60" r="20"/>
        <path d="M58,52 C62,47 70,47 74,52" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M166,52 C170,47 178,47 182,52" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    case "hijab":
      return `<path d="M56,110 C54,54 84,36 120,36 C156,36 186,54 184,110 C186,150 176,184 156,196 L84,196 C64,184 54,150 56,110 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    default:
      return "";
  }
}

function renderHairFront(hair: AvatarHairStyle, hairColor: string, clothAccent: string): string {
  const sheen = `<path d="M88,62 C104,53 134,53 150,62" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="3" stroke-linecap="round"/>`;
  switch (hair) {
    case "dandy":
      return `<g>
        <path d="M64,108 C62,62 86,42 120,42 C154,42 178,62 176,108 C170,88 158,82 146,82 C138,88 128,88 120,80 C110,89 96,89 88,82 C78,84 70,92 64,108 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${sheen}
      </g>`;
    case "spiky":
      return `<g>
        <path d="M64,106 C60,72 72,56 78,46 L94,54 L106,34 L122,49 L138,34 L148,54 L166,46 C172,58 180,74 176,106 C168,88 156,82 144,82 L134,74 L120,84 L106,74 L94,82 C82,82 72,88 64,106 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${sheen}
      </g>`;
    case "parted":
      return `<g>
        <path d="M64,110 C60,64 84,42 120,42 C156,42 180,64 176,110 C170,86 156,74 134,72 C122,84 102,88 84,84 C74,88 68,96 64,110 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M134,72 C130,58 136,48 144,45" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
        ${sheen}
      </g>`;
    case "curls":
      return `<g>
        <path d="M64,108 C56,92 60,72 74,62 C78,46 98,38 118,44 C136,36 158,44 166,60 C180,70 184,90 176,108 C168,94 158,86 148,88 C140,78 128,78 120,86 C112,78 98,78 90,88 C80,86 70,94 64,108 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${sheen}
      </g>`;
    case "afro":
      return `<path d="M72,96 C82,78 100,72 120,74 C140,72 158,78 168,96 C158,84 142,80 120,82 C98,80 82,84 72,96 Z" fill="${hairColor}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
    case "buzz":
      return `<path d="M68,100 C68,62 90,46 120,46 C150,46 172,62 172,100 C162,80 144,74 120,74 C96,74 78,80 68,100 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    case "bob":
    case "ponytail":
    case "twintail":
    case "wavy_long":
    case "braids":
    case "buns":
      return `<g>
        <path d="M64,112 C62,62 86,42 120,42 C154,42 178,62 176,112 C168,88 156,78 144,78 C134,88 126,86 120,76 C114,86 104,88 94,78 C82,78 72,88 64,112 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        ${sheen}
      </g>`;
    case "headband":
      return `<g>
        <path d="M64,110 C62,62 86,42 120,42 C154,42 178,62 176,110 C168,88 156,80 144,80 C134,86 126,86 120,78 C114,86 106,86 96,80 C84,80 72,88 64,110 Z" fill="${hairColor}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M66,86 C74,50 166,50 174,86 C164,62 76,62 66,86 Z" fill="${clothAccent}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
      </g>`;
    case "cap":
      return `<g>
        <path d="M66,104 C66,88 74,80 86,78 L154,78 C166,80 174,88 174,104 C166,90 156,86 144,86 L96,86 C84,86 74,90 66,104 Z" fill="${hairColor}" stroke="${INK}" stroke-width="2.6"/>
        <path d="M64,82 C66,46 90,34 120,34 C150,34 174,46 176,82 Z" fill="${clothAccent}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M58,82 C88,72 152,72 190,82 C194,84 192,90 184,90 L66,88 C58,88 55,84 58,82 Z" fill="${INK_SOFT}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
        <circle cx="120" cy="34" r="4" fill="${INK_SOFT}" stroke="${INK}" stroke-width="2"/>
      </g>`;
    case "beanie":
      return `<g>
        <path d="M64,106 C66,92 76,86 88,86 L152,86 C164,86 174,92 176,106 C168,94 156,90 144,92 L96,92 C84,90 72,94 64,106 Z" fill="${hairColor}" stroke="${INK}" stroke-width="2.6"/>
        <path d="M64,84 C66,44 90,32 120,32 C150,32 174,44 176,84 Z" fill="${clothAccent}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="60" y="72" width="120" height="18" rx="9" fill="${clothAccent}" stroke="${INK}" stroke-width="3"/>
        <line x1="82" y1="73" x2="82" y2="89" stroke="${INK}" stroke-width="2" opacity="0.45"/>
        <line x1="101" y1="73" x2="101" y2="89" stroke="${INK}" stroke-width="2" opacity="0.45"/>
        <line x1="120" y1="73" x2="120" y2="89" stroke="${INK}" stroke-width="2" opacity="0.45"/>
        <line x1="139" y1="73" x2="139" y2="89" stroke="${INK}" stroke-width="2" opacity="0.45"/>
        <line x1="158" y1="73" x2="158" y2="89" stroke="${INK}" stroke-width="2" opacity="0.45"/>
        <circle cx="120" cy="28" r="8" fill="${clothAccent}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
    case "hijab":
      return `<path d="M68,120 C68,72 90,56 120,56 C150,56 172,72 172,120 C172,148 156,170 120,174 C84,170 68,148 68,120 Z" fill="none" stroke="${INK}" stroke-width="3"/>`;
    default:
      return "";
  }
}

function renderEyes(eyes: AvatarEyes): string {
  switch (eyes) {
    case "gentle":
      return `<g>
        <ellipse cx="97" cy="116" rx="5.2" ry="6.2" fill="${INK}"/>
        <ellipse cx="143" cy="116" rx="5.2" ry="6.2" fill="${INK}"/>
        <circle cx="98.8" cy="113.8" r="1.8" fill="${WHITE}"/>
        <circle cx="144.8" cy="113.8" r="1.8" fill="${WHITE}"/>
      </g>`;
    case "sparkle":
      return `<g>
        <circle cx="97" cy="116" r="7" fill="${INK}"/>
        <circle cx="143" cy="116" r="7" fill="${INK}"/>
        <circle cx="99.5" cy="113.2" r="2.6" fill="${WHITE}"/>
        <circle cx="94.5" cy="118.4" r="1.2" fill="${WHITE}"/>
        <circle cx="145.5" cy="113.2" r="2.6" fill="${WHITE}"/>
        <circle cx="140.5" cy="118.4" r="1.2" fill="${WHITE}"/>
      </g>`;
    case "smile":
      return `<g fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round">
        <path d="M89,118 C92,110 102,110 105,118"/>
        <path d="M135,118 C138,110 148,110 151,118"/>
      </g>`;
    case "wink":
      return `<g>
        <ellipse cx="97" cy="116" rx="5.2" ry="6.2" fill="${INK}"/>
        <circle cx="98.8" cy="113.8" r="1.8" fill="${WHITE}"/>
        <path d="M135,117 C139,110 147,110 151,117" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>
      </g>`;
    case "thinking":
      return `<g>
        <ellipse cx="97" cy="116" rx="5.4" ry="5.8" fill="${WHITE}" stroke="${INK}" stroke-width="2.4"/>
        <circle cx="99" cy="114.5" r="2.8" fill="${INK}"/>
        <ellipse cx="143" cy="116" rx="5.4" ry="5.8" fill="${WHITE}" stroke="${INK}" stroke-width="2.4"/>
        <circle cx="145" cy="114.5" r="2.8" fill="${INK}"/>
      </g>`;
    case "focus":
      return `<g>
        <path d="M90,113 L105,115" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M150,113 L135,115" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="97.5" cy="117.5" r="4.5" fill="${INK}"/>
        <circle cx="142.5" cy="117.5" r="4.5" fill="${INK}"/>
        <circle cx="99" cy="116" r="1.4" fill="${WHITE}"/>
        <circle cx="144" cy="116" r="1.4" fill="${WHITE}"/>
      </g>`;
    case "round":
      return `<g>
        <circle cx="97" cy="116" r="7.2" fill="${WHITE}" stroke="${INK}" stroke-width="2.6"/>
        <circle cx="97" cy="116" r="3.6" fill="${INK}"/>
        <circle cx="98.4" cy="114.6" r="1.2" fill="${WHITE}"/>
        <circle cx="143" cy="116" r="7.2" fill="${WHITE}" stroke="${INK}" stroke-width="2.6"/>
        <circle cx="143" cy="116" r="3.6" fill="${INK}"/>
        <circle cx="144.4" cy="114.6" r="1.2" fill="${WHITE}"/>
      </g>`;
    case "sleepy":
      return `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round">
        <path d="M89,115 C93,121 101,121 105,115"/>
        <path d="M135,115 C139,121 147,121 151,115"/>
      </g>`;
    default:
      return "";
  }
}

function renderEyebrows(eyebrows: AvatarEyebrows): string {
  switch (eyebrows) {
    case "soft":
      return `<g fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round">
        <path d="M87,102 C92,98 101,98 106,101"/>
        <path d="M134,101 C139,98 148,98 153,102"/>
      </g>`;
    case "straight":
      return `<g fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round">
        <line x1="87" y1="101" x2="106" y2="101"/>
        <line x1="134" y1="101" x2="153" y2="101"/>
      </g>`;
    case "raised":
      return `<g fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round">
        <path d="M87,100 C92,94 101,94 106,99"/>
        <path d="M134,101 C139,98 148,97 153,100"/>
      </g>`;
    case "worried":
      return `<g fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round">
        <path d="M87,103 C93,101 101,98 106,96"/>
        <path d="M134,96 C139,98 147,101 153,103"/>
      </g>`;
    case "bold":
      return `<g fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round">
        <path d="M86,102 C92,99 101,99 107,101"/>
        <path d="M133,101 C139,99 148,99 154,102"/>
      </g>`;
    case "none":
    default:
      return "";
  }
}

function renderNose(nose: AvatarNose): string {
  switch (nose) {
    case "curve":
      return `<path d="M119,122 C122,126 122,130 118,131" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    case "dot":
      return `<circle cx="120" cy="128" r="2.2" fill="${INK}"/>`;
    case "round":
      return `<path d="M116,128 C118,132 122,132 124,128" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    case "line":
      return `<path d="M120,119 L118,130 L123,130" fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "none":
    default:
      return "";
  }
}

function renderMouth(mouth: AvatarMouth): string {
  switch (mouth) {
    case "smile":
      return `<path d="M108,142 C114,149 126,149 132,142" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
    case "grin":
      return `<g>
        <path d="M105,140 C109,153 131,153 135,140 Z" fill="${WHITE}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
      </g>`;
    case "talking":
      return `<g>
        <path d="M108,140 C110,153 130,153 132,140 Z" fill="#E11D48" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M114,149 C118,146 122,146 126,149" fill="#FB7185"/>
      </g>`;
    case "curious":
      return `<ellipse cx="120" cy="145" rx="5.5" ry="6.5" fill="#E11D48" stroke="${INK}" stroke-width="2.6"/>`;
    case "smirk":
      return `<path d="M110,145 C118,146 126,144 132,139" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
    case "shy":
      return `<path d="M111,143 C114,147 118,147 120,144 C122,147 126,147 129,143" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
    case "quiet":
      return `<line x1="112" y1="144" x2="128" y2="144" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
    default:
      return "";
  }
}

function renderGlasses(glasses: AvatarGlasses): string {
  switch (glasses) {
    case "round":
      return `<g fill="rgba(255,255,255,0.22)" stroke="${INK}" stroke-width="2.8">
        <circle cx="96" cy="116" r="14.5"/>
        <circle cx="144" cy="116" r="14.5"/>
        <path d="M110.5,116 C115,113 125,113 129.5,116" fill="none"/>
        <line x1="73" y1="114" x2="81.5" y2="115"/>
        <line x1="158.5" y1="115" x2="167" y2="114"/>
      </g>`;
    case "square":
      return `<g fill="rgba(255,255,255,0.18)" stroke="${INK}" stroke-width="3">
        <rect x="80" y="104" width="31" height="23" rx="5"/>
        <rect x="129" y="104" width="31" height="23" rx="5"/>
        <line x1="111" y1="114" x2="129" y2="114"/>
        <line x1="72" y1="113" x2="80" y2="113"/>
        <line x1="160" y1="113" x2="168" y2="113"/>
      </g>`;
    case "sunglasses":
      return `<g stroke="${INK}" stroke-width="2.8" stroke-linejoin="round">
        <path d="M78,106 L112,106 L109,124 C108,128 103,130 95,130 C86,130 81,127 80,122 Z" fill="#0F172A"/>
        <path d="M128,106 L162,106 L160,122 C159,127 154,130 145,130 C137,130 132,128 131,124 Z" fill="#0F172A"/>
        <line x1="112" y1="111" x2="128" y2="111"/>
        <line x1="85" y1="111" x2="94" y2="111" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="135" y1="111" x2="144" y2="111" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    case "cat_eye":
      return `<g fill="rgba(255,255,255,0.18)" stroke="#BE185D" stroke-width="2.8" stroke-linejoin="round">
        <path d="M76,105 L112,109 L109,124 C107,128 96,129 88,127 C80,124 78,116 76,105 Z"/>
        <path d="M164,105 L128,109 L131,124 C133,128 144,129 152,127 C160,124 162,116 164,105 Z"/>
        <line x1="112" y1="113" x2="128" y2="113"/>
      </g>`;
    case "none":
    default:
      return "";
  }
}

function renderSkinAccessory(accessory: AvatarAccessory): string {
  if (accessory === "freckles") {
    return `<g fill="#9A5B3A" opacity="0.65">
      <circle cx="84" cy="131" r="1.5"/><circle cx="90" cy="134" r="1.5"/><circle cx="86" cy="137" r="1.4"/>
      <circle cx="156" cy="131" r="1.5"/><circle cx="150" cy="134" r="1.5"/><circle cx="154" cy="137" r="1.4"/>
    </g>`;
  }
  if (accessory === "bandaid") {
    return `<g transform="translate(143,128) rotate(-14)">
      <rect x="0" y="0" width="18" height="8" rx="3" fill="#FDE68A" stroke="${INK}" stroke-width="1.8"/>
      <line x1="6" y1="1" x2="6" y2="7" stroke="#D97706" stroke-width="1.2"/>
      <line x1="12" y1="1" x2="12" y2="7" stroke="#D97706" stroke-width="1.2"/>
    </g>`;
  }
  return "";
}

function renderTopAccessory(accessory: AvatarAccessory): string {
  switch (accessory) {
    case "star_pin":
      return `<polygon points="154,70 157,77 165,78 159,83 161,91 154,87 147,91 149,83 143,78 151,77" fill="#FACC15" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;
    case "flower_clip":
      return `<g transform="translate(154,80)">
        <circle cx="0" cy="-7" r="5" fill="#F472B6" stroke="${INK}" stroke-width="2"/>
        <circle cx="7" cy="-2" r="5" fill="#F472B6" stroke="${INK}" stroke-width="2"/>
        <circle cx="4" cy="6" r="5" fill="#F472B6" stroke="${INK}" stroke-width="2"/>
        <circle cx="-4" cy="6" r="5" fill="#F472B6" stroke="${INK}" stroke-width="2"/>
        <circle cx="-7" cy="-2" r="5" fill="#F472B6" stroke="${INK}" stroke-width="2"/>
        <circle cx="0" cy="0" r="4" fill="#FDE047" stroke="${INK}" stroke-width="1.8"/>
      </g>`;
    case "ribbon":
      return `<g transform="translate(154,76) rotate(16)">
        <path d="M0,0 L-13,-7 C-16,-2 -16,4 -13,8 Z" fill="#FB7185" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M0,0 L13,-7 C16,-2 16,4 13,8 Z" fill="#FB7185" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="0" cy="0" r="4" fill="#F43F5E" stroke="${INK}" stroke-width="2.2"/>
      </g>`;
    case "headphones":
      return `<g>
        <path d="M62,110 C60,52 86,34 120,34 C154,34 180,52 178,110" fill="none" stroke="${INK_SOFT}" stroke-width="7" stroke-linecap="round"/>
        <path d="M62,110 C60,52 86,34 120,34 C154,34 180,52 178,110" fill="none" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
        <rect x="53" y="102" width="14" height="30" rx="7" fill="#38BDF8" stroke="${INK}" stroke-width="2.6"/>
        <rect x="173" y="102" width="14" height="30" rx="7" fill="#38BDF8" stroke="${INK}" stroke-width="2.6"/>
      </g>`;
    default:
      return "";
  }
}

function renderBodyAndPose(
  pose: AvatarPose,
  skin: string,
  cloth: string,
  clothShadow: string,
  clothAccent: string,
  includeLegs: boolean,
): { back: string; front: string } {
  const legs = includeLegs
    ? `<g>
        <path d="M88,266 L84,328 C84,334 90,336 96,336 L108,336 C112,336 114,332 114,326 L116,266 Z" fill="#334155" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M124,266 L126,326 C126,332 128,336 132,336 L144,336 C150,336 156,334 156,328 L152,266 Z" fill="#334155" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M78,336 C78,328 90,326 108,326 C113,326 116,330 116,336 L116,344 C116,347 113,348 108,348 L82,348 C79,348 78,345 78,336 Z" fill="${WHITE}" stroke="${INK}" stroke-width="3"/>
        <path d="M124,336 C124,330 127,326 132,326 C150,326 162,328 162,336 C162,345 161,348 158,348 L132,348 C127,348 124,347 124,344 Z" fill="${WHITE}" stroke="${INK}" stroke-width="3"/>
      </g>`
    : "";

  const torso = `<g>
    <path d="M78,194 C86,182 104,178 120,178 C136,178 154,182 162,194 L168,268 C168,274 162,276 154,276 L86,276 C78,276 72,274 72,268 Z" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M104,179 L120,196 L136,179" fill="${clothAccent}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M150,194 L158,272 L166,270 L161,196 Z" fill="${clothShadow}" opacity="0.35"/>
  </g>`;

  let armsBack = "";
  let armsFront = "";

  switch (pose) {
    case "thinking":
      armsBack = `<path d="M78,196 C58,206 56,232 76,242 L114,242 C122,242 124,230 114,228 L86,226" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
      armsFront = `<g>
        <path d="M160,196 C178,210 176,236 152,238 C142,238 134,216 134,178" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="131" cy="166" r="11" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M126,158 L124,148" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>
      </g>`;
      break;
    case "pencil":
      armsBack = `<g>
        <path d="M78,196 C60,210 58,236 74,252" fill="none" stroke="${cloth}" stroke-width="20" stroke-linecap="round"/>
        <path d="M78,196 C60,210 58,236 74,252" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
        <circle cx="75" cy="254" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
      armsFront = `<g>
        <path d="M162,196 C182,206 188,224 172,236" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <g transform="translate(174,218) rotate(-36)">
          <rect x="-4" y="-34" width="8" height="44" rx="2" fill="#FACC15" stroke="${INK}" stroke-width="2.4"/>
          <polygon points="-4,-34 4,-34 0,-44" fill="#FDE68A" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
          <polygon points="-1.5,-40 1.5,-40 0,-44" fill="${INK}"/>
          <rect x="-4" y="6" width="8" height="6" rx="1" fill="#FB7185" stroke="${INK}" stroke-width="2.2"/>
        </g>
        <circle cx="171" cy="233" r="10.5" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
      break;
    case "pointing":
      armsBack = `<g>
        <path d="M78,196 C62,214 62,238 74,252" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
        <circle cx="75" cy="252" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
      armsFront = `<g>
        <path d="M160,196 C178,192 192,180 198,166" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M160,196 C178,192 192,180 198,166" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="201" cy="161" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M203,152 L208,136" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M203,152 L208,136" stroke="${skin}" stroke-width="2.4" stroke-linecap="round"/>
      </g>`;
      break;
    case "cheering":
      armsBack = `<g>
        <path d="M78,196 C54,180 44,158 48,136" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M78,196 C54,180 44,158 48,136" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="48" cy="130" r="10.5" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M162,196 C186,180 196,158 192,136" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M162,196 C186,180 196,158 192,136" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="192" cy="130" r="10.5" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
      break;
    case "waving":
      armsBack = `<g>
        <path d="M78,196 C62,214 62,238 74,252" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M78,196 C62,214 62,238 74,252" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="75" cy="254" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M162,196 C186,186 198,166 194,142" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M162,196 C186,186 198,166 194,142" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="193" cy="135" r="11" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M206,122 C210,126 211,132 209,138" fill="none" stroke="#94A3B8" stroke-width="2.4" stroke-linecap="round"/>
      </g>`;
      break;
    case "standing":
    default:
      armsBack = `<g>
        <path d="M78,196 C62,216 62,240 72,254" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M78,196 C62,216 62,240 72,254" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="73" cy="256" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
        <path d="M162,196 C178,216 178,240 168,254" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>
        <path d="M162,196 C178,216 178,240 168,254" fill="none" stroke="${cloth}" stroke-width="16" stroke-linecap="round"/>
        <circle cx="167" cy="256" r="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
      </g>`;
      break;
  }

  return {
    back: `${legs}${armsBack}${torso}`,
    front: armsFront,
  };
}

export function renderVectorAvatarSvg(rawConfig: Partial<AvatarConfig>): string {
  const config = normalizeAvatarConfig(rawConfig);
  const skinPal = resolveSkinPalette(config.skin);
  const hairPal = resolveHairColorPalette(config.hairColor);
  const clothPal = resolveClothPalette(config.clothColor);

  const skin = skinPal.color;
  const blush = skinPal.blush ?? "#FB7185";
  const skinShadow = skinPal.shadow ?? "#E2B592";
  const hairColor = hairPal.color;
  const cloth = clothPal.color;
  const clothShadow = clothPal.shadow ?? "#312E81";
  const clothAccent = clothPal.accent ?? "#E0E7FF";

  const height = config.framing === "head" ? 240 : config.framing === "upper" ? 280 : 360;
  const headShiftY = config.framing === "head" ? 12 : 0;

  const backdrop = renderBackdrop(config.backdrop, config.framing);
  const body =
    config.framing === "head"
      ? {
          back: `<path d="M84,218 C92,196 106,190 120,190 C134,190 148,196 156,218 L160,238 L80,238 Z" fill="${cloth}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
                 <path d="M105,191 L120,206 L135,191" fill="${clothAccent}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`,
          front: "",
        }
      : renderBodyAndPose(
          config.pose,
          skin,
          cloth,
          clothShadow,
          clothAccent,
          config.framing === "full",
        );

  const neck = `<g>
    <rect x="108" y="162" width="24" height="24" rx="10" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
    <path d="M109,169 C116,174 124,174 131,169 L131,175 C124,180 116,180 109,175 Z" fill="${skinShadow}" opacity="0.65"/>
  </g>`;

  const ears =
    config.hair === "hijab"
      ? ""
      : `<g>
          <circle cx="67" cy="122" r="11" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
          <path d="M64,119 C67,120 67,125 64,126" fill="none" stroke="${skinShadow}" stroke-width="2" stroke-linecap="round"/>
          <circle cx="173" cy="122" r="11" fill="${skin}" stroke="${INK}" stroke-width="2.8"/>
          <path d="M176,119 C173,120 173,125 176,126" fill="none" stroke="${skinShadow}" stroke-width="2" stroke-linecap="round"/>
        </g>`;

  const head = `<path d="M68,116 C68,72 90,54 120,54 C150,54 172,72 172,116 C172,150 152,172 120,172 C88,172 68,150 68,116 Z" fill="${skin}" stroke="${INK}" stroke-width="3"/>`;

  const cheeks = `<g fill="${blush}" opacity="0.34">
    <ellipse cx="86" cy="133" rx="9" ry="5.5"/>
    <ellipse cx="154" cy="133" rx="9" ry="5.5"/>
  </g>`;

  const inner = [
    renderHairBack(config.hair, hairColor),
    body.back,
    neck,
    ears,
    head,
    cheeks,
    renderSkinAccessory(config.accessory),
    renderEyes(config.eyes),
    renderEyebrows(config.eyebrows),
    renderNose(config.nose),
    renderMouth(config.mouth),
    renderHairFront(config.hair, hairColor, cloth),
    renderGlasses(config.glasses),
    renderTopAccessory(config.accessory),
    body.front,
  ].join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 ${height}" width="240" height="${height}">${backdrop}<g transform="translate(0,${headShiftY})">${inner}</g></svg>`;
}

export function svgToDataUri(svg: string): string {
  const cached = svgDataUriCache.get(svg);
  if (cached) return cached;
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (svgDataUriCache.size > 300) svgDataUriCache.clear();
  svgDataUriCache.set(svg, encoded);
  return encoded;
}

export function renderVectorAvatarDataUri(rawConfig: Partial<AvatarConfig>): string {
  return svgToDataUri(renderVectorAvatarSvg(rawConfig));
}

export type PartThumbnailCategory =
  | "hair"
  | "eyes"
  | "eyebrows"
  | "nose"
  | "mouth"
  | "glasses"
  | "accessory"
  | "pose";

/**
 * Renders a Notion-Faces-style zoomed part-only SVG thumbnail so users can
 * immediately distinguish fine facial/hair/accessory details at a glance.
 */
export function renderPartThumbnailSvg(
  category: PartThumbnailCategory,
  optionId: string,
  baseConfig: AvatarConfig,
): string {
  const ghostHead = `<path d="M68,116 C68,72 90,54 120,54 C150,54 172,72 172,116 C172,150 152,172 120,172 C88,172 68,150 68,116 Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2.4"/>`;
  const hairColor = resolveHairColorPalette(baseConfig.hairColor).color;
  const clothPal = resolveClothPalette(baseConfig.clothColor);

  switch (category) {
    case "hair": {
      const id = optionId as AvatarHairStyle;
      const inner = `${renderHairBack(id, hairColor)}${ghostHead}${renderHairFront(id, hairColor, clothPal.color)}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="28 18 184 184" width="120" height="120">${inner}</svg>`;
    }
    case "eyes": {
      const inner = renderEyes(optionId as AvatarEyes);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="72 94 96 48" width="120" height="60">${inner}</svg>`;
    }
    case "eyebrows": {
      const faintEyes = `<circle cx="97" cy="116" r="3.2" fill="#CBD5E1"/><circle cx="143" cy="116" r="3.2" fill="#CBD5E1"/>`;
      const inner =
        optionId === "none"
          ? `${faintEyes}<line x1="108" y1="92" x2="132" y2="112" stroke="#94A3B8" stroke-width="2.4" stroke-linecap="round"/>`
          : `${faintEyes}${renderEyebrows(optionId as AvatarEyebrows)}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="72 82 96 48" width="120" height="60">${inner}</svg>`;
    }
    case "nose": {
      const inner =
        optionId === "none"
          ? `<circle cx="120" cy="126" r="10" fill="none" stroke="#CBD5E1" stroke-width="2" stroke-dasharray="3 3"/>`
          : renderNose(optionId as AvatarNose);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="96 108 48 36" width="120" height="90">${inner}</svg>`;
    }
    case "mouth": {
      const inner = renderMouth(optionId as AvatarMouth);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="88 128 64 36" width="120" height="68">${inner}</svg>`;
    }
    case "glasses": {
      const inner =
        optionId === "none"
          ? `<circle cx="120" cy="116" r="16" fill="none" stroke="#CBD5E1" stroke-width="2.4" stroke-dasharray="4 3"/><line x1="109" y1="105" x2="131" y2="127" stroke="#94A3B8" stroke-width="2.4" stroke-linecap="round"/>`
          : renderGlasses(optionId as AvatarGlasses);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="64 90 112 56" width="120" height="60">${inner}</svg>`;
    }
    case "accessory": {
      if (optionId === "none") {
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="64 64 112 112" width="120" height="120"><circle cx="120" cy="120" r="24" fill="none" stroke="#CBD5E1" stroke-width="2.6" stroke-dasharray="5 4"/><line x1="104" y1="104" x2="136" y2="136" stroke="#94A3B8" stroke-width="2.6" stroke-linecap="round"/></svg>`;
      }
      const id = optionId as AvatarAccessory;
      const inner = `${ghostHead}${renderSkinAccessory(id)}${renderTopAccessory(id)}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="42 26 156 156" width="120" height="120">${inner}</svg>`;
    }
    case "pose": {
      const svg = renderVectorAvatarSvg({
        ...baseConfig,
        framing: "upper",
        backdrop: "none",
        pose: optionId as AvatarPose,
      });
      return svg;
    }
  }
}

export function renderPartThumbnailDataUri(
  category: PartThumbnailCategory,
  optionId: string,
  baseConfig: AvatarConfig,
): string {
  return svgToDataUri(renderPartThumbnailSvg(category, optionId, baseConfig));
}
