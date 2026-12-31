/** Light or dark, one choice for all rebuilt pages. Also used at `document_start`: no libraries here. */

const DARK_KEY = 'prolo.dark';
/** On `<html>`; the colours are in dark.scss. */
export const DARK_CLASS = 'prolo-dark';

export function readDark(): boolean {
  try {
    return localStorage.getItem(DARK_KEY) === '1';
  } catch {
    return false;
  }
}

export const applyDark = (dark: boolean) => document.documentElement.classList.toggle(DARK_CLASS, dark);

export function saveDark(dark: boolean) {
  applyDark(dark);
  try {
    if (dark) localStorage.setItem(DARK_KEY, '1');
    else localStorage.removeItem(DARK_KEY);
  } catch {
    // storage blocked: the choice is lost with the next page
  }
}

/** The choice made in another tab. */
export function watchDark(onChange: (dark: boolean) => void): () => void {
  const onStorage = ({ key }: StorageEvent) => {
    // null: the whole storage was cleared
    if (key === DARK_KEY || key === null) onChange(readDark());
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
