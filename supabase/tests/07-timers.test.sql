-- The reminder timer, and that nobody outside can set it off.
select test.ok('the hourly reminder is switched on once', (select count(*) = 1 from cron.job where jobname = 'nudge-stale-requests' and active));
do $$ begin execute (select command from cron.job where jobname = 'nudge-stale-requests'); end $$;
create temp table used as select headers ->> 'x-timer-key' as key from net.sent;
grant select on used to public;
select test.server();
select test.ok('the key it sends is accepted', (select public.is_timer_key('nudge-stale-requests', key) from used));
select test.ok('a wrong one is not', not public.is_timer_key('nudge-stale-requests', 'guess') and not coalesce(public.is_timer_key('nudge-stale-requests', null), false));
select test.login('ana');
select test.refused('a customer cannot read the key', 'select key from private.timer_keys');
select test.refused('or test guesses against it', $$select public.is_timer_key('nudge-stale-requests', 'guess')$$);
