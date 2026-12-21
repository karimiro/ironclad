-- ==========================================================================
-- Ironclad — cloud sync schema (Supabase / Postgres)
--
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query,
-- paste this file and press Run. It is safe to run again.
--
-- One row per signed-in user holds a JSON snapshot of their tracker state.
-- Row Level Security makes sure each account can only read and write its own
-- row. The anon key in the app is safe because RLS enforces the rules.
-- ==========================================================================

create table if not exists public.tracker_states (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.tracker_states enable row level security;

-- Read your own snapshot.
drop policy if exists "tracker_states_select_own" on public.tracker_states;
create policy "tracker_states_select_own"
  on public.tracker_states
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Create your snapshot.
drop policy if exists "tracker_states_insert_own" on public.tracker_states;
create policy "tracker_states_insert_own"
  on public.tracker_states
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Update your snapshot (upsert uses this).
drop policy if exists "tracker_states_update_own" on public.tracker_states;
create policy "tracker_states_update_own"
  on public.tracker_states
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- No delete policy on purpose: erasing data is recorded inside the snapshot
-- (wipedAt) so other signed-in devices learn about it instead of syncing old
-- history back.

grant select, insert, update on public.tracker_states to authenticated;

-- Keep updated_at accurate even if a client forgets to send it.
create or replace function public.tracker_states_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tracker_states_touch_updated_at on public.tracker_states;
create trigger tracker_states_touch_updated_at
  before update on public.tracker_states
  for each row
  execute function public.tracker_states_touch_updated_at();
