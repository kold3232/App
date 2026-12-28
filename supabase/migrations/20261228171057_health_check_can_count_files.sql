-- The health check signs in with Supabase's read-only account, which could not
-- ask how many files are waiting to be deleted. It can look at the list, and
-- cannot delete anything. Only Supabase has this account, so skip it elsewhere.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_read_only_user') then
    grant execute on function public.files_to_tidy(int) to supabase_read_only_user;
  end if;
end $$;
