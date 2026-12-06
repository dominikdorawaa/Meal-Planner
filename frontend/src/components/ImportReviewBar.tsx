import { useState } from 'react';
import { pluralForm, t, type MessageKey } from '../i18n';
import { isImportRunning, type RecipeImportJob } from '../lib/recipeImport';

type ImportReviewBarProps = {
  jobs: RecipeImportJob[];
  onOpenRecipe: (job: RecipeImportJob, index: number) => void;
  onOpenRunning: (job: RecipeImportJob) => void;
  onDismissFailed: (job: RecipeImportJob) => void;
};

function summary(jobs: RecipeImportJob[]): string {
  const toReview = jobs.reduce((count, job) => count + (job.status === 'READY' ? job.recipes.length : 0), 0);
  if (toReview > 0) return t(`recipeImports.review.${pluralForm(toReview)}` as MessageKey, { count: toReview });
  if (jobs.some(isImportRunning)) return t('recipeImports.running');
  return t('recipeImports.failed');
}

export function ImportReviewBar({ jobs, onOpenRecipe, onOpenRunning, onDismissFailed }: ImportReviewBarProps) {
  const [open, setOpen] = useState(false);
  const visible = jobs.filter(job => job.status !== 'READY' || job.recipes.length > 0);
  if (visible.length === 0) return null;
  const running = visible.some(isImportRunning);
  const rowClass = 'w-full min-h-[52px] rounded-2xl bg-surface px-3.5 flex items-center gap-3 text-left active:scale-[0.98] transition-transform';

  return (
    <section className="mt-2.5 rounded-[22px] bg-primary/10 p-1.5" aria-label={summary(visible)}>
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-expanded={open}
        aria-label={open ? t('recipeImports.hide') : t('recipeImports.show')}
        className="w-full min-h-[44px] rounded-2xl px-2.5 flex items-center gap-2.5 text-left"
      >
        {running
          ? <span aria-hidden="true" className="w-5 h-5 shrink-0 border-[2.5px] border-primary/20 border-t-primary rounded-full animate-spin" />
          : <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">document_scanner</span>}
        <span className="flex-1 min-w-0 truncate text-sm font-bold text-on-surface">{summary(visible)}</span>
        <span aria-hidden="true" className={`material-symbols-outlined text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`}>expand_more</span>
      </button>
      {open && (
        <ul className="flex flex-col gap-1.5 pt-1">
          {visible.flatMap(job => {
            if (job.status === 'READY') {
              return job.recipes.map(({ index, recipe }) => (
                <li key={`${job.id}-${index}`}>
                  <button type="button" onClick={() => onOpenRecipe(job, index)} className={rowClass}>
                    <span className="flex-1 min-w-0 text-[15px] font-semibold text-on-surface truncate">{recipe.name}</span>
                    <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>
                  </button>
                </li>
              ));
            }
            if (isImportRunning(job)) {
              return [(
                <li key={job.id}>
                  <button type="button" onClick={() => onOpenRunning(job)} className={rowClass}>
                    <span className="flex-1 min-w-0 flex flex-col py-1.5">
                      {job.source_label && (
                        <span className="text-[13px] font-semibold text-on-surface truncate">{job.source_label}</span>
                      )}
                      <span className="text-[15px] font-semibold text-on-surface-variant truncate">
                        {t(`recipeImport.stage.${job.status}` as MessageKey)}
                      </span>
                    </span>
                    <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>
                  </button>
                </li>
              )];
            }
            return [(
              <li key={job.id} className="min-h-[52px] rounded-2xl bg-surface pl-3.5 pr-1.5 py-1.5 flex items-center gap-3">
                <span className="flex-1 min-w-0 flex flex-col">
                  {job.source_label && (
                    <span className="text-[13px] font-semibold text-on-surface truncate">{job.source_label}</span>
                  )}
                  <span className="text-[13.5px] leading-snug font-semibold text-error">{job.error ?? t('recipeImports.failed')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onDismissFailed(job)}
                  className="h-10 px-4 shrink-0 rounded-full text-sm font-bold text-primary hover:bg-primary/10 active:scale-95 transition-transform"
                >
                  {t('recipeImports.dismiss')}
                </button>
              </li>
            )];
          })}
        </ul>
      )}
    </section>
  );
}
