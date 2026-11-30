import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/apiClient';
import { pluralForm, t, type MessageKey } from '../i18n';
import { resizeRecipePhoto } from '../lib/recipePhoto';
import {
  countdownTo,
  IMPORT_MAX_PHOTOS,
  IMPORT_PHOTO_MAX_SIZE,
  IMPORT_PHOTO_QUALITY,
  IMPORT_TEXT_MAX_LENGTH,
  type ImportedRecipe,
  type ImportQuota,
} from '../lib/recipeImport';
import { FIELD_CLASS, LABEL_CLASS } from '../lib/formStyles';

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

export default function ImportRecipe() {
  const navigate = useNavigate();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [quota, setQuota] = useState<ImportQuota | null>(null);
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<ImportedRecipe[]>([]);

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

  const openRecipe = (recipe: ImportedRecipe) => {
    navigate('/add-recipe', { replace: true, state: { importedRecipe: recipe } });
  };

  const runImport = async (source: { photos?: Blob[]; text?: string }) => {
    setImporting(true);
    setError(null);
    setFound([]);
    try {
      const result = await api.recipeImports.importRecipe(source);
      if (!mounted.current) return;
      setQuota(result.quota);
      if (result.recipes.length === 1) {
        openRecipe(result.recipes[0]);
        return;
      }
      setFound(result.recipes);
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof ApiError ? err.message : t('recipeImport.failed'));
      api.recipeImports.quota().then(setQuota).catch(() => undefined);
    } finally {
      setImporting(false);
    }
  };

  const handlePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    if (files.length > IMPORT_MAX_PHOTOS) {
      setError(t('recipeImport.tooManyPhotos', { count: IMPORT_MAX_PHOTOS }));
      return;
    }
    const photos: Blob[] = [];
    try {
      for (const file of files) {
        photos.push(await resizeRecipePhoto(file, IMPORT_PHOTO_MAX_SIZE, IMPORT_PHOTO_QUALITY));
      }
    } catch {
      setError(t('recipeImport.photoUnreadable'));
      return;
    }
    await runImport({ photos });
  };

  const disabled = importing || blocked;
  const tileClass = 'flex-1 min-h-[104px] rounded-[22px] bg-surface-container-low flex flex-col items-center justify-center gap-1.5 px-3 text-on-surface active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100';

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

        {found.length > 1 && (
          <section className="flex flex-col gap-2" aria-labelledby="import-found-title">
            <h2 id="import-found-title" className="text-sm font-bold text-on-surface px-1">
              {t(`recipeImport.found.${pluralForm(found.length)}` as MessageKey, { count: found.length })}
            </h2>
            {found.map((recipe, index) => (
              <button
                key={`${recipe.name}-${index}`}
                type="button"
                onClick={() => openRecipe(recipe)}
                className="w-full min-h-[56px] rounded-2xl bg-surface-container-low px-4 flex items-center gap-3 text-left active:scale-[0.98] transition-transform"
              >
                <span className="flex-1 min-w-0 text-[15px] font-semibold text-on-surface truncate">{recipe.name}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>
              </button>
            ))}
          </section>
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
        </div>
        <p className="text-xs text-on-surface-variant px-1 -mt-2">{t('recipeImport.photoHint')}</p>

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
            type="button"
            disabled={disabled || !text.trim()}
            onClick={() => runImport({ text: text.trim() })}
            className="w-full h-[52px] rounded-full bg-primary text-on-primary font-bold text-[15px] active:scale-[0.98] transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
          >
            {t('recipeImport.fromText')}
          </button>
        </div>

        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" data-testid="recipe-import-camera" onChange={handlePhoto} />
        <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" data-testid="recipe-import-gallery" onChange={handlePhoto} />
      </main>

      {importing && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-[170] bg-surface/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 px-8 text-center">
          <span className="w-10 h-10 border-[3px] border-primary/20 border-t-primary rounded-full animate-spin" />
          <span className="font-headline font-bold text-lg text-on-surface">{t('recipeImport.reading')}</span>
          <span className="text-sm text-on-surface-variant">{t('recipeImport.readingHint')}</span>
        </div>
      )}
    </div>
  );
}
