import { useState, type ReactNode } from 'react';
import { t, type MessageKey } from '../i18n';
import { isImportRunning, type ImportedRecipe, type RecipeImportJob } from '../lib/recipeImport';
import { newRecipeImage } from '../lib/recipeImage';
import { ImportNotifications } from './ImportNotifications';
import { ImportSpinner } from './ImportProgress';
import { RecipeCoverImage } from './RecipeCoverImage';

const COLLAPSED_ITEMS = 3;
const DETAIL_CLASS = 'text-[13px] leading-snug text-on-surface-variant';
const ACTION_CLASS = 'h-11 rounded-full px-3 text-sm font-bold active:scale-[0.98] transition-transform';

type ImportReviewBarProps = {
  jobs: RecipeImportJob[];
  onOpenRecipe: (job: RecipeImportJob, index: number) => void;
  onDismissFailed: (job: RecipeImportJob) => void;
  onReplaceFailed: (job: RecipeImportJob) => void;
};

type ImportItem = { key: string; job: RecipeImportJob; ready?: { index: number; recipe: ImportedRecipe } };

function importItems(jobs: RecipeImportJob[]): ImportItem[] {
  return jobs.flatMap((job): ImportItem[] => (job.status === 'READY'
    ? job.recipes.map(ready => ({ key: `${job.id}-${ready.index}`, job, ready }))
    : [{ key: job.id, job }]));
}

function ItemText({ title, source, children }: { title: string; source?: string | null; children?: ReactNode }) {
  return (
    <span className="flex-1 min-w-0 flex flex-col">
      <span className="text-[15px] font-semibold leading-snug text-on-surface line-clamp-2">{title}</span>
      {source && <span className={`${DETAIL_CLASS} truncate`}>{source}</span>}
      {children && <span className={DETAIL_CLASS}>{children}</span>}
    </span>
  );
}

function ReadyImport({ recipe, single, onOpen }: { recipe: ImportedRecipe; single: boolean; onOpen: () => void }) {
  const summary = (
    <>
      <span className="relative w-12 h-12 shrink-0 rounded-xl overflow-hidden">
        <RecipeCoverImage image={recipe.image_url ? newRecipeImage(recipe.image_url) : null} alt="" className="absolute inset-0 w-full h-full" />
      </span>
      <ItemText title={recipe.name}>{t('recipeImports.ready')}</ItemText>
    </>
  );
  if (!single) {
    return (
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3.5 text-left active:opacity-60 transition-opacity">
        {summary}
        <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3.5">{summary}</div>
      <button type="button" onClick={onOpen} className={`${ACTION_CLASS} bg-primary text-on-primary`}>{t('recipeImports.check')}</button>
    </div>
  );
}

function FailedImport({ job, single, onDismiss, onReplace }: { job: RecipeImportJob; single: boolean; onDismiss: () => void; onReplace: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="min-h-11 flex items-center gap-3.5">
        <span aria-hidden="true" className="material-symbols-outlined text-[24px] text-error">error</span>
        <ItemText title={t('recipeImports.failed')} source={job.source_label}>{job.error}</ItemText>
        {!single && <button type="button" onClick={onDismiss} className={`${ACTION_CLASS} shrink-0 -mr-2 text-primary`}>{t('recipeImports.dismiss')}</button>}
      </div>
      {single && (
        <div className="flex gap-2">
          <button type="button" onClick={onDismiss} className={`${ACTION_CLASS} flex-1 bg-surface-container-highest text-on-surface`}>{t('recipeImports.dismiss')}</button>
          <button type="button" onClick={onReplace} className={`${ACTION_CLASS} flex-1 bg-primary text-on-primary`}>{t('recipeImports.importAnother')}</button>
        </div>
      )}
    </div>
  );
}

export function ImportReviewBar({ jobs, onOpenRecipe, onDismissFailed, onReplaceFailed }: ImportReviewBarProps) {
  const [expanded, setExpanded] = useState(false);
  const items = importItems(jobs);
  if (items.length === 0) return null;
  const single = items.length === 1;
  const shown = expanded ? items : items.slice(0, COLLAPSED_ITEMS);

  const renderItem = ({ job, ready }: ImportItem) => {
    if (ready) return <ReadyImport recipe={ready.recipe} single={single} onOpen={() => onOpenRecipe(job, ready.index)} />;
    if (!isImportRunning(job)) {
      return <FailedImport job={job} single={single} onDismiss={() => onDismissFailed(job)} onReplace={() => onReplaceFailed(job)} />;
    }
    return (
      <div role="status" className="min-h-11 flex items-center gap-3.5">
        <ImportSpinner />
        <ItemText title={t(`recipeImport.stage.${job.status}` as MessageKey)} source={job.source_label} />
      </div>
    );
  };

  return (
    <section className="mt-2.5 rounded-[22px] bg-primary/10 p-4 flex flex-col gap-3" aria-label={t('recipeImports.title')}>
      <ul className="flex flex-col gap-3">{shown.map(item => <li key={item.key}>{renderItem(item)}</li>)}</ul>
      {items.length > COLLAPSED_ITEMS && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(current => !current)} className={`${ACTION_CLASS} -my-1.5 text-primary`}>
          {expanded ? t('recipeImports.showLess') : t('recipeImports.showAll', { count: items.length })}
        </button>
      )}
      {jobs.some(isImportRunning) && <ImportNotifications inline />}
    </section>
  );
}
