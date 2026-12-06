import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { installShareCache, storeShare } from '../lib/shareFixtures';
import { SharedRecipeRedirect } from './SharedRecipeRedirect';

function Screen() {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p>{`at ${pathname}${search} ${JSON.stringify(state)}`}</p>
      <button onClick={() => navigate('/')}>home</button>
      <button onClick={() => navigate(-1)}>back</button>
    </>
  );
}

async function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><SharedRecipeRedirect /><Screen /></MemoryRouter>);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}

beforeEach(installShareCache);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens the import with the home screen behind it', async () => {
  await storeShare({ text: '3 eggs' });
  await open('/');
  expect(screen.getByText('at /import-recipe null')).toBeTruthy();
  fireEvent.click(screen.getByText('back'));
  expect(screen.getByText('at / null')).toBeTruthy();
});

it('waits until onboarding is finished', async () => {
  await storeShare({ text: '3 eggs' });
  await open('/onboarding');
  expect(screen.getByText('at /onboarding null')).toBeTruthy();
  fireEvent.click(screen.getByText('home'));
  expect(await screen.findByText('at /import-recipe null')).toBeTruthy();
});

it('stays put without a share, on storage errors and on the import screen', async () => {
  await open('/');
  expect(screen.getByText('at / null')).toBeTruthy();
  cleanup();
  await storeShare({ text: '3 eggs' });
  await open('/import-recipe');
  expect(screen.getByText('at /import-recipe null')).toBeTruthy();
  cleanup();
  vi.stubGlobal('caches', { open: () => Promise.reject(new Error('storage')) });
  await open('/');
  expect(screen.getByText('at / null')).toBeTruthy();
});

it('reports a share that could not be received', async () => {
  await open('/?share=failed');
  expect(screen.getByText('at /import-recipe {"shareFailed":true}')).toBeTruthy();
  fireEvent.click(screen.getByText('back'));
  expect(screen.getByText('at / null')).toBeTruthy();
});
