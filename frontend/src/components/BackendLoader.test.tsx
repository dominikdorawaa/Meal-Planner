import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { BackendLoader } from './BackendLoader';
import { t } from '../i18n';

function setBackendLoading(isLoading: boolean) {
  act(() => { window.dispatchEvent(new CustomEvent('backend-loading', { detail: { isLoading } })); });
}

afterEach(cleanup);

it('shows only a spinner while a request takes long', () => {
  render(<BackendLoader />);
  expect(screen.queryByRole('status')).toBeNull();

  setBackendLoading(true);
  const loader = screen.getByRole('status', { name: t('backendLoader.label') });
  expect(loader.textContent).toBe('');
  expect(loader.querySelector('svg')).toBeTruthy();

  setBackendLoading(false);
  expect(screen.queryByRole('status')).toBeNull();
});
