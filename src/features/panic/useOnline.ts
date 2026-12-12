import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function readOnline() {
  return navigator.onLine;
}

export function useOnline() {
  return useSyncExternalStore(subscribe, readOnline, () => true);
}
