# Plan Ur Trip! ✈

Paste in your list of places. The app looks each one up on Google Maps, groups them by suburb, starts each suburb at its nearest public transport stop (trams in Melbourne, trains / CityCat / buses in Brisbane, light rail on the Gold Coast...) and walks you from place to place heading away from it. Cafés and restaurants go into a separate **food pile**, so you can drop them into Cafe / Lunch / Dinner slots on each day. Everything is walking and public transport, never driving.

**The flow:** home → *where to?* (index-card form) → *planning…* → **Suburbs page** → press the **organise →** arrow → **Itinerary** (Calendar / Day by day).

- **Suburbs page:** one pastel folder per suburb. Each walk starts from its nearest tram stop and heads away. The only edit here is **leave from** (tap *change*): keep the tram stop, start at one of your places, or type any address. The order recalculates from there.
- **Itinerary, Calendar tab:** each day is a postcard headed with its city (the trip's destination, or wherever that day actually is if it's far away; tap the heading to rename it). Stick stamps from the tray onto a day (drag the tray's top edge to make it taller, or tap *expand* to see every stamp grouped by suburb; the page makes room for it): single places in *stop by stop* (the default), or whole suburbs in *suburb sort*. A day gets a red "something's shut" stamp if anything on it is closed that day.
- **Joining up suburbs:** if a day ends up with suburbs that run into each other (e.g. Fitzroy and Collingwood along Smith St), a little refresh circle appears on that postcard. Tap it to replan the day as one connected walk from the best tram stop. If the day changes afterwards, the circle comes back.
- **Food:** cafés and restaurants sit in the *food pile*. Each day has "place cafe / lunch / dinner here" boxes, with nudges like "you'll pass Saltbush Bakehouse, 2 min walk [add]".
- **On the way:** if a café or restaurant from your list is right on the route between two stops, the walk line says *passing Astrid* in blue. Tap *add here* to slot it in as a stop right there.
- **Skip:** any food spot can be skipped (eating in, skipping lunch). It stays on screen as a faint placeholder you can bring back. Empty and skipped food spots never appear in exports.
- **Day by day:** the uncluttered view, with the map in a polaroid and Google Maps walking links.
- **Opening hours** show on every card (e.g. "Mon–Fri 8:00–15:00 · Sat–Sun closed", or that day's "open 9:00–17:00"). The timeline waits for opening time and warns about "closes 16:00".
- **Excel template:** `templates/itinerary-template.xlsx` (linked on the setup page) is your Master List sheet with the data cleared: same Excel table ("Master"), columns (Order, Category, Name, Street, hidden Building/Street_normalised formulas, Suburb, Hours, Booking, Day, Description), hidden columns, dropdowns and category colours. Hand-typed hours fill in when Google has none, a *Day* pins a place to that day, and *Booking = Y* adds a "book ahead" tag. `.xlsx` uploads are read directly.
- **Export (no account needed):** a calendar file (.ics) for Google, Apple or Outlook, PNG images (whole trip or one day), and a trip file (.json).
- **Accounts (optional, via Supabase)** let you save trips across devices.

---

## How the keys stay secret

```
browser (GitHub Pages)  ──►  Supabase Edge Function "places-proxy"  ──►  Google Places + Routes
       no Google key            holds GOOGLE_MAPS_API_KEY as a secret
```

- The Google key exists **only** as a Supabase secret. It is not in this repo, not in the built site and never sent to a browser.
- The proxy only accepts three request types (text search, nearest station, walking/transit route), with fixed field masks. It only answers your own site's address (`ALLOWED_ORIGINS`) and limits each visitor IP per hour (`RATE_LIMIT_PER_HOUR`).
- The map is OpenStreetMap/CARTO, which needs no key. The place data still comes from Google.
- The browser only gets the Supabase URL and **anon key**. Supabase designs that key to be public, and row-level security means each person can only see their own trips. It's still kept out of git: the deploy workflow injects it from GitHub Secrets.

---

## Setup (about 15 minutes)

### 1. Google Cloud
1. Open [console.cloud.google.com](https://console.cloud.google.com) and create a project. Billing must be enabled; Google has a monthly free allowance.
2. **APIs & Services → Library**, enable **Places API (New)** and **Routes API**. (You don't need the Maps JavaScript API.)
3. **Credentials → Create credentials → API key**. Then edit the key:
   - *API restrictions* → restrict to **Places API (New)** and **Routes API**.
   - *Application restrictions* → **None** (the key is only used server-side by Supabase).
4. **Billing → Budgets & alerts**: set a budget alert, e.g. $10. Under **APIs → Quotas** you can also set a daily cap for each API.

### 2. Supabase
1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → paste and run `supabase/schema.sql`. This creates the trips table with row-level security plus the rate limiter.
3. **Authentication → URL configuration** → set *Site URL* to your Pages URL, e.g. `https://YOURNAME.github.io/plan-ur-trip/`.
4. Deploy the proxy with the [Supabase CLI](https://supabase.com/docs/guides/cli):
   ```bash
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set GOOGLE_MAPS_API_KEY=your-google-key
   supabase secrets set ALLOWED_ORIGINS=https://YOURNAME.github.io,http://localhost:8080
   supabase secrets set RATE_LIMIT_PER_HOUR=800   # a 120-place list uses ~300-400 calls
   supabase functions deploy places-proxy
   ```
   (`ALLOWED_ORIGINS` is the origin only, with no path.)

### 3. GitHub Pages
1. Push this folder to a GitHub repo.
2. **Settings → Secrets and variables → Actions → New repository secret**, and add:
   - `SUPABASE_URL`: from Supabase → Project Settings → API
   - `SUPABASE_ANON_KEY`: the `anon` `public` key from the same page
3. **Settings → Pages → Source: GitHub Actions**.
4. Push to `main`. The *Deploy to GitHub Pages* workflow writes `js/config.js` from your secrets and publishes the site.

### Run locally
```bash
cp js/config.example.js js/config.js   # fill in the Supabase URL + anon key (gitignored)
python3 -m http.server 8080            # then open http://localhost:8080
```
Click **try demo data** on the setup screen to use the app with no backend at all.

---

## Writing your itinerary

One place per line. Google finds the address if you don't give one.

```
Burleigh Heads National Park ~90
SkyPoint Observation Deck
Isle of Capri
Rick Shores | 3/43 Goodwin Tce, Burleigh Heads #dinner

Cafes:
Paddock Bakery
Lunch:
...
Restaurants:
...
```

| You write | It means |
|---|---|
| `Name \| address` | use this address instead of searching |
| `Cafes:` / `Lunch:` / `Restaurants:` heading | everything under it goes to the food pile |
| any other heading, e.g. `Burleigh:` | used as a search hint for the lines under it |
| `#cafe` `#lunch` `#dinner` `#sight` | set the type for one line |
| `~120` | spend 120 minutes there |

Easiest: download **templates/itinerary-template.xlsx**, fill in the *My itinerary* tab and upload it. You can also upload a `.txt`, a `.csv` (columns `name,address,category,minutes`; see `sample-itinerary.csv`), or a `.json` trip file you exported earlier.

## Files
```
index.html               screens: home → where to? → planning… → planner
css/styles.css           pastel notebook styling
js/app.js                UI, drag & drop, panels, export, accounts
js/planner.js            grouping, tram-stop ordering, opening hours, scheduling, organise
js/input.js              parses pasted notes / CSV / JSON
js/api.js                talks to the Supabase proxy (or demo data)
js/store.js              save to browser + Supabase
js/exporter.js           .ics, images, Google Maps walking links
js/demo.js               offline sample data (made-up hours)
js/svg.js                line icons, postmarks, stars, paper clip (no emoji)
templates/itinerary-template.xlsx   fill-in template with dropdowns
supabase/schema.sql      tables + row-level security + rate limiter
supabase/functions/places-proxy/index.ts   the only place the Google key lives
.github/workflows/deploy.yml               builds + deploys, injects config from Secrets
```

## Notes
- Travel times marked `~` are estimates. They're replaced with Google's real walking and transit times once the proxy answers, and saved with the trip so they aren't fetched twice.
- If a place has no hours on Google, it's assumed open.
- Within each suburb, stops are ordered nearest-first from the start point, then untangled so the path doesn't cross itself.
