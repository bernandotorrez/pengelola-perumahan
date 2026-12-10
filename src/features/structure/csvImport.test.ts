import { describe, expect, it } from 'vitest';
import { parseUnitsCsv } from './csvImport';

describe('parseUnitsCsv', () => {
  it('parses valid unit CSV rows and flags duplicates or invalid fields', () => {
    const csv = [
      'rt_number,block_code,unit_number,occupancy_status,billing_party,is_billable',
      '1,A,1,owner_occupied,owner,true',
      '1,A,1,vacant,owner,false',
      '105,B,2,rented,tenant,true',
      '2,C,12A,renovation,tenant,tidak',
    ].join('\n');

    const result = parseUnitsCsv(csv);
    expect(result.rows).toEqual([
      {
        rt_number: 1,
        block_code: 'A',
        unit_number: '1',
        occupancy_status: 'owner_occupied',
        billing_party: 'owner',
        is_billable: true,
      },
      {
        rt_number: 2,
        block_code: 'C',
        unit_number: '12A',
        occupancy_status: 'renovation',
        billing_party: 'tenant',
        is_billable: false,
      },
    ]);
    expect(result.errors).toHaveLength(2);
  });

  it('parses and validates 500 units well within 500ms budget', () => {
    const lines = ['rt_number,block_code,unit_number,occupancy_status,billing_party,is_billable'];
    for (let i = 1; i <= 500; i += 1) {
      const rt = ((i - 1) % 3) + 1;
      const block = String.fromCharCode(65 + ((i - 1) % 6));
      lines.push(`${rt},${block},${i},owner_occupied,owner,true`);
    }

    const start = performance.now();
    const result = parseUnitsCsv(lines.join('\n'));
    const elapsedMs = performance.now() - start;

    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(500);
    expect(elapsedMs).toBeLessThan(500);
  });
});
