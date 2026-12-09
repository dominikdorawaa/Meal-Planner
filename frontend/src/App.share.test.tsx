import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { api } from './lib/apiClient';
import { installShareCache, storeShare } from './lib/shareFixtures';
import { hasNewShare } from './lib/sharedRecipe';

const context = vi.hoisted(() => ({ logout: () => {} }));

vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user_clerk', getToken: async () => 'token', signOut: async () => undefined }),
  AuthenticateWithRedirectCallback: () => null,
  useSignIn: () => ({ signIn: {} }),
  useSignUp: () => ({ signUp: {} }),
}));
vi.mock('./lib/AppDataContext', () => ({
  AppDataProvider: ({ onLogout }: { onLogout: () => void }) => {
    context.logout = onLogout;
    return null;
  },
  useAppData: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a share when the session expires and forgets it when the user logs out', async () => {
  vi.spyOn(api.auth, 'signIn').mockResolvedValue({ userId: 'user-1', email: 'alice@example.com', name: 'Alice', role: 'USER' });
  installShareCache();
  await storeShare({ text: '3 eggs' });
  render(<App />);
  await vi.waitFor(() => expect(api.auth.signIn).toHaveBeenCalled());

  act(() => { window.dispatchEvent(new Event('auth-change')); });
  expect(await hasNewShare()).toBe(true);

  act(() => context.logout());
  await vi.waitFor(async () => expect(await hasNewShare()).toBe(false));
});
