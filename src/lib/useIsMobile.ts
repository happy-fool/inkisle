import { useSyncExternalStore } from 'react';

const narrow = typeof window === 'undefined'
  ? null
  : window.matchMedia('(max-width: 767.98px)');

function subscribe(onChange: () => void) {
  narrow?.addEventListener('change', onChange);
  return () => narrow?.removeEventListener('change', onChange);
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => narrow?.matches ?? false, () => false);
}
