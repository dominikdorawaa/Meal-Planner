import { api } from './apiClient';

const TURNED_OFF_KEY = 'mp_notifications_off';

export function notificationsTurnedOff(): boolean {
  try {
    return localStorage.getItem(TURNED_OFF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function storeNotificationsTurnedOff(turnedOff: boolean): void {
  try {
    if (turnedOff) localStorage.setItem(TURNED_OFF_KEY, 'true');
    else localStorage.removeItem(TURNED_OFF_KEY);
  } catch {
    return;
  }
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

function notificationsSupported(): boolean {
  return 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
}

async function subscribe(manager: PushManager, key: string): Promise<PushSubscription> {
  const options = { userVisibleOnly: true, applicationServerKey: key };
  try {
    return await manager.subscribe(options);
  } catch (error) {
    const outdated = await manager.getSubscription();
    if (!outdated) throw error;
    await outdated.unsubscribe();
    return manager.subscribe(options);
  }
}

export async function loadNotificationKey(): Promise<string | null> {
  if (!notificationsSupported() || Notification.permission === 'denied') return null;
  if (!await navigator.serviceWorker.getRegistration()) return null;
  return (await api.push.key()).public_key ?? null;
}

export async function saveSubscription(key: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const previous = await pushManager.getSubscription();
  const subscription = await subscribe(pushManager, key);
  try {
    await api.push.subscribe(subscription.toJSON());
  } catch (error) {
    if (subscription.endpoint !== previous?.endpoint) await subscription.unsubscribe();
    throw error;
  }
}

export async function hasSubscription(): Promise<boolean> {
  const registration = await navigator.serviceWorker.getRegistration();
  return Boolean(await registration?.pushManager.getSubscription());
}

export async function forgetSubscription(): Promise<void> {
  if (!notificationsSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}
