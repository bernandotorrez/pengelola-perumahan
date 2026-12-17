import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireSlot, holdsSlot, LIVE_SLOT_LIMIT, releaseSlot, resetSlots, slotVersion, subscribeSlots } from './liveSlots';

describe('live preview slots', () => {
  beforeEach(() => resetSlots());

  it('lets only a few previews play at once', () => {
    for (let i = 0; i < LIVE_SLOT_LIMIT; i += 1) expect(acquireSlot(`cam-${i}`)).toBe(true);
    expect(acquireSlot('one-too-many')).toBe(false);
  });

  it('gives a slot to someone who already holds one without using another', () => {
    expect(acquireSlot('a')).toBe(true);
    expect(acquireSlot('a')).toBe(true);
    for (let i = 1; i < LIVE_SLOT_LIMIT; i += 1) expect(acquireSlot(`cam-${i}`)).toBe(true);
    expect(acquireSlot('late')).toBe(false);
  });

  it('frees a slot for the next preview when one is released', () => {
    for (let i = 0; i < LIVE_SLOT_LIMIT; i += 1) acquireSlot(`cam-${i}`);
    expect(acquireSlot('waiting')).toBe(false);
    releaseSlot('cam-0');
    expect(acquireSlot('waiting')).toBe(true);
  });

  it('lets a viewer who asked to play go over the limit', () => {
    for (let i = 0; i < LIVE_SLOT_LIMIT; i += 1) acquireSlot(`cam-${i}`);
    expect(acquireSlot('asked', true)).toBe(true);
  });

  it('tells subscribers when a slot is freed, so a waiting preview can try again', () => {
    const listener = vi.fn();
    const stop = subscribeSlots(listener);
    acquireSlot('a');
    const before = slotVersion();
    releaseSlot('a');
    expect(listener).toHaveBeenCalled();
    expect(slotVersion()).toBeGreaterThan(before);
    stop();
    listener.mockClear();
    acquireSlot('b');
    releaseSlot('b');
    expect(listener).not.toHaveBeenCalled();
  });

  it('says who holds a slot', () => {
    acquireSlot('a');
    expect(holdsSlot('a')).toBe(true);
    expect(holdsSlot('b')).toBe(false);
    releaseSlot('a');
    expect(holdsSlot('a')).toBe(false);
  });

  it('ignores a release by someone who holds nothing', () => {
    const listener = vi.fn();
    subscribeSlots(listener);
    releaseSlot('nobody');
    expect(listener).not.toHaveBeenCalled();
  });
});
