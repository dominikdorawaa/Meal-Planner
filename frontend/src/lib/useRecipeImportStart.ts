import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { api, ApiError } from './apiClient';
import {
  IMPORT_MAX_PHOTOS,
  IMPORT_PDF_MAX_BYTES,
  IMPORT_PHOTO_MAX_SIZE,
  IMPORT_PHOTO_QUALITY,
  type ImportQuota,
  type RecipeImportJob,
} from './recipeImport';
import { notifyRecipeImportsChanged } from './recipeImportJobs';
import { resizeRecipePhoto } from './recipePhoto';
import type { ImportContent } from './sharedRecipe';

const COUNTDOWN_TICK_MS = 30_000;

type ImportSource = Parameters<typeof api.recipeImports.start>[0];

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), COUNTDOWN_TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

async function resizedPhotos(files: Blob[]): Promise<Blob[]> {
  const photos: Blob[] = [];
  for (const file of files) {
    photos.push(await resizeRecipePhoto(file, IMPORT_PHOTO_MAX_SIZE, IMPORT_PHOTO_QUALITY));
  }
  return photos;
}

function contentProblem(content: ImportContent): string | null {
  if (content.kind === 'photos' && content.photos.length > IMPORT_MAX_PHOTOS) {
    return t('recipeImport.tooManyPhotos', { count: IMPORT_MAX_PHOTOS });
  }
  if (content.kind === 'pdf' && content.pdf.size > IMPORT_PDF_MAX_BYTES) return t('recipeImport.pdfTooLarge');
  return null;
}

async function importSource(content: ImportContent): Promise<ImportSource> {
  switch (content.kind) {
    case 'photos': return { photos: await resizedPhotos(content.photos) };
    case 'pdf': return { pdf: content.pdf };
    case 'link': return { url: content.url };
    case 'text': return { text: content.text };
  }
}

type StartedHandler = (job: RecipeImportJob) => void;

export function useRecipeImportStart(initialError: string | null = null) {
  const [quota, setQuota] = useState<ImportQuota | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(initialError);
  const mounted = useRef(true);
  const now = useNow(quota !== null);
  const renewed = quota !== null && now >= Date.parse(quota.resets_at);
  const blocked = quota !== null && (!quota.available || quota.remaining === 0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    api.recipeImports.quota()
      .then(result => { if (active) setQuota(result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [renewed]);

  const refreshQuota = () => {
    api.recipeImports.quota().then(setQuota).catch(() => undefined);
  };

  const send = async (content: ImportContent, onStarted: StartedHandler): Promise<boolean> => {
    let source: ImportSource;
    try {
      source = await importSource(content);
    } catch {
      if (mounted.current) setError(t('recipeImport.photoUnreadable'));
      return false;
    }
    try {
      const job = await api.recipeImports.start(source);
      notifyRecipeImportsChanged();
      if (mounted.current) onStarted(job);
      return true;
    } catch (failure) {
      if (!mounted.current) return false;
      setError(failure instanceof ApiError ? failure.message : t('recipeImport.failed'));
      refreshQuota();
      return false;
    }
  };

  const start = async (content: ImportContent, onStarted: StartedHandler): Promise<boolean> => {
    const problem = contentProblem(content);
    setError(problem);
    if (problem) return false;
    setStarting(true);
    const sent = await send(content, onStarted);
    if (mounted.current) setStarting(false);
    return sent;
  };

  return { quota, now, blocked, starting, error, setError, refreshQuota, start };
}
