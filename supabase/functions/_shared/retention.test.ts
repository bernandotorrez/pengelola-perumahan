import { describe, expect, it } from 'vitest';
import { deletablePaths, isAttendancePhotoPath, secretMatches } from './retention.ts';

const estate = '00000000-0000-0000-0000-000000000001';
const shift = 'ad720000-0000-4000-8000-000000000101';
const photo = 'ad720000-0000-4000-8000-000000000201';

describe('isAttendancePhotoPath', () => {
  it('accepts estate/shift/photo paths with an image extension', () => {
    expect(isAttendancePhotoPath(`${estate}/${shift}/${photo}.jpg`)).toBe(true);
    expect(isAttendancePhotoPath(`${estate}/${shift}/${photo}.png`)).toBe(true);
    expect(isAttendancePhotoPath(`${estate}/${shift}/${photo}.webp`)).toBe(true);
  });

  it('rejects visitor photos, traversal, extra segments and non-strings', () => {
    expect(isAttendancePhotoPath(`${estate}/2026-12/${photo}.jpg`)).toBe(false);
    expect(isAttendancePhotoPath(`${estate}/${shift}/../${photo}.jpg`)).toBe(false);
    expect(isAttendancePhotoPath(`${estate}/${shift}/${photo}.jpg/extra`)).toBe(false);
    expect(isAttendancePhotoPath(`${estate}/${shift}/${photo}.gif`)).toBe(false);
    expect(isAttendancePhotoPath('../../etc/passwd')).toBe(false);
    expect(isAttendancePhotoPath(undefined)).toBe(false);
    expect(isAttendancePhotoPath(42)).toBe(false);
  });
});

describe('deletablePaths', () => {
  it('keeps well-formed unique paths and drops everything else', () => {
    const good = `${estate}/${shift}/${photo}.jpg`;
    expect(
      deletablePaths([
        { object_path: good },
        { object_path: good },
        { object_path: `${estate}/2026-12/${photo}.jpg` },
        { object_path: null },
        { other: 'x' },
        null,
        'text',
      ]),
    ).toEqual([good]);
  });

  it('returns an empty list when the queue answer is not an array', () => {
    expect(deletablePaths(null)).toEqual([]);
    expect(deletablePaths({ object_path: 'x' })).toEqual([]);
  });
});

describe('secretMatches', () => {
  it('matches only the exact secret', () => {
    expect(secretMatches('s3cret', 's3cret')).toBe(true);
    expect(secretMatches('s3cret', 's3cre')).toBe(false);
    expect(secretMatches('s3cret', 's3cretX')).toBe(false);
    expect(secretMatches('s3cret', 'S3CRET')).toBe(false);
  });

  it('refuses when either side is missing or empty', () => {
    expect(secretMatches(undefined, 'x')).toBe(false);
    expect(secretMatches('', '')).toBe(false);
    expect(secretMatches('x', null)).toBe(false);
  });
});
