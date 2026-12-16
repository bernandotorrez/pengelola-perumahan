import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startUpdateChecks } from './swUpdateChecks';

function fakeRegistration(installing: ServiceWorker | null = null) {
  return { update: vi.fn(async () => undefined), installing } as unknown as ServiceWorkerRegistration & {
    update: ReturnType<typeof vi.fn>;
  };
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('startUpdateChecks', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    setVisibility('visible');
  });

  it('looks for a new version every few minutes, not once an hour', () => {
    const reg = fakeRegistration();
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(5 * 60_000);
    expect(reg.update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000);
    expect(reg.update).toHaveBeenCalledTimes(2);
    stop();
  });

  it('checks as soon as the tab comes back to the front', () => {
    const reg = fakeRegistration();
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    setVisibility('visible');
    expect(reg.update).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not check while the tab is hidden', () => {
    const reg = fakeRegistration();
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    setVisibility('hidden');
    vi.advanceTimersByTime(10 * 60_000);
    expect(reg.update).not.toHaveBeenCalled();
    stop();
  });

  it('checks when the connection comes back', () => {
    const reg = fakeRegistration();
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event('online'));
    expect(reg.update).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not check twice within the minimum gap (rapid tab switching)', () => {
    const reg = fakeRegistration();
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(60_000);
    setVisibility('visible');
    setVisibility('visible');
    vi.advanceTimersByTime(10_000);
    setVisibility('visible');
    expect(reg.update).toHaveBeenCalledTimes(1);
    stop();
  });

  it('skips the check while offline or while a new version is already installing', () => {
    const reg = fakeRegistration({} as ServiceWorker);
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(5 * 60_000);
    expect(reg.update).not.toHaveBeenCalled();
    stop();

    const reg2 = fakeRegistration();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const stop2 = startUpdateChecks(reg2, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(5 * 60_000);
    expect(reg2.update).not.toHaveBeenCalled();
    stop2();
  });

  it('swallows a failed check and stops listening after cleanup', async () => {
    const reg = fakeRegistration();
    reg.update.mockRejectedValueOnce(new Error('network'));
    const stop = startUpdateChecks(reg, { intervalMs: 5 * 60_000, minGapMs: 30_000 });
    vi.advanceTimersByTime(5 * 60_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(reg.update).toHaveBeenCalledTimes(1);
    stop();
    vi.advanceTimersByTime(60 * 60_000);
    window.dispatchEvent(new Event('online'));
    expect(reg.update).toHaveBeenCalledTimes(1);
  });
});
