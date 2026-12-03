import { config } from '@/config/prolo';

export const SELLER_TO_SLUG = {
  "CHDE": "Beliani",
  "CHFR": "Beliani",
  "CHIT": "Beliani",
  "AT": "Beliani AT",
  "BENL": "Beliani BE",
  "BEFR": "Beliani BE",
  "CZ": "Beliani CZ",
  "DE": "Beliani DE",
  "DK": "Beliani DK",
  "FI": "Beliani FI",
  "FR": "Beliani FR",
  "HR": "Beliani HR",
  "HU": "Beliani HU",
  "IT": "Beliani IT",
  "NL": "Beliani NL",
  "NO": "Beliani NO",
  "PL": "Beliani PL",
  "PT": "Beliani PT",
  "RO": "Beliani RO",
  "SE": "Beliani SE",
  "SI": "Beliani SI",
  "SK": "Beliani SK",
  "ES": "Beliani SP",
  "UK": "Beliani UK",
};

export const LANG_TO_SLUG = {
  "CHDE": "german",
  "CHFR": "french",
  "CHIT": "italian",
  "AT": "germanDE",
  "BENL": "dutch",
  "BEFR": "french",
  "CZ": "czech",
  "DE": "germanDE",
  "DK": "danish",
  "FI": "finnish",
  "FR": "french",
  "HR": "croatian",
  "HU": "Hungarian",
  "IT": "italian",
  "NL": "dutch",
  "NO": "norsk",
  "PL": "polish",
  "PT": "portugal",
  "RO": "romanian",
  "SE": "swedish",
  "SI": "slovene",
  "SK": "slovak",
  "ES": "spanish",
  "UK": "english",
};

export const DEFAULT_SERVERS = [60, 64, 65, 67];
export const NL_SERVERS = [66];

export const SHOP_ENDPOINT = `${window.location.origin}${config.paths.shopContent}`;
export const NEWSLETTER_ENDPOINT = `${window.location.origin}${config.paths.newsEmail}`;
