import type { Database } from '@/lib/database.types';

export type OccupancyStatus = Database['public']['Enums']['occupancy_status'];
export type BillingParty = Database['public']['Enums']['billing_party'];

export interface UnitImportRow {
  rt_number: number;
  block_code: string;
  unit_number: string;
  occupancy_status: OccupancyStatus;
  billing_party: BillingParty;
  is_billable: boolean;
}

export interface CsvParseError {
  line: number;
  message: string;
}

export interface CsvParseResult {
  rows: UnitImportRow[];
  errors: CsvParseError[];
}

const VALID_OCCUPANCY = new Set<OccupancyStatus>([
  'owner_occupied',
  'rented',
  'vacant',
  'renovation',
  'not_handed_over',
]);

const VALID_BILLING_PARTY = new Set<BillingParty>(['owner', 'tenant']);

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? '';
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseUnitsCsv(csvText: string): CsvParseResult {
  const rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { rows: [], errors: [{ line: 1, message: 'File CSV kosong.' }] };
  }

  const headerParts = splitCsvLine(rawLines[0] ?? '').map((h) => h.toLowerCase());
  const rtIdx = headerParts.indexOf('rt_number');
  const blockIdx = headerParts.indexOf('block_code');
  const unitIdx = headerParts.indexOf('unit_number');
  const occIdx = headerParts.indexOf('occupancy_status');
  const partyIdx = headerParts.indexOf('billing_party');
  const billableIdx = headerParts.indexOf('is_billable');

  if (rtIdx === -1 || blockIdx === -1 || unitIdx === -1) {
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message: 'Header wajib memuat kolom: rt_number, block_code, unit_number.',
        },
      ],
    };
  }

  const rows: UnitImportRow[] = [];
  const errors: CsvParseError[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < rawLines.length; i += 1) {
    const lineNum = i + 1;
    const cols = splitCsvLine(rawLines[i] ?? '');
    const rtNumber = Number.parseInt(cols[rtIdx] ?? '', 10);
    const blockCode = (cols[blockIdx] ?? '').toUpperCase();
    const unitNumber = (cols[unitIdx] ?? '').toUpperCase();

    if (!Number.isInteger(rtNumber) || rtNumber < 1 || rtNumber > 99) {
      errors.push({ line: lineNum, message: `Baris ${lineNum}: rt_number harus 1..99.` });
      continue;
    }
    if (!/^[A-Z0-9]{1,6}$/.test(blockCode)) {
      errors.push({
        line: lineNum,
        message: `Baris ${lineNum}: block_code '${blockCode}' tidak valid.`,
      });
      continue;
    }
    if (!/^[0-9]{1,4}[A-Z]?$/.test(unitNumber)) {
      errors.push({
        line: lineNum,
        message: `Baris ${lineNum}: unit_number '${unitNumber}' tidak valid.`,
      });
      continue;
    }

    const key = `${blockCode}-${unitNumber}`;
    if (seen.has(key)) {
      errors.push({ line: lineNum, message: `Baris ${lineNum}: duplikat unit ${key}.` });
      continue;
    }
    seen.add(key);

    const rawOcc = (occIdx >= 0 ? cols[occIdx] : '') || 'owner_occupied';
    if (!VALID_OCCUPANCY.has(rawOcc as OccupancyStatus)) {
      errors.push({
        line: lineNum,
        message: `Baris ${lineNum}: occupancy_status '${rawOcc}' tidak dikenali.`,
      });
      continue;
    }

    const rawParty = (partyIdx >= 0 ? cols[partyIdx] : '') || 'owner';
    if (!VALID_BILLING_PARTY.has(rawParty as BillingParty)) {
      errors.push({
        line: lineNum,
        message: `Baris ${lineNum}: billing_party '${rawParty}' harus owner atau tenant.`,
      });
      continue;
    }

    const rawBillable = (billableIdx >= 0 ? cols[billableIdx]?.toLowerCase() : '') || 'true';
    const isBillable = rawBillable !== 'false' && rawBillable !== '0' && rawBillable !== 'tidak';

    rows.push({
      rt_number: rtNumber,
      block_code: blockCode,
      unit_number: unitNumber,
      occupancy_status: rawOcc as OccupancyStatus,
      billing_party: rawParty as BillingParty,
      is_billable: isBillable,
    });
  }

  return { rows, errors };
}
