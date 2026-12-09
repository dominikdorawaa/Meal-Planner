import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppData } from '../lib/AppDataContext';

const ALLOWED_PATHS = ['/health-consent', '/privacy'];

export function HealthConsentRedirect() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { profileStatus } = useAppData();

  useEffect(() => {
    if (profileStatus === 'needsConsent' && !ALLOWED_PATHS.includes(pathname)) navigate('/health-consent', { replace: true });
  }, [profileStatus, pathname, navigate]);

  return null;
}
