// Saving: always to this browser; to Supabase when signed in.
import { getSupabase } from "./api.js";

const LS_KEY = "planurtrip.current";

export const local = {
  save(trip) { try { localStorage.setItem(LS_KEY, JSON.stringify(trip)); } catch { /* storage full/blocked */ } },
  load() { try { return JSON.parse(localStorage.getItem(LS_KEY) || "null"); } catch { return null; } },
};

export async function currentUser() {
  const s = await getSupabase(); if (!s) return null;
  const { data } = await s.auth.getUser();
  return data?.user || null;
}
export async function onAuth(cb) {
  const s = await getSupabase(); if (!s) return;
  s.auth.onAuthStateChange((_e, session) => cb(session?.user || null));
}
export async function signUp(email, password) {
  const s = await getSupabase();
  const { error, data } = await s.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error; return data;
}
export async function signIn(email, password) {
  const s = await getSupabase();
  const { error } = await s.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function magicLink(email) {
  const s = await getSupabase();
  const { error } = await s.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
export async function signOut() { const s = await getSupabase(); await s?.auth.signOut(); }

export async function saveRemote(trip) {
  const s = await getSupabase();
  const { remoteId, ...data } = trip;
  if (remoteId) {
    const { error } = await s.from("trips").update({ title: trip.title, data }).eq("id", remoteId);
    if (error) throw error; return remoteId;
  }
  const { data: row, error } = await s.from("trips").insert({ title: trip.title, data }).select("id").single();
  if (error) throw error; return row.id;
}
export async function listRemote() {
  const s = await getSupabase();
  const { data, error } = await s.from("trips").select("id,title,updated_at").order("updated_at", { ascending: false });
  if (error) throw error; return data;
}
export async function loadRemote(id) {
  const s = await getSupabase();
  const { data, error } = await s.from("trips").select("id,data").eq("id", id).single();
  if (error) throw error; return { ...data.data, remoteId: data.id };
}
export async function deleteRemote(id) {
  const s = await getSupabase();
  const { error } = await s.from("trips").delete().eq("id", id);
  if (error) throw error;
}
