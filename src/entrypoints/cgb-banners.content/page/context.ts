import { createContext, useContext } from 'react';
import type { NativeForm } from './native';
import type { BannerPage } from './parse';

export type Banner = { form: HTMLFormElement; native: NativeForm; page: BannerPage; saving: boolean };

export const BannerContext = createContext<Banner | null>(null);

export function useBanner(): Banner {
  const banner = useContext(BannerContext);
  if (!banner) throw new Error('No banner');
  return banner;
}
