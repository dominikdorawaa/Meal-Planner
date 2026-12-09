import { ClerkProvider } from '@clerk/react';
import { enUS, plPL } from '@clerk/localizations';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getLanguage } from '../i18n';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export function ClerkRoot({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      localization={getLanguage() === 'en' ? enUS : plPL}
      routerPush={to => navigate(to)}
      routerReplace={to => navigate(to, { replace: true })}
      signInUrl="/login"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpForceRedirectUrl="/onboarding"
      afterSignOutUrl="/login"
    >
      {children}
    </ClerkProvider>
  );
}
