// Reads every table, column and function the app and the server functions ask
// for, and checks each one is still in the database. This is what catches a
// change that is perfectly good SQL and breaks a screen.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ask = (sql) => execFileSync('psql', ['-X', '-At', '-F', '\t', '-c', sql], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
const tables = new Map();
for (const line of ask("select table_name, column_name from information_schema.columns where table_schema = 'public'")) {
  const [t, c] = line.split('\t');
  if (!tables.has(t)) tables.set(t, new Set());
  tables.get(t).add(c);
}
const functions = new Set(ask("select proname from pg_proc where pronamespace = 'public'::regnamespace"));

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    if (statSync(at).isDirectory()) walk(at);
    else if (/\.tsx?$/.test(name)) files.push(at);
  }
};
walk('src');
walk('supabase/functions');

const problems = [];
let checked = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const line = (i) => text.slice(0, i).split('\n').length;
  const need = (i, table, column) => {
    checked++;
    if (!tables.get(table)?.has(column)) problems.push([file, line(i), `asks for ${table}.${column}, which is not in the database`]);
  };

  for (const m of text.matchAll(/\.rpc\(\s*'(\w+)'/g)) {
    checked++;
    if (!functions.has(m[1])) problems.push([file, line(m.index), `calls ${m[1]}(), which is not in the database`]);
  }

  const froms = [...text.matchAll(/(storage\s*)?\.from\(\s*'([\w-]+)'\s*\)/g)];
  froms.forEach((m, k) => {
    if (m[1]) return; // a storage bucket, not a table
    const table = m[2];
    checked++;
    if (!tables.has(table)) {
      problems.push([file, line(m.index), `uses the table ${table}, which is not in the database`]);
      return;
    }
    // The rest of this one query: up to the end of the statement or the next.
    const start = m.index + m[0].length;
    let rest = text.slice(start, froms[k + 1]?.index ?? start + 3000);
    const stop = rest.search(/;\s*\n|\n\s*\n/);
    if (stop >= 0) rest = rest.slice(0, stop);
    for (const s of rest.matchAll(/\.select\(\s*(['"`])([^'"`]*)\1/g)) {
      // A list of columns kept in a constant and shared between queries.
      const wanted = s[2].replace(/\$\{(\w+)\}/g, (all, name) => text.match(new RegExp(`const ${name}\\s*=\\s*'([^']*)'`))?.[1] ?? all);
      if (/[()]/.test(wanted)) continue; // joins are beyond this
      for (const c of wanted.split(',').map((x) => x.trim()).filter((x) => x && x !== '*')) need(start + s.index, table, c.split(':').pop());
    }
    for (const s of rest.matchAll(/\.(?:eq|neq|in|is|gt|gte|lt|lte|order|like|ilike)\(\s*'(\w+)'/g)) need(start + s.index, table, s[1]);
    for (const s of rest.matchAll(/\.(?:insert|update|upsert)\(\s*\{([^{}]*)\}/g)) {
      // Values can hold lists and calls with commas of their own.
      const keys = s[1].replace(/\/\/.*$/gm, '').replace(/\([^()]*\)|\[[^\[\]]*\]/g, '');
      for (const c of keys.matchAll(/(?:^|,)\s*([a-z_]\w*)\s*(?=[:,]|$)/gi)) need(start + s.index, table, c[1]);
    }
  });
}

if (problems.length) {
  for (const [f, l, p] of problems) console.error(process.env.GITHUB_ACTIONS ? `::error file=${f},line=${l}::This ${p}` : `  x ${f}:${l} ${p}`);
  process.exit(1);
}
console.log(`  ${checked} things the app relies on, all there`);
