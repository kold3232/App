// Is the live database built the way this repository says? Reads both, changes
// neither. The fresh copy is the one supabase/tests/run.sh has just built.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [cli, ...cliArgs] = (process.env.SUPABASE_CLI ?? 'supabase').split(' ');
const query = (where, file) => {
  const out = execFileSync(cli, [...cliArgs, 'db', 'query', '--output-format', 'json', '--agent', 'no', '--read-only', `--remote${where ? `=${where}` : ''}`, '--file', `.github/scripts/${file}`], {
    encoding: 'utf8', maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'inherit'],
  });
  // A plain list, as long as the tool is not told an AI is running it.
  return JSON.parse(out);
};
const read = (where) => {
  const rows = query(where, 'structure.sql');
  if (rows.length < 100) throw new Error(`Only ${rows.length} things came back. That is not the whole database.`);
  return new Map(rows.map((r) => [`${r.kind}: ${r.name}`, (r.definition ?? '').replace(/\s+/g, ' ')]));
};
const { PGUSER, PGPASSWORD = 'x', PGHOST, PGPORT = 5432, PGDATABASE } = process.env;
const fresh = read(`postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${PGDATABASE}?sslmode=disable`);
const live = read(process.env.LIVE ?? '');

// This goes in a log other people can read, and somebody may once have pasted a
// key into a function.
const safe = (s) => s.replace(/eyJ[\w.-]{20,}|\b(sk|rk|pk|whsec|sb|sbp)_\w{8,}|\b[0-9a-f]{40,}\b/gi, '[hidden]');
// Long definitions: only the part that differs, with a little either side.
const around = (a, b) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const cut = (s) => `${i > 60 ? '…' : ''}${s.slice(Math.max(0, i - 60), Math.min(s.length - j + 60, i + 700))}${s.length - j + 60 < s.length ? '…' : ''}`;
  return [safe(cut(a)), safe(cut(b))];
};

const missing = [...fresh].filter(([k]) => !live.has(k));
const extra = [...live].filter(([k]) => !fresh.has(k));
const different = [...fresh].filter(([k, v]) => live.has(k) && live.get(k) !== v);
const lines = [`Compared ${fresh.size} things in the repository with ${live.size} on the live database.`];
const section = (title, items, show) => items.length && lines.push('', `== ${title} (${items.length})`, ...items.flatMap(show));
section('In the repository, missing from live', missing, ([k, v]) => [`- ${k}`, `    ${safe(v).slice(0, 700)}`]);
section('On live, not in the repository', extra, ([k, v]) => [`- ${k}`, `    ${safe(v).slice(0, 700)}`]);
section('Different', different, ([k, v]) => {
  const [repo, now] = around(v, live.get(k));
  return [`- ${k}`, `    repository: ${repo}`, `    live:       ${now}`];
});
// In full, so they can be copied into a migration exactly as they are.
const onlyLive = [...extra, ...different].map(([k]) => k).filter((k) => k.startsWith('function: ')).map((k) => k.slice(10));
if (onlyLive.length) {
  const source = query(process.env.LIVE ?? '', 'function-source.sql').filter((f) => onlyLive.includes(f.name));
  section('Full source of the functions on live that are extra or different', source, (f) => [safe(f.definition), '']);
}
const total = missing.length + extra.length + different.length;
lines.push('', total ? `${total} differences.` : 'They match.');
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n').slice(0, 900000)}\n\`\`\`\n`);
if (total) console.log(`::warning::The live database and the repository differ in ${total} places. They are listed in this step.`);
