-- Everything about how the database is built, one row per thing: no customer
-- data, only structure. compare-live.mjs runs it on the live database and on a
-- fresh copy built from this repository, and compares the two.
with ours as (
  select oid, nspname from pg_namespace where nspname in ('public', 'private')
),
from_extensions as (
  select objid from pg_depend where deptype = 'e'
),
tables as (
  select c.oid, n.nspname || '.' || c.relname as name, c.relkind, c.relrowsecurity
    from pg_class c join ours n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'v', 'm') and c.oid not in (select objid from from_extensions)
),
functions as (
  select p.oid, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
         p.prolang, p.provolatile, p.prosecdef, p.proconfig, p.prosrc
    from pg_proc p join ours n on n.oid = p.pronamespace
   where p.oid not in (select objid from from_extensions)
),
roles as (
  select unnest(array['anon', 'authenticated', 'service_role']) as role
)
select 'table' as kind, name, case relkind when 'v' then 'view' when 'm' then 'materialized view' else 'table' end
       || case when relkind in ('r', 'p') then case when relrowsecurity then ', row rules on' else ', ROW RULES OFF' end else '' end as definition
  from tables
union all
select 'view', name, pg_get_viewdef(oid) from tables where relkind in ('v', 'm')
union all
select 'column', t.name || '.' || a.attname,
       format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end
       || case when a.attidentity <> '' then ' identity' else coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') end
  from tables t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
union all
select 'constraint', t.name || ' ' || c.conname, pg_get_constraintdef(c.oid)
  from tables t join pg_constraint c on c.conrelid = t.oid where c.contype in ('c', 'f', 'p', 'u', 'x')
union all
select 'index', t.name || ' ' || i.relname, pg_get_indexdef(i.oid)
  from tables t join pg_index x on x.indrelid = t.oid join pg_class i on i.oid = x.indexrelid
union all
select 'rule', n.nspname || '.' || c.relname || ' "' || p.polname || '"',
       case p.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end
       || case when p.polpermissive then '' else ' restrictive' end
       || ' to ' || (select string_agg(case when r = 0 then 'public' else r::regrole::text end, ',' order by r::text) from unnest(p.polroles) r)
       || coalesce(' using ' || pg_get_expr(p.polqual, p.polrelid), '')
       || coalesce(' check ' || pg_get_expr(p.polwithcheck, p.polrelid), '')
  from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public', 'private', 'storage')
union all
select 'trigger', n.nspname || '.' || c.relname || ' ' || t.tgname,
       pg_get_triggerdef(t.oid) || case when t.tgenabled = 'D' then ' SWITCHED OFF' else '' end
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
 where not t.tgisinternal and (n.nspname in ('public', 'private') or (n.nspname = 'auth' and pn.nspname in ('public', 'private')))
union all
-- Comments and spacing do not change what a function does.
select 'function', f.name,
       'returns ' || pg_get_function_result(f.oid) || ' ' || l.lanname
       || case f.provolatile when 'i' then ' immutable' when 's' then ' stable' else '' end
       || case when f.prosecdef then ' security definer' else '' end
       || coalesce(' set ' || array_to_string(f.proconfig, ', '), '') || ' '
       || btrim(regexp_replace(regexp_replace(replace(f.prosrc, chr(13), ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
  from functions f join pg_language l on l.oid = f.prolang
union all
select 'who can run', f.name, coalesce(string_agg(r.role, ', ' order by r.role) filter (where has_function_privilege(r.role, f.oid, 'execute')), 'nobody')
  from functions f cross join roles r group by f.name
union all
select 'who can touch', t.name || ' as ' || r.role,
       coalesce((select string_agg(p, ', ') from unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r.role, t.oid, p)), 'nothing')
  from tables t cross join roles r
union all
select 'type', n.nspname || '.' || t.typname, string_agg(e.enumlabel, ', ' order by e.enumsortorder)
  from pg_type t join ours n on n.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid group by 1, 2
union all
select 'file store', id, case when public then 'public' else 'private' end || coalesce(', up to ' || file_size_limit, '') || coalesce(', ' || array_to_string(allowed_mime_types, ' '), '')
  from storage.buckets
union all
select 'live updates', schemaname || '.' || tablename, 'on' from pg_publication_tables where pubname = 'supabase_realtime'
union all
select 'timer', jobname, schedule || case when active then '' else ' SWITCHED OFF' end || ' ' || btrim(regexp_replace(command, '\s+', ' ', 'g')) from cron.job
order by 1, 2
