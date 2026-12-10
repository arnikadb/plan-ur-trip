// Small hand-drawn style line icons + paper ephemera, as SVG strings. No emoji anywhere.

const s = (body, w = 16, h = 16, vb = "0 0 24 24", extra = "") =>
  `<svg class="ico" width="${w}" height="${h}" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const icon = {
  tram: (n = 16) => s(`<rect x="6" y="5" width="12" height="13" rx="3"/><path d="M6 12h12M9 18l-2 3M15 18l2 3M9 2h6M12 2v3"/><circle cx="9.5" cy="15" r=".6" fill="currentColor"/><circle cx="14.5" cy="15" r=".6" fill="currentColor"/>`, n, n),
  train: (n = 16) => s(`<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10h12M8 21l2-4M16 21l-2-4"/><circle cx="9.5" cy="13.5" r=".6" fill="currentColor"/><circle cx="14.5" cy="13.5" r=".6" fill="currentColor"/>`, n, n),
  ferry: (n = 16) => s(`<path d="M3 15h18l-2.5 4H5.5zM6 15V9h12v6M9 9V6h6v3M2 21c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1"/>`, n, n),
  bus: (n = 16) => s(`<rect x="5" y="3" width="14" height="15" rx="2.5"/><path d="M5 11h14M8 18v2M16 18v2M8 7h8"/><circle cx="8.5" cy="14.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="14.5" r=".6" fill="currentColor"/>`, n, n),
  walk: (n = 16) => s(`<path d="M8.5 4.5c1.4 0 2 1.6 1.8 3.6-.2 1.8-1 3-2.1 3-1 0-1.6-1.3-1.5-3 .1-2 .6-3.6 1.8-3.6zM7 13.2l2.8.3-.3 2c-.2 1-1 1.5-1.7 1.3-.7-.2-1-.9-.8-1.6zM15.5 8c1.2 0 1.8 1.5 1.6 3.3-.2 1.6-.9 2.7-1.9 2.7-.9 0-1.4-1.1-1.3-2.7.1-1.8.6-3.3 1.6-3.3zM14 16.4l2.6.3-.3 1.9c-.2.9-.9 1.4-1.6 1.2-.6-.2-.9-.8-.7-1.5z"/>`, n, n),
  cup: (n = 16) => s(`<path d="M4 9h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M7 3c0 1.5 1.5 1.5 1.5 3M11 3c0 1.5 1.5 1.5 1.5 3M3 21h15"/>`, n, n),
  fork: (n = 16) => s(`<path d="M7 3v6a2 2 0 0 0 4 0V3M9 3v18M16 21V3c-2 1.5-3 4-3 7 0 2 1.3 3 3 3"/>`, n, n),
  glass: (n = 16) => s(`<path d="M7 3h10l-.5 5a4.5 4.5 0 0 1-9 0zM12 13v7M8.5 21h7M7.4 7h9.2"/>`, n, n),
  hotel: (n = 16) => s(`<path d="M3 20V9l9-5 9 5v11M8 20v-5h8v5M3 20h18"/>`, n, n),
  pin: (n = 16) => s(`<path d="M12 21s6.5-5.8 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 15.2 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.2"/>`, n, n),
  arrowR: (w = 64, h = 28) => `<svg class="ico" width="${w}" height="${h}" viewBox="0 0 64 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 15c10-2 24-3 36-2.5 7 .3 13 .8 22 1.5M48 4c4 4 8 7 12 10-4 3-8 6-11 10"/></svg>`,
  upload: (n = 16) => s(`<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M4 15v4h16v-4"/>`, n, n),
  refresh: (n = 16) => s(`<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>`, n, n),
  x: (n = 12) => s(`<path d="M6 6l12 12M18 6 6 18"/>`, n, n),
};
export const stopIcon = (kind, n) => kind === "train" ? icon.train(n) : kind === "ferry" ? icon.ferry(n) : kind === "bus" ? icon.bus(n) : kind === "custom" ? icon.pin(n) : icon.tram(n);
export const slotIcon = (key, n) => key === "cafe" ? icon.cup(n) : key === "lunch" ? icon.fork(n) : icon.glass(n);

let uid = 0;
/** circular postmark with text around the ring */
export function postmark(top, bottom, middle = "", { size = 86, color = "var(--blue-ink)", waves = true } = {}) {
  const id = "pm" + ++uid;
  const r = 40;
  return `<svg class="postmark" width="${waves ? size * 1.9 : size}" height="${size}" viewBox="0 0 ${waves ? 190 : 100} 100" aria-hidden="true" style="color:${color}">
    <defs>
      <path id="${id}t" d="M18 50a32 32 0 0 1 64 0"/>
      <path id="${id}b" d="M14 50a36 36 0 0 0 72 0"/>
    </defs>
    <g fill="none" stroke="currentColor" opacity=".85">
      <circle cx="50" cy="50" r="${r + 6}" stroke-width="2"/>
      <circle cx="50" cy="50" r="${r - 18}" stroke-width="1.2"/>
      ${waves ? `<path d="M104 30c10-6 20 6 30 0s20 6 30 0 16 4 22 0M104 44c10-6 20 6 30 0s20 6 30 0 16 4 22 0M104 58c10-6 20 6 30 0s20 6 30 0 16 4 22 0M104 72c10-6 20 6 30 0s20 6 30 0 16 4 22 0" stroke-width="2.2"/>` : ""}
    </g>
    <g fill="currentColor" font-family="Courier Prime, monospace" font-weight="700" opacity=".85">
      <text font-size="11" letter-spacing="2"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${top}</textPath></text>
      <text font-size="10" letter-spacing="2"><textPath href="#${id}b" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">${bottom}</textPath></text>
      <text x="50" y="54" font-size="12" text-anchor="middle">${middle}</text>
    </g>
  </svg>`;
}

export const star = (n = 26, cls = "") => `<svg class="deco-star ${cls}" width="${n}" height="${n}" viewBox="0 0 40 40" aria-hidden="true">
  <defs><linearGradient id="silver${n}${cls.length}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#b9bec6"/><stop offset=".6" stop-color="#eef0f3"/><stop offset="1" stop-color="#8a9099"/></linearGradient></defs>
  <path d="M20 1.5c1.6 9.2 4.9 13.6 18.5 18.5-13.6 4.9-16.9 9.3-18.5 18.5C18.4 29.3 15.1 24.9 1.5 20 15.1 15.1 18.4 10.7 20 1.5z" fill="url(#silver${n}${cls.length})" stroke="#7c828a" stroke-width=".8"/>
</svg>`;

export const clip = (h = 54) => `<svg class="clip" width="${h * 0.38}" height="${h}" viewBox="0 0 20 54" fill="none" stroke="#9aa0a7" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 14v26a4 4 0 0 0 8 0V8a6 6 0 0 0-12 0v34a8 8 0 0 0 16 0V16"/></svg>`;

/** tiny sea-with-sparkles illustration for the polaroid */
export const seaScene = () => `<svg viewBox="0 0 200 150" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe9ec"/><stop offset="1" stop-color="#f6efe2"/></linearGradient>
  <linearGradient id="seaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fbfd2"/><stop offset="1" stop-color="#5f88a6"/></linearGradient></defs>
  <rect width="200" height="150" fill="url(#skyG)"/>
  <rect y="62" width="200" height="88" fill="url(#seaG)"/>
  <path d="M0 62h200" stroke="#f9f4ea" stroke-width="3" opacity=".8"/>
  ${Array.from({ length: 46 }, (_, i) => { const x = (i * 53) % 200, y = 68 + ((i * 37) % 80), r = 0.8 + (i % 4) * 0.5; return `<g fill="#fff" opacity="${0.55 + (i % 3) * 0.15}"><circle cx="${x}" cy="${y}" r="${r}"/>${i % 5 === 0 ? `<path d="M${x} ${y - 4}v8M${x - 4} ${y}h8" stroke="#fff" stroke-width=".7"/>` : ""}</g>`; }).join("")}
  <g stroke="#3b3a40" stroke-width="1.2" fill="none" opacity=".7"><path d="M150 40c2-2 4-2 6 0M158 36c1.5-1.5 3-1.5 4.5 0"/></g>
</svg>`;

/** A little pennant on a pole (original drawing): suburb colour, red ink outline, "X is nearby" over "Y". */
export function pennant(top, bottom, color, { w = 230, label = true, compact = false } = {}) {
  const e = (t) => String(t).toUpperCase().replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const big = e(bottom), small = e(top);
  // compact flags are drawn small, so their lettering is scaled up inside the flag to stay readable
  const size = compact ? Math.max(14, Math.min(26, 190 / Math.max(big.length, 7))) : Math.max(10, Math.min(19, 175 / Math.max(big.length, 7)));
  const sm = compact ? 12.5 : 8.5;
  // squeeze long lines so they stay inside the flag as it narrows
  const fit = (str, fs, room) => (str.length * fs * 0.56 > room ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : "");
  return `<svg class="pennant" width="${w}" height="${Math.round(w * 0.42)}" viewBox="0 0 200 84" aria-hidden="true">
    <g filter="url(#worn)">
      <path d="M14 6 L17 6 L19 82 L13 82 Z" fill="#3a3530"/>
      <path d="M10 14 L14 16 M10 20 L14 21 M11 66 L14 67" stroke="#3a3530" stroke-width="2" stroke-linecap="round"/>
      <path d="M18 10 C 70 0, 120 18, 197 21 C 150 34, 110 54, 18 66 C 24 48, 22 30, 18 10 Z" fill="${color}" stroke="#b8442f" stroke-width="2.4" stroke-linejoin="round"/>
      ${label ? `<g transform="rotate(-3 28 36)" fill="#fbf6ea" font-family="Archivo Narrow, sans-serif" font-weight="700">
        <text x="27" y="${compact ? 30 : 29}" font-size="${sm}" letter-spacing="${compact ? 0.4 : 1}"${fit(small, sm, 110)}>${small}</text>
        <text x="27" y="${(compact ? 33 : 32) + size * 0.9}" font-size="${size}" letter-spacing="${compact ? 0.6 : 1.4}"${fit(big, size, 112)}>${big}</text></g>` : ""}
    </g>
  </svg>`;
}
