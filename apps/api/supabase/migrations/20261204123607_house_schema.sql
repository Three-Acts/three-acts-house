-- Apply as the project's database administrator in a dedicated House project.
-- Provision a strong password for house_app separately; never add it here.
begin;
create schema if not exists house;
revoke all on schema house from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select from pg_catalog.pg_roles where rolname = 'house_app') then
    create role house_app nologin noinherit nocreatedb nocreaterole noreplication nobypassrls;
  end if;
end
$$;
alter role house_app set statement_timeout = '10s';

-- ISO UTC timestamps are kept as strings so SQLite, Postgres and HTTP sort
-- and round-trip the identical representation used to compare due times.
create table house.campaigns (
  id uuid primary key,
  name text not null check (length(name) between 1 and 100),
  brief text not null check (length(brief) <= 8000),
  created text not null
);
create table house.assets (
  id uuid primary key,
  name text not null check (length(name) between 1 and 180),
  ext text not null check (ext in ('jpg','png','webp','mp4')),
  bytes integer not null check (bytes between 1 and 52428800),
  created text not null
);
create table house.posts (
  id uuid primary key,
  campaign uuid not null references house.campaigns(id),
  body text not null,
  status text not null check (status in ('draft','review','approved','publishing','published','blocked','cancelled')),
  revision integer not null check (revision > 0),
  approved_revision integer,
  scheduled text,
  link text,
  error text,
  updated text not null,
  check (approved_revision is null or approved_revision = revision),
  check (status not in ('approved','publishing','published','blocked') or (approved_revision is not null and scheduled is not null)),
  check (status != 'published' or link is not null)
);
create table house.audit (
  id integer generated always as identity primary key,
  post uuid not null references house.posts(id),
  actor text not null check (actor in ('owner','agent')),
  event text not null,
  from_status text,
  to_status text not null,
  revision integer not null check (revision > 0),
  at text not null
);
create index house_posts_state_schedule on house.posts(status,scheduled,updated desc);
create index house_audit_post_latest on house.audit(post,id desc);

alter table house.campaigns enable row level security;
alter table house.assets enable row level security;
alter table house.posts enable row level security;
alter table house.audit enable row level security;
-- The sole backend role must enforce the authenticated owner's or agent's
-- action permissions in application code. No browser or Data API role can
-- use these grants, including service_role.
grant usage on schema house to house_app;
grant select, insert on house.campaigns, house.assets, house.audit to house_app;
grant select, insert, update on house.posts to house_app;
grant usage on sequence house.audit_id_seq to house_app;
revoke all on all tables in schema house from public, anon, authenticated, service_role;
revoke all on all sequences in schema house from public, anon, authenticated, service_role;

create policy house_campaign_read on house.campaigns for select to house_app using (true);
create policy house_campaign_write on house.campaigns for insert to house_app with check (true);
create policy house_asset_read on house.assets for select to house_app using (true);
create policy house_asset_write on house.assets for insert to house_app with check (true);
create policy house_post_read on house.posts for select to house_app using (true);
create policy house_post_write on house.posts for insert to house_app with check (true);
create policy house_post_update on house.posts for update to house_app using (true) with check (true);
create policy house_audit_read on house.audit for select to house_app using (true);
create policy house_audit_write on house.audit for insert to house_app with check (true);

-- Create house-media with public=false using the Storage API or dashboard.
-- Storage is server-only: block all direct browser operations on this bucket,
-- even if a broader permissive Storage policy is added later.
create policy house_media_server_only on storage.objects as restrictive for all
  to anon, authenticated
  using (bucket_id <> 'house-media') with check (bucket_id <> 'house-media');

insert into house.campaigns values
  ('4132ed96-5aea-4548-90df-a334e90f1453','Kickoff','Help business owners decide what to fix before they rebuild.',
  to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
commit;
