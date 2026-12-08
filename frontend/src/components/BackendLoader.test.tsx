import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BackendLoader } from './BackendLoader';
import { t } from '../i18n';

function setBackendLoading(isLoading: boolean) {
  act(() => { window.dispatchEvent(new CustomEvent('backend-loading', { detail: { isLoading } })); });
}

beforeEach(() => { vi.useFakeTimers(); });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows a neutral notice with the elapsed time only while a request takes long', () => {
  render(<BackendLoader />);
  expect(screen.queryByText(t('backendLoader.title'))).toBeNull();

  setBackendLoading(true);
  act(() => { vi.advanceTimersByTime(65000); });
  expect(screen.getByText(t('backendLoader.title'))).toBeTruthy();
  expect(screen.getByText(t('backendLoader.text'))).toBeTruthy();
  expect(screen.getByText('1:05')).toBeTruthy();

  setBackendLoading(false);
  expect(screen.queryByText(t('backendLoader.title'))).toBeNull();
});
