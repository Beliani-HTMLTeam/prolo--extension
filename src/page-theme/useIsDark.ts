import { useSyncExternalStore } from 'react';
import { DARK_CLASS } from './theme';

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Whether the page is shown dark now; false on every page without a dark version. For libraries with own themes. */
export const useIsDark = () =>
  useSyncExternalStore(subscribe, () => document.documentElement.classList.contains(DARK_CLASS));
