import { t } from '../i18n';
import { notificationsTurnedOff } from '../lib/pushNotifications';
import { useNotifications } from '../lib/useNotifications';

export function ImportNotifications({ inline = false }: { inline?: boolean }) {
  const { status, failed, busy, turnOn } = useNotifications();

  if (status === 'on' || (status === 'blocked' && !inline)) {
    return (
      <p role="status" className="px-1 text-[13px] leading-snug text-on-surface-variant">
        {t(status === 'on' ? 'importNotifications.on' : 'importNotifications.blocked')}
      </p>
    );
  }
  if (status !== 'off' || notificationsTurnedOff()) return null;

  const error = failed && <p role="alert" className="px-1 text-[13px] font-semibold text-error">{t('importNotifications.failed')}</p>;
  if (inline) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={turnOn}
          className="w-full h-11 rounded-full bg-surface-container-highest px-4 text-on-surface font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-[20px]">notifications</span>
          {t('importNotifications.title')}
        </button>
        {error}
      </div>
    );
  }
  return (
    <section className="rounded-[22px] bg-primary/10 py-2.5 pl-4 pr-2.5 flex flex-col gap-2">
      <div className="min-h-11 flex items-center gap-3">
        <span aria-hidden="true" className="material-symbols-outlined text-primary text-[24px]">notifications</span>
        <p className="flex-1 min-w-0 text-[15px] font-semibold leading-snug text-balance text-on-surface">{t('importNotifications.title')}</p>
        <button
          type="button"
          aria-label={t('importNotifications.enable')}
          disabled={busy}
          onClick={turnOn}
          className="h-11 shrink-0 rounded-full bg-primary px-5 text-on-primary font-bold text-[15px] active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100"
        >
          {t('importNotifications.enableShort')}
        </button>
      </div>
      {error}
    </section>
  );
}
