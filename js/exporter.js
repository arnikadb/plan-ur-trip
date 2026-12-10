import { fmt, parseDate, WD } from "./planner.js";

const pad = (n) => String(n).padStart(2, "0");
const icsTime = (date, min) => { const d = parseDate(date); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(Math.floor(min / 60) % 24)}${pad(Math.round(min % 60))}00`; };
const esc = (s = "") => String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => "\\" + m);
const fold = (line) => line.length <= 74 ? line : line.match(/.{1,73}/g).join("\r\n ");

export function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const safeName = (s) => (s || "trip").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().replace(/\s+/g, " ") || "trip";

/** .ics works with Google Calendar (Settings → Import), Apple Calendar and Outlook. */
export function toICS(trip, schedules) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Plan Ur Trip//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(trip.title)}`];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  schedules.forEach((s) => {
    const hasStops = s.items.some((x) => x.kind === "stop");
    s.items.forEach((it, i) => {
      if (it.kind === "slot") return; // empty food spots never get exported
      let summary, loc = "", desc = "";
      if (it.kind === "extra") { summary = it.place.name; loc = it.place.address || ""; desc = "on the way"; }
      else if (it.kind === "stop") { summary = it.place.name; loc = it.place.address || ""; desc = [it.warn, it.place.notes].filter(Boolean).join("\n"); }
      else if (it.kind === "food") { summary = `${it.slot.label}: ${it.place.name}`; loc = it.place.address || ""; }
      else return;
      if (it.place?.mapsUrl) desc += (desc ? "\n" : "") + it.place.mapsUrl;
      lines.push("BEGIN:VEVENT",
        `UID:${trip.id}-${s.day.date}-${i}@planurtrip`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsTime(s.day.date, it.t)}`,
        `DTEND:${icsTime(s.day.date, it.end ?? it.t + 30)}`,
        fold(`SUMMARY:${esc(summary)}`),
        loc && fold(`LOCATION:${esc(loc)}`),
        desc && fold(`DESCRIPTION:${esc(desc)}`),
        "END:VEVENT");
    });
  });
  lines.push("END:VCALENDAR");
  return lines.filter(Boolean).join("\r\n");
}

/** Google Maps walking links, one per suburb chunk (Maps allows ~9 waypoints). */
export function mapsLinks(schedule) {
  const chunks = []; let cur = null;
  schedule.items.forEach((it) => {
    if (it.kind === "station") { cur = { label: it.suburb.name, pts: [it.station] }; chunks.push(cur); }
    else if ((it.kind === "stop" || it.kind === "food" || it.kind === "extra") && !it.closed) {
      if (!cur) { cur = { label: it.place.suburb, pts: [] }; chunks.push(cur); }
      cur.pts.push(it.place);
    }
  });
  return chunks.filter((c) => c.pts.length > 1).map((c) => {
    const ll = (p) => `${p.lat},${p.lng}`;
    const pts = c.pts.slice(0, 11);
    const url = `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${ll(pts[0])}&destination=${ll(pts.at(-1))}` +
      (pts.length > 2 ? `&waypoints=${encodeURIComponent(pts.slice(1, -1).map(ll).join("|"))}` : "");
    return { label: c.label, url };
  });
}

export async function toImage(el, filename) {
  if (!window.html2canvas) throw new Error("Image library still loading — try again in a sec.");
  const prev = { overflow: el.style.overflow, width: el.style.width };
  el.style.overflow = "visible"; el.style.width = "max-content";
  document.body.classList.add("capture-mode");
  try {
    const canvas = await window.html2canvas(el, { backgroundColor: "#fdfaf4", scale: 2, useCORS: true, logging: false });
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    download(filename, blob);
  } finally {
    el.style.overflow = prev.overflow; el.style.width = prev.width;
    document.body.classList.remove("capture-mode");
  }
}

export const dayLabel = (date, i) => { const d = parseDate(date); return `${WD[d.getDay()]} ${d.getDate()} ${d.toLocaleString("en", { month: "short" })} · Day ${i + 1}`; };
export { fmt };
