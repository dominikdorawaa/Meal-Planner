import { useEffect, useRef, useState } from 'react';
import {
  forgetSubscription,
  hasSubscription,
  loadNotificationKey,
  notificationPermission,
  notificationsTurnedOff,
  saveSubscription,
  storeNotificationsTurnedOff,
} from './pushNotifications';

export type NotificationStatus = 'loading' | 'unsupported' | 'unavailable' | 'blocked' | 'off' | 'on';

interface NotificationState {
  status: NotificationStatus;
  key: string | null;
  failed: boolean;
}

async function stillSubscribed(): Promise<boolean> {
  return !notificationsTurnedOff() && hasSubscription().catch(() => false);
}

async function readState(): Promise<NotificationState> {
  const permission = notificationPermission();
  if (permission === 'unsupported') return { status: 'unsupported', key: null, failed: false };
  if (permission === 'denied') return { status: 'blocked', key: null, failed: false };
  let key: string | null;
  try {
    key = await loadNotificationKey();
  } catch {
    const subscribed = permission === 'granted' && await stillSubscribed();
    return { status: subscribed ? 'on' : 'unavailable', key: null, failed: false };
  }
  if (!key) return { status: 'unavailable', key, failed: false };
  if (permission === 'default' || notificationsTurnedOff()) return { status: 'off', key, failed: false };
  try {
    await saveSubscription(key);
    return { status: 'on', key, failed: false };
  } catch {
    const subscribed = await stillSubscribed();
    return { status: subscribed ? 'on' : 'off', key, failed: !subscribed };
  }
}

export function useNotifications() {
  const [state, setState] = useState<NotificationState>({ status: 'loading', key: null, failed: false });
  const [busy, setBusy] = useState(false);
  const latestChange = useRef(0);

  useEffect(() => {
    let checkedPermission: ReturnType<typeof notificationPermission>;
    const refresh = async () => {
      checkedPermission = notificationPermission();
      const change = ++latestChange.current;
      const next = await readState();
      if (change === latestChange.current) setState(next);
    };
    const refreshAfterPermissionChange = () => {
      if (document.visibilityState === 'visible' && notificationPermission() !== checkedPermission) refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', refreshAfterPermissionChange);
    return () => {
      latestChange.current += 1;
      document.removeEventListener('visibilitychange', refreshAfterPermissionChange);
    };
  }, []);

  const apply = async (change: () => Promise<NotificationStatus>) => {
    const id = ++latestChange.current;
    setBusy(true);
    setState(current => ({ ...current, failed: false }));
    try {
      const status = await change();
      if (id === latestChange.current) setState(current => ({ ...current, status }));
    } catch {
      if (id === latestChange.current) setState(current => ({ ...current, failed: true }));
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () => apply(async () => {
    const permission = await Notification.requestPermission();
    if (permission === 'denied') return 'blocked';
    if (permission !== 'granted' || !state.key) return 'off';
    storeNotificationsTurnedOff(false);
    await saveSubscription(state.key);
    return 'on';
  });

  const turnOff = () => apply(async () => {
    await forgetSubscription();
    storeNotificationsTurnedOff(true);
    return state.key ? 'off' : 'unavailable';
  });

  return { status: state.status, failed: state.failed, busy, turnOn, turnOff };
}
