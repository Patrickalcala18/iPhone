-- Private vault: tables for /vault.
-- Run once in Supabase: SQL Editor, New query, paste all of this, Run. Safe to run again.

create table if not exists public.vault_items (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cat         text not null default 'other',
  tpl         text,
  title       text not null default '',
  fields      jsonb not null default '[]'::jsonb,
  notes       text not null default '',
  photos      jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.vault_photos (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id     text not null references public.vault_items (id) on delete cascade,
  data        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists vault_items_user_idx on public.vault_items (user_id);
create index if not exists vault_photos_item_idx on public.vault_photos (item_id);

-- Row-level security: each signed-in person can only see and change their own rows.
alter table public.vault_items  enable row level security;
alter table public.vault_photos enable row level security;

drop policy if exists "vault items: owner only" on public.vault_items;
create policy "vault items: owner only" on public.vault_items
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "vault photos: owner only" on public.vault_photos;
create policy "vault photos: owner only" on public.vault_photos
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.vault_items, public.vault_photos from anon;
grant select, insert, update, delete on public.vault_items, public.vault_photos to authenticated;
