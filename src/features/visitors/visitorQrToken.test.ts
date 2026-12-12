import { describe, expect, it } from 'vitest';
import { readVisitorQrToken } from './visitorQrToken';

const token = 'qr' + 'A'.repeat(20);
const origin = 'https://warga.example.test';

describe('readVisitorQrToken', () => {
  it.each([token, `/g/${token}`, `${origin}/g/${token}`])('extracts a valid visitor QR or manual code', (input) => {
    expect(readVisitorQrToken(input, origin)).toBe(token);
  });

  it.each([
    `https://other.example.test/g/${token}`, `${origin}/g/${token}/extra`,
    `${origin}/other/${token}`, 'wrong-code',
  ])('rejects invalid visitor codes and links', (input) => {
    expect(readVisitorQrToken(input, origin)).toBeNull();
  });
});
