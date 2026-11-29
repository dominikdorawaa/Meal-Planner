import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type UIEvent } from 'react';
import { t } from '../i18n';
import { useBottomSheet } from '../lib/bottomSheet';
import { useDialogFocus } from '../lib/dialog';
import type { RecipeImage } from '../lib/recipeImage';

export interface RecipePhotoViewerEditing {
  canAdd: boolean;
  uploading: boolean;
  error: string | null;
  covered: boolean;
  onAdd: () => void;
  onFrame: (index: number) => void;
  onMakeMain: (index: number) => void;
  onRemove: (index: number) => void;
}

interface RecipePhotoViewerProps {
  images: RecipeImage[];
  startIndex: number;
  alt: string;
  onClose: () => void;
  editing?: RecipePhotoViewerEditing;
}

interface Position {
  url: string | undefined;
  index: number;
}

const roundButtonClass =
  'w-11 h-11 flex items-center justify-center rounded-full bg-white/10 backdrop-blur-md text-white active:scale-90 transition-transform disabled:opacity-40';
const actionClass =
  'flex-1 min-w-0 flex flex-col items-center gap-1 py-2 rounded-2xl active:bg-white/10 active:scale-95 transition-all disabled:opacity-60';

function clampIndex(index: number, count: number): number {
  return Math.min(Math.max(0, index), Math.max(0, count - 1));
}

export function RecipePhotoViewer({ images, startIndex, alt, onClose, editing }: RecipePhotoViewerProps) {
  const covered = editing?.covered ?? false;
  const swipeRef = useBottomSheet(true, onClose, covered);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useCallback((root: HTMLDivElement | null) => {
    dialogRef.current = root;
    return swipeRef(root);
  }, [swipeRef]);
  useDialogFocus(dialogRef, onClose, !covered);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const count = images.length;
  const [position, setPosition] = useState<Position>(() => {
    const index = clampIndex(startIndex, count);
    return { url: images[index]?.url, index };
  });
  const [seenCount, setSeenCount] = useState(count);

  if (count !== seenCount) {
    setSeenCount(count);
    if (count > seenCount) setPosition({ url: images[count - 1].url, index: count - 1 });
  }

  const found = images.findIndex(image => image.url === position.url);
  const shown = found >= 0 ? found : clampIndex(position.index, count);
  const shownUrl = images[shown]?.url;
  if (shownUrl !== position.url || shown !== position.index) setPosition({ url: shownUrl, index: shown });

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth === 0) return;
    if (Math.round(scroller.scrollLeft / scroller.clientWidth) !== shown) {
      scroller.scrollLeft = shown * scroller.clientWidth;
    }
  }, [shown, count]);

  const goTo = (index: number) => {
    const target = clampIndex(index, count);
    setPosition({ url: images[target]?.url, index: target });
  };

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const { scrollLeft, clientWidth } = event.currentTarget;
    if (clientWidth === 0) return;
    const index = clampIndex(Math.round(scrollLeft / clientWidth), count);
    if (index !== shown) goTo(index);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') goTo(shown - 1);
    else if (event.key === 'ArrowRight') goTo(shown + 1);
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={rootRef}
      data-scroll-lock
      role="dialog"
      aria-modal="true"
      aria-label={t('recipePhotoViewer.title')}
      tabIndex={-1}
      inert={covered}
      onKeyDown={handleKeyDown}
      className="dark fixed inset-0 z-[150] flex flex-col bg-black text-white outline-hidden animate-fade-in"
    >
      <div className="relative flex items-center justify-between gap-3 px-4 pt-safe-3 pb-3">
        <button type="button" onClick={onClose} aria-label={t('recipePhotoViewer.close')} className={roundButtonClass}>
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
        {count > 1 && (
          <span data-testid="recipe-photo-viewer-counter" aria-live="polite" className="absolute left-1/2 -translate-x-1/2 text-sm font-bold tabular-nums text-white/90">
            {t('recipePhotoViewer.position', { index: shown + 1, count })}
          </span>
        )}
        {editing && (editing.canAdd || editing.uploading) && (
          <button
            type="button"
            onClick={editing.onAdd}
            disabled={editing.uploading}
            className="h-11 px-4 flex items-center gap-2 rounded-full bg-primary text-on-primary font-bold text-sm active:scale-95 transition-transform disabled:opacity-70"
          >
            {editing.uploading ? (
              <span aria-hidden="true" className="w-4 h-4 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin" />
            ) : (
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add_a_photo</span>
            )}
            {editing.uploading ? t('recipeForm.photoUploading') : t('recipePhotoViewer.add')}
          </button>
        )}
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollerRef}
          data-testid="recipe-photo-viewer-scroller"
          onScroll={handleScroll}
          className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {images.map((image, index) => (
            <div key={image.url} className="w-full h-full shrink-0 snap-center snap-always flex items-center justify-center">
              <img
                src={image.url}
                alt={count > 1 ? t('recipeDetails.photoOf', { name: alt, index: index + 1, count }) : alt}
                draggable={false}
                className="max-w-full max-h-full object-contain select-none"
              />
            </div>
          ))}
        </div>
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(shown - 1)}
              disabled={shown === 0}
              aria-label={t('recipePhotoViewer.previous')}
              className={`${roundButtonClass} hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2`}
            >
              <span aria-hidden="true" className="material-symbols-outlined">chevron_left</span>
            </button>
            <button
              type="button"
              onClick={() => goTo(shown + 1)}
              disabled={shown === count - 1}
              aria-label={t('recipePhotoViewer.next')}
              className={`${roundButtonClass} hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2`}
            >
              <span aria-hidden="true" className="material-symbols-outlined">chevron_right</span>
            </button>
          </>
        )}
      </div>

      <div className={`flex flex-col gap-3 px-4 pt-3 ${editing ? 'pb-safe' : 'pb-safe-6'}`}>
        {count > 1 && (
          <div className="flex justify-center gap-1.5" aria-hidden="true">
            {images.map((image, index) => (
              <span
                key={image.url}
                data-testid="recipe-photo-viewer-dot"
                className={`h-1.5 rounded-full transition-all ${index === shown ? 'w-4 bg-white' : 'w-1.5 bg-white/40'}`}
              />
            ))}
          </div>
        )}
        {editing?.error && (
          <p role="alert" className="text-sm font-semibold text-error text-center">{editing.error}</p>
        )}
        {editing && (
          <div className="flex items-stretch gap-2 max-w-md w-full mx-auto">
            <button type="button" className={`${actionClass} text-white/90`} onClick={() => editing.onFrame(shown)}>
              <span aria-hidden="true" className="material-symbols-outlined">crop</span>
              <span className="text-xs font-semibold">{t('recipePhotoViewer.frame')}</span>
            </button>
            <button type="button" className={`${actionClass} text-white/90`} onClick={() => editing.onMakeMain(shown)} disabled={shown === 0}>
              <span
                aria-hidden="true"
                className={`material-symbols-outlined ${shown === 0 ? 'text-primary' : ''}`}
                style={shown === 0 ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                star
              </span>
              <span className="text-xs font-semibold">{shown === 0 ? t('recipeForm.photoMain') : t('recipePhoto.makeMain')}</span>
            </button>
            <button type="button" className={`${actionClass} text-error`} onClick={() => editing.onRemove(shown)}>
              <span aria-hidden="true" className="material-symbols-outlined">delete</span>
              <span className="text-xs font-semibold">{t('recipePhotoViewer.remove')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
