import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImportNotifications } from './ImportNotifications';
import { clearPushStubs, stubPush } from '../lib/pushFixtures';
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

  it('hides after a refusal and stays after a closed prompt', async () => {
    const { notification } = stubPush('default');
    notification.requestPermission.mockResolvedValueOnce('default').mockResolvedValueOnce('denied');
    render(<ImportNotifications />);

    fireEvent.click(await enableButton());
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(false));
    fireEvent.click(await enableButton());

    await waitFor(() => expect(screen.queryByRole('button')).toBeNull());
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it('says when turning on failed', async () => {
    stubPush('default');
    mocks.subscribe.mockRejectedValue(new Error('offline'));
    render(<ImportNotifications />);

    fireEvent.click(await enableButton());

    expect(await screen.findByText(t('importNotifications.failed'))).toBeTruthy();
  });

  it('shows nothing when the server has no key', async () => {
    stubPush('default');
    mocks.key.mockResolvedValue({});
    const { container } = render(<ImportNotifications />);

    await waitFor(() => expect(mocks.key).toHaveBeenCalled());

    expect(container.innerHTML).toBe('');
  });
});
