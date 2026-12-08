import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { t } from '../i18n';
import { PlanTargetSheet } from './PlanTargetSheet';
import { ShoppingFromPlanPicker } from './ShoppingFromPlanPicker';

const mealDays = vi.hoisted(() => ({ statusOf: vi.fn(), load: vi.fn(), retry: vi.fn() }));
const appData = vi.hoisted(() => ({ loading: false }));

vi.mock('../lib/AppDataContext', () => ({ useAppData: () => ({ ...appData, mealDays }) }));

const MEAL_TYPES = [{ id: 'lunch', name: 'Lunch', icon: 'restaurant', visible: true, color: '#fff' }];
const NOTHING = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

function renderPicker() {
  return render(
    <ShoppingFromPlanPicker meals={[]} recipes={[]} mealTypes={MEAL_TYPES} submitting={false} error={null} onConfirm={vi.fn()} onClose={vi.fn()} />
  );
}

function renderSheet() {
  return render(
    <PlanTargetSheet
      mode="set"
      title="Oatmeal"
      date="2026-10-17"
      mealType="lunch"
      meals={MEAL_TYPES}
      item={NOTHING}
      targets={{ target_kcal: 2000, target_protein: 100, target_fat: 60, target_carbs: 250 }}
      consumedForDay={() => NOTHING}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 17, 12) });
  appData.loading = false;
  mealDays.statusOf.mockReturnValue('loaded');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('days that are not loaded yet', () => {
  it('loads each week shown in the shopping picker', () => {
    renderPicker();
    expect(mealDays.load).toHaveBeenLastCalledWith('2026-10-17', '2026-10-23');

    fireEvent.click(screen.getByRole('button', { name: t('shopping.nextWeek') }));

    expect(mealDays.load).toHaveBeenLastCalledWith('2026-10-24', '2026-10-30');
  });

  it('waits with loading until the app data is ready', () => {
    appData.loading = true;
    renderPicker();

    expect(mealDays.load).not.toHaveBeenCalled();
  });

  it('never calls a day empty in the shopping picker before it is loaded', () => {
    mealDays.statusOf.mockImplementation((date: string) => (date === '2026-10-17' ? 'loaded' : date === '2026-10-18' ? 'failed' : 'loading'));
    renderPicker();

    expect(screen.getAllByText(t('shopping.noMeals'))).toHaveLength(1);
    expect(screen.getAllByRole('status', { name: t('backendLoader.label') })).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: t('loadFailed.day') }));
    expect(mealDays.retry).toHaveBeenCalledOnce();
  });

  it('loads the week of the target sheet and hides the balance of a missing day', () => {
    mealDays.statusOf.mockReturnValue('failed');
    renderSheet();

    expect(mealDays.load).toHaveBeenCalledWith('2026-10-12', '2026-10-18');
    expect(screen.queryByRole('button', { name: t('dayBalance.title') })).toBeNull();
    expect(screen.getByRole('button', { name: t('loadFailed.day') })).toBeTruthy();
  });
});
