import { describe, expect, it } from 'vitest';
import { hasBoardWorkspace, landingPathFor } from './navigation';

describe('landingPathFor', () => {
  it('starts residents at the home page, board members at the admin dashboard and guards at security', () => {
    expect(landingPathFor(['warga'])).toBe('/');
    expect(landingPathFor(['super_admin'])).toBe('/admin');
    expect(landingPathFor(['bendahara', 'sekretaris'])).toBe('/admin');
    expect(landingPathFor(['security'])).toBe('/security');
  });

  it('keeps the resident home for someone who is both a resident and a board member', () => {
    expect(landingPathFor(['warga', 'ketua_rt'])).toBe('/');
  });

  it('falls back to the home page without roles', () => {
    expect(landingPathFor([])).toBe('/');
  });
});

describe('hasBoardWorkspace', () => {
  it('is true for board roles only', () => {
    expect(hasBoardWorkspace(['koordinator_security'])).toBe(true);
    expect(hasBoardWorkspace(['warga', 'security'])).toBe(false);
  });
});
