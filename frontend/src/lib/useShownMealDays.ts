import { useEffect } from 'react';
import { useAppData } from './AppDataContext';

export function useShownMealDays(from: string | null | undefined, to = from) {
  const { loading, mealDays } = useAppData();
  const { load } = mealDays;

  useEffect(() => {
    if (!loading && from && to) void load(from, to);
  }, [loading, load, from, to]);

  return mealDays;
}
