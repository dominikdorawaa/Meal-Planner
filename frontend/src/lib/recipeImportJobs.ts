import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { api } from './apiClient';
import { IMPORT_POLL_INTERVAL_MS, isImportRunning, type RecipeImportJob } from './recipeImport';

export function useRecipeImportJobs() {
  const [jobs, setJobs] = useState<RecipeImportJob[]>([]);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(current => current + 1), []);
  const running = jobs.some(isImportRunning);

  useEffect(() => {
    let active = true;
    api.recipeImports.list()
      .then(result => { if (active) setJobs(result.imports); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [version]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(refresh, IMPORT_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, jobs, refresh]);

  return { jobs, setJobs, refresh };
}

export function useRecipeImportJob(id: string | null, onFinished: (job: RecipeImportJob) => void) {
  const [job, setJob] = useState<RecipeImportJob | null>(null);
  const [version, setVersion] = useState(0);
  const running = job !== null && job.id === id && isImportRunning(job);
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
      .catch(() => undefined);
    return () => { active = false; };
  }, [id, version]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setVersion(current => current + 1), IMPORT_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, job]);

  return { job: job && job.id === id ? job : null, setJob };
}
