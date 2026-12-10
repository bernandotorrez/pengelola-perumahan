import { describe, expect, it } from 'vitest';
import { formatRupiahInput, parseRupiahInput } from './money';

describe('money helpers', () => {
  it('parses rupiah formatted strings to integer', () => {
    expect(parseRupiahInput('150.000')).toBe(150000);
    expect(parseRupiahInput('Rp 1.250.000')).toBe(1250000);
    expect(parseRupiahInput('')).toBeNull();
    expect(parseRupiahInput('abc')).toBeNull();
  });

  it('formats integers for MoneyInput display', () => {
    expect(formatRupiahInput(150000)).toBe('150.000');
    expect(formatRupiahInput(null)).toBe('');
  });
});
