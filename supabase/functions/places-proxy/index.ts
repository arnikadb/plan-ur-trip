// Supabase Edge Function: places-proxy
// The ONLY place the Google Maps key exists. The browser never sees it.
//
// Secrets (Edge Functions -> Secrets in the dashboard):
//   GOOGLE_MAPS_API_KEY   – server key with Places API (New) + Routes API enabled
//   ALLOWED_ORIGINS       – comma list, e.g. https://you.github.io,http://localhost:8080
//   RATE_LIMIT_PER_HOUR   – optional, default 800 Google calls per visitor IP per hour
//
// It only does four narrow jobs, with fixed field masks, so it can't be
// used as a general-purpose Google proxy.

import { createClient } from "jsr:@supabase/supabase-js@2";

const KEY = Deno.env.get("GOOGLE_MAPS_API_KEY") ?? "";
const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const LIMIT = Number(Deno.env.get("RATE_LIMIT_PER_HOUR") ?? 800);

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const PLACE_MASK = [
  "places.id", "places.displayName", "places.formattedAddress", "places.location",
  "places.addressComponents", "places.types", "places.primaryType",
  "places.regularOpeningHours", "places.googleMapsUri",
].join(",");
const NEARBY_MASK = "places.id,places.displayName,places.location,places.primaryType,places.types";
const ROUTE_MASK = "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline";
const AUTO_MASK = "suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat";
const REGION_TYPES = ["locality", "sublocality", "administrative_area_level_2", "administrative_area_level_1", "country"];

const STOP_TYPES = ["light_rail_station", "train_station", "subway_station", "transit_station", "bus_station", "ferry_terminal"];
// Every city's "normal" way around is different (Melbourne trams, Brisbane trains + CityCat + buses...),
// so classify each stop and let distance decide, with a small nudge towards rail and ferries.
function modeOf(p: any): "tram" | "train" | "ferry" | "bus" {
  const t = [p.primaryType, ...(p.types ?? [])];
  const n = p.displayName?.text ?? "";
  if (t.includes("light_rail_station") || /\btram\b|light rail|#\d+\b/i.test(n)) return "tram";
  if (t.includes("train_station") || t.includes("subway_station") || /\b(station|railway)\b/i.test(n) && !/bus|ferry/i.test(n)) return "train";
  if (t.includes("ferry_terminal") || /ferry|citycat|wharf|jetty|pier/i.test(n)) return "ferry";
  return "bus";
}
const NUDGE_M: Record<string, number> = { tram: 0, train: 0, ferry: 150, bus: 350 };
const toRad = (d: number) => (d * Math.PI) / 180;
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const x = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(x));
}

function cors(origin: string | null) {
  const allow = origin && (ALLOWED.length === 0 || ALLOWED.includes(origin)) ? origin : "null";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

const isNum = (n: unknown) => typeof n === "number" && Number.isFinite(n);
const validLL = (p: any) => p && isNum(p.lat) && isNum(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const ll = (p: { lat: number; lng: number }) => ({ latitude: p.lat, longitude: p.lng });

async function google(url: string, mask: string, body: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": mask },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message ?? `Google error ${r.status}`);
  return data;
}

function slimPlace(p: any) {
  if (!p) return null;
  const comp = (t: string) => p.addressComponents?.find((c: any) => c.types?.includes(t))?.longText;
  return {
    placeId: p.id,
    name: p.displayName?.text,
    address: p.formattedAddress,
    lat: p.location?.latitude,
    lng: p.location?.longitude,
    suburb: comp("locality") ?? comp("sublocality") ?? comp("postal_town") ?? comp("administrative_area_level_2") ?? null,
    region: comp("administrative_area_level_2") ?? null,
    state: comp("administrative_area_level_1") ?? null,
    country: comp("country") ?? null,
    types: p.types ?? [],
    primaryType: p.primaryType ?? null,
    periods: p.regularOpeningHours?.periods ?? null,
    weekdayText: p.regularOpeningHours?.weekdayDescriptions ?? null,
    mapsUrl: p.googleMapsUri ?? null,
  };
}

async function searchText(q: any) {
  const query = String(q.query ?? "").slice(0, 200).trim();
  if (!query) return { place: null };
  const body: any = { textQuery: query, pageSize: 1 };
  if (validLL(q.bias)) body.locationBias = { circle: { center: ll(q.bias), radius: 40000 } };
  const d = await google("https://places.googleapis.com/v1/places:searchText", PLACE_MASK, body);
  return { place: slimPlace(d.places?.[0]) };
}

async function nearbyStation(q: any) {
  if (!validLL(q.at)) throw new Error("bad location");
  const radius = Math.min(Math.max(Number(q.radius) || 2000, 200), 5000);
  const d = await google("https://places.googleapis.com/v1/places:searchNearby", NEARBY_MASK, {
    includedTypes: STOP_TYPES,
    maxResultCount: 20,
    rankPreference: "DISTANCE",
    locationRestriction: { circle: { center: ll(q.at), radius } },
  });
  const all = (d.places ?? []).filter((p: any) => p.location).map((p: any) => {
    const mode = modeOf(p);
    const m = metres(q.at, { lat: p.location.latitude, lng: p.location.longitude });
    return { p, mode, m, score: m + NUDGE_M[mode] };
  });
  if (!all.length) return { station: null };
  all.sort((a: any, b: any) => a.score - b.score);
  const best = all[0];
  return { station: { name: best.p.displayName?.text, lat: best.p.location.latitude, lng: best.p.location.longitude, kind: best.mode } };
}

// address / place suggestions while typing (hotel, destination)
async function autocomplete(q: any) {
  const input = String(q.input ?? "").slice(0, 120).trim();
  if (input.length < 2) return { suggestions: [] };
  const body: any = { input };
  if (q.kind === "region") body.includedPrimaryTypes = REGION_TYPES;
  if (validLL(q.bias)) body.locationBias = { circle: { center: ll(q.bias), radius: 40000 } };
  if (typeof q.session === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(q.session)) body.sessionToken = q.session;
  const d = await google("https://places.googleapis.com/v1/places:autocomplete", AUTO_MASK, body);
  return {
    suggestions: (d.suggestions ?? []).filter((x: any) => x.placePrediction).slice(0, 5).map((x: any) => ({
      placeId: x.placePrediction.placeId,
      text: x.placePrediction.text?.text ?? "",
      main: x.placePrediction.structuredFormat?.mainText?.text ?? x.placePrediction.text?.text ?? "",
      secondary: x.placePrediction.structuredFormat?.secondaryText?.text ?? "",
    })),
  };
}

async function route(q: any) {
  if (!validLL(q.from) || !validLL(q.to)) throw new Error("bad route points");
  const mode = q.mode === "TRANSIT" ? "TRANSIT" : "WALK"; // no driving, ever
  const body: any = {
    origin: { location: { latLng: ll(q.from) } },
    destination: { location: { latLng: ll(q.to) } },
    travelMode: mode,
  };
  if (mode === "TRANSIT" && q.departAt) {
    const t = new Date(q.departAt);
    if (!isNaN(+t) && +t > Date.now()) body.departureTime = t.toISOString();
  }
  const d = await google("https://routes.googleapis.com/directions/v2:computeRoutes", ROUTE_MASK, body);
  const r = d.routes?.[0];
  if (!r) return { mins: null };
  return {
    mins: Math.round(parseInt(String(r.duration ?? "0").replace("s", ""), 10) / 60),
    meters: r.distanceMeters ?? null,
    polyline: r.polyline?.encodedPolyline ?? null,
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "POST only" }, 405, headers);
  if (ALLOWED.length && (!origin || !ALLOWED.includes(origin))) return json({ error: "origin not allowed" }, 403, headers);
  if (!KEY) return json({ error: "server missing GOOGLE_MAPS_API_KEY secret" }, 500, headers);

  // small, well-formed JSON only
  const raw = await req.text();
  if (raw.length > 64_000) return json({ error: "request too large" }, 413, headers);
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return json({ error: "bad json" }, 400, headers); }
  if (!payload || typeof payload !== "object") return json({ error: "bad request" }, 400, headers);

  const actions: any[] = Array.isArray(payload?.batch) ? payload.batch.slice(0, 25) : [payload];
  const cost = actions.length; // one Google call per action

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const { data: hits, error: rlErr } = await admin.rpc("bump_api_hits", { p_ip: ip, p_n: cost });
  if (rlErr) return json({ error: "rate limiter unavailable" }, 500, headers);
  if ((hits as number) > LIMIT) return json({ error: "Too many lookups this hour — try again a bit later." }, 429, headers);

  const results = await Promise.all(actions.map(async (a) => {
    try {
      switch (a?.action) {
        case "searchText": return await searchText(a);
        case "nearbyStation": return await nearbyStation(a);
        case "route": return await route(a);
        case "autocomplete": return await autocomplete(a);
        default: return { error: "unknown action" };
      }
    } catch (e) {
      return { error: (e as Error).message };
    }
  }));

  return json(Array.isArray(payload?.batch) ? { results } : results[0], 200, headers);
});
