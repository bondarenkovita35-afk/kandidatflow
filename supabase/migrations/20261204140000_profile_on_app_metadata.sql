-- Supabase Auth (GoTrue) inserts the auth.users row first and writes app_metadata (role,
-- organization_id) in a following UPDATE inside the same request. The profile is therefore
-- created as soon as valid app_metadata is present, on INSERT or on UPDATE.
--
-- A user without valid app_metadata gets no profile, and a user without a profile has no
-- access at all: every RLS helper reads public.profiles. app_metadata can only be written with
-- the service role, so clients cannot trigger this. An existing profile is never changed here,
-- which keeps role and organization immutable after creation.

create or replace function private.handle_auth_user_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := new.raw_app_meta_data ->> 'role';
  v_org uuid;
  v_name text := btrim(coalesce(new.raw_app_meta_data ->> 'full_name', ''));
begin
  if v_role is null or v_role not in ('admin', 'customer') then
    return new;
  end if;

  if v_role = 'customer' then
    v_org := nullif(new.raw_app_meta_data ->> 'organization_id', '')::uuid;
    if v_org is null then
      raise exception 'Customer accounts require organization_id in app_metadata' using errcode = '22023';
    end if;
  end if;

  insert into public.profiles (id, role, organization_id, full_name, email)
  values (new.id, v_role, v_org, v_name, coalesce(new.email, ''))
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_auth_user_metadata() from public;
grant execute on function private.handle_auth_user_metadata() to supabase_auth_admin;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_auth_user_metadata();

create trigger on_auth_user_metadata_updated
  after update of raw_app_meta_data on auth.users
  for each row
  when (new.raw_app_meta_data is distinct from old.raw_app_meta_data)
  execute function private.handle_auth_user_metadata();

drop function if exists private.handle_new_auth_user();
