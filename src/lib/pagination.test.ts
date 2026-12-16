import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, likePattern, pageRange, totalPages } from './pagination';

describe('pageRange', () => {
  it('maps a 1-based page to an inclusive row range', () => {
    expect(pageRange(1, 10)).toEqual({ from: 0, to: 9 });
    expect(pageRange(3, 25)).toEqual({ from: 50, to: 74 });
  });
});

describe('totalPages', () => {
  it('is at least one and rounds up', () => {
    expect(totalPages(0, 10)).toBe(1);
    expect(totalPages(95, 10)).toBe(10);
    expect(totalPages(100, 10)).toBe(10);
    expect(totalPages(101, 10)).toBe(11);
  });
});

describe('page size options', () => {
  it('offers 10, 25, 50 and 100 with 10 as the default', () => {
    expect([...PAGE_SIZES]).toEqual([10, 25, 50, 100]);
    expect(DEFAULT_PAGE_SIZE).toBe(10);
  });
});

describe('likePattern', () => {
  it('wraps the text and escapes the pattern characters so they match literally', () => {
    expect(likePattern('C-12')).toBe('%C-12%');
    expect(likePattern('a_b%c')).toBe('%a\\_b\\%c%');
    expect(likePattern('back\\slash')).toBe('%back\\\\slash%');
  });

  it('drops the characters that would break a PostgREST or-filter and tidies spaces', () => {
    expect(likePattern(' a_b%c,(d) ')).toBe('%a\\_b\\%c d%');
  });

  it('returns null for blank input', () => {
    expect(likePattern('   ')).toBeNull();
    expect(likePattern('')).toBeNull();
    expect(likePattern(',()')).toBeNull();
  });
});
