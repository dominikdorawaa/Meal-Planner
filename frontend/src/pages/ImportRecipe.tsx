import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, getToken } from '../lib/apiClient';
import { pluralForm, t, type MessageKey } from '../i18n';
import { resizeRecipePhoto } from '../lib/recipePhoto';
import {
  countdownTo,
  IMPORT_MAX_PHOTOS,
  IMPORT_PHOTO_MAX_SIZE,
  IMPORT_PHOTO_QUALITY,
  IMPORT_PDF_MAX_BYTES,
  IMPORT_TEXT_MAX_LENGTH,
  isImportRunning,
  type ImportQuota,
  type RecipeImportJob,
} from '../lib/recipeImport';
import { notifyRecipeImportsChanged, useRecipeImportJob } from '../lib/recipeImportJobs';
import { ImportNotifications } from '../components/ImportNotifications';
import { FIELD_CLASS, LABEL_CLASS } from '../lib/formStyles';
import { normalizedLink, RECIPE_SOURCE_MAX_LENGTH } from '../lib/recipeSource';
import { canReadClipboard, readRecipeClipboard } from '../lib/recipeClipboard';
import {
  claimShare,
  discardShare,
  loadSharedRecipe,
  releaseShare,
  type ImportContent,
  type SharedRecipe,
  type ShareProblem,
} from '../lib/sharedRecipe';
import { SharedRecipeCard } from '../components/SharedRecipeCard';

const COUNTDOWN_TICK_MS = 30_000;

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), COUNTDOWN_TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function countdownLabel(resetsAt: string, now: number): string {
  const { hours, minutes } = countdownTo(resetsAt, now);
  return hours > 0
    ? t('recipeImport.countdownHours', { hours, minutes })
    : t('recipeImport.countdownMinutes', { minutes });
}

function QuotaLine({ quota, now }: { quota: ImportQuota; now: number }) {
  if (!quota.available) {
    return (
      <p role="status" className="text-sm font-semibold text-error bg-error/10 rounded-2xl px-4 py-3">
        {t('recipeImport.unavailable', { time: countdownLabel(quota.resets_at, now) })}
      </p>
    );
  }
  if (quota.remaining === 0) {
    return (
      <p role="status" className="text-sm font-semibold text-on-surface bg-surface-container-low rounded-2xl px-4 py-3">
        {t('recipeImport.limitReached', { time: countdownLabel(quota.resets_at, now) })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm font-medium text-on-surface-variant px-1">
      {t(`recipeImport.remaining.${pluralForm(quota.remaining)}` as MessageKey, { count: quota.remaining })}
      <span className="block text-xs mt-0.5">{t('recipeImport.resetsIn', { time: countdownLabel(quota.resets_at, now) })}</span>
    </p>
  );
}

function resumedImportId(state: unknown): string | null {
  const id = (state as { importId?: unknown } | null)?.importId;
  return typeof id === 'string' ? id : null;
}

function shareProblemMessage(problem: ShareProblem): string {
  switch (problem) {
    case 'tooManyPhotos': return t('recipeImport.tooManyPhotos', { count: IMPORT_MAX_PHOTOS });
    case 'pdfTooLarge': return t('recipeImport.pdfTooLarge');
    case 'mixedFiles': return t('recipeImport.shareMixedFiles');
    case 'empty': return t('recipeImport.shareEmpty');
  }
}

interface PendingShare {
  id: string;
  content: ImportContent;
  status: 'sending' | 'sent' | 'waiting';
}

export default function ImportRecipe() {
  const navigate = useNavigate();
  const location = useLocation();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [quota, setQuota] = useState<ImportQuota | null>(null);
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [starting, setStarting] = useState(false);
  const requestedId = resumedImportId(location.state);
  const [openedId, setOpenedId] = useState(requestedId);
  const [jobId, setJobId] = useState<string | null>(requestedId);
  if (requestedId !== openedId) {
    setOpenedId(requestedId);
    if (requestedId) setJobId(requestedId);
  }
  const [error, setError] = useState<string | null>(() =>
    (location.state as { shareFailed?: unknown } | null)?.shareFailed === true ? t('recipeImport.shareFailed') : null);
  const [pasting, setPasting] = useState(false);
  const [share, setShare] = useState<PendingShare | null>(null);
  const textImportButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);
  const blocked = quota !== null && (!quota.available || quota.remaining === 0);
  const now = useNow(quota !== null);
  const renewed = quota !== null && now >= Date.parse(quota.resets_at);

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

  const openRecipe = (finished: RecipeImportJob, index: number) => {
    const item = finished.recipes.find(recipe => recipe.index === index);
    if (!item) return;
    navigate('/add-recipe', { replace: true, state: { importedRecipe: item.recipe, importJob: { id: finished.id, index } } });
  };

  const { job, setJob } = useRecipeImportJob(jobId, finished => {
    setShare(current => (current?.status === 'sent' ? null : current));
    if (finished.status === 'FAILED') {
      setError(finished.error ?? t('recipeImport.failed'));
      setJobId(null);
      api.recipeImports.dismiss(finished.id).catch(() => undefined);
    } else if (finished.recipes.length === 1) {
      openRecipe(finished, finished.recipes[0].index);
    } else if (finished.recipes.length === 0) {
      navigate('/recipes', { replace: true });
    }
    api.recipeImports.quota().then(setQuota).catch(() => undefined);
  });
  const running = job !== null && isImportRunning(job);
  const found = job?.status === 'READY' ? job.recipes : [];

  const runImport = async (source: { photos?: Blob[]; pdf?: File; text?: string; url?: string }): Promise<boolean> => {
    setStarting(true);
    setError(null);
    setJobId(null);
    try {
      const started = await api.recipeImports.start(source);
      notifyRecipeImportsChanged();
      if (!mounted.current) return true;
      setJob(started);
      setJobId(started.id);
      return true;
    } catch (err) {
      if (!mounted.current) return false;
      setError(err instanceof ApiError ? err.message : t('recipeImport.failed'));
      api.recipeImports.quota().then(setQuota).catch(() => undefined);
      return false;
    } finally {
      if (mounted.current) setStarting(false);
    }
  };

  const importPhotos = async (files: Blob[]): Promise<boolean> => {
    if (files.length > IMPORT_MAX_PHOTOS) {
      setError(t('recipeImport.tooManyPhotos', { count: IMPORT_MAX_PHOTOS }));
      return false;
    }
    const photos: Blob[] = [];
    try {
      for (const file of files) {
        photos.push(await resizeRecipePhoto(file, IMPORT_PHOTO_MAX_SIZE, IMPORT_PHOTO_QUALITY));
      }
    } catch {
      setError(t('recipeImport.photoUnreadable'));
      return false;
    }
    return runImport({ photos });
  };

  const importContent = (content: ImportContent): Promise<boolean> => {
    switch (content.kind) {
      case 'photos': return importPhotos(content.photos);
      case 'pdf': return runImport({ pdf: content.pdf });
      case 'link': return runImport({ url: content.url });
      case 'text': return runImport({ text: content.text });
    }
  };

  const sendShare = async ({ id, content }: { id: string; content: ImportContent }) => {
    setShare({ id, content, status: 'sending' });
    const sent = await importContent(content);
    if (sent) await discardShare(id).catch(() => undefined);
    else if (!getToken()) releaseShare(id);
    if (mounted.current) setShare(current => (current?.id === id ? { ...current, status: sent ? 'sent' : 'waiting' } : current));
  };

  const openShare = useEffectEvent(async ({ id, content }: SharedRecipe) => {
    if (content.kind === 'invalid') {
      setError(shareProblemMessage(content.problem));
      await discardShare(id);
      return;
    }
    const claim = await claimShare(id);
    if (claim === 'claimed') await sendShare({ id, content });
    else if (claim === 'alreadyClaimed') setShare(current => current ?? { id, content, status: 'waiting' });
  });

  useEffect(() => {
    loadSharedRecipe()
      .then(shared => { if (shared && mounted.current) return openShare(shared); })
      .catch(() => { if (mounted.current) setError(t('recipeImport.shareFailed')); });
  }, []);

  const dropShare = (id: string) => {
    setShare(null);
    setError(null);
    discardShare(id).catch(() => undefined);
  };

  const handlePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) await importPhotos(files);
  };

  const handlePdf = async (event: ChangeEvent<HTMLInputElement>) => {
    const pdf = event.target.files?.[0];
    event.target.value = '';
    if (!pdf) return;
    if (pdf.size > IMPORT_PDF_MAX_BYTES) {
      setError(t('recipeImport.pdfTooLarge'));
      return;
    }
    await runImport({ pdf });
  };

  const importText = () => {
    const pastedLink = normalizedLink(text);
    return runImport(pastedLink ? { url: pastedLink } : { text: text.trim() });
  };

  const linkToImport = normalizedLink(link);

  const pasteRecipe = async () => {
    setPasting(true);
    setError(null);
    try {
      const content = await readRecipeClipboard();
      if (!mounted.current) return;
      if (!content) {
        setError(t('recipeImport.clipboardEmpty'));
      } else if (content.kind === 'text') {
        setText(content.text.slice(0, IMPORT_TEXT_MAX_LENGTH));
        textImportButton.current?.scrollIntoView({ block: 'center' });
      } else {
        await importContent(content);
      }
    } catch {
      if (mounted.current) setError(t('recipeImport.clipboardBlocked'));
    } finally {
      if (mounted.current) setPasting(false);
    }
  };

  const disabled = starting || running || blocked || pasting || share?.status === 'sending';
  const tileClass = 'flex-1 min-h-[104px] rounded-[22px] bg-surface-container-low flex flex-col items-center justify-center gap-1.5 px-2 text-center text-on-surface active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100';

  return (
    <div className="bg-surface font-body text-on-surface min-h-screen pb-10 flex flex-col">
      <header className="sticky top-0 w-full z-40 bg-surface pt-safe">
        <div className="h-16 max-w-xl mx-auto px-3 flex items-center gap-1.5">
          <button onClick={() => navigate(-1)} aria-label={t('recipe.close')} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container active:bg-surface-container-high transition-colors">
            <span aria-hidden="true" className="material-symbols-outlined">close</span>
          </button>
          <h1 className="flex-1 min-w-0 truncate font-headline font-extrabold text-[22px] tracking-tight text-on-surface">{t('recipeImport.title')}</h1>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-1 flex flex-col gap-4">
        <p className="text-[13.5px] leading-relaxed text-on-surface-variant px-1">{t('recipeImport.lead')}</p>

        {quota && <QuotaLine quota={quota} now={now} />}

        {error && (
          <p role="alert" className="text-sm font-semibold text-error bg-error/10 rounded-2xl px-4 py-3">{error}</p>
        )}

        {share && (
          <SharedRecipeCard
            content={share.content}
            waiting={share.status === 'waiting'}
            disabled={disabled}
            onRetry={() => sendShare(share)}
            onDiscard={() => dropShare(share.id)}
          />
        )}

        {(starting || running || share?.status === 'sending') && (
          <section role="status" aria-live="polite" className="rounded-[22px] bg-surface-container-low px-4 py-4 flex items-start gap-3">
            <span aria-hidden="true" className="mt-0.5 w-6 h-6 shrink-0 border-[3px] border-primary/20 border-t-primary rounded-full animate-spin" />
            <span className="flex-1 min-w-0 flex flex-col gap-1">
              <span className="font-headline font-bold text-[15px] text-on-surface">
                {t(job && running ? `recipeImport.stage.${job.status}` as MessageKey : 'recipeImport.sending')}
              </span>
              {job?.source_label && (
                <span className="text-[13px] font-semibold text-on-surface truncate">{job.source_label}</span>
              )}
              <span className="text-[13px] leading-snug text-on-surface-variant">{t('recipeImport.backgroundHint')}</span>
            </span>
          </section>
        )}
        {(starting || running) && <ImportNotifications />}

        {job && found.length > 1 && (
          <section className="flex flex-col gap-2" aria-labelledby="import-found-title">
            <h2 id="import-found-title" className="text-sm font-bold text-on-surface px-1">
              {t(`recipeImport.found.${pluralForm(found.length)}` as MessageKey, { count: found.length })}
            </h2>
            {found.map(({ index, recipe }) => (
              <button
                key={index}
                type="button"
                onClick={() => openRecipe(job, index)}
                className="w-full min-h-[56px] rounded-2xl bg-surface-container-low px-4 flex items-center gap-3 text-left active:scale-[0.98] transition-transform"
              >
                <span className="flex-1 min-w-0 text-[15px] font-semibold text-on-surface truncate">{recipe.name}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>
              </button>
            ))}
          </section>
        )}

        {canReadClipboard() && (
          <button
            type="button"
            disabled={disabled}
            onClick={pasteRecipe}
            className="w-full h-[52px] rounded-full bg-surface-container-low text-on-surface font-bold text-[15px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-[22px]">content_paste</span>
            {t('recipeImport.paste')}
          </button>
        )}

        <div className="flex gap-2.5">
          <button type="button" disabled={disabled} onClick={() => cameraInput.current?.click()} className={tileClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-[26px]">photo_camera</span>
            <span className="font-bold text-sm">{t('recipeImport.camera')}</span>
          </button>
          <button type="button" disabled={disabled} onClick={() => galleryInput.current?.click()} className={tileClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-[26px]">photo_library</span>
            <span className="font-bold text-sm">{t('recipeImport.gallery')}</span>
          </button>
          <button type="button" disabled={disabled} onClick={() => pdfInput.current?.click()} className={tileClass}>
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-[26px]">picture_as_pdf</span>
            <span className="font-bold text-sm">{t('recipeImport.pdf')}</span>
          </button>
        </div>
        <p className="text-xs text-on-surface-variant px-1 -mt-2">{t('recipeImport.photoHint')}</p>

        <form
          noValidate
          className="flex flex-col gap-2.5"
          onSubmit={event => {
            event.preventDefault();
            if (linkToImport && !disabled) runImport({ url: linkToImport });
          }}
        >
          <label htmlFor="recipe-import-link" className={LABEL_CLASS}>{t('recipeImport.linkLabel')}</label>
          <div className="relative">
            <input
              id="recipe-import-link"
              type="url"
              inputMode="url"
              autoComplete="off"
              value={link}
              maxLength={RECIPE_SOURCE_MAX_LENGTH}
              onChange={event => setLink(event.target.value)}
              placeholder={t('recipeImport.linkPlaceholder')}
              aria-describedby="recipe-import-link-hint"
              className={FIELD_CLASS}
            />
          </div>
          <p id="recipe-import-link-hint" className="text-xs text-on-surface-variant px-1">{t('recipeImport.linkHint')}</p>
          <button
            type="submit"
            disabled={disabled || !linkToImport}
            className="w-full h-[52px] rounded-full bg-primary text-on-primary font-bold text-[15px] active:scale-[0.98] transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
          >
            {t('recipeImport.fromLink')}
          </button>
        </form>

        <div className="flex flex-col gap-2.5">
          <label htmlFor="recipe-import-text" className={LABEL_CLASS}>{t('recipeImport.textLabel')}</label>
          <textarea
            id="recipe-import-text"
            value={text}
            maxLength={IMPORT_TEXT_MAX_LENGTH}
            onChange={event => setText(event.target.value)}
            placeholder={t('recipeImport.textPlaceholder')}
            rows={6}
            className={`${FIELD_CLASS} h-auto min-h-[140px] py-3 resize-none`}
          />
          <button
            ref={textImportButton}
            type="button"
            disabled={disabled || !text.trim()}
            onClick={importText}
            className="w-full h-[52px] rounded-full bg-primary text-on-primary font-bold text-[15px] active:scale-[0.98] transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
          >
            {t('recipeImport.fromText')}
          </button>
        </div>

        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" data-testid="recipe-import-camera" onChange={handlePhoto} />
        <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" data-testid="recipe-import-gallery" onChange={handlePhoto} />
        <input ref={pdfInput} type="file" accept="application/pdf,.pdf" className="hidden" data-testid="recipe-import-pdf" onChange={handlePdf} />
      </main>

    </div>
  );
}
