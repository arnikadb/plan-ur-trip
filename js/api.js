// All Google lookups go through the Supabase Edge Function "places-proxy".
// The browser never holds a Google key.
import { DEMO_PLACES, DEMO_STATIONS } from "./demo.js";

const cfg = window.TRIP_CONFIG || {};
let supaPromise = null;

export const backendConfigured = () => !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

export function getSupabase() {
  if (!backendConfigured()) return Promise.resolve(null);
  if (!supaPromise) {
    // bundled copy first (js/vendor/supabase.js); CDN only as a fallback
    supaPromise = (window.supabase?.createClient ? Promise.resolve(window.supabase) : Promise.reject(new Error("bundled supabase.js missing")))
      .then(({ createClient }) => createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY))
      .catch((e) => { console.error("Supabase failed to load", e); supaPromise = null; return null; });
  }
  return supaPromise;
}
export async function requireSupabase() {
  const s = await getSupabase();
  if (!s) throw new Error("Couldn't connect to the account service. Check your connection (or an ad blocker) and refresh.");
  return s;
}

async function call(body) {
  const supa = await getSupabase();
  if (!supa) throw new Error("Backend not connected — add your Supabase details (see README), or try the demo.");
  const { data, error } = await supa.functions.invoke("places-proxy", { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  return data;
}

async function batch(actions) {
  const out = [];
  for (let i = 0; i < actions.length; i += 25) {
    const { results } = await call({ batch: actions.slice(i, i + 25) });
    out.push(...results);
  }
  return out;
}

/* ---------- public API (real or demo) ---------- */
export function makeApi(demo) {
  if (demo) return demoApi;
  return {
    async findPlaces(queries, bias) {
      const res = await batch(queries.map((query) => ({ action: "searchText", query, bias })));
      return res.map((r) => r?.place || null);
    },
    async findStations(points) {
      const res = await batch(points.map((at) => ({ action: "nearbyStation", at: { lat: at.lat, lng: at.lng }, radius: 2500 })));
      return res.map((r) => r?.station || null);
    },
    async autocomplete(input, kind, bias, session) {
      const r = await call({ action: "autocomplete", input, kind, bias, session });
      return r?.suggestions || [];
    },
    async routes(reqs) {
      const pt = (p) => ({ lat: p.lat, lng: p.lng }); // just coordinates, not the whole place
      const res = await batch(reqs.map((r) => ({ action: "route", from: pt(r.from), to: pt(r.to), mode: r.mode, departAt: r.departAt })));
      return res.map((r) => (r && r.mins != null ? r : null));
    },
  };
}

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const demoApi = {
  async findPlaces(queries) {
    await new Promise((r) => setTimeout(r, 500));
    return queries.map((q) => {
      const n = norm(q.split(",")[0]);
      const p = DEMO_PLACES.find((x) => norm(x.name) === n) || DEMO_PLACES.find((x) => norm(x.name).includes(n) || n.includes(norm(x.name)));
      return p ? { ...p, placeId: "demo-" + norm(p.name), mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + " " + p.suburb)}` } : null;
    });
  },
  async findStations(points, names) {
    return points.map((_, i) => DEMO_STATIONS[names?.[i]] || null);
  },
  async routes() { return []; }, // demo uses estimates
  async autocomplete(input) {
    const n = norm(input);
    return DEMO_PLACES.filter((p) => norm(p.name).includes(n)).slice(0, 5).map((p) => ({ placeId: "demo", text: p.address, main: p.name, secondary: p.address }));
  },
};
