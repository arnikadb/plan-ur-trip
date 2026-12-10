import {
  WD, WD_LONG, SLOTS, isFood, fmt, parseDate, dateRange, categoryFromTypes, defaultVisit,
  closedOn, openAt, mealOk, nextMealTime, orderFromStation, travel, placeById, suburbOf, scheduleDay, organise,
  rebuildSuburbs, suburbLoad, toMin, hav, dayStops, passingFood, estWalk, estTransit, hoursOn, hoursSummary, startOf, dayClash, replanDay,
} from "./planner.js";
import { parseText, parseWorkbook } from "./input.js";
import { makeApi, backendConfigured } from "./api.js";
import { DEMO_TEXT } from "./demo.js";
import * as store from "./store.js";
import { toICS, toImage, mapsLinks, download, safeName, dayLabel } from "./exporter.js";
import { parseHoursText } from "./hours.js";
import { attachAutocomplete } from "./autocomplete.js";
import { sanitizeTrip, safeUrl, unshout } from "./sanitize.js";
import { icon, slotIcon, stopIcon, postmark, star, clip, seaScene, pennant } from "./svg.js";

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const away = (m) => m == null ? "" : m <= 1300 ? `${estWalk(m)} min walk` : `~${estTransit(m)} min by tram/bus`;
const centroidOf = (ps) => ps.length ? { lat: ps.reduce((a, p) => a + p.lat, 0) / ps.length, lng: ps.reduce((a, p) => a + p.lng, 0) / ps.length } : null;
const closedDaysTxt = (p) => { if (!p.periods) return "hours n/a"; const c = [1, 2, 3, 4, 5, 6, 0].filter((d) => closedOn(p, d)); return c.length ? `shut ${c.map((d) => WD[d]).join("/")}` : "open daily"; };
const openLabel = (v) => /^(open|closed)/.test(v) ? v : `open ${v}`;
const CAT_LABEL = { sight: "see / do", cafe: "cafe", lunch: "lunch", dinner: "dinner" };
// every suburb gets its own colour; its tickets, folder, pins and timeline bars all match (assets/tickets/c*.webp)
const COLORS = ["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"];
const HEX = {c0: "#f3a2b4", c1: "#6fa999", c2: "#e3b24f", c3: "#b39ac8", c4: "#86b1dc", c5: "#a7c67f", c6: "#ef8460", c7: "#7f87d6", c8: "#c47fb6", c9: "#5f97ad"};
const DAY_TICKETS = ["01", "03", "05", "02", "11", "14", "15"];
const SLOT_TICKET = { cafe: "b-yellow", lunch: "b-green", dinner: "b-pink" };
const tk = (name) => `assets/tickets/${name}.webp`;
const col = (sub) => COLORS[(sub?.color ?? 0) % COLORS.length];
const DENOMS = ["40c", "65c", "$1", "45c", "70c", "$2", "55c"];

let trip = null;
let screen = "home";
let view = "calendar";
let dayIdx = 0;
let compact = false;
let user = null;
let dragging = null;
let map = null;

function toast(msg, ms = 2800, undo = null) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  if (undo) { const b = document.createElement("button"); b.className = "typelink undo"; b.textContent = "undo"; b.onclick = () => { undo(); t.classList.remove("show"); }; t.append(" ", b); ms = Math.max(ms, 5000); }
  t.style.bottom = $("#tray").classList.contains("show") ? `calc(var(--tray-space, 0px) + 30px)` : "";
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
}
function show(id) {
  screen = id;
  try { localStorage.setItem("planurtrip.screen", id); } catch { /* ignore */ }
  $$(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + id));
  $("#tray").classList.toggle("show", id === "itinerary");
  $("#saveTicket").hidden = id === "loading" || id === "home";
  syncTraySpace();
  window.scrollTo(0, 0);
  if (trip && (id === "suburbs" || id === "itinerary")) render();
}
function flyPlane() {
  const p = $("#swipePlane"); p.classList.remove("fly"); void p.offsetWidth; p.classList.add("fly");
  return sleep(650);
}

/* ---------- static decoration ---------- */
const setPostmark = () => { $("#destPostmark").innerHTML = postmark(($("#destination").value || "where to").split(",")[0].trim().toUpperCase().slice(0, 13), "PAR AVION", "", { size: 78 }); };
$("#destination").addEventListener("input", setPostmark);
setPostmark(); // draw it straight away, even after a refresh

/* tap anywhere on a date/time box to open its picker, not just the tiny icon */
$$(".fbox").forEach((box) => {
  const inp = box.querySelector('input[type="date"], input[type="time"]');
  if (!inp) return;
  box.classList.add("tap");
  box.addEventListener("click", (e) => { if (e.target.closest("select")) return; inp.focus(); try { inp.showPicker(); } catch { /* older browsers just focus */ } });
});

/* address suggestions while typing (through the Supabase proxy) */
let destCenter = null;
const suggestApi = () => makeApi(!backendConfigured());
attachAutocomplete($("#destination"), {
  fetch: (q, session) => suggestApi().autocomplete(q, "region", null, session),
  onPick: async (it) => {
    setPostmark();
    try { const [c] = await suggestApi().findPlaces([it.text]); destCenter = c ? { lat: c.lat, lng: c.lng } : null; } catch { destCenter = null; }
  },
});
$("#destination").addEventListener("change", () => { destCenter = null; });
attachAutocomplete($("#hotel"), {
  fetch: (q, session) => suggestApi().autocomplete(q, "place", destCenter, session),
});

/* ================= HOME + SETUP ================= */
$("#goBtn").onclick = async () => { await flyPlane(); show("setup"); setPostmark(); };
$("#homeBtn").onclick = $("#logoBtn").onclick = () => { show("home"); refreshResume(); };
$("#resumeBtn").onclick = () => { const t = store.local.load(); if (t) openTrip(t); };
// back to setup? bring the draft with it
$("#goBtn").addEventListener("click", () => { try { fillDraft(JSON.parse(localStorage.getItem(DRAFT_KEY) || "null")); } catch { /* ignore */ } });
function refreshResume() { $("#resumeBtn").hidden = !store.local.load(); }

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = new Date();
$("#startDate").value = iso(today);
$("#endDate").value = iso(new Date(+today + 3 * 864e5));
function updateDays() {
  const s = $("#startDate").value, e = $("#endDate").value;
  const n = s && e && e >= s ? dateRange(s, e).length : 0;
  $("#daysPill").textContent = `${n} day${n === 1 ? "" : "s"}`;
}
["#startDate", "#endDate"].forEach((s) => $(s).addEventListener("change", updateDays));
updateDays();

/* ----- the setup card is a draft: kept on every keystroke, survives refresh, can be saved to an account ----- */
const DRAFT_KEY = "planurtrip.draft";
let draftRemoteId = null;
const DRAFT_FIELDS = ["destination", "startDate", "endDate", "dayStart", "startMode", "hotel", "itinerary"];
function readDraft() { const d = {}; DRAFT_FIELDS.forEach((f) => (d[f] = $("#" + f).value)); return d; }
function saveDraftLocal() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...readDraft(), demoMode, draftRemoteId })); } catch { /* ignore */ } }
function fillDraft(d) {
  if (!d) return;
  DRAFT_FIELDS.forEach((f) => { if (d[f] != null && d[f] !== "") $("#" + f).value = d[f]; });
  demoMode = !!d.demoMode; draftRemoteId = d.draftRemoteId || draftRemoteId;
  updateDays(); setPostmark();
}
DRAFT_FIELDS.forEach((f) => $("#" + f).addEventListener("input", () => saveDraftLocal()));
DRAFT_FIELDS.forEach((f) => $("#" + f).addEventListener("change", () => saveDraftLocal()));
const draftTrip = () => { const d = readDraft(); return { id: "draft", stage: "setup", title: (d.destination ? d.destination.split(",")[0] + " trip" : "Untitled trip"), draft: { ...d, demoMode }, remoteId: draftRemoteId || undefined }; };

let demoMode = false;
$("#demoBtn").onclick = () => {
  demoMode = true;
  $("#destination").value = "Gold Coast, QLD";
  $("#hotel").value = "Demo Hotel Broadbeach";
  $("#itinerary").value = DEMO_TEXT;
  const mon = new Date(); mon.setDate(mon.getDate() + ((8 - mon.getDay()) % 7 || 7));
  $("#startDate").value = iso(mon); $("#endDate").value = iso(new Date(+mon + 3 * 864e5));
  updateDays(); setPostmark();
  $("#fileHint").textContent = "Demo loaded: sample Gold Coast places with made-up hours. No backend needed.";
  saveDraftLocal();
};
$("#itinerary").addEventListener("input", () => { if (demoMode && $("#itinerary").value !== DEMO_TEXT) demoMode = false; });

const itemsToText = (items) => items.map((it) => [it.name, it.address].filter(Boolean).join(" | ") + (it.category ? ` #${it.category}` : "") + (it.minutes ? ` ~${it.minutes}` : "")).join("\n");
let uploadedItems = null; // keep notes/areas from spreadsheets
$("#fileInput").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    let parsed;
    if (/\.xlsx?$/i.test(f.name)) parsed = await parseWorkbook(await f.arrayBuffer());
    else parsed = parseText(await f.text());
    if (parsed.trip) { openTrip(parsed.trip); return; }
    if (!parsed.items.length) throw new Error("No places found in that file. Is the Name column filled in on the Master List tab?");
    uploadedItems = parsed.items;
    $("#itinerary").value = itemsToText(parsed.items);
    demoMode = false;
    $("#fileHint").textContent = `Loaded ${parsed.items.length} places from ${f.name}${parsed.sheet ? ` (${parsed.sheet} tab)` : ""}. They're in the list above now.`;
    saveDraftLocal();
  } catch (ex) { $("#fileHint").textContent = ex.message; }
  e.target.value = "";
};

$("#setupForm").onsubmit = async (e) => {
  e.preventDefault();
  const err = $("#setupError"); err.hidden = true;
  const s = $("#startDate").value, en = $("#endDate").value;
  if (!s || !en || en < s) { err.textContent = "Pick a valid date range."; err.hidden = false; return; }
  const parsed = parseText($("#itinerary").value);
  if (parsed.trip) return openTrip(parsed.trip);
  if (!parsed.items.length) { err.textContent = "Add at least one place."; err.hidden = false; return; }
  // re-attach spreadsheet notes / area hints if the list wasn't edited away
  if (uploadedItems) parsed.items.forEach((it) => { const u = uploadedItems.find((x) => x.name === it.name); if (u) Object.assign(it, { notes: u.notes, hoursText: u.hoursText, booking: u.booking, day: u.day, order: u.order, area: it.area || u.area }); });
  if (!demoMode && !backendConfigured()) { err.textContent = "Lookups need the Supabase backend connected (see README). Try the demo data to play with it now."; err.hidden = false; return; }
  await flyPlane();
  $("#loadPostmark").innerHTML = postmark(($("#destination").value || "trip").split(",")[0].trim().toUpperCase().slice(0, 13), parseDate(s).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase(), "", { size: 90, color: "var(--red-ink)" });
  show("loading");
  try {
    const t = await buildTrip({ destination: $("#destination").value.trim(), start: s, end: en, dayStart: $("#dayStart").value || "09:00", hotel: $("#hotel").value.trim(), items: parsed.items, demo: demoMode });
    t.draft = readDraft(); // keep the original list so they can go back and add more
    if (draftRemoteId) t.remoteId = draftRemoteId;
    openTrip(t);
    if (user && t.remoteId) store.saveRemote(sanitizeTrip(t)).catch(() => {});
  } catch (ex) {
    console.error(ex);
    show("setup"); err.textContent = ex.message || "Something went wrong."; err.hidden = false;
  }
};

async function saveDraft() {
  saveDraftLocal();
  if (!user) { toast(backendConfigured() ? "Saved in this browser. Sign in to keep it in your account." : "Saved in this browser."); return; }
  try { draftRemoteId = await store.saveRemote(sanitizeTrip(draftTrip())); saveDraftLocal(); toast("Saved to your account. Come back and keep adding any time."); }
  catch (e) { toast("Couldn't save: " + e.message, 4000); }
}
$("#noteSignIn").onclick = () => { if (!backendConfigured()) return noBackend(); showAuth(); };
function refreshSaveNote() {
  $("#saveNote").innerHTML = user
    ? `Signed in as <b>${h(user.email)}</b>. Tap the <b>save</b> ticket (top right) any time and this trip picks up right here when you open it from My trips.`
    : `Everything you type here is kept in this browser, even if you refresh. <button type="button" class="typelink" id="noteSignIn">Sign in</button> to save it to your account and keep adding to your list bit by bit, from any device.`;
  const b = $("#noteSignIn"); if (b) b.onclick = () => { if (!backendConfigured()) return noBackend(); showAuth(); };
}

const progress = (t) => { $("#progressText").textContent = t; };

async function buildTrip({ destination, start, end, dayStart, hotel, items, demo }) {
  const api = makeApi(demo);
  const t0 = Date.now();
  progress("finding your destination");
  let bias = null;
  if (!demo && destination) { const [c] = await api.findPlaces([destination]); if (c) bias = { lat: c.lat, lng: c.lng }; }

  progress(`looking up ${items.length} places on Google Maps`);
  const queries = items.map((it) => it.address && it.address.includes(",") ? `${it.name}, ${it.address}` : [it.name, it.address, it.area, destination].filter(Boolean).join(", "));
  const found = await api.findPlaces(queries, bias);

  const places = []; const notFound = []; const seen = new Set();
  items.forEach((it, i) => {
    const r = found[i];
    if (!r || r.lat == null) { notFound.push(it.name); return; }
    if (r.placeId && seen.has(r.placeId)) return;
    seen.add(r.placeId);
    places.push({
      id: uid(), name: unshout(r.name || it.name), inputName: it.name, address: r.address, lat: r.lat, lng: r.lng,
      suburb: r.suburb || it.area || "Other", types: r.types || [], primaryType: r.primaryType || null,
      periods: r.periods || parseHoursText(it.hoursText) || null, weekdayText: r.weekdayText || null,
      hoursFrom: r.periods ? "google" : (parseHoursText(it.hoursText) ? "you" : null), hoursText: it.hoursText || null,
      booking: !!it.booking, pinDay: it.day ? it.day - 1 : null, order: it.order || null,
      region: r.region || null, state: r.state || null, country: r.country || null, mapsUrl: safeUrl(r.mapsUrl), placeId: r.placeId || null,
      category: it.category || categoryFromTypes(r.types, r.primaryType),
      visitMins: it.minutes || defaultVisit(r.types, r.primaryType),
      notes: it.notes || null,
    });
  });
  if (!places.length) throw new Error("Couldn't find any of those places. Check the spelling or add addresses (Name | address).");

  let hotelPlace = null;
  if (hotel) {
    progress("checking in at the hotel");
    const [hp] = await api.findPlaces([`${hotel}, ${destination}`], bias);
    if (hp) hotelPlace = { name: unshout(hp.name || hotel), address: hp.address, lat: hp.lat, lng: hp.lng };
    else notFound.push(hotel + " (hotel)");
  }

  const t = {
    id: uid(), title: destination ? `${destination.split(",")[0]} trip` : "My trip", destination, startDate: start, endDate: end,
    stationVersion: 3, dayStart, flexStart: $("#startMode").value === "flex", hotel: hotelPlace, places, center: bias || centroidOf(places), suburbs: [], legs: {}, mode: "place", demo, organised: false,
    days: dateRange(start, end).map((date) => ({ date, suburbs: [], places: [], food: {} })), notFound,
  };
  rebuildSuburbs(t);

  progress("finding the nearest stops and stations");
  const subs = t.suburbs.filter((s) => s.order.length);
  const stations = await api.findStations(subs.map((s) => s.center), subs.map((s) => s.name));
  subs.forEach((s, i) => {
    s.station = stations[i] || null;
    s.order = orderFromStation(s.station, s.order.map((id) => placeById(t, id)));
  });

  progress("sorting into suburbs");
  const wait = 1900 - (Date.now() - t0); if (wait > 0) await sleep(wait);
  return t;
}

/* ================= OPEN / COMMIT ================= */
function openTrip(raw) {
  let t;
  try { t = sanitizeTrip(raw); } catch (e) { toast(e.message, 4500); return; }
  if (t.stage === "setup") { // a list still being written
    draftRemoteId = t.remoteId || null;
    fillDraft({ ...t.draft, draftRemoteId });
    saveDraftLocal(); show("setup"); return;
  }
  trip = t;
  if (t.ui) { view = t.ui.view || view; dayIdx = t.ui.dayIdx || 0; }
  trip.legs ||= {}; trip.mode ||= "place";
  if (!t.ui) dayIdx = 0;
  show(trip.organised ? "itinerary" : "suburbs");
  commit();
}
let legTimer = null;
function commit() {
  if (trip) trip.ui = { view, dayIdx };
  render();
  store.local.save(trip);
  clearTimeout(legTimer); legTimer = setTimeout(ensureLegs, 700);
}
function schedules() { return trip.days.map((_, i) => scheduleDay(trip, i)); }

$("#organiseArrow").onclick = async () => {
  organise(trip); trip.mode = "place"; trip.organised = true;
  await flyPlane();
  view = "calendar"; show("itinerary"); commit();
};
$("#clearDaysBtn").onclick = () => {
  const snap = JSON.stringify(trip.days);
  trip.days.forEach((d) => { d.places = []; d.suburbs = []; d.food = {}; d.extras = []; d.custom = null; d.hidden = []; });
  commit(); toast("All postcards cleared. Drag stamps on to plan by hand.", 5000, () => { trip.days = JSON.parse(snap); commit(); });
};
$("#backToSuburbs").onclick = () => show("suburbs");
$$("#startTabs button").forEach((b) => (b.onclick = () => { trip.flexStart = b.dataset.start === "flex"; toast(trip.flexStart ? "Flexible: each day starts when your first stop opens" : `Fixed: every day starts at ${fmt(toMin(trip.dayStart))}`); commit(); }));
$("#reorganiseBtn").onclick = () => { organise(trip); flyPlane(); toast("Re-organised around opening days"); commit(); };
$$("#viewTabs [data-view]").forEach((b) => (b.onclick = () => { view = b.dataset.view; trip.ui = { view, dayIdx }; store.local.save(trip); render(); }));
$("#compactBtn").onclick = () => { compact = !compact; render(); };
$$("#modeTabs button").forEach((b) => (b.onclick = () => {
  if (trip.mode === b.dataset.mode) return;
  trip.mode = b.dataset.mode;
  if (trip.mode === "place") trip.days.forEach((d) => { d.places = d.suburbs.flatMap((n) => suburbOf(trip, n)?.order || []); });
  else trip.days.forEach((d) => { d.suburbs = [...new Set(d.places.map((id) => placeById(trip, id)?.suburb).filter(Boolean))]; });
  toast(trip.mode === "place" ? "Stop by stop: stick single stops onto days" : "Suburb sort: stick whole suburbs onto days");
  commit();
}));
$$("[data-title]").forEach((el) => {
  el.addEventListener("blur", () => { trip.title = el.textContent.trim() || "My trip"; store.local.save(trip); render(); });
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); el.blur(); } });
});
$$('[data-act="food"]').forEach((b) => (b.onclick = openFoodPanel));
/* one save ticket, top right, on every page: saves whatever you're working on */
$("#saveTicket").onclick = async () => {
  const t = $("#saveTicket"); t.classList.remove("stamped"); void t.offsetWidth; t.classList.add("stamped");
  if (trip && (screen === "suburbs" || screen === "itinerary")) return saveTrip();
  if (screen === "setup" || !trip) return saveDraft();
  return saveTrip();
};
$$('[data-act="add"]').forEach((b) => (b.onclick = openAddPanel));

/* keep adding to the list after the trip is planned: new places slot in, the plan you've made stays */
function openAddPanel() {
  openPanel(`<h3>Add more places</h3>
    <p class="addr">One per line, same as the first list (Cafes: / #dinner / ~90 all work). Or upload a filled-in template. Your days stay as they are; new places go into your stamps to drag on.</p>
    <label class="field"><span>New places</span><textarea id="addText" rows="8" style="font-family:var(--type);font-size:13px;border:1px solid var(--rule);background:var(--white);padding:8px"></textarea></label>
    <label class="field"><span>Or upload a file</span><input type="file" id="addFile" accept=".xlsx,.xls,.csv,.txt" /></label>
    <div class="row"><button class="rubber small" id="addGo">add them</button></div>
    <p class="note" id="addMsg"></p>`);
  let fileItems = null;
  $("#addFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const parsed = /\.xlsx?$/i.test(f.name) ? await parseWorkbook(await f.arrayBuffer()) : parseText(await f.text());
      fileItems = parsed.items || []; $("#addMsg").textContent = `${fileItems.length} places ready from ${f.name}.`;
    } catch (ex) { $("#addMsg").textContent = ex.message; }
  };
  $("#addGo").onclick = async () => {
    const items = [...parseText($("#addText").value).items, ...(fileItems || [])];
    if (!items.length) { $("#addMsg").textContent = "Add at least one place."; return; }
    $("#addGo").disabled = true; $("#addMsg").textContent = `looking up ${items.length} places...`;
    try {
      const r = await addPlaces(items); closePanel();
      const bits = [r.added ? `Added ${r.added} place${r.added === 1 ? "" : "s"}, they're in your stamps` : "Nothing new added"];
      if (r.dupes) bits.push(`${r.dupes} already on your trip`); if (r.missed) bits.push(`couldn't find ${r.missed}`);
      toast(bits.join(" · "), 5000);
    }
    catch (ex) { $("#addMsg").textContent = ex.message; $("#addGo").disabled = false; }
  };
}
async function addPlaces(items) {
  const api = makeApi(trip.demo);
  const have = new Set(trip.places.filter((p) => !p.removed).map((p) => p.placeId).filter(Boolean));
  const queries = items.map((it) => it.address && it.address.includes(",") ? `${it.name}, ${it.address}` : [it.name, it.address, it.area, trip.destination].filter(Boolean).join(", "));
  const found = await api.findPlaces(queries, trip.center);
  const added = []; const missed = []; let dupes = 0;
  items.forEach((it, i) => {
    const r = found[i];
    if (!r || r.lat == null) { missed.push(it.name); return; }
    if (r.placeId && have.has(r.placeId)) { dupes++; return; }
    have.add(r.placeId);
    added.push({
      id: uid(), name: unshout(r.name || it.name), inputName: it.name, address: r.address, lat: r.lat, lng: r.lng,
      suburb: r.suburb || it.area || "Other", types: r.types || [], primaryType: r.primaryType || null,
      periods: r.periods || parseHoursText(it.hoursText) || null, weekdayText: r.weekdayText || null, mapsUrl: safeUrl(r.mapsUrl), placeId: r.placeId || null,
      hoursFrom: r.periods ? "google" : (parseHoursText(it.hoursText) ? "you" : null), hoursText: it.hoursText || null,
      booking: !!it.booking, pinDay: it.day ? it.day - 1 : null, region: r.region || null, state: r.state || null,
      category: it.category || categoryFromTypes(r.types, r.primaryType), visitMins: it.minutes || defaultVisit(r.types, r.primaryType), notes: it.notes || null,
    });
  });
  trip.places.push(...added);
  const before = new Set(trip.suburbs.map((x) => x.name));
  rebuildSuburbs(trip);
  const fresh = trip.suburbs.filter((x) => !before.has(x.name) && x.order.length);
  if (fresh.length) {
    const st = await api.findStations(fresh.map((x) => x.center), fresh.map((x) => x.name));
    fresh.forEach((x, i) => { x.station = st[i] || null; x.order = orderFromStation(x.station, x.order.map((id) => placeById(trip, id))); });
  }
  // existing suburbs: re-walk from their start so new stops land in the right order
  trip.suburbs.filter((x) => before.has(x.name)).forEach((x) => { x.order = orderFromStation(startOf(x), x.order.map((id) => placeById(trip, id)).filter(Boolean)); });
  trip.draft = trip.draft || {};
  trip.draft.itinerary = [trip.draft.itinerary, ...items.map((it) => it.name)].filter(Boolean).join("\n");
  if (missed.length) trip.notFound = [...(trip.notFound || []), ...missed];
  commit();
  if (user && trip.remoteId) store.saveRemote(sanitizeTrip(trip)).catch(() => {});
  return { added: added.length, dupes, missed: missed.length };
}

/* ================= RENDER ================= */
function render() {
  if (!trip) return;
  const sights = trip.places.filter((p) => !p.removed && !isFood(p)).length;
  const food = trip.places.filter((p) => !p.removed && isFood(p)).length;
  const s = parseDate(trip.startDate), e = parseDate(trip.endDate);
  const meta = `${s.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${e.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })} · ${trip.days.length} days · ${sights} places · ${trip.suburbs.filter((x) => x.order.length).length} suburbs${trip.hotel ? " · from " + trip.hotel.name : ""}${trip.demo ? " · demo data" : ""}`;
  $$("[data-title]").forEach((el) => { if (document.activeElement !== el) el.textContent = trip.title; });
  $$("[data-meta]").forEach((el) => (el.textContent = meta));
  $$("[data-foodcount]").forEach((el) => (el.textContent = `(${food})`));
  $$("#modeTabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === trip.mode));
  $$("#startTabs button").forEach((b) => b.classList.toggle("on", (b.dataset.start === "flex") === !!trip.flexStart));
  $$("#viewTabs [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  $("#compactBtn").textContent = compact ? "show details" : "less clutter";
  $("#compactBtn").hidden = view !== "calendar";

  const sch = schedules();
  renderNotice(sch);
  if (screen === "suburbs") renderBoard();
  if (screen === "itinerary") {
    if (view === "calendar") renderCalendar(sch); else renderDayView(sch);
    renderTray();
  }
}

function renderNotice(sch) {
  const bits = [];
  if (trip.notFound?.length) bits.push(`<b>Couldn't find:</b> ${trip.notFound.map(h).join(", ")}. Try adding an address with <code>Name | address</code>. <button class="typelink" data-dismiss>ok, got it</button>`);
  if (screen === "itinerary") {
    const closed = sch.filter((s) => s.closedCount);
    if (closed.length) bits.push(`<b>Heads up:</b> something's shut on ${closed.map((s) => `${WD[s.wd]} (day ${s.idx + 1})`).join(", ")}. Re-organise, or drag it to another day.`);
  }
  $$("[data-notice]").forEach((n) => {
    n.hidden = !bits.length; n.innerHTML = bits.join("<br>");
    const b = n.querySelector("[data-dismiss]"); if (b) b.onclick = () => { trip.notFound = []; commit(); };
  });
}

const weekDots = (p) => `<span class="week" title="${p.periods ? "crossed out = closed" : "hours unknown"}">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<i class="${closedOn(p, d) ? "x" : ""}">${WD[d][0]}</i>`).join("")}</span>`;
const legHTML = (l, cls = "leg", dayI = null) => `<div class="${cls} ${l.mode === "TRANSIT" ? "transit" : ""}"><span class="leg-main">${l.mode === "WALK" ? icon.walk(14) : icon.bus(14)} ${l.est ? "~" : ""}${l.mins} min ${l.mode === "WALK" ? "walk" : "public transport"}${l.label === "back to hotel" ? " back to the hotel" : ""}</span>${(l.passing || []).map((x) => `<span class="passing">${slotIcon(x.place.category, 12)} passing <b data-place="${x.place.id}">${h(x.place.name)}</b>${dayI != null ? ` <button class="addhere" data-addhere="${x.place.id}" data-after="${h(l.anchor ?? "")}" data-day="${dayI}">add here</button>` : ` <small>+${x.extraMins} min</small>`}</span>`).join("")}</div>`;
const daysWith = (name) => trip.days.map((d, i) => ({ d, i })).filter(({ d }) => trip.mode === "suburb" ? d.suburbs.includes(name) : d.places.some((id) => placeById(trip, id)?.suburb === name));

/* ----- suburbs page: folders ----- */
/** Suburbs you can walk between (like Fitzroy and Collingwood sharing Smith St): the closest pair of places across each pair. */
const NEIGHBOUR_M = 1200; // about a 15 minute walk
const baseSuburb = (n) => String(n || "").toLowerCase().replace(/\b(north|south|east|west|upper|lower|central|city|cbd)\b/g, "").replace(/\s+/g, " ").trim();
function walkableNeighbours(subs) {
  const pts = (s) => trip.places.filter((p) => !p.removed && p.suburb === s.name);
  const out = new Map(subs.map((s) => [s.name, []]));
  for (let i = 0; i < subs.length; i++) for (let j = i + 1; j < subs.length; j++) {
    let best = null;
    for (const a of pts(subs[i])) for (const b of pts(subs[j])) { const m = hav(a, b); if (!best || m < best.m) best = { a, b, m }; }
    // "Fitzroy" and "Fitzroy North" are next door by definition, so allow them a longer walk
    const sib = baseSuburb(subs[i].name) === baseSuburb(subs[j].name);
    if (!best || best.m > (sib ? 2500 : NEIGHBOUR_M)) continue;
    const mins = estWalk(best.m);
    out.get(subs[i].name).push({ other: subs[j], from: best.a, to: best.b, mins });
    out.get(subs[j].name).push({ other: subs[i], from: best.b, to: best.a, mins });
  }
  out.forEach((list) => list.sort((x, y) => x.mins - y.mins));
  return out;
}

function renderBoard() {
  const subs = trip.suburbs.filter((s) => s.order.length || trip.places.some((p) => !p.removed && p.suburb === s.name));
  const near = walkableNeighbours(subs);
  $("#board").innerHTML = subs.map((s) => {
    const nb = near.get(s.name) || [];
    const flagsFor = (p) => nb.filter((n) => n.from.id === p.id).map((n) => `<span class="nb-mini">${pennant("", "", HEX[col(n.other)], { w: 34, label: false })}${n.mins} min to ${h(n.to.name)}, ${h(n.other.name)}</span>`).join("");
    const stops = s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
    const foods = trip.places.filter((p) => !p.removed && isFood(p) && p.suburb === s.name);
    const onDays = trip.organised ? daysWith(s.name) : [];
    let prev = startOf(s);
    const list = stops.map((p, i) => {
      const leg = prev ? travel(trip, prev, p) : null;
      if (leg && leg.mode === "WALK") leg.passing = passingFood(trip, prev, p, null, 0);
      prev = p;
      return `${leg && leg.mins ? `<li>${legHTML(leg)}</li>` : ""}
        <li class="card" data-place="${p.id}">
          <span class="num">${i + 1}</span>
          <button class="xmini card-x" data-rmplace="${p.id}" title="remove from trip" aria-label="remove from trip">${icon.x(10)}</button>
          <div class="nm">${h(p.name)}</div>
          <div class="mt">${dur(p.visitMins)} · ${CAT_LABEL[p.category]}</div>
          <div class="mt hrs">${h(hoursSummary(p))}${p.hoursFrom === "you" ? " (from your sheet)" : ""}</div>${p.booking ? `<span class="book">book ahead</span>` : ""}${p.pinDay != null ? `<span class="book pinned">day ${p.pinDay + 1}</span>` : ""}${weekDots(p)}${flagsFor(p)}
          ${onDays.filter(({ d }) => closedOn(p, parseDate(d.date).getDay())).map(({ d }) => `<div><span class="shut">closed ${WD[parseDate(d.date).getDay()]}</span></div>`).join("")}
        </li>`;
    }).join("");
    const by = (c) => foods.filter((p) => p.category === c);
    return `<div class="folder f-${col(s)}" data-suburb="${h(s.name)}" style="--sc:${HEX[col(s)]}">
      <span class="folder-tab lbl">${String(subs.indexOf(s) + 1).padStart(2, "0")} · suburb</span>
      <img class="sub-tk" src="${tk(col(s))}" alt="" />
      <h3>${h(s.name)}</h3>
      ${nb.length ? `<div class="nb-flags">${nb.map((n) => `<button class="nb-pennant" data-goto="${h(n.other.name)}" aria-label="${h(s.name)} is nearby ${h(n.other.name)}, ${n.mins} minute walk" title="${h(n.from.name)} to ${h(n.to.name)}">${pennant("is nearby", n.other.name, HEX[col(n.other)], { w: 138, compact: true })}<span class="nb-note">${n.mins} min walk</span></button>`).join("")}</div>` : ""}
      ${(() => { const st = startOf(s); return `<div class="stub"><span class="stub-ico">${st ? stopIcon(st.kind, 18) : icon.pin(18)}</span><div class="stub-txt"><small class="lbl">leave from</small><b>${h(st ? st.name : "the middle of " + s.name)}</b><small>${st?.kind === "custom" ? "your pick" : st ? `nearest ${st.kind === "train" ? "station" : st.kind === "ferry" ? "ferry stop" : st.kind + " stop"}` : "no stop close by"} · ~${dur(suburbLoad(trip, s))} all up</small></div><button class="stub-edit" data-start="${h(s.name)}">change</button></div>`; })()}
      ${onDays.length ? `<p class="days-on">on ${onDays.map(({ d, i }) => dayLabel(d.date, i)).join(", ")}</p>` : ""}
      <ol class="stops">${list || `<li class="mt type">no sights here, only food</li>`}</ol>
      <div class="food-sec">
        ${[["cafe", "Cafe"], ["lunch", "Lunch"], ["dinner", "Dinner"]].map(([c, lab]) => `<h4 class="${by(c).length ? "" : "none"}">${slotIcon(c, 13)} ${lab}</h4>${by(c).map((p) => `${flagsFor(p) ? `<div>${flagsFor(p)}</div>` : ""}<span class="mini-tag" data-place="${p.id}">${h(p.name)}<button class="xmini" data-rmplace="${p.id}" title="remove from trip" aria-label="remove from trip">${icon.x(9)}</button></span>`).join("")}`).join("")}
      </div>
    </div>`;
  }).join("");

  $$("#board .card, #board .mini-tag").forEach((el) => el.addEventListener("click", (e) => { if (e.target.closest("[data-rmplace]")) return; openPlacePanel(el.dataset.place); }));
  $$("#board [data-rmplace]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); removePlace(b.dataset.rmplace); });
  $$("#board [data-start]").forEach((b) => b.onclick = () => openStartPanel(b.dataset.start));
  $$("#board [data-goto]").forEach((b) => b.onclick = () => {
    const card = $$("#board .folder").find((f) => f.dataset.suburb === b.dataset.goto); if (!card) return;
    card.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
  });
}

/* change where a suburb's walk starts */
function openStartPanel(name) {
  const s = suburbOf(trip, name);
  const ps = s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
  const cur = startOf(s);
  openPanel(`<span class="sub-pill f-${col(s)}">${h(name)}</span><h3>Leave from...</h3>
    <p class="addr">The walk is ordered from here, heading away. Currently: ${h(cur ? cur.name : "the middle of the suburb")}.</p>
    ${s.station ? `<button class="opt" data-st="station"><span><span class="nm">${h(s.station.name)}</span><br><span class="mt">nearest ${h(s.station.kind === "train" ? "station" : (s.station.kind || "tram") + " stop")}</span></span><span class="plus">${!s.start ? "current" : "use"}</span></button>` : ""}
    <div class="field"><span>Start at one of your places</span></div>
    ${ps.map((p) => `<button class="opt" data-st="${p.id}"><span><span class="nm">${h(p.name)}</span><br><span class="mt">${h(hoursSummary(p))}</span></span><span class="plus">use</span></button>`).join("")}
    <label class="field"><span>Somewhere else (a stop, a street, an address)</span><input id="stCustom" placeholder="e.g. a station, wharf or street corner"></label>
    <button class="rubber small" id="stLookup">find it</button>
    <p class="note err" id="stErr"></p>`);
  const apply = (start) => {
    s.start = start;
    s.order = orderFromStation(startOf(s), ps);
    closePanel(); commit(); toast(`${name} now leaves from ${startOf(s)?.name}`);
  };
  $$("[data-st]").forEach((b) => b.onclick = () => {
    if (b.dataset.st === "station") return apply(null);
    const p = placeById(trip, b.dataset.st); apply({ name: p.name, lat: p.lat, lng: p.lng, kind: "custom" });
  });
  $("#stLookup").onclick = async () => {
    const q = $("#stCustom").value.trim(); if (!q) return;
    $("#stErr").textContent = "looking...";
    try {
      const [r] = await makeApi(trip.demo).findPlaces([`${q}, ${name}, ${trip.destination || ""}`], s.center);
      if (!r) throw new Error("Couldn't find that. Try adding the suburb or a street number.");
      apply({ name: r.name || q, lat: r.lat, lng: r.lng, kind: "custom" });
    } catch (e) { $("#stErr").textContent = e.message; }
  };
}

/* ----- itinerary: one postcard per day ----- */
const cleanRegion = (r) => (r || "").replace(/^City of /i, "").replace(/ (City|Shire|Council|Region)$/i, "").trim();
/** Postcard heading: the trip's city, or wherever that day actually is if it's far from the main destination. */
function cityFor(day, stops) {
  if (day.title) return day.title;
  const home = (trip.destination || "").split(",")[0].trim();
  if (!stops.length || !trip.center) return home || "Somewhere nice";
  const c = centroidOf(stops);
  if (hav(c, trip.center) < 35000) return home;
  const counts = {}; stops.forEach((p) => { const k = cleanRegion(p.region) || p.state || p.suburb; counts[k] = (counts[k] || 0) + 1; });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || home;
}
function postcard(s, opts = {}) {
  const { day, idx } = s;
  const city = cityFor(day, s.items.filter((x) => x.kind === "stop").map((x) => x.place));
  const d = parseDate(day.date);
  const toLine = trip.mode === "suburb"
    ? day.suburbs.map((n) => { const sub = suburbOf(trip, n); return sub ? `<span class="sub-chip f-${col(sub)}" draggable="true" data-drag="suburb" data-id="${h(n)}">${h(n)} <button data-unassign="${h(n)}" aria-label="remove">${icon.x(10)}</button></span>` : ""; }).join("")
    : [...new Set(s.items.filter((x) => x.kind === "stop").map((x) => x.place.suburb))].join(", ");
  const hasStops = s.items.some((x) => x.kind === "stop");
  const clash = dayClash(trip, day);
  const banner = clash
    ? `<button class="replan" data-replan="${idx}" title="replan this day">${icon.refresh(18)}<span>${h(clash.reason)}. <u>${clash.stale ? "Redo the plan" : "Plan as one walk"}</u></span></button>`
    : day.custom ? `<div class="merged-note">planned as connected walks · <button class="typelink" data-unmerge="${idx}">undo</button></div>` : "";
  const items = s.items.map((it) => {
    if (it.kind === "start") return `<div class="tl startrow"><span class="t">${fmt(it.t)}</span><div class="what"><div class="nm">${it.flexible ? "leave" : "start"} ${trip.hotel ? "the hotel" : "the day"}</div><div class="mt">${it.flexible ? `just in time for ${h(it.first.name)} opening at ${fmt(it.opens)}` : "your set start time"}</div></div></div>`;
    if (it.kind === "early") return `<div class="tl"><span class="t"></span><div class="early">${it.cafes.length
      ? `<b>${h(it.first.name)}</b> doesn't open till ${fmt(it.opens)}. Grab something first: ${it.cafes.map((c) => `<button class="addbtn" data-cafefirst="${c.place.id}" data-day="${idx}">${h(c.place.name)}</button>`).join(" ")}`
      : `Nothing on your list is open yet. <b>${h(it.first.name)}</b> opens at ${fmt(it.opens)}, so that's ${it.wait} min to kill, or switch to a flexible start.`}</div></div>`;
    if (it.kind === "leg") return legHTML(it, "tl legrow", idx);
    if (it.kind === "extra") {
      return `<div class="tl ${it.closed ? "closed" : ""}"><span class="t">${fmt(it.t)}</span>
        <div class="slot-filled extra"><img class="mini-tk" src="${tk("b-blue")}" alt="" /><div><div class="nm"><span data-place="${it.place.id}">${h(it.place.name)}</span><button class="xmini" data-unextra="${it.place.id}" data-day="${idx}" aria-label="remove">${icon.x(10)}</button></div>
        <div class="mt">on the way${hoursOn(it.place, s.wd) ? ` · ${h(openLabel(hoursOn(it.place, s.wd)))}` : ""}${it.warn ? ` · ${h(it.warn)}` : ""}</div></div></div></div>`;
    }
    if (it.kind === "station") return `<div class="tl station"><span class="t">${fmt(it.t)}</span><div class="what" style="border-left-color:${HEX[col(it.suburb)]}"><div class="nm">${stopIcon(it.station.kind, 14)} ${h(it.station.name)}</div><div class="mt">leave from here · ${h(it.suburb.name)}</div></div></div>`;
    if (it.kind === "stop") {
      const sub = suburbOf(trip, it.place.suburb);
      return `<div class="tl ${it.closed ? "closed" : ""}" ${trip.mode === "place" ? `draggable="true" data-drag="place" data-id="${it.place.id}"` : ""}>
        <span class="t">${it.closed ? "--" : fmt(it.t)}</span>
        <div class="what" data-place="${it.place.id}" style="border-left-color:${HEX[col(sub)]}"><div class="nm">${h(it.place.name)}<button class="xmini" data-unstop="${it.place.id}" data-day="${idx}" title="take off this day" aria-label="take off this day">${icon.x(10)}</button></div>
        <div class="mt">${it.place.booking ? `<span class="book">book ahead</span> ` : ""}${it.closed ? "" : `until ${fmt(it.end)}`}${hoursOn(it.place, s.wd) ? ` · ${h(openLabel(hoursOn(it.place, s.wd)))}` : ""}</div>${it.warn ? `<span class="shut">${h(it.warn)}</span>` : ""}</div></div>`;
    }
    if (it.kind === "food") {
      return `<div class="tl ${it.closed ? "closed" : ""}"><span class="t">${fmt(it.t)}</span>
        <div class="slot-filled" data-slot="${it.slot.key}" data-day="${idx}"><img class="mini-tk" src="${tk(SLOT_TICKET[it.slot.key])}" alt="" /><div><div class="nm">${h(it.place.name)}<button class="xmini" data-clearslot="${it.slot.key}" data-day="${idx}" title="clear" aria-label="clear">${icon.x(10)}</button></div>
        <div class="mt">${it.slot.label}${hoursOn(it.place, s.wd) ? ` · ${h(openLabel(hoursOn(it.place, s.wd)))}` : ""}${it.warn ? ` · ${h(it.warn)}` : ""}</div>${it.moveTo ? `<button class="typelink" data-movefood="${it.slot.key}" data-to="${it.moveTo}" data-day="${idx}">make it dinner instead</button>` : ""}</div></div></div>`;
    }
    if (it.kind === "slot") {
      if (!hasStops) return "";
      if (it.skipped) return `<div class="tl slotrow skipped"><span class="t"></span><div class="slot-spot off"><div class="nm">${slotIcon(it.slot.key, 14)} no ${it.slot.label.toLowerCase()} planned <button class="typelink" data-unskip="${it.slot.key}" data-day="${idx}">add one back</button></div></div></div>`;
      const open = it.suggestions.filter((x) => x.open);
      const best = open[0];
      const nudge = best && best.meters != null && best.meters <= 600
        ? `<div class="nudge"><span>${it.after && best.meters <= 420
            ? `<b>${h(best.place.name)}</b> is ${best.walk} min from ${h(it.after.place.name)}, so head there once it shuts at ${fmt(it.after.shuts)}`
            : `you'll pass <b>${h(best.place.name)}</b>, ${best.walk} min walk`}</span><button class="addbtn" data-add="${best.place.id}" data-slot="${it.slot.key}" data-day="${idx}">add</button></div>` : "";
      const inline = opts.showOptions ? open.filter((x) => x.meters != null && x.meters < 2500 && x !== best).slice(0, 3).map((x) => `<button class="opt-inline" data-add="${x.place.id}" data-slot="${it.slot.key}" data-day="${idx}"><span>${h(x.place.name)} · ${away(x.meters)}</span><span>+ add</span></button>`).join("") : "";
      return `<div class="tl slotrow"><span class="t">${fmt(it.t)}</span>
        <div class="slot-spot" data-slot="${it.slot.key}" data-day="${idx}"><div class="nm">${slotIcon(it.slot.key, 14)} place ${it.slot.label.toLowerCase()} here <span class="count">${open.length}</span><button class="skip" data-skip="${it.slot.key}" data-day="${idx}" title="skipping it, or eating in">skip</button></div>${nudge}${inline}</div></div>`;
    }
    return "";
  }).join("");
  return `<article class="pc ${s.closedCount ? "has-closed" : ""}" data-idx="${idx}">
    <div class="pc-top">
      <div>
        <span class="pc-small">Day ${idx + 1} of ${trip.days.length}</span>
        <span class="pc-title" contenteditable="true" spellcheck="false" data-city="${idx}" title="rename this postcard">${h(city.toUpperCase())}</span>
        <div class="pc-day">${WD_LONG[s.wd]}</div>
        <div class="pc-to">to: ${toLine || "<span style='opacity:.5'>drag a stamp here</span>"}</div>
      </div>
      <div class="stamp-spot">
        <span class="day-ticket"><img src="${tk("v-" + DAY_TICKETS[idx % DAY_TICKETS.length])}" alt="" /><span><small>day</small><b>${idx + 1}</b></span></span>
        ${postmark(WD[s.wd].toUpperCase() + " · " + d.toLocaleDateString("en-AU", { month: "short" }).toUpperCase(), String(d.getFullYear()), String(d.getDate()), { size: 70, waves: false })}
      </div>
    </div>
    ${banner}
    ${hasStops ? items : `<div class="empty">drag a ${trip.mode === "suburb" ? "suburb" : "place"} stamp onto this postcard</div>`}
    ${hasStops ? `<div class="wrap-up">home by ~${fmt(s.end)}</div>` : ""}
  </article>`;
}

function renderCalendar(sch) {
  $("#view").innerHTML = `<div class="cal ${compact ? "compact" : ""}" id="cal">${sch.map((s) => postcard(s)).join("")}</div>`;
  wirePostcards();
}

function renderDayView(sch) {
  dayIdx = Math.min(dayIdx, trip.days.length - 1);
  const s = sch[dayIdx];
  const links = mapsLinks(s);
  $("#view").innerHTML = `<div class="dayview">
    <div>
      <div class="daynav">
        <button id="prevDay" ${dayIdx === 0 ? "disabled" : ""}>&larr; prev</button>
        <select id="daySel">${trip.days.map((d, i) => `<option value="${i}" ${i === dayIdx ? "selected" : ""}>${dayLabel(d.date, i)}</option>`).join("")}</select>
        <button id="nextDay" ${dayIdx === trip.days.length - 1 ? "disabled" : ""}>next &rarr;</button>
      </div>
      ${postcard(s, { showOptions: true })}
      <div class="route-links">${links.map((l) => `<a class="typelink" target="_blank" rel="noopener" href="${l.url}">${icon.walk(14)} walk ${h(l.label)} in Google Maps &nearr;</a>`).join("")}</div>
    </div>
    <figure class="map-pola" id="mapPola">
      <span class="tape ta"></span><span class="tape tb sage"></span>
      <button class="map-big typelink" id="mapBig">enlarge map</button>
      <div class="map" id="map"><div class="map-fallback">loading map...</div></div>
      <figcaption class="hand">${dayLabel(s.day.date, dayIdx).toLowerCase()}</figcaption>
    </figure>
  </div>`;
  $("#prevDay").onclick = () => { dayIdx--; render(); };
  $("#nextDay").onclick = () => { dayIdx++; render(); };
  $("#daySel").onchange = (e) => { dayIdx = +e.target.value; render(); };
  wirePostcards();
  drawMap(s);
  $("#mapBig").onclick = () => {
    const f = $("#mapPola"); const big = f.classList.toggle("big");
    $("#mapBig").textContent = big ? "close map" : "enlarge map";
    $("#scrim").classList.toggle("show", big);
    setTimeout(() => map && map.invalidateSize(), 60);
  };
  // in day view, tapping a stop shows it on the map first
  $$(".dayview .pc [data-place]").forEach((el) => el.onclick = (e) => { e.stopPropagation(); focusOnMap(el.dataset.place); });
}
const mapMarkers = {};
function focusOnMap(id) {
  const m = mapMarkers[id];
  if (!m || !map) return openPlacePanel(id);
  map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 16), { duration: .6 });
  setTimeout(() => m.openPopup(), 650);
}

function decodePolyline(str) {
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

function drawMap(s) {
  const el = $("#map");
  if (!window.L) { el.innerHTML = `<div class="map-fallback">The map didn't load. Use the Google Maps links instead.</div>`; return; }
  if (map) { map.remove(); map = null; }
  el.innerHTML = "";
  map = L.map(el, { zoomControl: true, scrollWheelZoom: true });
  L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>', maxZoom: 19,
  }).addTo(map);
  const pts = []; let n = 0;
  for (const k in mapMarkers) delete mapMarkers[k];
  let tilesOk = false, tileErrs = 0;
  map.on("tileload", () => { tilesOk = true; });
  map.on("tileerror", () => { if (!tilesOk && ++tileErrs === 6) el.insertAdjacentHTML("beforeend", `<div class="map-note">The map background couldn't load (check your connection). Pins and routes still show, and the Google Maps links below have the full map.</div>`); });
  const popup = (p, it) => `<div class="pop"><b>${h(p.name)}</b><br><span>${it ? fmt(it.t) + " · " : ""}${h(hoursOn(p, s.wd) ? openLabel(hoursOn(p, s.wd)) : "hours not listed")}</span><br>${p.mapsUrl ? `<a href="${h(p.mapsUrl)}" target="_blank" rel="noopener">open in Google Maps</a> · ` : ""}<a href="#" data-pop="${p.id}">details</a></div>`;
  map.on("popupopen", (e) => { const a = e.popup.getElement().querySelector("[data-pop]"); if (a) a.onclick = (ev) => { ev.preventDefault(); openPlacePanel(a.dataset.pop); }; });
  const pin = (label, bg, square = false) => L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<div style="width:26px;height:26px;border-radius:${square ? "2px" : "50%"};background:${bg};border:1.5px solid #2b2622;display:grid;place-items:center;font:700 11px 'Courier Prime',monospace;color:#2b2622;box-shadow:0 1px 3px rgba(0,0,0,.3)">${label}</div>` });
  if (trip.hotel) L.marker([trip.hotel.lat, trip.hotel.lng], { icon: pin("H", "#fffdf7", true) }).addTo(map).bindTooltip(trip.hotel.name); // shown, but the view frames the walk
  s.items.forEach((it) => {
    if (it.kind === "station") { L.marker([it.station.lat, it.station.lng], { icon: pin(({ train: "R", ferry: "F", bus: "B" })[it.station.kind] || "T", "#fffdf7", true) }).addTo(map).bindTooltip(it.station.name); pts.push([it.station.lat, it.station.lng]); }
    if (it.kind === "stop" && !it.closed) { mapMarkers[it.place.id] = L.marker([it.place.lat, it.place.lng], { icon: pin(++n, HEX[col(suburbOf(trip, it.place.suburb))]) }).addTo(map).bindTooltip(`${fmt(it.t)} ${it.place.name}`).bindPopup(popup(it.place, it)); pts.push([it.place.lat, it.place.lng]); }
    if (it.kind === "extra") { mapMarkers[it.place.id] = L.marker([it.place.lat, it.place.lng], { icon: pin("+", "#c6d9ec") }).addTo(map).bindTooltip(`${fmt(it.t)} ${it.place.name}`).bindPopup(popup(it.place, it)); pts.push([it.place.lat, it.place.lng]); }
    if (it.kind === "food") { mapMarkers[it.place.id] = L.marker([it.place.lat, it.place.lng], { icon: pin(it.slot.label[0], "#f2e0a0") }).addTo(map).bindTooltip(`${fmt(it.t)} ${it.place.name}`).bindPopup(popup(it.place, it)); pts.push([it.place.lat, it.place.lng]); }
    if (it.kind === "slot") it.suggestions.filter((x) => x.open && x.meters != null && x.meters < 600).slice(0, 3).forEach((x) => {
      L.circleMarker([x.place.lat, x.place.lng], { radius: 5, color: "#b8442f", weight: 1.5, fillColor: "#fffdf7", fillOpacity: 1 }).addTo(map).bindTooltip(`${it.slot.label} option: ${x.place.name}`);
    });
    if (it.kind === "leg") {
      const line = it.polyline ? decodePolyline(it.polyline) : (it.from && it.to ? [[it.from.lat, it.from.lng], [it.to.lat, it.to.lng]] : null);
      if (line && it.mode === "WALK") L.polyline(line, { color: "#2b2622", weight: 2.5, dashArray: it.polyline ? null : "3 7", opacity: .8 }).addTo(map);
      else if (line && it.polyline) L.polyline(line, { color: "#2a4a9c", weight: 2.5, opacity: .6 }).addTo(map);
    }
  });
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 }); else map.setView([-28.0, 153.43], 12);
}

/* ----- drag & drop: stamps onto postcards ----- */
function wirePostcards() {
  $$(".pc [data-place]").forEach((c) => c.onclick = () => openPlacePanel(c.dataset.place));
  $$(".pc .slot-spot, .pc .slot-filled:not(.extra)").forEach((c) => c.onclick = (e) => { if (e.target.closest("[data-add]")) return; openSlotPanel(+c.dataset.day, c.dataset.slot); });
  $$(".pc [data-add]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); setFood(+b.dataset.day, b.dataset.slot, b.dataset.add); });
  $$(".pc [data-unassign]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const d = trip.days[+b.closest(".pc").dataset.idx]; d.suburbs = d.suburbs.filter((n) => n !== b.dataset.unassign); commit(); });
  $$(".pc [data-drag]").forEach(wireDraggable);
  $$(".pc [data-unstop]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const d = trip.days[+b.dataset.day], id = b.dataset.unstop, p = placeById(trip, id);
    const before = JSON.stringify({ places: d.places, hidden: d.hidden || [] });
    if (trip.mode === "place") d.places = d.places.filter((x) => x !== id);
    else d.hidden = [...new Set([...(d.hidden || []), id])];
    d.extras = (d.extras || []).filter((x) => x.after !== id);
    commit();
    toast(`Took ${p.name} off ${WD_LONG[parseDate(d.date).getDay()]}`, 5000, () => { const b4 = JSON.parse(before); d.places = b4.places; d.hidden = b4.hidden; commit(); });
  });
  $$(".pc [data-movefood]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const d = trip.days[+b.dataset.day]; d.food ||= {};
    d.food[b.dataset.to] = d.food[b.dataset.movefood]; d.food[b.dataset.movefood] = null;
    commit(); toast("Moved to dinner");
  });
  $$(".pc [data-clearslot]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); setFood(+b.dataset.day, b.dataset.clearslot, null); });
  $$(".pc [data-cafefirst]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const d = trip.days[+b.dataset.day]; d.food = { ...(d.food || {}), cafe: b.dataset.cafefirst }; d.cafeFirst = true; commit(); toast(`${placeById(trip, b.dataset.cafefirst).name} first, then on you go`); });
  $$(".pc [data-skip]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const d = trip.days[+b.dataset.day]; d.skip = { ...(d.skip || {}), [b.dataset.skip]: true }; commit(); });
  $$(".pc [data-unskip]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const d = trip.days[+b.dataset.day]; if (d.skip) delete d.skip[b.dataset.unskip]; commit(); });
  $$(".pc [data-addhere]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const d = trip.days[+b.dataset.day]; d.extras ||= [];
    d.extras.push({ id: b.dataset.addhere, after: b.dataset.after || null });
    commit(); toast(`Added ${placeById(trip, b.dataset.addhere).name} on the way`);
  });
  $$(".pc [data-unextra]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const d = trip.days[+b.dataset.day]; d.extras = (d.extras || []).filter((x) => x.id !== b.dataset.unextra); commit(); });
  $$(".pc [data-city]").forEach((el) => {
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); el.blur(); } });
    el.addEventListener("blur", () => { const d = trip.days[+el.dataset.city]; const v = el.textContent.trim(); d.title = v && v.toUpperCase() !== cityFor({ ...d, title: null }, dayStops(trip, d)).toUpperCase() ? v : null; store.local.save(trip); });
  });
  $$(".pc [data-replan]").forEach((b) => b.onclick = () => { b.classList.add("spin"); const d = trip.days[+b.dataset.replan]; d.custom = null; replanDay(trip, d); setTimeout(() => { commit(); toast("Day replanned as connected walks"); }, 450); });
  $$(".pc [data-unmerge]").forEach((b) => b.onclick = () => { trip.days[+b.dataset.unmerge].custom = null; commit(); });
  $$(".pc").forEach((pc) => {
    const i = +pc.dataset.idx;
    pc.addEventListener("dragover", (e) => {
      if (!dragging) return; e.preventDefault();
      const wd = parseDate(trip.days[i].date).getDay();
      const shut = draggedPlaces().some((p) => closedOn(p, wd));
      pc.classList.toggle("drop-closed", shut); pc.classList.toggle("drop-ok", !shut);
    });
    pc.addEventListener("dragleave", (e) => { if (!pc.contains(e.relatedTarget)) pc.classList.remove("drop-ok", "drop-closed"); });
    pc.addEventListener("drop", (e) => { e.preventDefault(); pc.classList.remove("drop-ok", "drop-closed"); if (dragging) assign(dragging, i); });
  });
}
function wireDraggable(el) {
  el.setAttribute("draggable", "true");
  el.addEventListener("dragstart", (e) => { dragging = { type: el.dataset.drag, id: el.dataset.id }; e.dataTransfer.setData("text/plain", el.dataset.id); e.dataTransfer.effectAllowed = "move"; });
  el.addEventListener("dragend", () => { dragging = null; $$(".pc").forEach((c) => c.classList.remove("drop-ok", "drop-closed")); });
}
function draggedPlaces() {
  if (!dragging) return [];
  if (dragging.type === "suburb") return (suburbOf(trip, dragging.id)?.order || []).map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
  return [placeById(trip, dragging.id)].filter(Boolean);
}
function assign(d, i) {
  const ps = (dragging = d, draggedPlaces());
  if (d.type === "suburb") {
    trip.days.forEach((day) => (day.suburbs = day.suburbs.filter((n) => n !== d.id)));
    if (i >= 0) trip.days[i].suburbs.push(d.id);
  } else {
    trip.days.forEach((day) => (day.places = day.places.filter((x) => x !== d.id)));
    if (i >= 0) trip.days[i].places.push(d.id);
  }
  if (i >= 0) {
    const wd = parseDate(trip.days[i].date).getDay();
    const shut = ps.filter((p) => closedOn(p, wd));
    if (shut.length) toast(`Heads up: ${shut.map((p) => p.name).join(", ")} ${shut.length > 1 ? "are" : "is"} closed ${WD_LONG[wd]}s`, 4000);
  }
  dragging = null;
  commit();
}
function setFood(di, slot, placeId) {
  const day = trip.days[di]; day.food ||= {};
  if (slot === "cafe" && !placeId) day.cafeFirst = false;
  day.food[slot] = placeId || null;
  closePanel(); commit();
  if (placeId) toast(`Added ${placeById(trip, placeId).name}`);
}

/* ----- the stamp tray: drag the bar to resize, or tap expand to see every stamp ----- */
let trayH = (() => { try { return Math.max(150, +localStorage.getItem("planurtrip.trayH") || 150); } catch { return 150; } })();
const TRAY_MIN = 150, trayMax = () => Math.round(window.innerHeight * 0.75);
function setTrayH(hgt, save = true) {
  trayH = Math.max(TRAY_MIN, Math.min(trayMax(), Math.round(hgt)));
  const tray = $("#tray");
  tray.style.height = trayH + "px";
  tray.classList.toggle("expanded", trayH > 170);
  const btn = tray.querySelector("[data-traytoggle]"); if (btn) btn.textContent = trayH > 170 ? "collapse" : "expand";
  if (save) try { localStorage.setItem("planurtrip.trayH", trayH); } catch { /* ignore */ }
  syncTraySpace();
}
function syncTraySpace() {
  const tray = $("#tray");
  document.documentElement.style.setProperty("--tray-space", tray.classList.contains("show") ? tray.offsetHeight + "px" : "0px");
}
window.addEventListener("resize", () => setTrayH(trayH, false));

function renderTray() {
  const tray = $("#tray");
  const subs = trip.suburbs.filter((s) => s.order.some((id) => !placeById(trip, id)?.removed));
  const stampHTML = (attrs, color, title, sub) => `<div class="drag-ticket tk-s${COLORS.indexOf(color) % 4}" ${attrs} style="background-image:url(${tk(color)})"><b>${h(title)}</b><small>${h(sub)}</small></div>`;
  let body = "", total = 0, placed = 0;
  if (trip.mode === "suburb") {
    body = `<div class="tray-group"><div class="tray-stamps">` + subs.map((s, k) => {
      const on = trip.days.findIndex((d) => d.suburbs.includes(s.name));
      const ps = s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
      const shutDays = [1, 2, 3, 4, 5, 6, 0].filter((d) => ps.some((p) => closedOn(p, d)));
      total++; if (on >= 0) { placed++; return ""; }
      return stampHTML(`data-drag="suburb" data-id="${h(s.name)}"`, col(s), s.name,
        `${ps.length} stops${on >= 0 ? ` · day ${on + 1}` : ""}${shutDays.length ? ` · shut ${shutDays.map((d) => WD[d]).join("/")}` : ""}`);
    }).join("") + `</div></div>`;
  } else {
    body = subs.map((s) => {
      const ps = s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
      const left = ps.filter((p) => !trip.days.some((d) => d.places.includes(p.id)));
      total += ps.length; placed += ps.length - left.length;
      if (!left.length) return "";
      return `<div class="tray-group"><span class="tray-group-label f-${col(s)}">${h(s.name)}</span><div class="tray-stamps">${left.map((p, k) => {
        const on = -1;
        return stampHTML(`data-drag="place" data-id="${p.id}"`, col(s), p.name, `${dur(p.visitMins)} · ${closedDaysTxt(p)}`);
      }).join("")}</div></div>`;
    }).join("");
  }
  tray.innerHTML = `<div class="tray-bar" title="drag to resize">
      <span class="grip"></span>
      <span class="tray-label">your stamps</span>
      <span class="tray-count">${total - placed ? `${total - placed} left to place` : "all placed"}</span>
      <button class="typelink" data-traytoggle>${trayH > 170 ? "collapse" : "expand"}</button>
    </div>
    <div class="tray-body">${placed === total ? `<p class="tray-empty">Everything's on a postcard. Drag a stop back down here, or tap its little x, to take it off a day.</p>` : body}</div>`;
  setTrayH(trayH, false);

  $$("[data-drag]", tray).forEach(wireDraggable);
  $$(".drag-ticket", tray).forEach((c) => c.addEventListener("click", () => {
    if (c.dataset.drag === "place") openPlacePanel(c.dataset.id); else openSuburbPanel(c.dataset.id);
  }));
  tray.querySelector("[data-traytoggle]").onclick = () => {
    if (trayH > 170) return setTrayH(150);
    tray.classList.add("expanded"); tray.style.height = trayMax() + "px";
    requestAnimationFrame(() => {
      const b = tray.querySelector(".tray-body"), last = b.lastElementChild;
      const need = last ? last.offsetTop + last.offsetHeight + 18 : 260; // offsetTop is measured from the tray
      setTrayH(Math.max(240, need));
    });
  };
  const bar = tray.querySelector(".tray-bar");
  bar.onpointerdown = (e) => {
    if (e.target.closest("button")) return;
    bar.setPointerCapture(e.pointerId); tray.classList.add("resizing");
    const move = (ev) => setTrayH(window.innerHeight - ev.clientY - 14, false);
    const up = () => { bar.removeEventListener("pointermove", move); tray.classList.remove("resizing"); setTrayH(trayH); };
    bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up, { once: true });
  };
  bar.ondblclick = () => tray.querySelector("[data-traytoggle]").click();
  tray.ondragover = (e) => { if (dragging) e.preventDefault(); };
  tray.ondrop = (e) => { e.preventDefault(); if (dragging) assign(dragging, -1); };
}

/* ================= PANELS (index cards) ================= */
function openPanel(html) {
  $("#panelBody").innerHTML = html;
  $("#panel").classList.add("open"); $("#panel").setAttribute("aria-hidden", "false"); $("#scrim").classList.add("show");
}
function closePanel() { $("#panel").classList.remove("open"); $("#panel").setAttribute("aria-hidden", "true"); $("#scrim").classList.remove("show"); }
$("#panelClose").onclick = closePanel;
$("#scrim").onclick = () => { const f = $("#mapPola"); if (f?.classList.contains("big")) { f.classList.remove("big"); $("#mapBig").textContent = "enlarge map"; setTimeout(() => map && map.invalidateSize(), 60); } closePanel(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePanel(); closeModal(); } });

function openPlacePanel(id) {
  const p = placeById(trip, id); if (!p) return;
  const sub = suburbOf(trip, p.suburb);
  const dayOpts = trip.days.map((d, i) => { const shut = closedOn(p, parseDate(d.date).getDay()); const on = trip.mode === "place" ? d.places.includes(id) : d.suburbs.includes(p.suburb); return `<option value="${i}" ${on ? "selected" : ""}>${dayLabel(d.date, i)}${shut ? " (closed)" : ""}</option>`; }).join("");
  openPanel(`
    <span class="sub-pill f-${col(sub)}">${h(p.suburb)}</span>
    <h3>${h(p.name)}</h3>
    <p class="addr">${h(p.address || "")}</p>
    ${p.inputName && p.inputName.toLowerCase() !== p.name.toLowerCase() ? `<p class="addr">You wrote "${h(p.inputName)}". Google matched it to this.</p>` : ""}
    ${p.booking ? `<p><span class="book">needs booking</span></p>` : ""}
    ${p.hoursText ? `<div class="field"><span>Hours you wrote</span><p class="notes-txt">${h(p.hoursText)}</p></div>` : ""}
    ${p.notes ? `<div class="field"><span>Notes</span><p class="notes-txt">${h(p.notes)}</p></div>` : ""}
    <div class="field"><span>Open</span>${weekDots(p)}${p.weekdayText ? `<ul class="hours">${p.weekdayText.map((l) => `<li>${h(l)}</li>`).join("")}</ul>` : `<span class="addr">${p.periods ? "open 24 hours" : "not listed on Google, assumed open"}</span>`}</div>
    <label class="field"><span>What is it?</span>
      <select id="pCat">${Object.entries(CAT_LABEL).map(([k, v]) => `<option value="${k}" ${p.category === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    ${!isFood(p) ? `<label class="field"><span>Minutes to spend here</span><input type="number" id="pMins" min="5" step="5" value="${p.visitMins}"></label>
    ${trip.organised ? `<label class="field"><span>${trip.mode === "place" ? "Day" : "Day (moves the whole suburb)"}</span><select id="pDay"><option value="-1">not scheduled</option>${dayOpts}</select></label>` : ""}` : ""}
    <div class="row">
      ${p.mapsUrl ? `<a class="navlink" href="${h(p.mapsUrl)}" target="_blank" rel="noopener">Open in Google Maps &nearr;</a>` : ""}
      <button class="navlink" id="pRemove">Remove from trip</button>
    </div>`);
  $("#pCat").onchange = (e) => { p.category = e.target.value; rebuildSuburbs(trip); commit(); openPlacePanel(id); };
  const mins = $("#pMins"); if (mins) mins.onchange = (e) => { p.visitMins = Math.max(5, +e.target.value || 45); commit(); };
  const ds = $("#pDay"); if (ds) ds.onchange = (e) => { assign(trip.mode === "place" ? { type: "place", id } : { type: "suburb", id: p.suburb }, +e.target.value); openPlacePanel(id); };
  $("#pRemove").onclick = () => removePlace(id);
}

function removePlace(id) {
  const p = placeById(trip, id); if (!p) return;
  const snap = JSON.stringify({ days: trip.days, suburbs: trip.suburbs });
  p.removed = true;
  trip.days.forEach((d) => { d.places = d.places.filter((x) => x !== id); d.extras = (d.extras || []).filter((x) => x.id !== id && x.after !== id); for (const k in d.food) if (d.food[k] === id) d.food[k] = null; });
  rebuildSuburbs(trip); closePanel(); commit();
  toast(`Removed ${p.name}`, 5000, () => { p.removed = false; const s0 = JSON.parse(snap); trip.days = s0.days; trip.suburbs = s0.suburbs; commit(); });
}

function openSuburbPanel(name) {
  const s = suburbOf(trip, name);
  const ps = s.order.map((id) => placeById(trip, id)).filter((p) => p && !p.removed);
  openPanel(`<span class="sub-pill f-${col(s)}">suburb</span><h3>${h(name)}</h3>
    <p class="addr">${s.station ? `starts at ${h(s.station.name)}` : "no stop found nearby"}</p>
    <ol>${ps.map((p) => `<li>${h(p.name)}<br>${weekDots(p)}</li>`).join("")}</ol>
    <label class="field"><span>Put on day</span><select id="sDay"><option value="-1">not scheduled</option>${trip.days.map((d, i) => { const shut = ps.some((p) => closedOn(p, parseDate(d.date).getDay())); return `<option value="${i}" ${d.suburbs.includes(name) ? "selected" : ""}>${dayLabel(d.date, i)}${shut ? " (something shut)" : ""}</option>`; }).join("")}</select></label>`);
  $("#sDay").onchange = (e) => { assign({ type: "suburb", id: name }, +e.target.value); closePanel(); };
}

function openSlotPanel(di, key) {
  const s = scheduleDay(trip, di);
  const it = s.items.find((x) => (x.kind === "slot" || x.kind === "food") && x.slot.key === key);
  const slot = SLOTS.find((x) => x.key === key);
  const at = it.kind === "slot" ? it.at : null, next = it.kind === "slot" ? it.nextAt : null;
  const used = new Set(Object.values(trip.days[di].food || {}).filter(Boolean));
  const onWay = new Set((trip.days[di].extras || []).map((x) => x.id));
  const opts = trip.places.filter((p) => !p.removed && slot.accepts.includes(p.category) && !onWay.has(p.id)).map((p) => {
    const d = Math.min(at ? hav(at, p) : Infinity, next ? hav(next, p) : Infinity);
    const open = mealOk(p, s.wd, it.t, 20);
    const later = !open && key !== "dinner" ? nextMealTime(p, s.wd, it.t, 30) : null;
    return { p, d: isFinite(d) ? d : null, open, why: closedOn(p, s.wd) ? "closed today" : later != null && later >= 17 * 60 ? `dinner only today, opens ${fmt(later)}` : later != null ? `not till ${fmt(later)}` : "closed then" };
  }).sort((a, b) => (b.open - a.open) || ((a.d ?? 1e9) - (b.d ?? 1e9)));
  openPanel(`<span class="sub-pill f-butter">${slot.label} · ${WD_LONG[s.wd]} ~${fmt(it.t)}</span>
    <h3>Pick a ${slot.label.toLowerCase()} spot</h3>
    <p class="addr">Closest to where you'll be first. Crossed out = shut at that time.</p>
    ${it.kind === "food" ? `<button class="navlink" id="clearSlot">Clear this slot</button>` : ""}
    ${opts.map(({ p, d, open, why }) => `<button class="opt" data-pick="${p.id}" ${open ? "" : "disabled"}>
      <span><span class="nm">${h(p.name)}${used.has(p.id) ? " (picked)" : ""}</span><br><span class="mt">${h(p.suburb)} · ${CAT_LABEL[p.category]}${d != null ? ` · ${away(d)}` : ""}${!open ? ` · ${why}` : ""}<br>${WD[s.wd]}: ${h(hoursOn(p, s.wd) || "hours not listed")}</span></span><span class="plus">${open ? "add" : ""}</span></button>`).join("") || `<p class="addr">No ${slot.accepts.join(" / ")} places in your list yet. Add some on the setup page, or change a place's type.</p>`}`);
  $$("[data-pick]").forEach((b) => b.onclick = () => setFood(di, key, b.dataset.pick));
  const c = $("#clearSlot"); if (c) c.onclick = () => setFood(di, key, null);
}

function openFoodPanel() {
  const foods = trip.places.filter((p) => !p.removed && isFood(p));
  openPanel(`<h3>The food pile</h3><p class="addr">Everything you listed to eat or drink. In the itinerary, tap a "place ... here" box on a day to slot one in.</p>
    ${["cafe", "lunch", "dinner"].map((c) => `<div class="field"><span>${slotIcon(c, 13)} ${c}</span>${foods.filter((p) => p.category === c).map((p) => {
      const on = trip.days.map((d, i) => Object.values(d.food || {}).includes(p.id) ? `day ${i + 1}` : null).filter(Boolean);
      return `<button class="opt" data-place="${p.id}"><span><span class="nm">${h(p.name)}</span><br><span class="mt">${h(p.suburb)}${on.length ? " · on " + on.join(", ") : ""}<br>${h(hoursSummary(p))}</span><br>${weekDots(p)}</span></button>`;
    }).join("") || `<span class="addr">none yet</span>`}</div>`).join("")}`);
  $$("#panelBody [data-place]").forEach((b) => b.onclick = () => openPlacePanel(b.dataset.place));
}

/* ================= MODALS ================= */
function openModal(html) { $("#modalBody").innerHTML = html; $("#modal").hidden = false; }
function closeModal() { $("#modal").hidden = true; }
$("#modalClose").onclick = closeModal;
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });

const noBackend = () => openModal(`<h3>accounts</h3><p>Sign-up switches on once the Supabase connection is added (see README). You can still plan and export everything without an account, and your trip auto-saves in this browser.</p>`);
$("#profileBtn").onclick = () => { if (!backendConfigured()) return noBackend(); if (user) return showMyTrips(); showAuth(); };
$("#tripsBtn").onclick = () => {
  if (user) return showMyTrips();
  const t = store.local.load();
  openModal(`<h3>my trips</h3>${t ? `<ul class="trip-list"><li><span><b>${h(t.title)}</b><br><small>saved in this browser</small></span><button class="navlink" id="openLocal">Open</button></li></ul>` : "<p>Nothing saved yet.</p>"}
    <p>${backendConfigured() ? `<button class="typelink" id="goSignIn">Sign in</button> to keep trips across devices.` : "Accounts switch on once Supabase is connected."}</p>`);
  const o = $("#openLocal"); if (o) o.onclick = () => { closeModal(); openTrip(t); };
  const g = $("#goSignIn"); if (g) g.onclick = showAuth;
};
/* ===== account forms: standard field-by-field validation and messages ===== */
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const cleanEmail = (v) => String(v || "").trim().toLowerCase();
const COMMON_PW = ["password", "password1", "password123", "passw0rd", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop", "iloveyou", "11111111", "abc12345", "letmein1", "welcome1", "admin123", "sunshine1", "football1", "baseball1", "trustno1", "Password1!", "Qwerty123!"];
const PW_RULES = [
  { id: "len", text: "At least 8 characters", ok: (p) => p.length >= 8 },
  { id: "upper", text: "An uppercase letter (A–Z)", ok: (p) => /[A-Z]/.test(p) },
  { id: "lower", text: "A lowercase letter (a–z)", ok: (p) => /[a-z]/.test(p) },
  { id: "num", text: "A number (0–9)", ok: (p) => /\d/.test(p) },
  { id: "sym", text: "A symbol, like ! ? # or %", ok: (p) => /[^A-Za-z0-9\s]/.test(p) },
];
const MSG = {
  emailEmpty: "Enter your email address",
  emailFormat: "Enter an email address in the correct format, like name@example.com",
  emailLong: "Email address must be 254 characters or fewer",
  pwEmpty: "Enter your password",
  pwShort: "Password must be at least 8 characters",
  pwLong: "Password must be 72 characters or fewer",
  pwRules: "Password must include an uppercase letter, a lowercase letter, a number and a symbol",
  pwCommon: "This password is too common. Choose one that's harder to guess",
  pwHasEmail: "Password must not contain your email address",
  pwSpaces: "Password must not start or end with a space",
  confirmEmpty: "Confirm your password",
  confirmMismatch: "Passwords do not match",
};
function checkEmail(v) {
  const e = cleanEmail(v);
  if (!e) return MSG.emailEmpty;
  if (e.length > 254) return MSG.emailLong;
  if (!EMAIL_RE.test(e)) return MSG.emailFormat;
  return null;
}
function checkNewPassword(pw, email) {
  if (!pw) return MSG.pwEmpty;
  if (pw.length < 8) return MSG.pwShort;
  if (pw.length > 72) return MSG.pwLong; // bcrypt only uses the first 72 bytes
  if (pw !== pw.trim()) return MSG.pwSpaces;
  if (!PW_RULES.every((r) => r.ok(pw))) return MSG.pwRules;
  if (COMMON_PW.some((c) => c.toLowerCase() === pw.toLowerCase())) return MSG.pwCommon;
  const local = cleanEmail(email).split("@")[0];
  if (local.length >= 4 && pw.toLowerCase().includes(local)) return MSG.pwHasEmail;
  return null;
}
/** Turn server / network errors into plain, standard messages (never reveals whether an account exists). */
function authError(e) {
  const m = String(e?.message || e || "");
  if (/invalid login|invalid credentials|invalid grant/i.test(m)) return "Incorrect email or password";
  if (/not confirmed/i.test(m)) return "Confirm your email address before signing in. Check your inbox for the link we sent";
  if (/rate limit|too many|429/i.test(m)) return "Too many attempts. Wait a few minutes, then try again";
  if (/weak|pwned|leaked|compromised/i.test(m)) return "This password has appeared in a data breach. Choose a different one";
  if (/fetch|network|connect/i.test(m)) return "We couldn't connect. Check your internet connection and try again";
  if (/signups? not allowed|disabled/i.test(m)) return "New accounts can't be created right now. Try again later";
  return "Something went wrong. Try again";
}

/** One field's error under it, linked for screen readers. */
function setFieldError(input, msg) {
  const box = input.closest("label") || input.parentElement;
  let p = box.querySelector(".field-err");
  if (!p) { p = document.createElement("span"); p.className = "field-err"; p.id = input.id + "-err"; box.querySelector(".lbl-row, span")?.after(p); }
  p.textContent = msg || "";
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (msg) input.setAttribute("aria-describedby", p.id); else input.removeAttribute("aria-describedby");
  box.classList.toggle("has-err", !!msg);
}
function showSummary(form, errors) {
  const sum = form.querySelector(".err-summary");
  if (!errors.length) { sum.hidden = true; sum.innerHTML = ""; return; }
  sum.innerHTML = `<b>There's a problem</b><ul>${errors.map(([inp, m]) => `<li><a href="#${inp.id}">${h(m)}</a></li>`).join("")}</ul>`;
  sum.hidden = false; sum.focus();
  $$("a", sum).forEach((a) => a.onclick = (e) => { e.preventDefault(); $(a.getAttribute("href")).focus(); });
}
function formStatus(form, msg, ok = false) { const p = form.querySelector(".auth-status"); p.textContent = msg || ""; p.classList.toggle("ok", ok); }
function pwToggle(input) {
  const b = document.createElement("button"); b.type = "button"; b.className = "pw-toggle"; b.textContent = "show";
  b.setAttribute("aria-label", "Show password"); b.setAttribute("aria-pressed", "false");
  b.onclick = () => { const show = input.type === "password"; input.type = show ? "text" : "password"; b.textContent = show ? "hide" : "show"; b.setAttribute("aria-pressed", String(show)); b.setAttribute("aria-label", show ? "Hide password" : "Show password"); };
  input.after(b);
}
/** fields: [input, checkFn]. Errors appear when you leave a field or press the button; the button never submits a bad form. */
function wireForm(form, fields, submit) {
  const btn = form.querySelector('[type="submit"]');
  const touched = new Set();
  fields.forEach(([inp, check]) => {
    inp.addEventListener("blur", () => { if (inp.value) touched.add(inp); if (touched.has(inp)) setFieldError(inp, check()); });
    inp.addEventListener("input", () => { formStatus(form, ""); if (touched.has(inp)) setFieldError(inp, check()); });
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errors = [];
    fields.forEach(([inp, check]) => { touched.add(inp); const m = check(); setFieldError(inp, m); if (m) errors.push([inp, m]); });
    showSummary(form, errors);
    if (errors.length) return;
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); formStatus(form, "");
    try { const ok = await submit(); if (ok) formStatus(form, ok, true); }
    catch (ex) { formStatus(form, authError(ex)); }
    finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
  });
}
const formShell = (id, inner, button) => `<form id="${id}" novalidate>
  <div class="err-summary" role="alert" tabindex="-1" hidden></div>
  ${inner}
  <div class="row"><button class="rubber small" type="submit">${button}</button></div>
  <p class="note auth-status" role="status" aria-live="polite"></p>
</form>`;

function showAuth() { showSignIn(); }
function showSignIn() {
  openModal(`<h3>sign in</h3>
    <p>Save your trips and pick them up on any device. Optional: without an account your trip stays in this browser.</p>
    ${formShell("signInForm", `
      <label><span>Email address</span><input id="siEmail" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="254"></label>
      <label class="pw-field"><span>Password</span><input id="siPass" type="password" autocomplete="current-password" maxlength="72"></label>
      <p class="forgot"><button type="button" class="typelink" id="siMagic">Forgotten your password? Email me a sign-in link</button></p>`, "sign in")}
    <p class="switch">New here? <button type="button" class="typelink" id="toSignUp">Create an account</button></p>`);
  const f = $("#signInForm"), em = $("#siEmail"), pw = $("#siPass");
  pwToggle(pw);
  wireForm(f, [[em, () => checkEmail(em.value)], [pw, () => (pw.value ? null : MSG.pwEmpty)]],
    async () => { await store.signIn(cleanEmail(em.value), pw.value); closeModal(); toast("Signed in"); return null; });
  $("#siMagic").onclick = async () => {
    const m = checkEmail(em.value); setFieldError(em, m); if (m) { em.focus(); return; }
    try { await store.magicLink(cleanEmail(em.value)); formStatus(f, "If there's an account for that email, we've sent a sign-in link. Check your inbox.", true); }
    catch (ex) { formStatus(f, authError(ex)); }
  };
  $("#toSignUp").onclick = showSignUp;
  em.focus();
}
function showSignUp() {
  openModal(`<h3>create an account</h3>
    <p>So your trips are saved and you can keep adding to them from anywhere.</p>
    ${formShell("signUpForm", `
      <label><span>Email address</span><input id="suEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254"></label>
      <label class="pw-field"><span>Create a password</span><input id="suPass" type="password" autocomplete="new-password" maxlength="72" aria-describedby="pwRules"></label>
      <ul class="pw-rules" id="pwRules" aria-live="polite">${PW_RULES.map((r) => `<li data-rule="${r.id}"><span class="tick" aria-hidden="true"></span>${r.text}</li>`).join("")}</ul>
      <label class="pw-field"><span>Confirm password</span><input id="suPass2" type="password" autocomplete="new-password" maxlength="72"></label>`, "create account")}
    <p class="switch">Already have an account? <button type="button" class="typelink" id="toSignIn">Sign in</button></p>`);
  const f = $("#signUpForm"), em = $("#suEmail"), pw = $("#suPass"), pw2 = $("#suPass2");
  pwToggle(pw); pwToggle(pw2);
  pw.addEventListener("input", () => PW_RULES.forEach((r) => $(`[data-rule="${r.id}"]`, f).classList.toggle("met", r.ok(pw.value))));
  wireForm(f, [
    [em, () => checkEmail(em.value)],
    [pw, () => checkNewPassword(pw.value, em.value)],
    [pw2, () => (!pw2.value ? MSG.confirmEmpty : pw2.value !== pw.value ? MSG.confirmMismatch : null)],
  ], async () => {
    const r = await store.signUp(cleanEmail(em.value), pw.value);
    if (r?.session) { closeModal(); toast("Account created. You're signed in"); return null; }
    return "Check your inbox: we've sent a link to confirm your email address. Click it, then sign in.";
  });
  $("#toSignIn").onclick = showSignIn;
  em.focus();
}
async function showMyTrips() {
  openModal(`<h3>my trips</h3><p>${h(user.email)}</p><ul class="trip-list" id="tList"><li>loading...</li></ul>
    <div class="row"><button class="navlink" id="tNew">New trip</button><button class="navlink" id="tOut">Sign out</button></div>`);
  $("#tOut").onclick = async () => { await store.signOut(); closeModal(); toast("Signed out"); };
  $("#tNew").onclick = () => { closeModal(); show("setup"); setPostmark(); };
  try {
    const rows = await store.listRemote();
    $("#tList").innerHTML = rows.length ? rows.map((r) => `<li><span><b>${h(r.title)}</b><br><small>${new Date(r.updated_at).toLocaleDateString("en-AU")}</small></span><span class="row" style="margin:0"><button class="navlink" data-open="${r.id}">Open</button><button class="navlink" data-del="${r.id}">Delete</button></span></li>`).join("") : "<li>No saved trips yet.</li>";
    $$("[data-open]").forEach((b) => b.onclick = async () => { openTrip(await store.loadRemote(b.dataset.open)); closeModal(); });
    $$("[data-del]").forEach((b) => b.onclick = async () => { if (!confirm("Delete this trip?")) return; await store.deleteRemote(b.dataset.del); showMyTrips(); });
  } catch (e) { $("#tList").innerHTML = `<li>${h(e.message)}</li>`; }
}

async function saveTrip() {
  store.local.save(trip);
  if (!user) { toast(backendConfigured() ? "Saved in this browser. Sign in to keep it across devices." : "Saved in this browser."); return; }
  try { trip.remoteId = await store.saveRemote(sanitizeTrip(trip)); store.local.save(trip); toast("Saved to your account"); }
  catch (e) { toast("Couldn't save: " + e.message, 4000); }
}

$("#exportBtn").onclick = () => {
  openModal(`<h3>send it home</h3>
    <div class="export-list">
      <h4>Whole trip</h4>
      <button class="navlink" data-x="ics-all">Calendar file (.ics)</button>
      <button class="navlink" data-x="img-all">Image (.png)</button>
      <button class="navlink" data-x="json">Trip file (.json)</button>
      <h4>One day</h4>
      <select id="xDay">${trip.days.map((d, i) => `<option value="${i}">${dayLabel(d.date, i)}</option>`).join("")}</select>
      <button class="navlink" data-x="ics-day">Calendar file (.ics)</button>
      <button class="navlink" data-x="img-day">Image (.png)</button>
      <div class="export-links" id="xLinks"></div>
    </div>
    <p>Empty food spots are left out of everything you export.</p>
    <p>Google Calendar: calendar.google.com, then Settings, then Import &amp; export, and pick the .ics file. Apple Calendar and Outlook open it directly. Re-upload the .json on the setup page to keep editing.</p>`);
  const showLinks = () => {
    const links = mapsLinks(scheduleDay(trip, +$("#xDay").value));
    $("#xLinks").innerHTML = links.map((l) => `<a class="typelink" target="_blank" rel="noopener" href="${l.url}">${icon.walk(14)} ${h(l.label)} walking route in Google Maps &nearr;</a>`).join("");
  };
  $("#xDay").onchange = showLinks; showLinks();
  $$("[data-x]").forEach((b) => b.onclick = async () => {
    const kind = b.dataset.x, di = +$("#xDay").value, name = safeName(trip.title);
    try {
      if (kind === "ics-all") download(`${name}.ics`, toICS(trip, schedules()), "text/calendar");
      if (kind === "ics-day") download(`${name} day ${di + 1}.ics`, toICS(trip, [scheduleDay(trip, di)]), "text/calendar");
      if (kind === "json") { const { remoteId, ...data } = trip; download(`${name}.json`, JSON.stringify(data, null, 2), "application/json"); }
      if (kind === "img-all" || kind === "img-day") {
        closeModal();
        const back = view; view = "calendar"; render();
        await sleep(150);
        const el = kind === "img-all" ? $("#cal") : $(`#cal .pc[data-idx="${di}"]`);
        await toImage(el, kind === "img-all" ? `${name}.png` : `${name} day ${di + 1}.png`);
        view = back; render();
      }
    } catch (e) { toast(e.message, 4000); }
  });
};

/* ================= real walking/transit times (via Supabase) ================= */
/* trips made before the better tram-stop finder get their stops looked up again, once */
let stationsBusy = false;
async function refreshStations() {
  if (!trip || trip.demo || stationsBusy || (trip.stationVersion || 0) >= 3 || !backendConfigured()) return;
  stationsBusy = true;
  try {
    const subs = trip.suburbs.filter((x) => x.order.length && x.center);
    const st = await makeApi(false).findStations(subs.map((x) => x.center), subs.map((x) => x.name));
    subs.forEach((x, i) => { if (st[i]) { x.station = st[i]; if (!x.start) x.order = orderFromStation(x.station, x.order.map((id) => placeById(trip, id)).filter(Boolean)); } });
    trip.stationVersion = 3; store.local.save(trip); render();
  } catch (e) { console.warn("station refresh failed", e); }
  finally { stationsBusy = false; }
}

let legsBusy = false;
async function ensureLegs() {
  refreshStations();
  if (!trip || trip.demo || legsBusy || !backendConfigured()) return;
  const want = new Map();
  const add = (l, departAt) => { if (l && l.est && l.key && !trip.legs[l.key] && !want.has(l.key)) want.set(l.key, { from: l.from, to: l.to, mode: l.mode, departAt }); };
  if (trip.organised) schedules().forEach((s) => s.items.forEach((it) => {
    if (it.kind !== "leg") return;
    const d = parseDate(s.day.date); d.setHours(0, it.t, 0, 0);
    add(it, d.toISOString());
  }));
  trip.suburbs.forEach((s) => { let prev = startOf(s); s.order.forEach((id) => { const p = placeById(trip, id); if (!p || p.removed) return; if (prev) add(travel(trip, prev, p)); prev = p; }); });
  if (!want.size) return;
  legsBusy = true;
  try {
    const entries = [...want.entries()].slice(0, 75);
    const res = await makeApi(false).routes(entries.map(([, v]) => v));
    entries.forEach(([k], i) => { trip.legs[k] = res[i] ? { mins: res[i].mins, meters: res[i].meters, polyline: res[i].polyline } : { mins: null, failed: true }; });
    store.local.save(trip);
    render();
  } catch (e) { console.warn("route lookup failed", e); toast("Using estimated travel times (" + e.message + ")", 3500); }
  finally { legsBusy = false; }
  if (want.size > 75) setTimeout(ensureLegs, 500);
}

/* ================= boot ================= */
refreshResume();
(() => { // after a refresh, put them back where they were
  let last = null; try { last = localStorage.getItem("planurtrip.screen"); } catch { /* ignore */ }
  let d = null; try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { /* ignore */ }
  if (d) fillDraft(d);
  const t = store.local.load();
  if ((last === "suburbs" || last === "itinerary") && t) openTrip(t);
  else if (last === "setup" || last === "loading") show("setup");
})();
const setUser = (u) => { user = u; $("#profileBtn").textContent = u ? "Account" : "Sign in"; refreshSaveNote(); };
store.currentUser().then(setUser);
store.onAuth(setUser);
