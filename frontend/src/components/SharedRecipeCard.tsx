import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import type { ImportContent } from '../lib/sharedRecipe';

function Thumbnail({ photo }: { photo: Blob }) {
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(photo);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return <img ref={image} alt="" className="w-14 h-14 rounded-xl object-cover bg-surface-container" />;
}

function Preview({ content }: { content: ImportContent }) {
  if (content.kind === 'photos') {
    return (
      <div className="flex flex-wrap gap-2">
        {content.photos.map((photo, index) => <Thumbnail key={index} photo={photo} />)}
      </div>
    );
  }
  const text = content.kind === 'link' ? content.url : content.kind === 'pdf' ? content.pdf.name : content.text;
  return <p className="text-[13.5px] leading-snug text-on-surface-variant line-clamp-3 break-words">{text}</p>;
}

interface SharedRecipeCardProps {
  content: ImportContent;
  waiting: boolean;
  disabled: boolean;
  onRetry: () => void;
  onDiscard: () => void;
}

export function SharedRecipeCard({ content, waiting, disabled, onRetry, onDiscard }: SharedRecipeCardProps) {
  return (
    <section aria-labelledby="shared-recipe-title" className="rounded-[22px] bg-surface-container-low px-4 py-4 flex flex-col gap-3">
      <h2 id="shared-recipe-title" className="font-headline font-bold text-[15px] text-on-surface">{t('recipeImport.shared')}</h2>
      <Preview content={content} />
      {waiting && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onRetry}
            className="flex-1 h-11 rounded-full bg-primary text-on-primary font-bold text-sm active:scale-[0.98] transition-transform disabled:bg-surface-container-highest disabled:text-on-surface-variant/60 disabled:active:scale-100"
          >
            {t('recipeImport.sharedRetry')}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="flex-1 h-11 rounded-full bg-surface-container-highest text-on-surface font-bold text-sm active:scale-[0.98] transition-transform"
          >
            {t('recipeImport.sharedDiscard')}
          </button>
        </div>
      )}
    </section>
  );
}
