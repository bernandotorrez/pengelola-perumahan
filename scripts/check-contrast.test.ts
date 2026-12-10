import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './check-contrast';
import { CONTRAST_PAIRS } from './contrast-pairs';

describe('WCAG contrast tokens', () => {
  it('computes expected contrast ratios from design doc', () => {
    expect(contrastRatio('#0B7A64', '#FFFFFF')).toBeCloseTo(5.27, 1);
    expect(contrastRatio('#7D8983', '#FAF8F5')).toBeCloseTo(3.43, 1);
  });

  it('meets minimum contrast ratios for all token pairs', () => {
    for (const pair of CONTRAST_PAIRS) {
      expect(contrastRatio(pair.fg, pair.bg), pair.name).toBeGreaterThanOrEqual(pair.min);
    }
  });

  it('ensures every hex in CONTRAST_PAIRS exists in src/styles/tokens.css', () => {
    const tokensCss = readFileSync(resolve(import.meta.dirname, '../src/styles/tokens.css'), 'utf8')
      .toLowerCase();
    for (const pair of CONTRAST_PAIRS) {
      expect(tokensCss, `${pair.name} fg ${pair.fg}`).toContain(pair.fg.toLowerCase());
      expect(tokensCss, `${pair.name} bg ${pair.bg}`).toContain(pair.bg.toLowerCase());
    }
  });
});
