import { useEffect, useEffectEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppData } from '../lib/AppDataContext';
import { hasNewShare } from '../lib/sharedRecipe';

const HELD_PATHS = ['/login', '/onboarding', '/health-consent'];

export function SharedRecipeRedirect() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { profileStatus } = useAppData();
  const held = HELD_PATHS.includes(pathname) || profileStatus === 'loading' || profileStatus === 'needsOnboarding' || profileStatus === 'needsConsent';
  const failed = new URLSearchParams(search).get('share') === 'failed';

  const openImport = useEffectEvent((shareFailed: boolean) => {
    if (pathname === '/import-recipe') return;
    if (shareFailed) navigate('/', { replace: true });
    navigate('/import-recipe', { state: shareFailed ? { shareFailed } : null });
  });

  useEffect(() => {
    if (held) return;
    if (failed) {
      openImport(true);
      return;
    }
    let active = true;
    hasNewShare()
      .then(found => { if (active && found) openImport(false); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [held, failed]);

  return null;
}
