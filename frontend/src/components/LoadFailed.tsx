import { useState } from 'react';
import { t } from '../i18n';

interface LoadFailedProps {
  title: string;
  onRetry: () => Promise<void>;
}

export function LoadFailed({ title, onRetry }: LoadFailedProps) {
  const [retrying, setRetrying] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div role="alert" className="flex flex-col items-center px-8 py-12 text-center">
      <div className="w-16 h-16 bg-error/10 rounded-full flex items-center justify-center mb-4">
        <span aria-hidden="true" className="material-symbols-outlined text-error text-3xl">cloud_off</span>
      </div>
      <h2 className="font-headline text-lg font-bold text-on-surface mb-2">{title}</h2>
      <p className="text-sm text-on-surface-variant mb-6 max-w-xs">{t('loadFailed.description')}</p>
      <button
        type="button"
        onClick={retry}
        disabled={retrying}
        className="px-6 py-3 rounded-2xl bg-primary text-on-primary font-bold text-sm active:scale-95 transition-all disabled:opacity-50"
      >
        {t('loadFailed.retry')}
      </button>
    </div>
  );
}
