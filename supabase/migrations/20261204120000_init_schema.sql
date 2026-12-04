-- KandidatFlow: initial schema
-- Multi-tenant mini-ATS. Every customer-owned row carries organization_id and is
-- protected by Row Level Security. Cross-tenant links are prevented by composite
-- foreign keys (id, organization_id).

create extension if not exists pgcrypto with schema extensions;

-- Private schema for helper functions. It is not exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Generic triggers
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- organization_id is immutable after insert. Moving data between tenants is not
-- a supported operation and would weaken isolation guarantees.
create or replace function private.prevent_org_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint organizations_name_length check (char_length(btrim(name)) between 2 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index organizations_name_unique on public.organizations (lower(btrim(name)));

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null
    constraint profiles_role_valid check (role in ('admin', 'customer')),
  organization_id uuid references public.organizations (id) on delete restrict,
  full_name text not null
    constraint profiles_full_name_length check (char_length(btrim(full_name)) between 2 and 120),
  email text not null
    constraint profiles_email_length check (char_length(email) between 3 and 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Admins are platform-level; customers always belong to exactly one organization.
  constraint profiles_role_org_consistent check (
    (role = 'admin' and organization_id is null)
    or (role = 'customer' and organization_id is not null)
  )
);
create index profiles_organization_id_idx on public.profiles (organization_id);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null
    constraint jobs_title_length check (char_length(btrim(title)) between 2 and 150),
  description text not null default ''
    constraint jobs_description_length check (char_length(description) <= 5000),
  requirements text not null default ''
    constraint jobs_requirements_length check (char_length(requirements) <= 5000),
  status text not null default 'open'
    constraint jobs_status_valid check (status in ('open', 'archived')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint jobs_id_org_unique unique (id, organization_id)
);
create index jobs_organization_status_idx on public.jobs (organization_id, status);

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  full_name text not null
    constraint candidates_full_name_length check (char_length(btrim(full_name)) between 2 and 120),
  email text
    constraint candidates_email_format check (
      email is null
      or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
    ),
  linkedin_url text
    constraint candidates_linkedin_format check (
      linkedin_url is null
      or (char_length(linkedin_url) <= 300
          and linkedin_url ~* '^https://([a-z0-9-]+\.)?linkedin\.com/[^\s<>"]*$')
    ),
  experience_summary text not null default ''
    constraint candidates_experience_length check (char_length(experience_summary) <= 2000),
  cv_text text not null default ''
    constraint candidates_cv_length check (char_length(cv_text) <= 20000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidates_id_org_unique unique (id, organization_id)
);
create index candidates_organization_idx on public.candidates (organization_id);
create index candidates_name_idx on public.candidates (organization_id, lower(full_name));

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  candidate_id uuid not null,
  job_id uuid not null,
  stage text not null default 'ny'
    constraint applications_stage_valid check (
      stage in ('ny', 'granskning', 'intervju', 'erbjudande', 'anstalld', 'avslagen')
    ),
  -- "Next step" reminder. Due date is a plain calendar date (no time zone shift).
  next_action text
    constraint applications_next_action_length check (
      next_action is null or char_length(btrim(next_action)) between 2 and 200
    ),
  next_action_due date,
  next_action_done boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint applications_due_requires_action check (next_action_due is null or next_action is not null),
  constraint applications_candidate_job_unique unique (candidate_id, job_id),
  constraint applications_id_org_unique unique (id, organization_id),
  -- Composite keys: candidate and job must belong to the same organization as the application.
  constraint applications_candidate_same_org foreign key (candidate_id, organization_id)
    references public.candidates (id, organization_id) on delete cascade,
  constraint applications_job_same_org foreign key (job_id, organization_id)
    references public.jobs (id, organization_id) on delete cascade
);
create index applications_organization_stage_idx on public.applications (organization_id, stage);
create index applications_job_idx on public.applications (job_id);
create index applications_candidate_idx on public.applications (candidate_id);
create index applications_due_idx on public.applications (organization_id, next_action_due)
  where next_action_due is not null and not next_action_done;

-- AI CV analyses. Written only by the ai-cv-analysis Edge Function (service role).
create table public.cv_analyses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  application_id uuid not null,
  result jsonb not null,
  model text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cv_analyses_application_same_org foreign key (application_id, organization_id)
    references public.applications (id, organization_id) on delete cascade
);
create index cv_analyses_application_idx on public.cv_analyses (application_id, created_at desc);
create index cv_analyses_rate_idx on public.cv_analyses (created_by, created_at desc);

-- Every AI request attempt (successful or not), used for rate limiting.
-- Server-only: no client grants and no RLS policies.
create table public.ai_request_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ai_request_log_user_idx on public.ai_request_log (user_id, created_at desc);

-- Triggers
create trigger organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();
create trigger candidates_updated_at before update on public.candidates
  for each row execute function private.set_updated_at();
create trigger applications_updated_at before update on public.applications
  for each row execute function private.set_updated_at();

create trigger jobs_org_immutable before update on public.jobs
  for each row execute function private.prevent_org_change();
create trigger candidates_org_immutable before update on public.candidates
  for each row execute function private.prevent_org_change();
create trigger applications_org_immutable before update on public.applications
  for each row execute function private.prevent_org_change();

-- An application's candidate and job are fixed once created (stage etc. may change).
create or replace function private.prevent_application_relink()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.candidate_id is distinct from old.candidate_id or new.job_id is distinct from old.job_id then
    raise exception 'candidate_id and job_id cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger applications_no_relink before update on public.applications
  for each row execute function private.prevent_application_relink();

-- created_by is always the real caller, never a client-supplied value.
create or replace function private.set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;
create trigger jobs_created_by before insert on public.jobs
  for each row execute function private.set_created_by();
create trigger candidates_created_by before insert on public.candidates
  for each row execute function private.set_created_by();
create trigger applications_created_by before insert on public.applications
  for each row execute function private.set_created_by();

-- ---------------------------------------------------------------------------
-- Profile creation: atomic with auth user creation
-- ---------------------------------------------------------------------------
-- The admin-create-user Edge Function creates auth users with app_metadata
-- {role, organization_id, full_name}. app_metadata can only be written with the
-- service role key, never by the user. This trigger creates the profile in the
-- SAME transaction, so a user without a valid profile can never exist: if the
-- metadata is invalid the whole insert fails.
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := new.raw_app_meta_data ->> 'role';
  v_org uuid := nullif(new.raw_app_meta_data ->> 'organization_id', '')::uuid;
  v_name text := btrim(coalesce(new.raw_app_meta_data ->> 'full_name', ''));
begin
  if v_role is null or v_role not in ('admin', 'customer') then
    raise exception 'Missing or invalid role in app_metadata' using errcode = '22023';
  end if;
  insert into public.profiles (id, role, organization_id, full_name, email)
  values (new.id, v_role, case when v_role = 'admin' then null else v_org end, v_name, coalesce(new.email, ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Authorization helpers (read the trusted profiles table, not JWT metadata)
-- ---------------------------------------------------------------------------

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

create or replace function private.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.organization_id from public.profiles p
  where p.id = auth.uid() and p.role = 'customer';
$$;

create or replace function private.can_access_org(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null and (
    (select private.is_admin())
    or target = (select private.current_org_id())
  );
$$;

revoke all on function private.is_admin() from public;
revoke all on function private.current_org_id() from public;
revoke all on function private.can_access_org(uuid) from public;
revoke all on function private.handle_new_auth_user() from public;
grant execute on function private.is_admin() to authenticated, service_role;
grant execute on function private.current_org_id() to authenticated, service_role;
grant execute on function private.can_access_org(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Privileges: anon gets nothing. authenticated gets table privileges that RLS narrows.
-- ---------------------------------------------------------------------------

revoke all on public.organizations, public.profiles, public.jobs, public.candidates,
  public.applications, public.cv_analyses from anon, authenticated;

grant select, insert, update on public.organizations to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.jobs to authenticated;
grant select, insert, update, delete on public.candidates to authenticated;
grant select, insert, update, delete on public.applications to authenticated;
grant select on public.cv_analyses to authenticated;

grant all on public.organizations, public.profiles, public.jobs, public.candidates,
  public.applications, public.cv_analyses to service_role;

-- Column-level protection: clients may not write server-managed columns.
revoke update on public.jobs from authenticated;
grant update (title, description, requirements, status) on public.jobs to authenticated;
revoke update on public.candidates from authenticated;
grant update (full_name, email, linkedin_url, experience_summary, cv_text) on public.candidates to authenticated;
revoke update on public.applications from authenticated;
grant update (stage, next_action, next_action_due, next_action_done) on public.applications to authenticated;
revoke update on public.organizations from authenticated;
grant update (name) on public.organizations to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.applications enable row level security;
alter table public.cv_analyses enable row level security;
alter table public.ai_request_log enable row level security;
revoke all on public.ai_request_log from anon, authenticated;
grant all on public.ai_request_log to service_role;

-- organizations: customers see their own; only admins create or rename.
create policy organizations_select on public.organizations
  for select to authenticated
  using ((select private.can_access_org(id)));
create policy organizations_insert_admin on public.organizations
  for insert to authenticated
  with check ((select private.is_admin()));
create policy organizations_update_admin on public.organizations
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- profiles: read own profile, colleagues in the same org, or everything as admin.
-- No insert/update/delete policies: profiles are written only by the server.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
    or (organization_id is not null and organization_id = (select private.current_org_id()))
  );

-- jobs: full access within accessible org. No delete (archive instead).
create policy jobs_select on public.jobs
  for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy jobs_insert on public.jobs
  for insert to authenticated
  with check ((select private.can_access_org(organization_id)));
create policy jobs_update on public.jobs
  for update to authenticated
  using ((select private.can_access_org(organization_id)))
  with check ((select private.can_access_org(organization_id)));

-- candidates
create policy candidates_select on public.candidates
  for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy candidates_insert on public.candidates
  for insert to authenticated
  with check ((select private.can_access_org(organization_id)));
create policy candidates_update on public.candidates
  for update to authenticated
  using ((select private.can_access_org(organization_id)))
  with check ((select private.can_access_org(organization_id)));
create policy candidates_delete on public.candidates
  for delete to authenticated
  using ((select private.can_access_org(organization_id)));

-- applications
create policy applications_select on public.applications
  for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy applications_insert on public.applications
  for insert to authenticated
  with check ((select private.can_access_org(organization_id)));
create policy applications_update on public.applications
  for update to authenticated
  using ((select private.can_access_org(organization_id)))
  with check ((select private.can_access_org(organization_id)));
create policy applications_delete on public.applications
  for delete to authenticated
  using ((select private.can_access_org(organization_id)));

-- cv_analyses: read-only for clients.
create policy cv_analyses_select on public.cv_analyses
  for select to authenticated
  using ((select private.can_access_org(organization_id)));

-- ---------------------------------------------------------------------------
-- RPC: create a candidate together with its first application atomically.
-- SECURITY INVOKER: runs with the caller's rights, so RLS applies.
-- ---------------------------------------------------------------------------
create or replace function public.create_candidate_with_application(
  p_organization_id uuid,
  p_job_id uuid,
  p_full_name text,
  p_email text,
  p_linkedin_url text,
  p_experience_summary text,
  p_cv_text text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_candidate_id uuid;
begin
  insert into public.candidates (organization_id, full_name, email, linkedin_url, experience_summary, cv_text)
  values (
    p_organization_id,
    btrim(p_full_name),
    nullif(btrim(coalesce(p_email, '')), ''),
    nullif(btrim(coalesce(p_linkedin_url, '')), ''),
    coalesce(p_experience_summary, ''),
    coalesce(p_cv_text, '')
  )
  returning id into v_candidate_id;

  insert into public.applications (organization_id, candidate_id, job_id)
  values (p_organization_id, v_candidate_id, p_job_id);

  return v_candidate_id;
end;
$$;

revoke all on function public.create_candidate_with_application(uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.create_candidate_with_application(uuid, uuid, text, text, text, text, text) to authenticated;
