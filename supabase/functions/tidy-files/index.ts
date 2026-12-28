// Deletes the files left behind when an account, a listing or a document is
// deleted. The database decides which (files_to_tidy); this only deletes them,
// because files can only be deleted through the file service.
//
// Called by the database's own timer once an hour. Nobody is signed in, so the
// timer's key is the credential, checked the same way as nudge-stale-requests.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PER_REQUEST = 100;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const timerKey = req.headers.get('x-timer-key');
    const { data: genuine } = timerKey
      ? await admin.rpc('is_timer_key', { p_name: 'tidy-files', p_key: timerKey })
      : { data: false };
    if (genuine !== true) return json({ ok: false, reason: 'not authorised' }, 401);

    const { data, error } = await admin.rpc('files_to_tidy');
    if (error) throw error;
    const files = (data ?? []) as { bucket: string; path: string }[];

    let deleted = 0;
    for (const bucket of new Set(files.map((f) => f.bucket))) {
      const paths = files.filter((f) => f.bucket === bucket).map((f) => f.path);
      for (let i = 0; i < paths.length; i += PER_REQUEST) {
        const batch = paths.slice(i, i + PER_REQUEST);
        const { error: removeError } = await admin.storage.from(bucket).remove(batch);
        // Whatever is left is picked up in an hour.
        if (removeError) throw removeError;
        deleted += batch.length;
      }
    }
    if (deleted > 0) console.log(`Deleted ${deleted} leftover files.`);
    return json({ ok: true, deleted });
  } catch (err) {
    console.error('tidy-files error', err);
    return json({ ok: false, reason: 'unexpected error' }, 500);
  }
});
