import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImportNotifications } from './ImportNotifications';
import { clearPushStubs, stubPush } from '../lib/pushFixtures';
import { storeNotificationsTurnedOff } from '../lib/pushNotifications';
import { t } from '../i18n';

const mocks = vi.hoisted(() => ({ key: vi.fn(), subscribe: vi.fn() }));

vi.mock('../lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/apiClient')>()),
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

const enableButton = () => screen.findByRole('button', { name: t('importNotifications.enable') });

describe('ImportNotifications', () => {
  it('asks for permission only after a tap', async () => {
    const { notification } = stubPush('default');
    render(<ImportNotifications />);

    const button = await enableButton();
    expect(notification.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);

    expect(await screen.findByText(t('importNotifications.on'))).toBeTruthy();
    expect(mocks.subscribe).toHaveBeenCalledOnce();
  });

  it('renews the subscription without asking once allowed', async () => {
    const { notification } = stubPush('granted');
    render(<ImportNotifications />);

    expect(await screen.findByText(t('importNotifications.on'))).toBeTruthy();
    expect(mocks.subscribe).toHaveBeenCalledOnce();
    expect(notification.requestPermission).not.toHaveBeenCalled();
  });

  it('stays after a closed prompt and explains a refusal', async () => {
    const { notification } = stubPush('default');
    notification.requestPermission.mockResolvedValueOnce('default').mockResolvedValueOnce('denied');
    render(<ImportNotifications />);

    fireEvent.click(await enableButton());
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(false));
    fireEvent.click(await enableButton());

    expect(await screen.findByText(t('importNotifications.blocked'))).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it('says when turning on failed and lets the user try again', async () => {
    stubPush('default');
    mocks.subscribe.mockRejectedValueOnce(new Error('offline'));
    render(<ImportNotifications />);

    fireEvent.click(await enableButton());

    expect(await screen.findByText(t('importNotifications.failed'))).toBeTruthy();
    fireEvent.click(await enableButton());
    expect(await screen.findByText(t('importNotifications.on'))).toBeTruthy();
  });

  it('does not ask again after notifications were turned off in settings', async () => {
    stubPush('granted');
    storeNotificationsTurnedOff(true);
    const { container } = render(<ImportNotifications />);

    await act(async () => undefined);

    expect(mocks.key).toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe('');
  });

  it('offers one wide button inside the import card', async () => {
    stubPush('default');
    mocks.subscribe.mockRejectedValueOnce(new Error('offline'));
    render(<ImportNotifications inline />);

    const button = await screen.findByRole('button', { name: t('importNotifications.title') });
    fireEvent.click(button);
    expect(await screen.findByText(t('importNotifications.failed'))).toBeTruthy();
    fireEvent.click(button);
    expect(await screen.findByText(t('importNotifications.on'))).toBeTruthy();
  });

  it('keeps the import card quiet when notifications are blocked', async () => {
    stubPush('denied');
    const { container } = render(<ImportNotifications inline />);

    await act(async () => undefined);

    expect(container.innerHTML).toBe('');
  });

  it('shows nothing when the server has no key', async () => {
    stubPush('default');
    mocks.key.mockResolvedValue({});
    const { container } = render(<ImportNotifications />);

    await waitFor(() => expect(mocks.key).toHaveBeenCalled());

    expect(container.innerHTML).toBe('');
  });
});
