import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { canAskForNotifications, loadNotificationKey, saveSubscription } from '../lib/pushNotifications';

type State = 'hidden' | 'ask' | 'saving' | 'on' | 'failed';

export function ImportNotifications() {
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<State>('hidden');

  useEffect(() => {
    let active = true;
    const prepare = async () => {
      const loaded = await loadNotificationKey();
      if (!loaded) return;
      const ask = canAskForNotifications();
      if (!ask) await saveSubscription(loaded);
      if (!active) return;
      setKey(loaded);
      setState(ask ? 'ask' : 'on');
    };
    prepare().catch(() => undefined);
    return () => { active = false; };
  }, []);

  const enable = async () => {
    if (!key) return;
    setState('saving');
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        await saveSubscription(key);
        setState('on');
      } else {
        setState(permission === 'denied' ? 'hidden' : 'ask');
      }
    } catch {
      setState('failed');
    }
  };

  if (state === 'hidden') return null;
  if (state === 'on' || state === 'failed') {
    return (
      <p role="status" className="text-[13px] leading-snug text-on-surface-variant px-1">
        {t(state === 'on' ? 'importNotifications.on' : 'importNotifications.failed')}
      </p>
    );
  }
  return (
    <button
      type="button"
      disabled={state === 'saving'}
      onClick={enable}
      className="w-full min-h-[52px] rounded-full bg-surface-container-low px-4 text-on-surface font-bold text-[15px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100"
    >
      <span aria-hidden="true" className="material-symbols-outlined text-primary text-[22px]">notifications</span>
      {t('importNotifications.enable')}
    </button>
  );
}
