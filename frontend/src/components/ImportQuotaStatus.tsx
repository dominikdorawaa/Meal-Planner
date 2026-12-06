import { pluralForm, t, type MessageKey } from '../i18n';
import { countdownTo, type ImportQuota } from '../lib/recipeImport';

function countdownLabel(resetsAt: string, now: number): string {
  const { hours, minutes } = countdownTo(resetsAt, now);
  return hours > 0
    ? t('recipeImport.countdownHours', { hours, minutes })
    : t('recipeImport.countdownMinutes', { minutes });
}

export function ImportQuotaLabel({ quota }: { quota: ImportQuota }) {
  if (!quota.available) return null;
  return (
    <span className="shrink-0 text-[13px] font-medium text-on-surface-variant tabular-nums">
      <span aria-hidden="true">{t('recipeImport.quota', { remaining: quota.remaining, limit: quota.limit })}</span>
      <span className="sr-only">{t(`recipeImport.remaining.${pluralForm(quota.remaining)}` as MessageKey, { count: quota.remaining })}</span>
    </span>
  );
}

export function ImportQuotaNotice({ quota, now }: { quota: ImportQuota; now: number }) {
  if (quota.available && quota.remaining > 0) return null;
  return (
    <p role="status" className="text-sm font-semibold text-on-surface bg-surface-container rounded-2xl px-4 py-3">
      {t(quota.available ? 'recipeImport.limitReached' : 'recipeImport.unavailable', { time: countdownLabel(quota.resets_at, now) })}
    </p>
  );
}
