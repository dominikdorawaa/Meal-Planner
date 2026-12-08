import { expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePlannedMealLoader } from './plannedMeal';

const getById = vi.hoisted(() => vi.fn());

vi.mock('./apiClient', () => ({ api: { meals: { getById } } }));
vi.mock('./AppDataContext', () => ({ useAppData: () => ({ userMeals: [{ id: 'known' }] }) }));

it('asks the server only for a meal from a day that is not loaded', async () => {
  getById.mockResolvedValue({ id: 'old' });
  const { result } = renderHook(() => usePlannedMealLoader());

  await expect(result.current('known')).resolves.toEqual({ id: 'known' });
  expect(getById).not.toHaveBeenCalled();
  await expect(result.current('old')).resolves.toEqual({ id: 'old' });
  expect(getById).toHaveBeenCalledWith('old');
});
