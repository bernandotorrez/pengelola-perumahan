import { describe, expect, it } from 'vitest';
import { choosePlayback, errorDetail } from './playback';

describe('choosePlayback', () => {
  it('lets Safari and iPhone play HLS themselves, even when hls.js could run there too', () => {
    expect(choosePlayback({ native: true, hlsJs: true })).toBe('native');
    expect(choosePlayback({ native: true, hlsJs: false })).toBe('native');
  });

  it('uses hls.js where the browser cannot play HLS (Firefox, most Chrome)', () => {
    expect(choosePlayback({ native: false, hlsJs: true })).toBe('hlsjs');
  });

  it('gives up when neither works', () => {
    expect(choosePlayback({ native: false, hlsJs: false })).toBe('none');
  });
});

describe('errorDetail', () => {
  it('keeps a short machine code a person can read out when asking for help', () => {
    expect(errorDetail('manifestLoadError')).toBe('manifestLoadError');
    expect(errorDetail('media-4')).toBe('media-4');
  });

  it('drops anything else', () => {
    expect(errorDetail('')).toBeUndefined();
    expect(errorDetail(undefined)).toBeUndefined();
    expect(errorDetail('a'.repeat(80))).toBeUndefined();
    expect(errorDetail('<img src=x onerror=alert(1)>')).toBeUndefined();
    expect(errorDetail('https://pub2.hk-opt.com/a.m3u8')).toBeUndefined();
  });
});
