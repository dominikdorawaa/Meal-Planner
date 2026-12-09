import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { type AuthUser, type RecipeSummary, ApiError, api } from './apiClient';
import { resolveMealProduct } from './mealProducts';
import { profileMealTypes } from './mealTypes';
import { sortRecipes } from './recipeFilters';
import { useMealStore, type MealDays } from './useMealStore';

export type ProfileStatus = 'loading' | 'failed' | 'needsOnboarding' | 'needsConsent' | 'ready';

type ProfileFetch = 'loading' | 'failed' | 'loaded';

type DataPart = 'recipes' | 'meals' | 'shoppingList' | 'shoppingListRecipes';

type LoadFailures = Record<DataPart, boolean>;

const NO_FAILURES: LoadFailures = { recipes: false, meals: false, shoppingList: false, shoppingListRecipes: false };

interface AppData {
  user: AuthUser | null;
  profile: any;
  profileStatus: ProfileStatus;
  recipes: any[];
  userMeals: any[];
  mealHistory: any[];
  mealHistoryFailed: boolean;
  refreshMealHistory: () => Promise<void>;
  mealDays: MealDays;
  shoppingList: any[];
  shoppingListRecipes: any[];
  loading: boolean;
  loadFailed: LoadFailures;
  onLogout: () => void;
  reload: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  applyProfile: (profile: unknown) => void;
  saveProfile: (changes: Record<string, unknown>) => Promise<unknown>;
  refreshRecipes: () => Promise<void>;
  upsertRecipe: (recipe: RecipeSummary) => void;
  refreshMeals: () => Promise<void>;
  refreshShoppingList: () => Promise<void>;
  getConsumedForDay: (date: string, excludedMealId?: string | null) => { kcal: number, protein: number, fat: number, carbs: number };
  setUserMeals: React.Dispatch<React.SetStateAction<any[]>>;
  setShoppingList: React.Dispatch<React.SetStateAction<any[]>>;
}

const AppDataContext = createContext<AppData>({
  user: null,
  profile: null,
  profileStatus: 'loading',
  recipes: [],
  userMeals: [],
  mealHistory: [],
  mealHistoryFailed: false,
  refreshMealHistory: async () => {},
  mealDays: { statusOf: () => 'loaded', load: async () => {}, retry: async () => {} },
  shoppingList: [],
  shoppingListRecipes: [],
  loading: true,
  loadFailed: NO_FAILURES,
  onLogout: () => {},
  reload: async () => {},
  refreshProfile: async () => {},
  applyProfile: () => {},
  saveProfile: async () => null,
  refreshRecipes: async () => {},
  upsertRecipe: () => {},
  refreshMeals: async () => {},
  refreshShoppingList: async () => {},
  getConsumedForDay: () => ({ kcal: 0, protein: 0, fat: 0, carbs: 0 }),
  setUserMeals: () => {},
  setShoppingList: () => {},
});

function parseProfileJSON(data: any) {
  if (!data) return data;
  const newData = { ...data };
  if (typeof newData.meal_config === 'string') {
    try { newData.meal_config = JSON.parse(newData.meal_config); } catch (e) { console.error("Error parsing meal_config", e); }
  }
  if (typeof newData.visible_meals === 'string') {
    try { newData.visible_meals = JSON.parse(newData.visible_meals); } catch (e) { console.error("Error parsing visible_meals", e); }
  }
  return newData;
}

function isMissingProfile(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

async function fetchProfile(): Promise<{ fetch: ProfileFetch, data: unknown }> {
  try {
    return { fetch: 'loaded', data: await api.profile.get() };
  } catch (error) {
    return isMissingProfile(error) ? { fetch: 'loaded', data: null } : { fetch: 'failed', data: null };
  }
}

function resolveProfileStatus(fetch: ProfileFetch, profile: { target_kcal?: number; health_consent_at?: string | null } | null): ProfileStatus {
  if (fetch !== 'loaded') return fetch;
  if ((profile?.target_kcal ?? 0) <= 0) return 'needsOnboarding';
  return profile?.health_consent_at ? 'ready' : 'needsConsent';
}

function uniqueListRecipes(entries: any[]) {
  const recipes = entries.map(entry => ({ ...entry.recipe, portions: entry.portions }));
  return Array.from(new Map(recipes.map(recipe => [recipe.id, recipe])).values());
}

interface AppDataProviderProps {
  children: React.ReactNode;
  user: AuthUser | null;
  onLogout: () => void;
}

export function AppDataProvider({ children, user, onLogout }: AppDataProviderProps) {
  const [profile, setProfile] = useState<any>(null);
  const [profileFetch, setProfileFetch] = useState<ProfileFetch>('loading');
  const [recipes, setRecipes] = useState<any[]>([]);
  const [shoppingList, setShoppingList] = useState<any[]>([]);
  const [shoppingListRecipes, setShoppingListRecipes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [loadFailed, setLoadFailed] = useState(NO_FAILURES);

  const latestRecipesRequest = useRef(0);
  const loadedParts = useRef(new Set<DataPart>());
  const activeUserId = useRef<string | null>(null);

  const finishPart = useCallback((part: DataPart, succeeded: boolean) => {
    if (succeeded) loadedParts.current.add(part);
    const failed = !loadedParts.current.has(part);
    setLoadFailed(previous => ({ ...previous, [part]: failed }));
  }, []);

  const refreshRecipes = useCallback(async () => {
    const recipesRequest = ++latestRecipesRequest.current;
    const data = await api.recipes.getAll().catch(() => null);
    if (recipesRequest !== latestRecipesRequest.current) return;
    if (data) setRecipes(data);
    finishPart('recipes', data !== null);
  }, [finishPart]);

  const isActiveUser = useCallback((userId: string) => activeUserId.current === userId, []);
  const finishMeals = useCallback((succeeded: boolean) => finishPart('meals', succeeded), [finishPart]);
  const { userMeals, setUserMeals, mealHistory, mealHistoryFailed, refreshMealHistory, mealDays, refreshMeals, resetMeals } = useMealStore(user?.userId ?? null, isActiveUser, finishMeals);

  const refreshShoppingList = useCallback(async () => {
    if (!user) return;
    const [items, listRecipes] = await Promise.all([
      api.shoppingList.getItems().catch(() => null),
      api.shoppingList.getRecipes().catch(() => null),
    ]);
    if (activeUserId.current !== user.userId) return;
    if (items) setShoppingList(items);
    if (listRecipes) setShoppingListRecipes(uniqueListRecipes(listRecipes));
    finishPart('shoppingList', items !== null);
    finishPart('shoppingListRecipes', listRecipes !== null);
  }, [user, finishPart]);

  const loadAll = useCallback(async () => {
    const userId = user?.userId ?? null;
    if (activeUserId.current !== userId) {
      activeUserId.current = userId;
      latestRecipesRequest.current++;
      loadedParts.current.clear();
      setLoadFailed(NO_FAILURES);
      setProfile(null);
      setRecipes([]);
      resetMeals();
      setShoppingList([]);
      setShoppingListRecipes([]);
    }
    setProfileFetch('loading');
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const [profileResult] = await Promise.all([fetchProfile(), refreshRecipes(), refreshMeals(), refreshShoppingList()]);
    if (activeUserId.current !== userId) return;
    if (profileResult.fetch === 'loaded') {
      setProfile(parseProfileJSON(profileResult.data) ?? null);
    }
    setProfileFetch(profileResult.fetch);
    setLoading(false);
  }, [user, refreshRecipes, refreshMeals, resetMeals, refreshShoppingList]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const result = await fetchProfile();
    if (result.fetch === 'failed') return;
    setProfile(parseProfileJSON(result.data) ?? null);
    setProfileFetch('loaded');
  }, [user]);

  const applyProfile = useCallback((data: unknown) => {
    setProfile(parseProfileJSON(data) ?? null);
    setProfileFetch('loaded');
  }, []);

  const saveProfile = useCallback(async (changes: Record<string, unknown>) => {
    const saved = await api.profile.update(changes);
    setProfile((prev: Record<string, unknown> | null) => ({ ...prev, ...changes, ...parseProfileJSON(saved) }));
    setProfileFetch('loaded');
    return saved;
  }, []);

  const upsertRecipe = useCallback((recipe: RecipeSummary) => {
    setRecipes(current => sortRecipes([...current.filter(known => known.id !== recipe.id), recipe], 'name', []));
    void refreshRecipes();
  }, [refreshRecipes]);

  const getConsumedForDay = useCallback((date: string, excludedMealId?: string | null) => {
    const visibleMealsList = profileMealTypes(profile).filter(meal => meal.visible).map(meal => meal.id);

    const mealsToday = userMeals.filter(m => m.meal_date === date && m.id !== excludedMealId && visibleMealsList.includes(m.meal_type));
    let kcal = 0, protein = 0, fat = 0, carbs = 0;

    mealsToday.forEach(meal => {
      if (meal.recipe) {
        const rec = recipes.find(r => r.id === (meal.recipe?.id || meal.recipe))
          ?? (typeof meal.recipe?.kcal === 'number' ? meal.recipe : null);
        if (rec) {
          const mult = meal.portions_consumed || 1;
          kcal += Math.round(rec.kcal * mult);
          protein += parseFloat((rec.protein * mult).toFixed(1));
          fat += parseFloat((rec.fat * mult).toFixed(1));
          carbs += parseFloat((rec.carbs * mult).toFixed(1));
        }
      } else if (meal.product) {
        const prod = resolveMealProduct(meal, userMeals);
        if (prod) {
          const weight = meal.portions_consumed || 100;
          const factor = prod.unit === 'pc' ? weight : (weight / 100);
          kcal += Math.round(prod.kcal * factor);
          protein += parseFloat((prod.protein * factor).toFixed(1));
          fat += parseFloat((prod.fat * factor).toFixed(1));
          carbs += parseFloat((prod.carbs * factor).toFixed(1));
        }
      } else {
        kcal += Number(meal.manual_kcal) || 0;
        protein += Number(meal.manual_protein) || 0;
        fat += Number(meal.manual_fat) || 0;
        carbs += Number(meal.manual_carbs) || 0;
      }
    });

    return {
      kcal,
      protein: parseFloat(protein.toFixed(1)),
      fat: parseFloat(fat.toFixed(1)),
      carbs: parseFloat(carbs.toFixed(1))
    };
  }, [userMeals, recipes, profile]);

  const profileStatus = resolveProfileStatus(profileFetch, profile);

  return (
    <AppDataContext.Provider value={{
      user, profile, profileStatus, recipes, userMeals, mealHistory, mealHistoryFailed, refreshMealHistory, mealDays, shoppingList, shoppingListRecipes,
      loading, loadFailed, onLogout, reload: loadAll, refreshProfile, applyProfile, saveProfile, refreshRecipes, upsertRecipe, refreshMeals, refreshShoppingList,
      getConsumedForDay, setUserMeals, setShoppingList
    }}>
      {children}
    </AppDataContext.Provider>
  );
}

export const useAppData = () => useContext(AppDataContext);
