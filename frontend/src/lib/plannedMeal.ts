import { useCallback, useEffect, useRef } from 'react';
import { api } from './apiClient';
import { useAppData } from './AppDataContext';

export function usePlannedMealLoader() {
  const { userMeals } = useAppData();
  const knownMeals = useRef(userMeals);

  useEffect(() => {
    knownMeals.current = userMeals;
  }, [userMeals]);

  return useCallback(async (mealId: string) => {
    const known = knownMeals.current.find(meal => meal.id === mealId);
    if (known) return known;
    const meals = await api.meals.getAll();
    return meals.find(meal => meal.id === mealId) ?? null;
  }, []);
}
