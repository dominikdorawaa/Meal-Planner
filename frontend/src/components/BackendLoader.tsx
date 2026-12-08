import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { t } from '../i18n';

export function BackendLoader() {
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const handleLoading = (e: Event) => {
      const customEvent = e as CustomEvent<{ isLoading: boolean }>;
      setIsLoading(customEvent.detail.isLoading);
    };

    window.addEventListener('backend-loading', handleLoading);
    return () => {
      window.removeEventListener('backend-loading', handleLoading);
    };
  }, []);

  if (!isLoading) return null;

  return (
    <div role="status" aria-label={t('backendLoader.label')} className="fixed inset-0 z-[9999] flex items-center justify-center pointer-events-none">
      <Loader2 aria-hidden="true" className="w-12 h-12 text-primary animate-spin" />
    </div>
  );
}
