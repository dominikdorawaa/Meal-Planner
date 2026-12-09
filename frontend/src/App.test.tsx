import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { t } from './i18n';
import { api, ApiError } from './lib/apiClient';
import { forgetSubscription } from './lib/pushNotifications';

const clerk = vi.hoisted(() => ({
  auth: { isLoaded: true, isSignedIn: true, userId: 'user_clerk' as string | null },
  getToken: vi.fn(async () => 'clerk-token'),
  signOut: vi.fn(async () => undefined),
}));

vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ ...clerk.auth, getToken: clerk.getToken, signOut: clerk.signOut }),
  AuthenticateWithRedirectCallback: (props: { signInFallbackRedirectUrl: string; signUpFallbackRedirectUrl: string }) => (
    <div>sso-callback {props.signInFallbackRedirectUrl} {props.signUpFallbackRedirectUrl}</div>
  ),
}));
vi.mock('./pages/Login', () => ({
  Login: ({ mode = 'sign-in', error }: { mode?: string; error?: string | null }) => (
    <div>
      <span>login-{mode}</span>
      {error && <p role="alert">{error}</p>}
    </div>
  ),
}));
vi.mock('./lib/pushNotifications', () => ({ forgetSubscription: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./lib/AppDataContext', () => ({
  AppDataProvider: ({ user, children }: { user: { email: string } | null; children: React.ReactNode }) => (
    <>
      <div data-testid="user">{user?.email ?? 'signed-out'}</div>
      {children}
    </>
  ),
  useAppData: vi.fn(() => ({})),
}));
vi.mock('./pages/Plan', () => ({ Plan: () => <div>plan</div> }));

const USER = { userId: 'user-1', email: 'alice@example.com', name: 'Alice', role: 'USER' as const };

beforeEach(() => {
  clerk.auth = { isLoaded: true, isSignedIn: true, userId: 'user_clerk' };
  window.history.pushState({}, '', '/');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('App', () => {
  it('waits for Clerk before deciding who is signed in', () => {
    clerk.auth = { isLoaded: false, isSignedIn: false, userId: null };

    render(<App />);

    expect(screen.getByText(t('auth.loading'))).toBeTruthy();
    expect(forgetSubscription).not.toHaveBeenCalled();
  });

  it('shows sign-up to visitors on a device that never signed in', async () => {
    clerk.auth = { isLoaded: true, isSignedIn: false, userId: null };

    render(<App />);

    expect(await screen.findByText('login-sign-up')).toBeTruthy();
    expect(window.location.pathname).toBe('/sign-up');
    expect(forgetSubscription).toHaveBeenCalled();
    expect(screen.getByTestId('user').textContent).toBe('signed-out');
  });

  it('shows sign-in to visitors on a device that signed in before', async () => {
    clerk.auth = { isLoaded: true, isSignedIn: false, userId: null };
    localStorage.setItem('mp_signed_in_before', '1');

    render(<App />);

    expect(await screen.findByText('login-sign-in')).toBeTruthy();
    expect(window.location.pathname).toBe('/login');
  });

  it('finishes Google sign-in on the callback page', async () => {
    clerk.auth = { isLoaded: true, isSignedIn: false, userId: null };
    window.history.pushState({}, '', '/sso-callback');

    render(<App />);

    expect(await screen.findByText('sso-callback / /onboarding')).toBeTruthy();
    expect(screen.getByText(t('auth.ssoCallback'))).toBeTruthy();
  });

  it('opens the app with the account the backend links to the Clerk session', async () => {
    const signIn = vi.spyOn(api.auth, 'signIn').mockResolvedValue(USER);

    render(<App />);

    expect(await screen.findByText('plan')).toBeTruthy();
    expect(screen.getByTestId('user').textContent).toBe('alice@example.com');
    expect(localStorage.getItem('mp_signed_in_before')).toBe('1');
    await signIn.mock.calls[0][0]();
    expect(clerk.getToken).toHaveBeenCalled();
  });

  it('explains a rejected account on the sign-in page', async () => {
    vi.spyOn(api.auth, 'signIn').mockRejectedValue(new ApiError(t('api.sessionExpired'), 401));

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', t('auth.accountRejected'));
  });

  it('offers a retry when the backend cannot be reached', async () => {
    const signIn = vi.spyOn(api.auth, 'signIn')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(USER);
    render(<App />);

    const retry = await screen.findByRole('button', { name: t('auth.retry') });
    expect(screen.getByText(t('auth.connectionFailed'))).toBeTruthy();

    act(() => (retry as HTMLButtonElement).click());

    expect(await screen.findByText('plan')).toBeTruthy();
    expect(signIn).toHaveBeenCalledTimes(2);
    expect(clerk.signOut).not.toHaveBeenCalled();
  });

  it('signs out of Clerk and stops notifications when the backend ends the session', async () => {
    vi.spyOn(api.auth, 'signIn').mockResolvedValue(USER);
    vi.spyOn(api.auth, 'getUser').mockReturnValue(null);
    render(<App />);
    await screen.findByText('plan');

    act(() => { window.dispatchEvent(new Event('auth-change')); });

    expect(forgetSubscription).toHaveBeenCalledOnce();
    expect(clerk.signOut).toHaveBeenCalledOnce();
    expect(await screen.findByText('login-sign-in')).toBeTruthy();
  });

  it('shows the privacy policy without signing in', () => {
    clerk.auth = { isLoaded: true, isSignedIn: false, userId: null };
    window.history.pushState({}, '', '/privacy');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Polityka prywatności Mealories' })).toBeTruthy();
  });
});
