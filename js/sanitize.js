/** "JUNGLES JUNGLES" -> "Jungles Jungles" (short vowel-less acronyms like NGV stay) */
export function unshout(n) {
  if (!n || /[a-z]/.test(n) || !/[A-Z]{4,}/.test(n)) return n;
  return n.replace(/[A-Z][A-Z'’]*/g, (w) => (w.length <= 3 && !/[AEIOU]/.test(w)) ? w : w[0] + w.slice(1).toLowerCase());
}
// Every trip that enters the app (this browser, your account, or an uploaded .json file) is rebuilt
// field by field here: only known fields, the right types, sane lengths. Anything else is dropped.
// Rendering also escapes all text, so even odd-but-allowed values can't become HTML or script.

const str = (v, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max) : "");
const optStr = (v, max) => { const s = str(v, max); return s || null; };
const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
const int = (v, min, max) => { const n = num(v, min, max); return n === null ? null : Math.round(n); };
const bool = (v) => v === true;
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
const id = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);
const date = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const time = (v) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const uuid = (v) => (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : undefined);
const arr = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn).filter((x) => x !== null && x !== undefined) : []);
const point = (p) => { if (!p || typeof p !== "object") return null; const lat = num(p.lat, -90, 90), lng = num(p.lng, -180, 180); return lat === null || lng === null ? null : { lat, lng }; };

/** Only plain https links get through (no javascript:, data:, etc.). */
export function safeUrl(u) {
  if (typeof u !== "string" || u.length > 2000) return null;
  try { const url = new URL(u); return url.protocol === "https:" ? url.href : null; } catch { return null; }
}

const CATS = ["sight", "cafe", "lunch", "dinner"];
const hm = (o) => { if (!o || typeof o !== "object") return null; const day = int(o.day, 0, 6), hour = int(o.hour, 0, 24), minute = int(o.minute ?? 0, 0, 59); return day === null || hour === null ? null : { day, hour, minute: minute ?? 0 }; };
const period = (p) => { if (!p || typeof p !== "object") return null; const open = hm(p.open); if (!open) return null; const close = p.close ? hm(p.close) : null; return close ? { open, close } : { open }; };

function place(p) {
  if (!p || typeof p !== "object") return null;
  const pid = id(p.id); const at = point(p);
  if (!pid || !at) return null;
  const periods = p.periods === null ? null : arr(p.periods, 60, period);
  return {
    id: pid, name: unshout(str(p.name, 200)) || "Untitled place", inputName: str(p.inputName, 200), address: str(p.address, 300),
    lat: at.lat, lng: at.lng, suburb: str(p.suburb, 100) || "Other",
    types: arr(p.types, 30, (t) => (typeof t === "string" && /^[a-z_]{1,60}$/.test(t) ? t : null)),
    primaryType: typeof p.primaryType === "string" && /^[a-z_]{1,60}$/.test(p.primaryType) ? p.primaryType : null,
    periods: periods && periods.length ? periods : null,
    weekdayText: Array.isArray(p.weekdayText) ? arr(p.weekdayText, 14, (s) => str(s, 200) || null) : null,
    mapsUrl: safeUrl(p.mapsUrl), placeId: typeof p.placeId === "string" && /^[A-Za-z0-9_-]{1,300}$/.test(p.placeId) ? p.placeId : null,
    category: oneOf(p.category, CATS, "sight"), visitMins: int(p.visitMins, 5, 600) ?? 45,
    notes: optStr(p.notes, 500), hoursText: optStr(p.hoursText, 200), hoursFrom: oneOf(p.hoursFrom, ["google", "you"], null),
    booking: bool(p.booking), pinDay: int(p.pinDay, 0, 60), order: int(p.order, 0, 100000),
    region: optStr(p.region, 100), state: optStr(p.state, 100), country: optStr(p.country, 100), removed: bool(p.removed),
  };
}
const stop = (s, kinds) => { const at = point(s); return at ? { name: str(s.name, 150) || "Start", ...at, kind: oneOf(s.kind, kinds, kinds[0]) } : null; };

export function sanitizeTrip(t) {
  if (!t || typeof t !== "object" || Array.isArray(t)) throw new Error("That isn't a trip file.");
  if (t.stage === "setup") { // an unfinished list
    const d = t.draft && typeof t.draft === "object" ? t.draft : {};
    return {
      id: "draft", stage: "setup", title: str(t.title, 120) || "Untitled trip", remoteId: uuid(t.remoteId),
      draft: {
        destination: str(d.destination, 120), startDate: date(d.startDate) || "", endDate: date(d.endDate) || "", dayStart: time(d.dayStart) || "09:00",
        startMode: oneOf(d.startMode, ["fixed", "flex"], "fixed"), hotel: str(d.hotel, 200), itinerary: str(d.itinerary, 50000), demoMode: bool(d.demoMode),
      },
    };
  }
  const places = arr(t.places, 1000, place);
  const ids = new Set(places.map((p) => p.id));
  const known = (v) => (typeof v === "string" && ids.has(v) ? v : null);
  const suburbs = arr(t.suburbs, 300, (s) => {
    if (!s || typeof s !== "object") return null;
    const name = str(s.name, 100); if (!name) return null;
    return {
      name, station: s.station ? stop(s.station, ["tram", "train", "ferry", "bus"]) : null, start: s.start ? stop(s.start, ["custom", "tram", "train", "ferry", "bus"]) : null,
      color: int(s.color, 0, 99) ?? 0, order: arr(s.order, 1000, known), center: point(s.center),
    };
  });
  const subNames = new Set(suburbs.map((s) => s.name));
  const days = arr(t.days, 60, (d) => {
    if (!d || typeof d !== "object" || !date(d.date)) return null;
    const food = {}; ["cafe", "lunch", "dinner"].forEach((k) => (food[k] = known(d.food?.[k])));
    const skip = {}; ["cafe", "lunch", "dinner"].forEach((k) => { if (d.skip?.[k] === true) skip[k] = true; });
    return {
      date: d.date, title: optStr(d.title, 60),
      suburbs: arr(d.suburbs, 100, (n) => (typeof n === "string" && subNames.has(n) ? n : null)),
      places: arr(d.places, 1000, known), hidden: arr(d.hidden, 1000, known), food, skip, cafeFirst: bool(d.cafeFirst),
      extras: arr(d.extras, 50, (x) => { const xid = known(x?.id); return xid ? { id: xid, after: typeof x.after === "string" ? str(x.after, 120) : null } : null; }),
      custom: d.custom && typeof d.custom === "object" ? {
        key: str(d.custom.key, 70000),
        segments: arr(d.custom.segments, 50, (g) => (g && typeof g === "object" ? { label: str(g.label, 200), start: g.start ? stop(g.start, ["tram", "train", "ferry", "bus", "custom"]) : null, ids: arr(g.ids, 1000, known), color: int(g.color, 0, 99) ?? 0 } : null)),
      } : null,
    };
  });
  const legs = {};
  if (t.legs && typeof t.legs === "object") {
    for (const [k, v] of Object.entries(t.legs).slice(0, 5000)) {
      if (!/^(WALK|TRANSIT):[-\d.,>]{1,90}$/.test(k) || !v || typeof v !== "object") continue;
      legs[k] = { mins: int(v.mins, 0, 1440), meters: int(v.meters, 0, 500000), polyline: typeof v.polyline === "string" && /^[\x3f-\x7e]{1,20000}$/.test(v.polyline) ? v.polyline : null, ...(v.failed === true ? { failed: true } : {}) };
    }
  }
  if (!date(t.startDate) || !date(t.endDate) || !days.length) throw new Error("That trip is missing its dates, so it can't be opened.");
  const hotel = t.hotel ? point(t.hotel) : null;
  return {
    id: id(t.id) || Math.random().toString(36).slice(2, 10), title: str(t.title, 120) || "My trip", destination: str(t.destination, 120),
    startDate: date(t.startDate), endDate: date(t.endDate), dayStart: time(t.dayStart) || "09:00", flexStart: bool(t.flexStart),
    hotel: hotel ? { name: unshout(str(t.hotel.name, 200)) || "Hotel", address: str(t.hotel.address, 300), ...hotel } : null,
    center: point(t.center), places, suburbs, days, legs, mode: oneOf(t.mode, ["place", "suburb"], "place"),
    demo: bool(t.demo), organised: bool(t.organised), notFound: arr(t.notFound, 200, (s) => str(s, 200) || null),
    draft: t.draft && typeof t.draft === "object" ? { itinerary: str(t.draft.itinerary, 50000), destination: str(t.draft.destination, 120), hotel: str(t.draft.hotel, 200) } : undefined,
    ui: t.ui && typeof t.ui === "object" ? { view: oneOf(t.ui.view, ["calendar", "day"], "calendar"), dayIdx: int(t.ui.dayIdx, 0, 60) ?? 0 } : undefined,
    stationVersion: int(t.stationVersion, 0, 9) ?? 0,
    remoteId: uuid(t.remoteId),
  };
}
