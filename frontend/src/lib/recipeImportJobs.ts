import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { api, ApiError } from './apiClient';
import { IMPORT_POLL_INTERVAL_MS, isImportRunning, type RecipeImportJob } from './recipeImport';

export const RECIPE_IMPORTS_CHANGED = 'recipe-imports-changed';

export function notifyRecipeImportsChanged() {
  window.dispatchEvent(new Event(RECIPE_IMPORTS_CHANGED));
}

export function useRecipeImportJobs() {
  const [jobs, setJobs] = useState<RecipeImportJob[]>([]);
  const [version, setVersion] = useState(0);
  const [checks, setChecks] = useState(0);
  const refresh = useCallback(() => setVersion(current => current + 1), []);
  const running = jobs.some(isImportRunning);

  useEffect(() => {
    let active = true;
    api.recipeImports.list()
      .then(result => { if (active) setJobs(result.imports); })
      .catch(() => undefined)
      .finally(() => { if (active) setChecks(current => current + 1); });
    return () => { active = false; };
  }, [version]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(refresh, IMPORT_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, checks, refresh]);

  useEffect(() => {
    window.addEventListener(RECIPE_IMPORTS_CHANGED, refresh);
    return () => window.removeEventListener(RECIPE_IMPORTS_CHANGED, refresh);
  }, [refresh]);

  return { jobs, setJobs, refresh };
}

export function useRecipeImportJob(id: string | null, onFinished: (job: RecipeImportJob) => void) {
  const [job, setJob] = useState<RecipeImportJob | null>(null);
  const [version, setVersion] = useState(0);
  const [checks, setChecks] = useState(0);
  const [missing, setMissing] = useState<string | null>(null);
  const current = job && job.id === id ? job : null;
  const running = id !== null && missing !== id && (current === null || isImportRunning(current));
  const finished = useEffectEvent(onFinished);

  useEffect(() => {
    if (!id) return;
    let active = true;
    api.recipeImports.get(id)
      .then(result => {
        if (!active) return;
        setJob(result);
        if (!isImportRunning(result)) finished(result);
      })
      .catch(error => {
        if (active && error instanceof ApiError && error.status === 404) setMissing(id);
      })
      .finally(() => { if (active) setChecks(count => count + 1); });
    return () => { active = false; };
  }, [id, version]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setVersion(count => count + 1), IMPORT_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, checks]);

  return { job: current, setJob };
}
