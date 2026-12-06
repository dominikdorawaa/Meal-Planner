import { useEffect, useEffectEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export function ImportNotificationRedirect() {
  const navigate = useNavigate();
  const location = useLocation();
  const linkedImport = new URLSearchParams(location.search).get('import');

  const openImport = useEffectEvent((importId: string) => {
    navigate('/import-recipe', { state: { importId } });
  });

  const openLinkedImport = useEffectEvent((importId: string) => {
    navigate('/recipes', { replace: true });
    openImport(importId);
  });

  useEffect(() => {
    if (!linkedImport) return;
    const timer = window.setTimeout(() => openLinkedImport(linkedImport));
    return () => window.clearTimeout(timer);
  }, [linkedImport]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleMessage = ({ data, ports }: MessageEvent) => {
      if (data?.type !== 'open-recipe-import' || typeof data.importId !== 'string') return;
      ports[0]?.postMessage('opened');
      openImport(data.importId);
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
  }, []);

  return null;
}
