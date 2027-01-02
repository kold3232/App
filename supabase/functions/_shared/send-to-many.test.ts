import { sendToMany } from './expoPush.ts';

function same(what: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}

async function run(phones: number, answer: (batch: { to: string }[], n: number) => Response) {
  const sizes: number[] = [];
  const forgotten: string[] = [];
  const db = { from: () => ({ delete: () => ({ in: (_: string, t: string[]) => (forgotten.push(...t), Promise.resolve({})) }) }) };
  const real = globalThis.fetch;
  globalThis.fetch = ((_: string, init: RequestInit) => {
    const batch = JSON.parse(String(init.body));
    sizes.push(batch.length);
    try {
      return Promise.resolve(answer(batch, sizes.length));
    } catch (e) {
      return Promise.reject(e);
    }
  }) as typeof fetch;
  try {
    const messages = Array.from({ length: phones }, (_, i) => ({ token: `p${i}`, title: 'T', body: 'B' }));
    return { ...(await sendToMany(db, messages)), sizes, forgotten };
  } finally {
    globalThis.fetch = real;
  }
}

const allOk = (batch: unknown[]) => new Response(JSON.stringify({ data: batch.map(() => ({ status: 'ok' })) }));

Deno.test('no more than 100 at a time', async () => {
  const r = await run(230, allOk);
  same('batches', r.sizes, [100, 100, 30]);
  same('accepted', r.accepted.length, 230);
});

Deno.test('a phone without the app any more is not counted, and is forgotten', async () => {
  const r = await run(2, () => new Response(JSON.stringify({ data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] })));
  same('accepted', r.accepted, ['p0']);
  same('forgotten', [...new Set(r.forgotten)], ['p1']);
});

Deno.test('a refused batch was not sent, and the rest still go', async () => {
  const r = await run(150, (batch, n) => (n === 1 ? new Response('no', { status: 500 }) : allOk(batch)));
  same('accepted', r.accepted.length, 50);
  same('unsure', r.unsure, false);
});

Deno.test('no answer at all is not the same as not sent', async () => {
  const r = await run(1, () => {
    throw new Error('timed out');
  });
  same('unsure', r.unsure, true);
});
