import { t } from '../i18n';
import { useAppData } from '../lib/AppDataContext';

export function MealDayNotice({ date, className = '' }: { date: string; className?: string }) {
  const { mealDays } = useAppData();

  if (mealDays.statusOf(date) === 'loading') {
    return <div role="status" aria-label={t('backendLoader.label')} className={`rounded-2xl bg-surface-container animate-pulse ${className}`} />;
  }
  return (
    <button
      type="button"
      aria-label={t('loadFailed.day')}
      onClick={event => {
        event.stopPropagation();
        void mealDays.retry();
      }}
      className={`rounded-2xl bg-error/10 text-error flex items-center justify-center gap-1.5 px-1.5 text-[11px] font-bold leading-tight active:scale-95 transition-transform ${className}`}
    >
      <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">refresh</span>
      {t('loadFailed.retry')}
    </button>
  );
}
