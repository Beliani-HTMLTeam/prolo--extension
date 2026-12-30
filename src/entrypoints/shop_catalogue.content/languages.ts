import { capitalize } from './model';

const SHORT_NAMES: Record<string, string> = {
  belarusian: 'BY',
  bulgarian: 'BG',
  croatian: 'HR',
  czech: 'CZ',
  danish: 'DK',
  dutch: 'NL',
  english: 'EN',
  finnish: 'FI',
  french: 'FR',
  german: 'DE',
  germande: 'DEDE',
  greek: 'GR',
  hungarian: 'HU',
  italian: 'IT',
  norsk: 'NO',
  polish: 'PL',
  portugal: 'PT',
  romanian: 'RO',
  russian: 'RU',
  serbian: 'RS',
  slovak: 'SK',
  slovene: 'SI',
  spanish: 'ES',
  swedish: 'SE',
  turkish: 'TR',
  ukrainian: 'UA',
};

export const getShortName = (code: string) => SHORT_NAMES[code.toLowerCase()] ?? code.slice(0, 2).toUpperCase();

/** `germanDE` → `German DE`. */
export const getLanguageName = (code: string) => capitalize(code.replace(/([a-z])([A-Z])/g, '$1 $2'));
