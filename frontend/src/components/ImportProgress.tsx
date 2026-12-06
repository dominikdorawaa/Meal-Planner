import { t, type MessageKey } from '../i18n';
import type { RecipeImportJob } from '../lib/recipeImport';

export function ImportSpinner() {
  return <span aria-hidden="true" className="w-6 h-6 shrink-0 border-[3px] border-primary/20 border-t-primary rounded-full animate-spin" />;
}

function StepMark({ state }: { state: 'done' | 'current' | 'next' }) {
  if (state === 'current') return <ImportSpinner />;
  if (state === 'done') return <span aria-hidden="true" className="material-symbols-outlined text-[24px] text-primary">check_circle</span>;
  return (
    <span aria-hidden="true" className="w-6 h-6 shrink-0 flex items-center justify-center">
      <span className="w-2 h-2 rounded-full bg-on-surface-variant/40" />
    </span>
  );
}

export function ImportProgress({ job }: { job: RecipeImportJob | null }) {
  const current = !job ? 0 : job.status === 'MATCHING' ? 2 : 1;
  const steps: MessageKey[] = [
    job ? 'recipeImport.sent' : 'recipeImport.sending',
    job?.status === 'QUEUED' ? 'recipeImport.stage.QUEUED' : 'recipeImport.stage.READING',
    'recipeImport.stage.MATCHING',
  ];

  return (
    <section role="status" aria-live="polite" className="rounded-[22px] bg-surface-container-low p-5 flex flex-col gap-4">
      {job?.source_label && <p className="text-[15px] font-medium text-on-surface-variant truncate">{job.source_label}</p>}
      <ol className="flex flex-col gap-4">
        {steps.map((step, index) => (
          <li
            key={index}
            aria-current={index === current ? 'step' : undefined}
            className={`flex items-center gap-3.5 text-base font-semibold ${index === current ? 'text-on-surface' : 'text-on-surface-variant'}`}
          >
            <StepMark state={index < current ? 'done' : index === current ? 'current' : 'next'} />
            {t(step)}
          </li>
        ))}
      </ol>
    </section>
  );
}
