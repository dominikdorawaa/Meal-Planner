import { useId, useRef } from 'react';
import { t } from '../i18n';
import { RECIPE_LIMITS } from '../lib/inputLimits';
import { APPLIANCES, OVEN_MODES, applianceLabel, ovenModeLabel, type Appliance, type OvenMode } from '../lib/oven';
import { UnitInput } from './FormFields';

interface OvenFieldProps {
  enabled: boolean;
  appliance: Appliance;
  onApplianceChange: (appliance: Appliance) => void;
  temperature: string;
  minutes: string;
  onMinutesChange: (value: string) => void;
  mode: OvenMode | null;
  onEnabledChange: (enabled: boolean) => void;
  onTemperatureChange: (value: string) => void;
  onModeChange: (mode: OvenMode | null) => void;
}

export function OvenField({ enabled, appliance, onApplianceChange, temperature, minutes, onMinutesChange, mode, onEnabledChange, onTemperatureChange, onModeChange }: OvenFieldProps) {
  const id = useId();
  const panelId = `${id}-panel`;
  const titleId = `${id}-title`;
  const panelRef = useRef<HTMLDivElement>(null);

  const toggle = () => {
    onEnabledChange(!enabled);
    if (!enabled) requestAnimationFrame(() => panelRef.current?.querySelector('input')?.focus());
  };

  return (
    <section aria-labelledby={titleId} className="rounded-2xl bg-surface-container">
      <div className="min-h-[56px] flex items-center gap-3 pl-4 pr-3 py-2">
        <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-on-surface-variant">oven_gen</span>
        <div className="flex-1 min-w-0">
          <p id={titleId} className="text-[15px] font-semibold text-on-surface">{t('recipeForm.oven')}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-controls={enabled ? panelId : undefined}
          aria-label={t('recipeForm.oven')}
          onClick={toggle}
          className={`w-[52px] h-8 shrink-0 rounded-full p-1 transition-colors ${enabled ? 'bg-primary' : 'bg-surface-container-highest'}`}
        >
          <span className={`block w-6 h-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform ${enabled ? 'translate-x-5' : ''}`}></span>
        </button>
      </div>
      {enabled && (
        <div ref={panelRef} id={panelId} className="px-3 pb-3 flex flex-col gap-2">
          <div role="group" aria-label={t('recipeForm.appliance')} className="flex h-11 rounded-full bg-surface-container-high p-[3px]">
            {APPLIANCES.map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={appliance === option}
                onClick={() => onApplianceChange(option)}
                className={`flex-1 min-w-0 rounded-full text-[13px] font-bold truncate transition-colors ${appliance === option ? 'bg-surface-container-highest text-on-surface' : 'text-on-surface-variant'}`}
              >
                {applianceLabel(option)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <UnitInput
              unit="°C"
              value={temperature}
              max={RECIPE_LIMITS.ovenTemperature}
              decimals={0}
              placeholder="180"
              tone="raised"
              aria-label={t('recipeForm.ovenTemperature')}
              onValueChange={onTemperatureChange}
            />
            <UnitInput
              unit="min"
              value={minutes}
              max={RECIPE_LIMITS.ovenMinutes}
              decimals={0}
              placeholder="25"
              tone="raised"
              aria-label={t('recipeForm.ovenMinutes')}
              onValueChange={onMinutesChange}
            />
          </div>
          {appliance === 'OVEN' && <div role="group" aria-label={t('recipeForm.ovenMode')} className="flex h-12 rounded-2xl bg-surface-container-high p-1 gap-1">
            {OVEN_MODES.map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => onModeChange(mode === option ? null : option)}
                className={`flex-1 min-w-0 rounded-xl px-2 text-[13px] font-bold truncate transition-colors ${mode === option ? 'bg-surface-container-highest text-on-surface' : 'text-on-surface-variant'}`}
              >
                {ovenModeLabel(option)}
              </button>
            ))}
          </div>}
        </div>
      )}
    </section>
  );
}
