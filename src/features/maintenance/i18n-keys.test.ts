import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import id from '@/locales/id.json';

const FEATURES = ['facilities', 'maintenance', 'vendors'];
const KEY_PATTERN = /\bt\(\s*['"]([a-z_]+(?:\.[a-z_]+)+)['"]/g;
const TERNARY_PATTERN = /\?\s*['"]([a-z_]+\.[a-z_.]+)['"]\s*:\s*['"]([a-z_]+\.[a-z_.]+)['"]/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

function has(key: string): boolean {
  let node: unknown = id;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}

describe('facility, maintenance and vendor translations', () => {
  const root = join(import.meta.dirname, '..');
  const keys = new Set<string>();
  for (const feature of FEATURES) {
    for (const file of sources(join(root, feature))) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(KEY_PATTERN)) keys.add(match[1] ?? '');
      for (const match of text.matchAll(TERNARY_PATTERN)) {
        keys.add(match[1] ?? '');
        keys.add(match[2] ?? '');
      }
    }
  }

  it('finds the keys in the source', () => {
    expect(keys.size).toBeGreaterThan(100);
  });

  it('has an Indonesian string for every literal key', () => {
    expect([...keys].filter((key) => !has(key))).toEqual([]);
  });

  it('translates every database error these RPCs can raise', () => {
    const raised = [
      'maintenance.invalid_input', 'maintenance.invalid_reference', 'maintenance.invalid_photo',
      'maintenance.ticket_closed', 'maintenance.invalid_status', 'maintenance.note_required',
      'maintenance.schedule_required', 'maintenance.report_not_convertible',
      'maintenance.expense_unavailable', 'maintenance.expense_exists', 'vendors.invalid_bank_account',
      'vendors.invalid_rating', 'vendors.rating_unavailable', 'common.invalid_input', 'common.not_found',
    ];
    expect(raised.filter((key) => !has(key))).toEqual([]);
  });

  it('labels every enum value the screens render', () => {
    const enums: Record<string, string[]> = {
      'facilities.types': ['park', 'road', 'street_light', 'drainage', 'security_post', 'community_hall', 'field', 'gate', 'water_pump', 'waste_bin', 'other'],
      'status.facility': ['good', 'needs_attention', 'broken'],
      'status.ticket': ['open', 'scheduled', 'in_progress', 'done', 'cancelled'],
      'status.priority': ['low', 'medium', 'high', 'urgent'],
      'maintenance.intervals': ['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'],
      'maintenance.actions': ['scheduled', 'in_progress', 'done', 'cancelled'],
      'vendors.categories': ['cleaning', 'security', 'electrical', 'landscaping', 'building_repair', 'waste_collection', 'water', 'other'],
      'status.vendor': ['active', 'inactive', 'blocked'],
      'status.contract': ['draft', 'active', 'expired', 'terminated'],
    };
    const missing = Object.entries(enums).flatMap(([prefix, values]) =>
      values.map((value) => `${prefix}.${value}`).filter((key) => !has(key)),
    );
    expect(missing).toEqual([]);
  });
});
