// Copy to js/config.js for local testing (config.js is gitignored).
// On GitHub Pages, the deploy workflow writes config.js from repo Secrets.
// NOTE: there is deliberately NO Google key here — it lives only in Supabase.
window.TRIP_CONFIG = {
  SUPABASE_URL: "",       // https://xxxx.supabase.co
  SUPABASE_ANON_KEY: "",  // public anon key (safe with RLS, but kept out of git anyway)
};
