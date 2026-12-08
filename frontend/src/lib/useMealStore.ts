import { useCallback, useMemo, useRef, useState } from 'react';
import { api } from './apiClient';
import { addDaysToIsoDate, daysBetweenIsoDates, parseIsoDate, todayIsoDate } from './planDates';

export type MealDayStatus = 'loading' | 'failed' | 'loaded';

export interface MealDays {
  statusOf: (date: string) => MealDayStatus;
  load: (from: string, to: string) => Promise<void>;
  retry: () => Promise<void>;
}

type PlannedMeals = Awaited<ReturnType<typeof api.meals.getRange>>;

const DAYS_BEFORE_TODAY = 7;
const DAYS_AFTER_TODAY = 13;
const NO_DAYS: ReadonlySet<string> = new Set();

function daysInRange(from: string, to: string): string[] {
  if (!parseIsoDate(from) || !parseIsoDate(to)) return [];
  return Array.from({ length: Math.max(0, daysBetweenIsoDates(from, to) + 1) }, (_, index) => addDaysToIsoDate(from, index));
}

function groupNeighbours(days: Iterable<string>): string[][] {
  const groups: string[][] = [];
  for (const day of [...new Set(days)].sort()) {
    const group = groups.at(-1);
    if (group && addDaysToIsoDate(group.at(-1)!, 1) === day) group.push(day);
    else groups.push([day]);
  }
  return groups;
}

export function useMealStore(userId: string | null, isCurrentUser: (userId: string) => boolean, onLoad: (succeeded: boolean) => void) {
  const [userMeals, setUserMeals] = useState<PlannedMeals>([]);
  const [recentMeals, setRecentMeals] = useState<PlannedMeals>([]);
  const [mealHistoryFailed, setMealHistoryFailed] = useState(false);
  const [loadedDays, setLoadedDays] = useState(NO_DAYS);
  const [failedDays, setFailedDays] = useState(NO_DAYS);
  const lastRequest = useRef(0);
  const requestedDays = useRef(new Map<string, number>());
  const appliedDays = useRef(new Map<string, number>());
  const failedRequests = useRef(new Set<string>());
  const appliedRecent = useRef(0);
  const historyLoaded = useRef(false);

  const resetMeals = useCallback(() => {
    requestedDays.current.clear();
    appliedDays.current.clear();
    failedRequests.current.clear();
    setUserMeals([]);
    historyLoaded.current = false;
    setRecentMeals([]);
    setMealHistoryFailed(false);
    setLoadedDays(NO_DAYS);
    setFailedDays(NO_DAYS);
  }, []);

  const fetchDays = useCallback(async (days: string[]) => {
    if (!userId) return;
    const request = ++lastRequest.current;
    days.forEach(day => {
      requestedDays.current.set(day, request);
      failedRequests.current.delete(day);
    });
    setFailedDays(new Set(failedRequests.current));
    const meals = await api.meals.getRange(days[0], days[days.length - 1]).catch(() => null);
    if (!isCurrentUser(userId)) return;
    if (meals) {
      const fresh = new Set(days.filter(day => (appliedDays.current.get(day) ?? 0) < request));
      fresh.forEach(day => {
        appliedDays.current.set(day, request);
        failedRequests.current.delete(day);
      });
      setUserMeals(current => [
        ...current.filter(meal => !fresh.has(meal.meal_date)),
        ...meals.filter(meal => fresh.has(meal.meal_date)),
      ]);
      setLoadedDays(new Set(appliedDays.current.keys()));
    } else {
      days.filter(day => !appliedDays.current.has(day) && requestedDays.current.get(day) === request)
        .forEach(day => failedRequests.current.add(day));
    }
    setFailedDays(new Set(failedRequests.current));
    onLoad(meals !== null);
  }, [userId, isCurrentUser, onLoad]);

  const fetchGroups = useCallback(async (days: Iterable<string>) => {
    await Promise.all(groupNeighbours(days).map(fetchDays));
  }, [fetchDays]);

  const refreshMealHistory = useCallback(async () => {
    if (!userId) return;
    const request = ++lastRequest.current;
    const recent = await api.meals.recent().catch(() => null);
    if (!isCurrentUser(userId)) return;
    if (recent && request > appliedRecent.current) {
      appliedRecent.current = request;
      historyLoaded.current = true;
      setRecentMeals(recent);
    }
    setMealHistoryFailed(!historyLoaded.current);
  }, [userId, isCurrentUser]);

  const refreshMeals = useCallback(async () => {
    const today = todayIsoDate();
    const startingDays = daysInRange(addDaysToIsoDate(today, -DAYS_BEFORE_TODAY), addDaysToIsoDate(today, DAYS_AFTER_TODAY));
    await Promise.all([fetchGroups([...startingDays, ...requestedDays.current.keys()]), refreshMealHistory()]);
  }, [fetchGroups, refreshMealHistory]);

  const load = useCallback(
    (from: string, to: string) => fetchGroups(
      daysInRange(from, to).filter(day => !requestedDays.current.has(day) || failedRequests.current.has(day)),
    ),
    [fetchGroups],
  );

  const retry = useCallback(() => fetchGroups(failedRequests.current), [fetchGroups]);

  const mealDays = useMemo<MealDays>(() => ({
    statusOf: date => (loadedDays.has(date) ? 'loaded' : failedDays.has(date) ? 'failed' : 'loading'),
    load,
    retry,
  }), [loadedDays, failedDays, load, retry]);

  const mealHistory = useMemo(() => [...recentMeals, ...userMeals], [recentMeals, userMeals]);

  return { userMeals, setUserMeals, mealHistory, mealHistoryFailed, refreshMealHistory, mealDays, refreshMeals, resetMeals };
}
