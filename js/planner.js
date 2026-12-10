// Pure planning logic: no DOM, no network.

export const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WD_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const FOOD = ["cafe", "lunch", "dinner"];
export const SLOTS = [
  { key: "cafe", label: "Cafe", target: 10 * 60, dur: 45, accepts: ["cafe", "lunch"] },
  { key: "lunch", label: "Lunch", target: 12 * 60 + 30, dur: 60, accepts: ["lunch", "cafe", "dinner"] },
  { key: "dinner", label: "Dinner", target: 18 * 60 + 30, dur: 90, accepts: ["dinner", "lunch"] },
];
const WALK_LIMIT_M = 1300; // further than this between two points → take transit

export const isFood = (p) => FOOD.includes(p.category);
export const toMin = (hhmm) => { const [h, m] = String(hhmm || "09:00").split(":").map(Number); return h * 60 + (m || 0); };
export const fmt = (min) => {
  min = Math.round(min); const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
};
export const parseDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function hav(a, b) {
  if (!a || !b) return 0;
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
export const estWalk = (m) => Math.max(1, Math.round((m * 1.3) / 80)); // 80 m/min, 30% detour
export const estTransit = (m) => Math.round(10 + (m / 1000) * 2.2);

export function dateRange(start, end) {
  const out = []; const d = parseDate(start), e = parseDate(end);
  while (d <= e && out.length < 60) { out.push(isoDate(d)); d.setDate(d.getDate() + 1); }
  return out;
}

/* ---------- categorising ---------- */
const CAFE_T = ["cafe", "coffee_shop", "bakery", "breakfast_restaurant", "brunch_restaurant", "tea_house", "dessert_shop", "ice_cream_shop", "juice_shop", "donut_shop", "cafeteria"];
export function categoryFromTypes(types = [], primary) {
  const all = [primary, ...types].filter(Boolean);
  if (all.some((t) => CAFE_T.includes(t))) return "cafe";
  if (all.some((t) => t === "restaurant" || t.endsWith("_restaurant") || ["bar", "pub", "wine_bar", "meal_takeaway", "food_court", "steak_house", "bistro"].includes(t))) return "dinner";
  return "sight";
}
export function defaultVisit(types = [], primary) {
  const all = [primary, ...types].filter(Boolean);
  const has = (...t) => all.some((x) => t.includes(x));
  if (has("national_park", "hiking_area", "zoo", "amusement_park", "aquarium", "water_park")) return 120;
  if (has("museum", "art_gallery", "botanical_garden", "performing_arts_theater")) return 90;
  if (has("shopping_mall", "market")) return 60;
  // single shops: a quick browse
  if (has("store", "clothing_store", "shoe_store", "book_store", "gift_shop", "jewelry_store", "home_goods_store", "furniture_store", "department_store", "electronics_store", "sporting_goods_store", "convenience_store", "florist", "thrift_store", "antique_store", "toy_store", "record_store") || all.some((t) => /_store$|_shop$/.test(t))) return 20;
  if (has("park", "beach", "observation_deck", "tourist_attraction")) return 60;
  return 45;
}

/* ---------- opening hours ---------- */
const always = (p) => !p.periods || (p.periods.length === 1 && !p.periods[0].close);
export function windowsOn(place, wd) {
  if (always(place)) return [[0, 48 * 60]];
  return place.periods.filter((x) => x.open?.day === wd).map((x) => {
    const o = x.open.hour * 60 + (x.open.minute || 0);
    let c = x.close ? x.close.hour * 60 + (x.close.minute || 0) : 48 * 60;
    if (x.close && x.close.day !== x.open.day) c += 1440;
    return [o, c];
  }).sort((a, b) => a[0] - b[0]);
}
export const hoursKnown = (p) => !!p.periods;
export const closedOn = (place, wd) => hoursKnown(place) && windowsOn(place, wd).length === 0;
export const openAt = (place, wd, t, dur = 0) => !hoursKnown(place) || windowsOn(place, wd).some(([o, c]) => t >= o && t + dur <= c);

/* ---------- is it a sensible time to eat here? ----------
 * Open isn't enough: a dinner restaurant that happens to be open at 11am on a Saturday is
 * fine for lunch, but one that only opens at 5pm on weekdays shouldn't be offered mid-morning. */
const MEAL_WINDOWS = {
  cafe: [[6 * 60 + 30, 16 * 60 + 30]],
  lunch: [[10 * 60 + 30, 21 * 60 + 30]],
  dinner: [[11 * 60 + 30, 14 * 60 + 30], [17 * 60, 22 * 60 + 30]],
};
export function mealOk(place, wd, t, dur = 30) {
  const w = MEAL_WINDOWS[place.category];
  if (w && !w.some(([a, b]) => t >= a && t <= b)) return false;
  return openAt(place, wd, t, dur);
}
/** first time today from `t` this place works as a meal (null if never) */
export function nextMealTime(place, wd, t, dur = 30) {
  const w = MEAL_WINDOWS[place.category] || [[0, 1440]];
  const opens = hoursKnown(place) ? windowsOn(place, wd) : [[0, 48 * 60]];
  let best = null;
  for (const [a, b] of w) for (const [o, c] of opens) {
    const s = Math.max(t, a, o);
    if (s <= b && s + dur <= c && (best == null || s < best)) best = s;
  }
  return best;
}
export const WALK5_M = 420; // roughly a five minute walk

const hhmm = (m) => fmt(m % 1440);
/** "9:00–17:00", "open 24 hours", "closed", or null if unknown — for one weekday */
export function hoursOn(place, wd) {
  if (!hoursKnown(place)) return null;
  if (always(place)) return "open 24 hours";
  const w = windowsOn(place, wd);
  if (!w.length) return "closed";
  return w.map(([o, c]) => `${hhmm(o)}–${hhmm(c)}`).join(", ");
}
/** compact week summary, e.g. "Mon–Fri 8:00–15:00 · Sat–Sun closed" */
export function hoursSummary(place) {
  if (!hoursKnown(place)) return "hours not listed";
  if (always(place)) return "open 24 hours";
  const order = [1, 2, 3, 4, 5, 6, 0];
  const runs = [];
  order.forEach((d) => { const v = hoursOn(place, d); const last = runs.at(-1); if (last && last.v === v) last.end = d; else runs.push({ start: d, end: d, v }); });
  if (runs.length === 1) return `daily ${runs[0].v}`;
  return runs.map((r) => `${WD[r.start]}${r.end !== r.start ? "–" + WD[r.end] : ""} ${r.v}`).join(" · ");
}

/** When can we actually visit, arriving at `arrive` and staying `dur`? */
export function fitVisit(place, wd, arrive, dur) {
  if (!hoursKnown(place) || always(place)) return { start: arrive };
  const wins = windowsOn(place, wd);
  if (!wins.length) return { start: arrive, closed: true, warn: `closed ${WD_LONG[wd]}s` };
  for (const [o, c] of wins) {
    if (c <= arrive) continue;
    const start = Math.max(arrive, o);
    if (start + dur <= c) return { start, warn: start - arrive > 10 ? `opens ${fmt(o)} — wait ${start - arrive}m` : null };
    return { start, warn: `closes ${fmt(c)}`, tight: true };
  }
  return { start: arrive, closed: true, warn: `closed by ${fmt(arrive)} (shuts ${fmt(wins.at(-1)[1])})` };
}

/* ---------- route ordering ---------- */
// Nearest-neighbour walk starting at the station, then 2-opt to untangle (open path, fixed start).
export function orderFromStation(start, pts) {
  if (pts.length < 2) return pts.map((p) => p.id);
  const left = [...pts]; const path = []; let cur = start || centroid(pts);
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((p, i) => { const d = hav(cur, p); if (d < bd) { bd = d; bi = i; } });
    cur = left.splice(bi, 1)[0]; path.push(cur);
  }
  const node = (i) => (i < 0 ? start || path[0] : path[i]);
  let improved = true, guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < path.length - 1; i++) {
      for (let k = i + 1; k < path.length; k++) {
        const a = node(i - 1), b = path[i], c = path[k], d = path[k + 1];
        const before = hav(a, b) + (d ? hav(c, d) : 0);
        const after = hav(a, c) + (d ? hav(b, d) : 0);
        if (after + 1 < before) { path.splice(i, k - i + 1, ...path.slice(i, k + 1).reverse()); improved = true; }
      }
    }
  }
  return path.map((p) => p.id);
}
export function centroid(pts) {
  const n = pts.length || 1;
  return { lat: pts.reduce((s, p) => s + p.lat, 0) / n, lng: pts.reduce((s, p) => s + p.lng, 0) / n };
}

/* ---------- legs (travel between two points) ---------- */
export const legKey = (a, b, mode) => `${mode}:${a.lat.toFixed(5)},${a.lng.toFixed(5)}>${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;
export function travel(trip, a, b) {
  if (!a || !b) return null;
  const m = hav(a, b);
  if (m < 25) return { mode: "WALK", mins: 0, meters: 0, est: false };
  const mode = m < WALK_LIMIT_M ? "WALK" : "TRANSIT";
  const key = legKey(a, b, mode);
  const hit = trip.legs?.[key];
  if (hit && hit.mins != null) return { mode, ...hit, key, est: false };
  return { mode, mins: mode === "WALK" ? estWalk(m) : estTransit(m), meters: Math.round(m), key, est: true, from: a, to: b };
}

/* ---------- food you'll walk past ---------- */
const DETOUR_M = 230; // extra metres a place may add to a walk and still count as "on the way"
export function passingFood(trip, a, b, wd, t, used = new Set()) {
  if (!a || !b) return [];
  const direct = hav(a, b);
  return trip.places
    .filter((p) => !p.removed && isFood(p) && !used.has(p.id))
    .map((p) => ({ place: p, detour: hav(a, p) + hav(p, b) - direct }))
    .filter((x) => x.detour < DETOUR_M && (wd == null || mealOk(x.place, wd, t, 20)))
    .sort((x, y) => x.detour - y.detour)
    .slice(0, 3)
    .map((x) => ({ ...x, extraMins: Math.max(1, Math.round((x.detour * 1.3) / 80)) }));
}

/* ---------- which stops belong to a day ---------- */
export const startOf = (sub) => sub?.start || sub?.station || null;
export const placeById = (trip, id) => trip.places.find((p) => p.id === id);
export const suburbOf = (trip, name) => trip.suburbs.find((s) => s.name === name);

function defaultStops(trip, day) {
  const ok = (p) => p && !p.removed && !isFood(p);
  if (trip.mode === "suburb") {
    const hidden = new Set(day.hidden || []);
    return day.suburbs.flatMap((n) => (suburbOf(trip, n)?.order || []).map((id) => placeById(trip, id)).filter((p) => ok(p) && !hidden.has(p.id)));
  }
  const ps = day.places.map((id) => placeById(trip, id)).filter(ok);
  const subOrder = [...new Set(ps.map((p) => p.suburb))];
  return subOrder.flatMap((n) => {
    const order = suburbOf(trip, n)?.order || [];
    return ps.filter((p) => p.suburb === n).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
}
const keyOf = (ps) => ps.map((p) => p.id).sort().join(",");

/** The day's walks: each is a start point (tram stop) + places in order. */
export function daySegments(trip, day) {
  const stops = defaultStops(trip, day);
  const key = keyOf(stops);
  if (day.custom && day.custom.key === key) {
    return day.custom.segments.map((g) => ({ label: g.label, start: g.start, color: g.color, places: g.ids.map((id) => placeById(trip, id)).filter(Boolean), merged: true }));
  }
  const segs = [];
  stops.forEach((p) => {
    let g = segs.at(-1);
    if (!g || g.suburb !== p.suburb) { const sub = suburbOf(trip, p.suburb); g = { suburb: p.suburb, label: p.suburb, start: startOf(sub), color: sub?.color ?? 0, places: [] }; segs.push(g); }
    g.places.push(p);
  });
  return segs;
}
export const dayStops = (trip, day) => daySegments(trip, day).flatMap((g) => g.places);

/** Should this day be re-planned? (neighbouring suburbs, or the merged plan went stale) */
export function dayClash(trip, day) {
  const stops = defaultStops(trip, day);
  if (day.custom && day.custom.key !== keyOf(stops)) return { stale: true, reason: "this day changed since you merged it" };
  if (day.custom) return null;
  const segs = daySegments(trip, day);
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const a = segs[i], b = segs[j];
    const near = a.places.some((p) => b.places.some((q) => hav(p, q) < 900)) || (a.start && b.start && hav(a.start, b.start) < 700);
    if (near) return { reason: `${a.label} and ${b.label} run into each other` };
  }
  return null;
}

/** Re-plan a day as connected walks: cluster places that touch, start each at its best stop. */
export function replanDay(trip, day) {
  const segs = daySegments(trip, { ...day, custom: null });
  const all = segs.flatMap((g) => g.places);
  const starts = segs.map((g) => g.start).filter(Boolean);
  // single-link clustering: places within 1.1 km join the same walk
  const groups = [];
  all.forEach((p) => {
    const hits = groups.filter((g) => g.some((q) => hav(p, q) < 1100));
    if (!hits.length) groups.push([p]);
    else { hits[0].push(p); hits.slice(1).forEach((g) => { hits[0].push(...g); groups.splice(groups.indexOf(g), 1); }); }
  });
  const pathLen = (st, ids) => { let d = 0, prev = st; ids.forEach((id) => { const p = all.find((x) => x.id === id); if (prev) d += hav(prev, p); prev = p; }); return d; };
  const out = groups.map((g) => {
    const cands = starts.length ? starts : [null];
    let best = null;
    cands.forEach((st) => { const ids = orderFromStation(st, g); const len = pathLen(st, ids); if (!best || len < best.len) best = { st, ids, len }; });
    const names = [...new Set(g.map((p) => p.suburb))];
    const sub = suburbOf(trip, names[0]);
    return { label: names.join(" + "), start: best.st, ids: best.ids, color: sub?.color ?? 0 };
  });
  // visit walks in the order their suburbs first appeared
  out.sort((a, b) => all.findIndex((p) => a.ids.includes(p.id)) - all.findIndex((p) => b.ids.includes(p.id)));
  day.custom = { key: keyOf(all), segments: out };
}

/* ---------- build a day's timeline ---------- */
export function scheduleDay(trip, idx) {
  const day = trip.days[idx];
  const wd = parseDate(day.date).getDay();
  const stops = dayStops(trip, day);
  const items = []; const legs = [];
  let t = toMin(trip.dayStart);
  let pos = trip.hotel ? { lat: trip.hotel.lat, lng: trip.hotel.lng, name: trip.hotel.name } : null;
  let startNote = null;
  const segs0 = daySegments(trip, day);
  const first = segs0[0]?.places[0];
  if (trip.flexStart && first && hoursKnown(first) && !always(first) && !closedOn(first, wd)) {
    // "I'm flexible": leave just in time to arrive as the first place opens
    let travelMins = 0, at = pos;
    for (const to of [segs0[0].start, first].filter(Boolean)) { const l = at && travel(trip, at, to); if (l) travelMins += l.mins; at = to; }
    const opens = windowsOn(first, wd)[0][0];
    t = Math.max(opens - travelMins, 5 * 60);
    startNote = { kind: "start", t, flexible: true, opens, first };
  } else if (first) {
    startNote = { kind: "start", t, flexible: false };
  }
  const slotsLeft = [...SLOTS];
  const extras = (day.extras || []).filter((x) => { const p = placeById(trip, x.id); return p && !p.removed; });
  const used = new Set([...Object.values(day.food || {}).filter(Boolean), ...extras.map((x) => x.id)]);
  let lastAnchor = null;

  const go = (to, label) => {
    if (!pos) { pos = to; return; }
    const leg = travel(trip, pos, to);
    if (leg && leg.mins > 0) {
      const passing = leg.mode === "WALK" && label !== "back to hotel" ? passingFood(trip, pos, to, wd, t, used) : [];
      items.push({ kind: "leg", ...leg, t, label, passing, anchor: lastAnchor });
      legs.push(leg);
      t += leg.mins;
    }
    pos = to;
  };

  const doSlot = (slot, nextPos) => {
    const id = day.food?.[slot.key];
    const p = id && placeById(trip, id);
    if (!p && day.skip?.[slot.key]) { items.push({ kind: "slot", slot, t, end: t, skipped: true, suggestions: [] }); return; }
    let after = null;
    if (slot.key === "dinner") {
      // finished early (last stop shuts before 6)? if a dinner spot is ~5 min away, eat there as soon as it suits
      const last = lastStop();
      after = last && lastShut(last);
      const near = after != null && after < 18 * 60
        ? trip.places.filter((f) => !f.removed && slot.accepts.includes(f.category) && !used.has(f.id) && hav(last, f) <= WALK5_M)
          .map((f) => nextMealTime(f, wd, Math.max(t, 17 * 60), 45)).filter((x) => x != null) : [];
      t = Math.max(t, near.length ? Math.min(Math.min(...near), slot.target) : slot.target);
      after = near.length ? { place: last, shuts: after } : null;
    }
    if (p && !p.removed) {
      if (slot.key !== "dinner" && !mealOk(p, wd, t, 30)) {
        // e.g. a dinner place dropped into lunch on a weekday when it only opens at 5
        const when = nextMealTime(p, wd, t, 30);
        const dinnerFree = !day.food?.dinner;
        items.push({ kind: "food", slot, place: p, t, end: t, closed: true,
          warn: when != null && when >= 17 * 60 ? `not open for ${slot.label.toLowerCase()} on ${WD_LONG[wd]}s, opens ${fmt(when)}` : closedOn(p, wd) ? `closed ${WD_LONG[wd]}s` : `not open around ${fmt(t)}`,
          moveTo: when != null && when >= 17 * 60 && dinnerFree ? "dinner" : null });
        return;
      }
      go(p);
      const fit = fitVisit(p, wd, t, slot.dur);
      items.push({ kind: "food", slot, place: p, t: fit.start, end: fit.start + slot.dur, warn: fit.warn, closed: fit.closed });
      t = fit.start + slot.dur;
    } else {
      const sugg = suggest(trip, day, slot, wd, t, pos, nextPos, used);
      items.push({ kind: "slot", slot, t, end: t + slot.dur, at: pos, nextAt: nextPos, suggestions: sugg, after });
      t += slot.dur;
    }
  };

  const segs = segs0;
  let n = 0;
  if (startNote) items.push(startNote);
  const lastStop = () => { for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === "stop" && !items[i].closed) return items[i].place; return null; };
  // when the last stop shuts today (null if unknown / 24h)
  const lastShut = (p) => { if (!hoursKnown(p) || always(p)) return null; const w = windowsOn(p, wd); return w.length ? w.at(-1)[1] : null; };
  const doExtras = (anchor) => {
    extras.filter((x) => x.after === anchor).forEach((x) => {
      const p = placeById(trip, x.id);
      go(p);
      const d = p.category === "cafe" ? 30 : 45;
      const fit = fitVisit(p, wd, t, d);
      items.push({ kind: "extra", place: p, t: fit.start, end: fit.start + d, warn: fit.warn, closed: fit.closed, anchor });
      if (!fit.closed) t = fit.start + d;
      lastAnchor = anchor;
    });
  };
  segs.forEach((g) => {
    g.places.forEach((p, k) => {
      while (slotsLeft.length && slotsLeft[0].key !== "dinner" && slotsLeft[0].target <= t + 15) doSlot(slotsLeft.shift(), p);
      if (k === 0 && g.start) {
        go(g.start, "to station");
        items.push({ kind: "station", station: g.start, suburb: { name: g.label, color: g.color }, merged: !!g.merged, t });
        lastAnchor = "start:" + g.label;
        doExtras(lastAnchor);
      }
      if (n === 0 && day.cafeFirst && slotsLeft[0]?.key === "cafe") doSlot(slotsLeft.shift(), p);
      go(p);
      const dur = p.visitMins || 45;
      const fit = fitVisit(p, wd, t, dur);
      if (n === 0 && !trip.flexStart && !fit.closed && fit.start - t > 10 && !day.cafeFirst) {
        const opens = fit.start;
        const cafes = trip.places.filter((c) => !c.removed && (c.category === "cafe" || c.category === "lunch") && !used.has(c.id) && mealOk(c, wd, t, 30))
          .map((c) => ({ place: c, meters: Math.round(hav(p, c)) })).filter((x) => x.meters < 2500).sort((a, b) => a.meters - b.meters);
        items.push({ kind: "early", t, opens, wait: opens - t, first: p, cafes: cafes.slice(0, 3) });
      }
      items.push({ kind: "stop", place: p, t: fit.start, end: fit.start + dur, warn: fit.warn, closed: fit.closed, n: ++n });
      if (!fit.closed) t = fit.start + dur;
      lastAnchor = p.id;
      doExtras(p.id);
    });
  });
  while (slotsLeft.length) doSlot(slotsLeft.shift(), null);
  if (trip.hotel && pos && stops.length) go({ lat: trip.hotel.lat, lng: trip.hotel.lng, name: trip.hotel.name }, "back to hotel");

  return {
    day, idx, wd, items, legs,
    closedCount: items.filter((x) => (x.kind === "stop" || x.kind === "food") && x.closed).length,
    end: t,
  };
}

/** Food options for a slot, nearest first, flagged open/closed at that time. */
export function suggest(trip, day, slot, wd, t, at, nextAt, used = new Set()) {
  const pool = trip.places.filter((p) => !p.removed && slot.accepts.includes(p.category) && !used.has(p.id));
  return pool.map((p) => {
    const d = Math.min(at ? hav(at, p) : Infinity, nextAt ? hav(nextAt, p) : Infinity);
    const open = mealOk(p, wd, t, Math.min(slot.dur, 30));
    const later = !open && slot.key !== "dinner" && p.category === "dinner" ? nextMealTime(p, wd, 17 * 60, 45) : null;
    return { place: p, meters: isFinite(d) ? Math.round(d) : null, walk: isFinite(d) ? estWalk(d) : null, open, later };
  }).sort((a, b) => (b.open - a.open) || ((a.meters ?? 1e9) - (b.meters ?? 1e9)));
}

/* ---------- auto-assign ("organise") ---------- */
export function suburbLoad(trip, sub) {
  const ps = sub.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed && !isFood(p));
  let mins = ps.reduce((s, p) => s + (p.visitMins || 45), 0);
  let prev = startOf(sub);
  ps.forEach((p) => { if (prev) mins += estWalk(hav(prev, p)); prev = p; });
  return mins + 40; // getting there
}

export function organise(trip) {
  const CAP = 9 * 60;
  const days = trip.days;
  const load = days.map(() => 0);
  const wds = days.map((d) => parseDate(d.date).getDay());
  days.forEach((d) => { d.suburbs = []; d.places = []; d.custom = null; for (const k in d.food || {}) { const fp = placeById(trip, d.food[k]); if (fp?.pinDay != null) d.food[k] = null; } });
  const subs = trip.suburbs
    .map((s) => ({ s, mins: suburbLoad(trip, s), places: s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed && !isFood(p)) }))
    .filter((x) => x.places.length)
    .sort((a, b) => b.mins - a.mins);

  for (const x of subs) {
    const pin = x.places.find((p) => p.pinDay != null && p.pinDay < days.length);
    if (pin) { days[pin.pinDay].suburbs.push(x.s.name); load[pin.pinDay] += x.mins; continue; }
    let best = 0, bestScore = Infinity;
    days.forEach((d, i) => {
      const closed = x.places.filter((p) => closedOn(p, wds[i])).length;
      const over = load[i] + x.mins > CAP ? 400 + (load[i] + x.mins - CAP) : 0;
      const score = closed * 1000 + over + load[i];
      if (score < bestScore) { bestScore = score; best = i; }
    });
    days[best].suburbs.push(x.s.name);
    load[best] += x.mins;
  }

  // place mode: start from the suburb plan, then move any place that's shut that day to the lightest day it's open
  days.forEach((d) => { d.places = d.suburbs.flatMap((n) => suburbOf(trip, n).order.filter((id) => { const p = placeById(trip, id); return p && !p.removed && !isFood(p); })); });
  // pinned places (Day column in the spreadsheet) always go on their day
  days.forEach((d, i) => { d.places = d.places.filter((id) => { const p = placeById(trip, id); return p.pinDay == null || p.pinDay === i || p.pinDay >= days.length; }); });
  trip.places.filter((p) => !p.removed && !isFood(p) && p.pinDay != null && p.pinDay < days.length).forEach((p) => { if (!days[p.pinDay].places.includes(p.id)) days[p.pinDay].places.push(p.id); });
  // pinned food drops into a matching empty slot on its day
  trip.places.filter((p) => !p.removed && isFood(p) && p.pinDay != null && p.pinDay < days.length).forEach((p) => {
    const d = days[p.pinDay]; d.food ||= {};
    const slot = SLOTS.find((sl) => sl.accepts[0] === p.category && !d.food[sl.key]) || SLOTS.find((sl) => sl.accepts.includes(p.category) && !d.food[sl.key]);
    if (slot) d.food[slot.key] = p.id;
  });
  days.forEach((d, i) => {
    d.places = d.places.filter((id) => {
      const p = placeById(trip, id);
      if (p.pinDay === i) return true;
      if (!closedOn(p, wds[i])) return true;
      const alt = days.map((_, j) => j).filter((j) => !closedOn(p, wds[j])).sort((a, b) => load[a] - load[b])[0];
      if (alt == null) return true;
      days[alt].places.push(id); load[alt] += p.visitMins || 45; load[i] -= p.visitMins || 45;
      return false;
    });
  });
}

/* ---------- re-ordering when places change ---------- */
export function rebuildSuburbs(trip, palette = 10) {
  const sights = trip.places.filter((p) => !p.removed);
  const names = [...new Set(sights.map((p) => p.suburb || "Other"))];
  const old = Object.fromEntries((trip.suburbs || []).map((s) => [s.name, s]));
  trip.suburbs = names.map((name, i) => {
    const prev = old[name];
    const pts = sights.filter((p) => (p.suburb || "Other") === name);
    const nonFood = pts.filter((p) => !isFood(p));
    const station = prev?.station ?? null;
    const start = prev?.start ?? null;
    const keep = prev?.order?.filter((id) => nonFood.some((p) => p.id === id)) || [];
    const fresh = nonFood.filter((p) => !keep.includes(p.id));
    const order = keep.length && !fresh.length ? keep : orderFromStation(start || station, nonFood);
    return { name, station, start, color: prev?.color ?? i % palette, order, center: centroid(pts) };
  });
}
