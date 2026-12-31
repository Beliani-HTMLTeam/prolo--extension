import type { ReactNode } from 'react';
import { CookiesProvider } from 'react-cookie';
import { Toaster } from 'sonner';
import { useIsDark } from '@/page-theme/useIsDark';

type AppProvidersProps = {
  children: ReactNode;
};

const AppProviders = ({ children }: AppProvidersProps) => {
  const isDark = useIsDark();

  return (
    <CookiesProvider>
      <Toaster position="top-right" richColors theme={isDark ? 'dark' : 'light'} />
      {children}
    </CookiesProvider>
  );
};

export default AppProviders;
