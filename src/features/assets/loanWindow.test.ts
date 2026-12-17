import { describe, expect, it } from 'vitest';
import { clampReturn, latestReturn } from './loanWindow';

const TZ = 'Asia/Jakarta';

describe('latestReturn', () => {
  it('is the start plus the asset\'s maximum loan days, in the estate time zone', () => {
    expect(latestReturn('2027-01-10T08:00', 3, TZ)).toBe('2027-01-13T08:00');
  });

  it('crosses a month end', () => {
    expect(latestReturn('2027-01-30T20:30', 2, TZ)).toBe('2027-02-01T20:30');
  });

  it('is empty until a start is chosen', () => {
    expect(latestReturn('', 3, TZ)).toBe('');
    expect(latestReturn('bukan tanggal', 3, TZ)).toBe('');
  });
});

describe('clampReturn', () => {
  it('keeps a return date inside the window', () => {
    expect(clampReturn('2027-01-12T10:00', '2027-01-10T08:00', 3, TZ)).toBe('2027-01-12T10:00');
  });

  it('pulls a too-late return date back to the latest allowed', () => {
    expect(clampReturn('2027-01-20T10:00', '2027-01-10T08:00', 3, TZ)).toBe('2027-01-13T08:00');
  });

  it('clears a return date that is not after the start', () => {
    expect(clampReturn('2027-01-10T08:00', '2027-01-10T08:00', 3, TZ)).toBe('');
    expect(clampReturn('2027-01-09T08:00', '2027-01-10T08:00', 3, TZ)).toBe('');
  });

  it('clears the return date when the start is cleared', () => {
    expect(clampReturn('2027-01-12T10:00', '', 3, TZ)).toBe('');
  });

  it('leaves an empty return date empty', () => {
    expect(clampReturn('', '2027-01-10T08:00', 3, TZ)).toBe('');
  });
});
