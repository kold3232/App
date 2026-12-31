import { emailAlert, type EmailAlert } from './emailAlert.ts';

function same(what: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}

const alert: EmailAlert = { userId: 'ana', requestId: 'job-1', side: 'customer', title: 'New message', body: 'A & B <Plumbing> replied.', about: 'message' };

async function run(change: Partial<EmailAlert>, { due = true, status = 200 } = {}) {
  const emails: any[] = [];
  const asked: string[] = [];
  let released = false;
  const q: any = { delete: () => ((released = true), q), eq: () => q, then: (done: (r: unknown) => unknown) => Promise.resolve({}).then(done) };
  const db = {
    rpc: (name: string) => (asked.push(name), Promise.resolve({ data: due, error: null })),
    auth: { admin: { getUserById: (id: string) => Promise.resolve({ data: { user: { email: `${id}@test` } } }) } },
    from: () => q,
  };
  const real = globalThis.fetch;
  Deno.env.set('RESEND_API_KEY', 'test');
  Deno.env.set('EMAIL_FROM', 'test@test');
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    emails.push(JSON.parse(String(init.body)));
    return Promise.resolve(new Response('{}', { status }));
  }) as typeof fetch;
  try {
    const sent = await emailAlert(db, { ...alert, ...change }, '2026-01-01T00:00:00Z');
    return { sent, emails, asked, released };
  } finally {
    globalThis.fetch = real;
  }
}

Deno.test('the button opens that chat, on the right side', async () => {
  const { emails } = await run({});
  same('to', emails[0].to, ['ana@test']);
  same('plain', emails[0].text.includes('https://rockserv.gi/app/?chat=job-1&as=customer'), true);
  same('designed', emails[0].html.includes('href="https://rockserv.gi/app/?chat=job-1&amp;as=customer"'), true);
});

Deno.test('a name cannot put its own code in the email', async () => {
  const { emails } = await run({});
  same('escaped', emails[0].html.includes('A &amp; B &lt;Plumbing&gt; replied.'), true);
});

Deno.test('nothing goes when the database says not now', async () => {
  const { sent, emails } = await run({}, { due: false });
  same('sent', [sent, emails.length], [false, 0]);
});

Deno.test('a cancelled job is emailed whatever came before', async () => {
  const { sent, asked } = await run({ always: true }, { due: false });
  same('sent without asking', [sent, asked], [true, []]);
});

Deno.test('one that Resend refuses does not count', async () => {
  const { sent, released } = await run({}, { status: 429 });
  same('released', [sent, released], [false, true]);
});
