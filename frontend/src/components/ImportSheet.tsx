import { useState } from 'react';
import { t } from '../i18n';
import type { RecipeImportJob } from '../lib/recipeImport';
import { useRecipeImportStart } from '../lib/useRecipeImportStart';
import { FormSheet } from './FormSheet';
import { ImportQuotaLabel, ImportQuotaNotice } from './ImportQuotaStatus';
import { ImportSources } from './ImportSources';

interface ImportSheetProps {
  onClose: () => void;
  onStarted: (job: RecipeImportJob) => void;
}

export function ImportSheet({ onClose, onStarted }: ImportSheetProps) {
  const [text, setText] = useState('');
  const { quota, now, blocked, starting, error, start } = useRecipeImportStart();

  return (
    <FormSheet
      title={t('recipeImport.title')}
      hint={quota ? <ImportQuotaLabel quota={quota} /> : '\u00a0'}
      closeLabel={t('recipe.close')}
      busy={starting}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2.5 pt-0.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {quota && <ImportQuotaNotice quota={quota} now={now} />}
        {error && <p role="alert" className="text-sm font-semibold text-error bg-error/10 rounded-2xl px-4 py-3">{error}</p>}
        {starting && <p role="status" className={text ? 'sr-only' : 'px-1 text-sm font-semibold text-on-surface'}>{t('recipeImport.sending')}</p>}
        <ImportSources layout="sheet" text={text} disabled={blocked || starting} busy={starting} onTextChange={setText} onImport={content => start(content, onStarted)} />
      </div>
    </FormSheet>
  );
}
