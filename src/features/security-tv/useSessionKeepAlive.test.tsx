import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionKeepAlive } from './useKioskScreen';

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), refreshSession: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: mocks.getSession, refreshSession: mocks.refreshSession } },
}));

const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

describe('session keep-alive for the TV', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.getSession.mockReset();
    mocks.refreshSession.mockReset().mockResolvedValue({ data: {}, error: null });
  });
  afterEach(() => vi.useRealTimers());

  it('renews a token that is about to expire, and leaves a fresh one alone', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { expires_at: inSeconds(120) } } });
    renderHook(() => useSessionKeepAlive());
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.refreshSession).toHaveBeenCalledTimes(1);

    mocks.refreshSession.mockClear();
    mocks.getSession.mockResolvedValue({ data: { session: { expires_at: inSeconds(3000) } } });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it('checks again every minute and when the network comes back', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { expires_at: inSeconds(3000) } } });
    renderHook(() => useSessionKeepAlive());
    await vi.advanceTimersByTimeAsync(0);
    const initial = mocks.getSession.mock.calls.length;

    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.getSession.mock.calls.length).toBe(initial + 1);

    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.getSession.mock.calls.length).toBe(initial + 2);
  });

  it('survives going offline without throwing', async () => {
    mocks.getSession.mockRejectedValue(new Error('network'));
    renderHook(() => useSessionKeepAlive());
    await expect(vi.advanceTimersByTimeAsync(60_000)).resolves.not.toThrow();
  });
});
