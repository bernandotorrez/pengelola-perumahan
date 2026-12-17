/**
 * Which camera previews may play right now. A live stream costs data, battery and a connection, so only a couple of
 * previews play at the same time; the rest wait for a tap or for a slot to free up.
 */
export const LIVE_SLOT_LIMIT = 2;

const holders = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

/** Takes a slot for `id`. `force` is for a viewer who tapped play: it may go over the limit. */
export function acquireSlot(id: string, force = false): boolean {
  if (holders.has(id)) return true;
  if (!force && holders.size >= LIVE_SLOT_LIMIT) return false;
  holders.add(id);
  changed();
  return true;
}

export function holdsSlot(id: string): boolean {
  return holders.has(id);
}

export function releaseSlot(id: string) {
  if (holders.delete(id)) changed();
}

export function subscribeSlots(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function slotVersion(): number {
  return version;
}

/** For tests. */
export function resetSlots() {
  holders.clear();
  listeners.clear();
  version = 0;
}
