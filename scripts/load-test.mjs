// Light load test (T4.10): runs scripts/load-test.sql against the LOCAL Supabase database and prints
// the measurements as a table. The SQL builds a synthetic estate inside a transaction that always
// rolls back, then this wrapper double-checks that nothing was left behind.
//
//   node scripts/load-test.mjs            # markdown table
//   node scripts/load-test.mjs --json     # machine-readable
//   ESTATES=30 node scripts/load-test.mjs # multi-estate mode: 30 synthetic estates (29 extra, smaller history)
//
// Environment:
//   ESTATES                 number of synthetic estates, 1-100 (default 1)
//   LOAD_TEST_DB_CONTAINER  Docker container running Postgres (default supabase_db_aplikasi_kelola_perumahan)
//   LOAD_TEST_DATABASE_URL  use a local psql binary instead of docker (host must be localhost/127.0.0.1)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sqlPath = resolve(import.meta.dirname, 'load-test.sql');
const asJson = process.argv.includes('--json');
const container = process.env.LOAD_TEST_DB_CONTAINER ?? 'supabase_db_aplikasi_kelola_perumahan';
const databaseUrl = process.env.LOAD_TEST_DATABASE_URL;
const estates = Number.parseInt(process.env.ESTATES ?? '1', 10);
if (!Number.isInteger(estates) || estates < 1 || estates > 100) {
  console.error('ESTATES must be an integer between 1 and 100.');
  process.exit(2);
}

// Hard stop: this script writes ~150,000 synthetic rows (rolled back) and must never touch a hosted database.
if (databaseUrl) {
  const host = new URL(databaseUrl).hostname;
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)) {
    console.error(`Refusing to run against non-local host "${host}".`);
    process.exit(2);
  }
} else if (!/^supabase_db_[a-z0-9_]+$/.test(container)) {
  console.error(`Refusing to run: "${container}" does not look like a local Supabase DB container.`);
  process.exit(2);
}

function psql(args, input) {
  const [command, base] = databaseUrl
    ? ['psql', [databaseUrl]]
    : ['docker', ['exec', '-i', container, 'psql', '-U', 'postgres']];
  const result = spawnSync(command, [...base, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
    input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    console.error(result.stderr || result.error?.message || 'psql failed');
    process.exit(1);
  }
  return result.stdout;
}

const started = Date.now();
const output = psql(['-P', 'pager=off', '-v', `estates=${estates}`], readFileSync(sqlPath, 'utf8'));
const rows = output
  .split('\n')
  .filter((line) => line.startsWith('RESULT|'))
  .map((line) => {
    const [, scenario, metric, value, detail] = line.split('|');
    return { scenario, metric, value: Number(value), detail: detail ?? '' };
  });

const leftover = psql(
  [
    '-t',
    '-A',
    '-c',
    "select (select count(*) from public.estates where short_code ~ '^LOAD[TX]') + (select count(*) from auth.users where email like '%@loadtest.invalid')",
  ],
  '',
).trim();
if (leftover !== '0') {
  console.error(`Synthetic data was not rolled back (found ${leftover} rows). Clean it up manually.`);
  process.exit(1);
}

// NFR-02: list queries p95 <= 100 ms on 5 years of data. The dashboard is held to the same bar.
const LIMIT_MS = 100;
const p95Rows = rows.filter(
  (row) => row.metric.endsWith('p95 (ms)') && ['dashboard_5y', 'lists_nfr02', 'estates_baseline', 'estates_n'].includes(row.scenario),
);
const failing = p95Rows.filter((row) => row.value > LIMIT_MS);

if (asJson) {
  console.log(JSON.stringify({ elapsed_ms: Date.now() - started, limit_ms: LIMIT_MS, rows, failing }, null, 2));
} else {
  console.log('| Scenario | Metric | Value | Detail |');
  console.log('|---|---|---:|---|');
  for (const row of rows) {
    console.log(`| ${row.scenario} | ${row.metric} | ${row.value} | ${row.detail} |`);
  }
  console.log(`\nWall time ${((Date.now() - started) / 1000).toFixed(1)} s, ${estates} synthetic estate(s). Synthetic data rolled back.`);
  console.log(
    failing.length === 0
      ? `NFR-02: all ${p95Rows.length} measured p95 values are <= ${LIMIT_MS} ms.`
      : `NFR-02 FAILED: ${failing.map((row) => `${row.metric}=${row.value}`).join(', ')}`,
  );
}
process.exit(failing.length === 0 ? 0 : 1);
