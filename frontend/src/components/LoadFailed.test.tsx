import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LoadFailed } from './LoadFailed';
import { t } from '../i18n';

afterEach(cleanup);

it('blocks the retry button while a retry is running', async () => {
  let finish: () => void = () => {};
  const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<LoadFailed title="Could not load" onRetry={onRetry} />);
  const button = screen.getByRole('button', { name: t('loadFailed.retry') }) as HTMLButtonElement;

  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(onRetry).toHaveBeenCalledOnce();

  await act(async () => finish());
  expect(button.disabled).toBe(false);
});
