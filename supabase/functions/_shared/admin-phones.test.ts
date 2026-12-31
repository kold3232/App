import { notifyAdmins } from './notify.ts';

// Just enough of a database: tables of rows, filtered by eq and in.
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  return {
    auth: { admin: { getUserById: (id: string) => Promise.resolve({ data: { user: { email: `${id}@test` } } }) } },
    from: (name: string) => {
      let rows = tables[name] ?? [];
      const q: any = {
        select: () => q,
        delete: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        then: (done: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(done),
      };
      return q;
    },
  };
}

async function run(tables: Record<string, Record<string, unknown>[]>, options = {}) {
  const pushed: any[] = [];
  const emailed: string[] = [];
  const real = globalThis.fetch;
  Deno.env.set('RESEND_API_KEY', 'test');
  Deno.env.set('EMAIL_FROM', 'test@test');
  globalThis.fetch = ((url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url).includes('resend')) emailed.push(body.to[0]);
    else pushed.push(...body);
    return Promise.resolve(new Response(JSON.stringify({ data: [] })));
  }) as typeof fetch;
  try {
    await notifyAdmins(fakeDb(tables), 'Title', 'Body', { event: 'x' }, options);
  } finally {
    globalThis.fetch = real;
  }
  return { phones: pushed.map((p) => p.to).sort(), pushed, emailed };
}

function same(what: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}

const admins = [{ id: 'kylan' }, { id: 'bryan' }];

Deno.test('a phone now signed in as a customer still gets admin alerts', async () => {
  const { phones, pushed } = await run({
    admins,
    push_tokens: [{ token: 'k-phone', user_id: 'a-customer' }, { token: 'b-phone', user_id: 'bryan' }],
    admin_devices: [{ token: 'k-phone', admin_id: 'kylan', enabled: true }],
  });
  same('phones', phones, ['b-phone', 'k-phone']);
  same('marked for the admin side', pushed.every((p) => p.data.forAdmin === true), true);
});

Deno.test('a phone on both lists buzzes once', async () => {
  const { phones } = await run({
    admins,
    push_tokens: [{ token: 'k-phone', user_id: 'kylan' }],
    admin_devices: [{ token: 'k-phone', admin_id: 'kylan', enabled: true }],
  });
  same('phones', phones, ['k-phone']);
});

Deno.test('switched off means only while signed in as admin', async () => {
  const off = [{ token: 'k-phone', admin_id: 'kylan', enabled: false }];
  same('as a customer', (await run({ admins, push_tokens: [{ token: 'k-phone', user_id: 'a-customer' }], admin_devices: off })).phones, []);
  same('as admin', (await run({ admins, push_tokens: [{ token: 'k-phone', user_id: 'kylan' }], admin_devices: off })).phones, ['k-phone']);
});

Deno.test('an admin with no phone is emailed, but not about everyday things', async () => {
  const tables = { admins, push_tokens: [], admin_devices: [{ token: 'k-phone', admin_id: 'kylan', enabled: true }] };
  same('important', (await run(tables)).emailed, ['bryan@test']);
  same('everyday', (await run(tables, { email: false })).emailed, []);
});

Deno.test('whoever did it is not told', async () => {
  const { phones, emailed } = await run(
    { admins, push_tokens: [], admin_devices: [{ token: 'k-phone', admin_id: 'kylan', enabled: true }] },
    { except: ['kylan'] }
  );
  same('phones', phones, []);
  same('emails', emailed, ['bryan@test']);
});
