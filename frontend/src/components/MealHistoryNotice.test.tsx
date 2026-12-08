import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { t } from '../i18n';
import { MealHistoryNotice } from './MealHistoryNotice';

const data = vi.hoisted(() => ({ mealHistoryFailed: true, refreshMealHistory: vi.fn() }));

vi.mock('../lib/AppDataContext', () => ({ useAppData: () => data }));

afterEach(() => {
  cleanup();
  data.mealHistoryFailed = true;
});

it('loads the history again and blocks the button meanwhile', async () => {
  let finish: () => void = () => {};
  data.refreshMealHistory.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
  render(<MealHistoryNotice />);
  const button = screen.getByRole('button', { name: t('loadFailed.retry') }) as HTMLButtonElement;

  fireEvent.click(button);

  expect(data.refreshMealHistory).toHaveBeenCalledOnce();
  expect(button.disabled).toBe(true);
  await act(async () => finish());
  expect(button.disabled).toBe(false);
});

it('shows nothing when the history is loaded', () => {
  data.mealHistoryFailed = false;
  const { container } = render(<MealHistoryNotice />);

  expect(container.innerHTML).toBe('');
});
