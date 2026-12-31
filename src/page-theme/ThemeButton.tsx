import { useLayoutEffect } from 'react';
import { Icon } from '@iconify/react';
import { applyDark, readDark, saveDark, watchDark } from './theme';
import { useIsDark } from './useIsDark';

type ThemeButtonProps = { className: string };

/**
 * "Dark version" / "Light version" in the header of a rebuilt page. It also turns the dark version on: classic pages
 * do not have the button, so they always stay light.
 */
export const ThemeButton = ({ className }: ThemeButtonProps) => {
  const dark = useIsDark();

  useLayoutEffect(() => {
    applyDark(readDark());
    return watchDark(applyDark);
  }, []);

  return (
    <button type="button" className={className} onClick={() => saveDark(!dark)}>
      <Icon icon={dark ? 'mdi:white-balance-sunny' : 'mdi:weather-night'} width="14" height="14" />
      {dark ? 'Light version' : 'Dark version'}
    </button>
  );
};
