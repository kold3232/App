// Catches the mistakes that are easy to make in a migration and expensive to
// find out about on the live database.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const problems = [];

// schema.sql is the record of everything run by hand before migrations. The
// live database never reads it again, so a change there would do nothing.
const FROZEN = '2402648b6094ff1597c46005a2119063a7ffb96467d080acce434a4e7bbde8fa';
const actual = createHash('sha256').update(readFileSync('supabase/schema.sql', 'utf8').replaceAll('\r\n', '\n')).digest('hex');
if (actual !== FROZEN) {
  problems.push('supabase/schema.sql was edited. It is history and is never run again. Put the change in a new file in supabase/migrations/ instead.');
}

const DANGEROUS = [
  [/\bdrop\s+table\b/i, 'deletes a whole table'],
  [/\bdrop\s+column\b/i, 'deletes a column and everything in it'],
  [/\btruncate\b/i, 'empties a table'],
  [/\bdelete\s+from\b/i, 'deletes rows'],
  [/\bdrop\s+schema\b/i, 'deletes a whole schema'],
  [/\brename\s+(column|to)\b/i, 'renames something that phones on the current app version still use'],
  [/\bdisable\s+row\s+level\s+security\b/i, 'lets anybody read the table'],
];
let last = '';
for (const file of readdirSync('supabase/migrations').sort()) {
  const at = `supabase/migrations/${file}`;
  if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(file)) {
    problems.push(`${at}: the name has to look like 20270131120000_what_it_does.sql`);
    continue;
  }
  if (file.slice(0, 14) === last) problems.push(`${at}: another migration has the same number`);
  last = file.slice(0, 14);
  const text = readFileSync(at, 'utf8');
  const code = text.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/^\s*(begin|commit|rollback)\s*(transaction|work)?\s*;/im.test(code)) {
    problems.push(`${at}: take out the begin/commit. Each migration already runs all-or-nothing, and this would break that.`);
  }
  const reason = /--\s*destructive-ok:\s*\S+/i.test(text);
  for (const [pattern, why] of DANGEROUS) {
    if (pattern.test(code) && !reason) {
      problems.push(`${at}: this ${why}. If that is really wanted, add a line saying why: -- destructive-ok: reason`);
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error(process.env.GITHUB_ACTIONS ? `::error::${p}` : `  x ${p}`);
  process.exit(1);
}
console.log('  fine');
