// Turns pasted notes / CSV / JSON into a list of items to look up.

const HEADINGS = [
  [/\b(cafe|cafes|coffee|breakfast|brunch|bakery|bakeries)\b/i, "cafe"],
  [/\b(lunch)\b/i, "lunch"],
  [/\b(restaurant|restaurants|dinner|dinners|food|eat|eats|bars?|drinks)\b/i, "dinner"],
  [/\b(sights?|places|things|activities|to ?do|see|explore|attractions?)\b/i, "sight"],
];
const TAGS = { bar: "dinner", museum: "sight", shopping: "sight", other: "sight", seedo: "sight", seeordo: "sight", do: "sight", cafe: "cafe", coffee: "cafe", breakfast: "cafe", brunch: "cafe", lunch: "lunch", dinner: "dinner", food: "dinner", restaurant: "dinner", bar: "dinner", sight: "sight", see: "sight" };

export function parseText(text) {
  const raw = text.trim();
  if (!raw) return { items: [] };
  // JSON (full trip export or list)
  if (/^[\[{]/.test(raw)) {
    try {
      const j = JSON.parse(raw);
      if (j && j.places && j.days) return { trip: j };
      const arr = Array.isArray(j) ? j : j.places || j.items || [];
      return { items: arr.map((x) => (typeof x === "string" ? { name: x } : normalise(x))).filter((x) => x.name) };
    } catch { /* fall through */ }
  }
  const lines = raw.split(/\r?\n/);
  if (/^\s*"?name"?\s*,/i.test(lines[0])) return { items: parseCSV(raw) };

  const items = []; let section = null; let areaHint = null;
  for (let line of lines) {
    line = line.replace(/^\s*([-*•▪◦]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    // heading line, e.g. "Cafes:" or "Burleigh:"
    if (/:$/.test(line) && line.length < 40 && !line.includes("|")) {
      const h = line.slice(0, -1).trim();
      const hit = HEADINGS.find(([re]) => re.test(h));
      if (hit) section = hit[1]; else { areaHint = h; section = null; }
      continue;
    }
    let category = section, minutes = null;
    line = line.replace(/#(\w+)/g, (_, t) => { if (TAGS[t.toLowerCase()]) category = TAGS[t.toLowerCase()]; return ""; });
    line = line.replace(/~\s*(\d{1,3})\s*(m|min|mins)?\b/i, (_, n) => { minutes = +n; return ""; });
    const [name, address] = line.split("|").map((s) => s.trim());
    if (!name) continue;
    items.push({ name, address: address || null, category, minutes, area: areaHint, notes: null });
  }
  return { items };
}

function normalise(x) {
  // accept loose header names: "Place", "Address (optional)", "Minutes there", "Area / suburb hint", ...
  const pick = (...keys) => { for (const [k, v] of Object.entries(x)) { const kk = k.toLowerCase(); if (keys.some((t) => kk.startsWith(t)) && v !== "" && v != null) return v; } return null; };
  const type = String(pick("type", "category") || "").toLowerCase().replace(/[^a-z]/g, "");
  return {
    name: String(pick("place", "name", "title") || "").trim(),
    address: pick("address", "street") ? String(pick("address", "street")).trim() : null,
    category: TAGS[type] || null,
    minutes: Number(pick("minute", "duration", "time")) || (type === "shopping" ? 20 : null), // shops: ~20 min browse
    area: pick("area", "suburb") ? String(pick("area", "suburb")).trim() : null,
    notes: pick("note", "description") ? String(pick("note", "description")).trim() : null,
    hoursText: pick("hours", "opening") ? String(pick("hours", "opening")).trim() : null,
    booking: /^\s*y/i.test(String(pick("booking", "book") || "")),
    day: Number(pick("day")) || null,
    order: Number(pick("order")) || null,
  };
}

/** Read an .xlsx / .xls file (our template or any sheet with a "Place" column). */
export async function parseWorkbook(buf) {
  const XLSX = await import("./vendor/xlsx.mjs");
  const wb = XLSX.read(buf, { type: "array" });
  const order = [...wb.SheetNames].sort((a, b) => (/itinerary/i.test(b) ? 1 : 0) - (/itinerary/i.test(a) ? 1 : 0)).filter((n) => !/^(example|how to use)$/i.test(n)).sort((a, b) => (/master/i.test(b) ? 1 : 0) - (/master/i.test(a) ? 1 : 0));
  for (const name of order) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" });
    const items = rows.map(normalise).filter((x) => x.name);
    if (items.length) return { items, sheet: name };
  }
  return { items: [], sheet: null };
}

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => normalise(Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])))).filter((x) => x.name);
}
