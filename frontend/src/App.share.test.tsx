import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { installShareCache, storeShare } from './lib/shareFixtures';
import { hasNewShare } from './lib/sharedRecipe';

const context = vi.hoisted(() => ({ logout: () => {} }));

vi.mock('./lib/AppDataContext', () => ({
  AppDataProvider: ({ onLogout }: { onLogout: () => void }) => {
    context.logout = onLogout;
    return null;
  },
  useAppData: vi.fn(),
}));
vi.mock('./lib/sessionRenewal', () => ({ startSessionRenewal: () => () => {} }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('keeps a share when the session expires and forgets it when the user logs out', async () => {
  installShareCache();
  await storeShare({ text: '3 eggs' });
  render(<App />);

  act(() => { window.dispatchEvent(new Event('auth-change')); });
  expect(await hasNewShare()).toBe(true);

  act(() => context.logout());
  await vi.waitFor(async () => expect(await hasNewShare()).toBe(false));
});
