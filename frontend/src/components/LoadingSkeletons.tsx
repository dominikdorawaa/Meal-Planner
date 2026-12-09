import { ArrowLeft } from 'lucide-react';
import { t } from '../i18n';

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`rounded-xl bg-surface-container motion-safe:animate-pulse ${className}`} />;
}

function BackButton({ onBack, overPhoto }: { onBack: () => void; overPhoto: boolean }) {
  return (
    <button
      type="button"
      onClick={onBack}
      aria-label={t('recipeDetails.back')}
      className={`size-10 rounded-full grid place-items-center focus-visible:outline-2 focus-visible:outline-primary ${
        overPhoto ? 'bg-black/45 text-white' : 'bg-surface-container text-on-surface'
      }`}
    >
      <ArrowLeft size={20} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
}

function NutritionRow() {
  return (
    <div className="mt-6 flex items-center justify-between">
      <SkeletonBlock className="h-9 w-[72px]" />
      {[0, 1, 2].map(index => (
        <div key={index} className="size-16 rounded-full border-[7px] border-surface-container motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

export function DetailsSkeleton({ photo, onBack }: { photo: boolean; onBack: () => void }) {
  return (
    <div role="status" aria-label={t('backendLoader.label')} className="bg-surface min-h-screen flex flex-col">
      <div className={`${photo ? 'fixed' : 'sticky'} top-0 inset-x-0 z-40 pt-safe`}>
        <div className="max-w-xl mx-auto px-4 py-3">
          <BackButton onBack={onBack} overPhoto={photo} />
        </div>
      </div>
      {photo && <div className="w-full max-w-xl mx-auto aspect-[4/3] bg-surface-container-high motion-safe:animate-pulse" />}
      <div className={`w-full max-w-xl mx-auto px-4 ${photo ? 'relative -mt-7 rounded-t-[28px] bg-surface pt-5' : 'pt-4'}`}>
        <SkeletonBlock className="h-7 w-3/4" />
        <SkeletonBlock className="mt-3 h-3.5 w-2/5" />
        <SkeletonBlock className="mt-6 h-14 rounded-2xl" />
        <NutritionRow />
        <SkeletonBlock className="mt-8 h-4 w-2/5" />
        <SkeletonBlock className="mt-4 h-3.5" />
        <SkeletonBlock className="mt-3 h-3.5 w-5/6" />
        <SkeletonBlock className="mt-3 h-3.5 w-11/12" />
      </div>
    </div>
  );
}

export function RecipeFormSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <div role="status" aria-label={t('backendLoader.label')} className="fixed inset-0 z-50 bg-surface overflow-hidden">
      <div className="max-w-xl mx-auto pt-safe">
        <div className="flex items-center justify-between px-4 py-3">
          <BackButton onBack={onBack} overPhoto={false} />
          <SkeletonBlock className="h-9 w-[84px] rounded-full" />
        </div>
        <div className="px-4 pt-1">
          <SkeletonBlock className="h-[150px] rounded-2xl" />
          <SkeletonBlock className="mt-6 h-3 w-1/3" />
          <SkeletonBlock className="mt-2 h-[52px] rounded-2xl" />
          <SkeletonBlock className="mt-6 h-3 w-2/5" />
          {[0, 1, 2].map(index => <SkeletonBlock key={index} className="mt-2 h-[58px] rounded-2xl" />)}
        </div>
      </div>
    </div>
  );
}
