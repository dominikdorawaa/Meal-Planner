import { api } from './apiClient';

export function canAskForNotifications(): boolean {
  return notificationsSupported() && Notification.permission === 'default';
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
  const subscription = await subscribe(pushManager, key);
  await api.push.subscribe(subscription.toJSON());
}

export async function forgetSubscription(): Promise<void> {
  if (!notificationsSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}
