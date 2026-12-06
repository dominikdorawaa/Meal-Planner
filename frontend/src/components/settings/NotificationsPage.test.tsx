import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NotificationsPage } from './NotificationsPage';
import { clearPushStubs, stubPush } from '../../lib/pushFixtures';
import { notificationsTurnedOff } from '../../lib/pushNotifications';
import { t } from '../../i18n';

const mocks = vi.hoisted(() => ({ key: vi.fn(), subscribe: vi.fn() }));

vi.mock('../../lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/apiClient')>()),
  api: { push: mocks },
}));

beforeEach(() => {
  mocks.key.mockResolvedValue({ public_key: 'server-key' });
  mocks.subscribe.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  clearPushStubs();
  localStorage.clear();
  vi.resetAllMocks();
});

const renderPage = () => render(<NotificationsPage depth={0} onBack={vi.fn()} />);
const toggle = () => screen.getByRole<HTMLButtonElement>('switch');
const expectToggle = (checked: boolean) => waitFor(() => {
  expect(toggle().getAttribute('aria-checked')).toBe(String(checked));
  expect(toggle().disabled).toBe(false);
});

describe('NotificationsPage', () => {
  it('turns notifications on and keeps them off once turned off', async () => {
    const { notification, subscription } = stubPush('default');
    notification.requestPermission.mockImplementation(async () => {
      notification.permission = 'granted';
      return 'granted';
    });
    renderPage();

    await expectToggle(false);
    fireEvent.click(toggle());
    await expectToggle(true);
    expect(mocks.subscribe).toHaveBeenCalledOnce();

    fireEvent.click(toggle());
    await expectToggle(false);
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();

    cleanup();
    renderPage();
    await expectToggle(false);
    expect(mocks.subscribe).toHaveBeenCalledOnce();

    fireEvent.click(toggle());
    await expectToggle(true);
    expect(notificationsTurnedOff()).toBe(false);
  });

  it('stays on when turning off failed', async () => {
    const { subscription } = stubPush('granted');
    subscription.unsubscribe.mockRejectedValue(new Error('refused'));
    renderPage();

    await expectToggle(true);
    fireEvent.click(toggle());

    expect(await screen.findByText(t('settings.notifications.failed'))).toBeTruthy();
    await expectToggle(true);
    expect(notificationsTurnedOff()).toBe(false);
  });

  it.each([
    ['renewal', () => mocks.subscribe.mockRejectedValue(new Error('offline')), false],
    ['key request', () => mocks.key.mockRejectedValue(new Error('offline')), true],
  ])('can still turn off working notifications after a failed %s', async (_, fail, disabled) => {
    const { subscription } = stubPush('granted');
    fail();
    renderPage();

    await expectToggle(true);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(toggle());

    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    await waitFor(() => expect(toggle().disabled).toBe(disabled));
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(notificationsTurnedOff()).toBe(true);
  });

  it('shows a failed first subscription as off', async () => {
    const { pushManager } = stubPush('granted');
    pushManager.getSubscription.mockResolvedValue(null);
    mocks.subscribe.mockRejectedValue(new Error('offline'));
    renderPage();

    expect(await screen.findByText(t('settings.notifications.failed'))).toBeTruthy();
    await expectToggle(false);
  });

  it('notices permission granted in the phone settings', async () => {
    const { notification } = stubPush('denied');
    renderPage();

    expect(await screen.findByText(t('settings.notifications.blocked'))).toBeTruthy();
    expect(toggle().disabled).toBe(true);

    notification.permission = 'granted';
    fireEvent(document, new Event('visibilitychange'));

    await expectToggle(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains when the server cannot send notifications', async () => {
    stubPush('default');
    mocks.key.mockRejectedValue(new Error('offline'));
    renderPage();

    expect(await screen.findByText(t('settings.notifications.unavailable'))).toBeTruthy();
    expect(toggle().disabled).toBe(true);
  });
});
