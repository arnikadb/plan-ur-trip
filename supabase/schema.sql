-- Run this once in Supabase → SQL Editor.

-- 1. Saved trips (one row per trip, owned by the signed-in user)
create table if not exists public.trips (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title       text not null default 'My trip',
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists trips_user_idx on public.trips(user_id, updated_at desc);

alter table public.trips enable row level security;

drop policy if exists "own trips select" on public.trips;
drop policy if exists "own trips insert" on public.trips;
drop policy if exists "own trips update" on public.trips;
drop policy if exists "own trips delete" on public.trips;
create policy "own trips select" on public.trips for select to authenticated using ((select auth.uid()) = user_id);
create policy "own trips insert" on public.trips for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own trips update" on public.trips for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own trips delete" on public.trips for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists trips_touch on public.trips;
create trigger trips_touch before update on public.trips for each row execute function public.touch_updated_at();

-- 2. Rate limiter for the places-proxy Edge Function (only the server can touch it)
create table if not exists public.api_hits (
  ip      text not null,
  bucket  timestamptz not null,
  hits    int not null default 0,
  primary key (ip, bucket)
);
alter table public.api_hits enable row level security;   -- no policies = no public access

create or replace function public.bump_api_hits(p_ip text, p_n int)
returns int language sql security definer set search_path = '' as $$
  insert into public.api_hits(ip, bucket, hits)
  values (p_ip, date_trunc('hour', now()), p_n)
  on conflict (ip, bucket) do update set hits = public.api_hits.hits + excluded.hits
  returning hits;
$$;
revoke all on function public.bump_api_hits(text, int) from public, anon, authenticated;
grant execute on function public.bump_api_hits(text, int) to service_role;

-- optional tidy-up: delete rate-limit rows older than a day (run occasionally or via pg_cron)
-- delete from public.api_hits where bucket < now() - interval '1 day';

-- 3. Table privileges: signed-in users get only what the app needs on trips
--    (RLS above still limits them to their own rows); nobody in a browser can touch api_hits.
revoke all on table public.trips from anon, authenticated;
grant select, insert, update, delete on table public.trips to authenticated;
revoke all on table public.api_hits from anon, authenticated;
