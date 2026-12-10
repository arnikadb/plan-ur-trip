// Turns hand-typed hours ("Mon-Sat: 10am-5pm", "11am-3pm, 5pm-11pm", "THURS - SAT 11-6PM. SUN 11-4PM.")
// into Google-style opening periods. Only used when Google has no hours for a place.

const DAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const dayOf = (w) => DAY[w.slice(0, 3)];
const DAY_RE = "(mon|tue|wed|thu|fri|sat|sun)[a-z]*";

function parseTime(t, fallbackSuffix) {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] || 0); const suf = m[3] || fallbackSuffix;
  if (h > 24 || min > 59) return null;
  if (suf === "pm" && h < 12) h += 12;
  if (suf === "am" && h === 12) h = 0;
  return { h, min, explicit: !!m[3] };
}

function parseRange(r) {
  const [a, b] = r.split("-").map((x) => x.trim());
  if (!a || !b) return null;
  const end = parseTime(b);
  if (!end) return null;
  const endSuf = b.match(/(am|pm)/)?.[1];
  let start = parseTime(a, endSuf);
  if (!start) return null;
  // "11-6pm" → 11am, not 11pm
  if (!start.explicit && endSuf === "pm" && start.h * 60 + start.min >= end.h * 60 + end.min && start.h >= 12) start = { ...start, h: start.h - 12 };
  return [start, end];
}

export function parseHoursText(text) {
  if (!text) return null;
  let s = String(text).toLowerCase().replace(/[–—]/g, "-").replace(/\bto\b/g, "-").replace(/\s+/g, " ").trim();
  if (/24\s*h(ou)?rs?|24\/7|open 24/.test(s)) return [{ open: { day: 0, hour: 0, minute: 0 } }];
  if (/closed|unknown|based on|varies|tbc/.test(s) && !/\d/.test(s)) return null;
  // split into clauses at "." or ";" or before a day word that follows a time
  const clauses = s.split(/[.;\n]|(?<=m)\s*,?\s*(?=(?:mon|tue|wed|thu|fri|sat|sun))/).map((x) => x.trim()).filter(Boolean);
  const periods = [];
  for (const c of clauses) {
    let days = [0, 1, 2, 3, 4, 5, 6];
    let rest = c;
    const dm = c.match(new RegExp(`^${DAY_RE}(?:\\s*-\\s*${DAY_RE})?\\s*:?\\s*`));
    if (dm) {
      const a = dayOf(dm[1]), b = dm[2] ? dayOf(dm[2]) : a;
      days = []; for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b || days.length > 7) break; }
      rest = c.slice(dm[0].length);
    }
    rest = rest.replace(/^[:\s]+/, "");
    for (const r of rest.split(",").map((x) => x.trim()).filter(Boolean)) {
      const rg = parseRange(r.replace(/\s/g, ""));
      if (!rg) continue;
      const [st, en] = rg;
      for (const d of days) {
        const overnight = en.h * 60 + en.min <= st.h * 60 + st.min;
        periods.push({ open: { day: d, hour: st.h, minute: st.min }, close: { day: overnight ? (d + 1) % 7 : d, hour: en.h % 24, minute: en.min } });
      }
    }
  }
  return periods.length ? periods : null;
}
