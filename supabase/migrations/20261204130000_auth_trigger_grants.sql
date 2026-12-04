-- The on_auth_user_created trigger runs as supabase_auth_admin (the role GoTrue uses to insert
-- into auth.users). That role needs USAGE on the private schema and EXECUTE on the trigger
-- function; the function itself is SECURITY DEFINER and writes public.profiles as its owner.
grant usage on schema private to supabase_auth_admin;
grant execute on function private.handle_new_auth_user() to supabase_auth_admin;
