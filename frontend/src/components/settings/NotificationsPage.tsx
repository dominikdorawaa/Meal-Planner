import { t, type MessageKey } from '../../i18n';
import { useNotifications, type NotificationStatus } from '../../lib/useNotifications';
import { SettingsGroup, SettingsPage } from './SettingsUi';

const PROBLEM: Partial<Record<NotificationStatus, MessageKey>> = {
  blocked: 'settings.notifications.blocked',
  unsupported: 'settings.notifications.unsupported',
  unavailable: 'settings.notifications.unavailable',
};

type NotificationsPageProps = {
  depth: number;
  onBack: () => void;
};

export function NotificationsPage({ depth, onBack }: NotificationsPageProps) {
  const { status, failed, busy, turnOn, turnOff } = useNotifications();
  const on = status === 'on';
  const problem = failed ? 'settings.notifications.failed' : PROBLEM[status];

  return (
    <SettingsPage title={t('settings.notifications')} onBack={onBack} depth={depth}>
      <SettingsGroup className="mt-2">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          disabled={busy || (!on && status !== 'off')}
          onClick={on ? turnOff : turnOn}
          className="group w-full min-h-[64px] flex items-center gap-3.5 text-left"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-on-surface-variant">notifications</span>
          <span className="flex-1 min-w-0 text-base font-medium text-on-surface">{t('settings.notifications.importReady')}</span>
          <span aria-hidden="true" className={`w-[52px] h-8 shrink-0 rounded-full p-1 transition-colors group-disabled:opacity-50 ${on ? 'bg-primary' : 'bg-surface-container-highest'}`}>
            <span className={`block w-6 h-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform ${on ? 'translate-x-5' : ''}`}></span>
          </span>
        </button>
      </SettingsGroup>
      <p className="mt-2 px-1 text-[13px] leading-relaxed text-on-surface-variant">{t('settings.notifications.hint')}</p>
      {problem && (
        <p role="alert" className={`mt-4 rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed ${failed ? 'bg-error/10 text-error' : 'bg-surface-container-low text-on-surface'}`}>{t(problem)}</p>
      )}
    </SettingsPage>
  );
}
