import { useState } from 'react';
import { t } from '../i18n';
import { useAppData } from '../lib/AppDataContext';

export function MealHistoryNotice({ className = '' }: { className?: string }) {
  const { mealHistoryFailed, refreshMealHistory } = useAppData();
  const [retrying, setRetrying] = useState(false);

  if (!mealHistoryFailed) return null;

  const retry = async () => {
    setRetrying(true);
    await refreshMealHistory();
    setRetrying(false);
  };

  return (
    <div role="alert" className={`rounded-2xl bg-error/10 pl-4 pr-2 py-2 flex items-center justify-between gap-3 ${className}`}>
      <p className="text-[12.5px] font-medium text-on-surface">{t('loadFailed.history')}</p>
      <button
        type="button"
        onClick={retry}
        disabled={retrying}
        className="shrink-0 min-h-10 px-3 rounded-full text-[12.5px] font-bold text-error active:scale-95 transition-transform disabled:opacity-50"
      >
        {t('loadFailed.retry')}
      </button>
    </div>
  );
}
