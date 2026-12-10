import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { parseUnitsCsv } from '../src/features/structure/csvImport';

async function main() {
  const csvPath = process.argv[2];
  const url = process.env.SUPABASE_URL;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!csvPath || !url || !anonKey || !email || !password) {
    console.error(
      'Usage: SUPABASE_URL=... SUPABASE_ANON_KEY=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/import-units.ts <file.csv>',
    );
    process.exit(1);
  }

  const raw = await readFile(csvPath, 'utf8');
  const parsed = parseUnitsCsv(raw);
  if (parsed.errors.length > 0) {
    console.error('CSV validation errors:', parsed.errors);
    process.exit(1);
  }

  const client = createClient(url, anonKey);
  const { error: authError } = await client.auth.signInWithPassword({ email, password });
  if (authError) {
    console.error('Sign-in failed:', authError.message);
    process.exit(1);
  }

  const { data, error } = await client.rpc('bulk_import_units', {
    p_rows: parsed.rows as unknown as never,
  });
  if (error) {
    console.error('Import failed (ensure super_admin account uses AAL2 if required):', error.message);
    process.exit(1);
  }

  console.log('Imported units:', data);
}

void main();
