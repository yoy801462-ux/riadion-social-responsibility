create extension if not exists pgcrypto;

create table if not exists public.volunteers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  age integer,
  city text,
  interest text,
  bio text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  published boolean not null default true,
  media_urls text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.volunteers enable row level security;
alter table public.posts enable row level security;

create policy "Public can submit volunteers"
  on public.volunteers for insert
  to anon
  with check (true);

create policy "Admins manage volunteers"
  on public.volunteers for all
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy "Public reads published posts"
  on public.posts for select
  to anon, authenticated
  using (published = true);

create policy "Admins manage posts"
  on public.posts for all
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

insert into storage.buckets (id, name, public)
values ('activity-media', 'activity-media', true)
on conflict (id) do update set public = true;

create policy "Anyone can upload activity media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'activity-media');

create policy "Public reads activity media"
  on storage.objects for select
  to public
  using (bucket_id = 'activity-media');
