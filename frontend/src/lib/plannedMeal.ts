import { api } from './apiClient';

export async function findPlannedMeal(knownMeals: any[], mealId: string) {
  const known = knownMeals.find(meal => meal.id === mealId);
  if (known) return known;
  const meals = await api.meals.getAll();
  return meals.find(meal => meal.id === mealId) ?? null;
}
