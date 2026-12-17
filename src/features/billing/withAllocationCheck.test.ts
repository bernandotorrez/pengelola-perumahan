import { describe, expect, it } from 'vitest';
import { withAllocationCheck } from './withAllocationCheck';

const item = (amount: number, allocated: number[], status: 'valid' | 'review' | 'queued' = 'valid') => ({
  amount,
  allocations: allocated.map((a) => ({ amount: a })),
  ai_check: { status, reason: null, result: null, checked_at: null, model: null },
});

describe('withAllocationCheck', () => {
  it('turns Valid into a review when the transfer is less than the bills it should pay', () => {
    const out = withAllocationCheck(item(90000, [150000]));
    expect(out.ai_check.status).toBe('review');
    expect(out.ai_check.reason).toMatch(/Rp\s*90\.000 kurang dari tagihan yang dipilih Rp\s*150\.000/);
  });

  it('keeps Valid when the transfer covers the bills exactly or more (extra becomes deposit)', () => {
    expect(withAllocationCheck(item(150000, [150000])).ai_check.status).toBe('valid');
    expect(withAllocationCheck(item(150347, [150000])).ai_check.status).toBe('valid');
    expect(withAllocationCheck(item(300000, [100000, 150000])).ai_check.status).toBe('valid');
  });

  it('sums several bills', () => {
    expect(withAllocationCheck(item(200000, [100000, 150000])).ai_check.status).toBe('review');
  });

  it('leaves every other status, a missing check, and a payment without bills alone', () => {
    expect(withAllocationCheck(item(90000, [150000], 'review')).ai_check.reason).toBeNull();
    expect(withAllocationCheck(item(90000, [150000], 'queued')).ai_check.status).toBe('queued');
    const none = { amount: 90000, allocations: [{ amount: 150000 }], ai_check: null };
    expect(withAllocationCheck(none)).toBe(none);
    expect(withAllocationCheck(item(90000, [])).ai_check.status).toBe('valid');
  });
});
