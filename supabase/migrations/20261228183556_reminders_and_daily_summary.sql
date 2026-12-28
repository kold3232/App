-- Two more timers, from the web app: a reminder the day before a booked job and
-- a nudge to leave a review the day after, and a daily summary for the RockServ
-- team. Each makes its own key, like the others, so nobody has to paste one in.
insert into private.timer_keys (name) values ('job-reminders'), ('admin-daily-summary') on conflict (name) do nothing;

select cron.schedule(
  'job-reminders',
  '23 * * * *',
  $timer$
  select net.http_post(
    url := 'https://fdrzrngfvwavutmdluud.supabase.co/functions/v1/job-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-timer-key', (select key from private.timer_keys where name = 'job-reminders')
    ),
    body := '{}'::jsonb
  );
  $timer$
);

-- 7:03 UTC: 8 in the morning in Gibraltar in winter, 9 in summer.
select cron.schedule(
  'admin-daily-summary',
  '3 7 * * *',
  $timer$
  select net.http_post(
    url := 'https://fdrzrngfvwavutmdluud.supabase.co/functions/v1/admin-daily-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-timer-key', (select key from private.timer_keys where name = 'admin-daily-summary')
    ),
    body := '{}'::jsonb
  );
  $timer$
);
