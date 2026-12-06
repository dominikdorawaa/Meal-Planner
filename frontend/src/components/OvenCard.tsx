import { t } from '../i18n';
import { ovenModeLabel, preheatLabel, type OvenSettings } from '../lib/oven';

export function OvenCard({ oven, className = '' }: { oven: OvenSettings; className?: string }) {
  const mode = oven.mode ? ovenModeLabel(oven.mode) : null;
  const label = preheatLabel(oven.appliance);
  const hasDetails = oven.temperature !== null || oven.minutes !== null || mode !== null;
  const headline = oven.temperature !== null || oven.minutes !== null;
  return (
    <section aria-label={label} className={`flex items-center gap-3 rounded-2xl bg-surface-container-low pl-3 pr-4 py-3 ${className}`}>
      <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface">
        <span className="material-symbols-outlined text-[24px]">{oven.appliance === 'AIR_FRYER' ? 'mode_fan' : 'oven_gen'}</span>
      </span>
      <span className="min-w-0 flex flex-col">
        <span className={hasDetails ? 'text-[12.5px] font-semibold text-on-surface-variant' : 'font-headline font-extrabold text-lg tracking-tight text-on-surface'}>{label}</span>
        {hasDetails && <span className="flex flex-wrap items-baseline gap-x-2 text-on-surface">
          {oven.temperature !== null && (
            <span className="font-headline font-extrabold text-xl tracking-tight tabular-nums leading-tight">{oven.temperature}°C</span>
          )}
          {oven.minutes !== null && (
            <span className="font-headline font-extrabold text-xl tracking-tight tabular-nums leading-tight">{t('recipes.minutes', { count: oven.minutes })}</span>
          )}
          {mode && (
            <span className={headline ? 'text-[14px] font-semibold text-on-surface-variant' : 'font-headline font-extrabold text-xl tracking-tight leading-tight'}>{mode}</span>
          )}
        </span>}
      </span>
    </section>
  );
}
