// Which phones get the team's alerts: any an admin is signed in on, and any
// they have signed in on before and not switched off, whoever is using it now.
export async function adminPhones(admin: any, except: (string | null | undefined)[] = []): Promise<Map<string, string[]>> {
  const { data: rows, error } = await admin.from('admins').select('id');
  if (error) throw error;
  const ids = ((rows ?? []) as { id: string }[]).map((a) => a.id).filter((id) => !except.includes(id));
  const phones = new Map<string, string[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return phones;

  const [kept, signedIn] = await Promise.all([
    admin.from('admin_devices').select('token, admin_id').eq('enabled', true).in('admin_id', ids),
    admin.from('push_tokens').select('token, user_id').in('user_id', ids),
  ]);
  // One list failing must not silence the other.
  if (kept.error) console.error('admin_devices', kept.error);
  if (signedIn.error) console.error('push_tokens', signedIn.error);

  // A phone is on both lists while an admin is signed in. It buzzes once.
  const seen = new Set<string>();
  const add = (id: string, token: string) => {
    if (seen.has(token)) return;
    seen.add(token);
    phones.get(id)?.push(token);
  };
  for (const r of (signedIn.data ?? []) as { token: string; user_id: string }[]) add(r.user_id, r.token);
  for (const r of (kept.data ?? []) as { token: string; admin_id: string }[]) add(r.admin_id, r.token);
  return phones;
}
