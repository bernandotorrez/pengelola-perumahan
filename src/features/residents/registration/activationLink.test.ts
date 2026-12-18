import { describe, expect, it } from 'vitest';
import { buildActivationLink, buildWhatsAppUrl, readActivationToken } from './activationLink';

const token = 'Ab1_-'.repeat(8) + 'xyz';

describe('activation link', () => {
  it('puts the token in the fragment only', () => {
    const link = buildActivationLink('https://kir2.satupagar.web.id', token);
    expect(link).toBe(`https://kir2.satupagar.web.id/aktivasi#t=${token}`);
    expect(new URL(link).search).toBe('');
  });

  it('reads the token back and rejects anything malformed', () => {
    expect(readActivationToken(`#t=${token}`)).toBe(token);
    expect(readActivationToken('')).toBeNull();
    expect(readActivationToken('#t=short')).toBeNull();
    expect(readActivationToken(`#x=${token}`)).toBeNull();
  });

  it('builds a wa.me link with an encoded message', () => {
    const url = new URL(buildWhatsAppUrl('6281234567890', 'Halo & selamat\nhttps://a.id/aktivasi#t=abc'));
    expect(url.origin + url.pathname).toBe('https://wa.me/6281234567890');
    expect(url.searchParams.get('text')).toBe('Halo & selamat\nhttps://a.id/aktivasi#t=abc');
    expect(url.search).not.toContain('#');
  });
});
