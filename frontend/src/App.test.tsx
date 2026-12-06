import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { forgetSubscription } from './lib/pushNotifications';
import { startSessionRenewal } from './lib/sessionRenewal';

vi.mock('./lib/pushNotifications', () => ({ forgetSubscription: vi.fn().mockResolvedValue(undefined) }));

const stopSessionRenewal = vi.fn();

vi.mock('./lib/sessionRenewal', () => ({
  startSessionRenewal: vi.fn(() => stopSessionRenewal),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('App', () => {
  it('stops notifications on this device when the session ends', () => {
    const { unmount } = render(<App />);
    expect(forgetSubscription).not.toHaveBeenCalled();

    act(() => { window.dispatchEvent(new Event('auth-change')); });

    expect(forgetSubscription).toHaveBeenCalledOnce();
    unmount();
  });

  it('renews the session while the app is open and stops when it closes', () => {
    const { unmount } = render(<App />);

    expect(startSessionRenewal).toHaveBeenCalledOnce();
    expect(stopSessionRenewal).not.toHaveBeenCalled();

    unmount();

    expect(stopSessionRenewal).toHaveBeenCalledOnce();
  });
});
