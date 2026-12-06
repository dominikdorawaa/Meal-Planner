import { t } from '../i18n';
import { RECIPE_LIMITS } from './inputLimits';

export const OVEN_MODES = ['TOP_BOTTOM', 'FAN', 'GRILL'] as const;
export const APPLIANCES = ['OVEN', 'AIR_FRYER'] as const;

export type OvenMode = (typeof OVEN_MODES)[number];
export type Appliance = (typeof APPLIANCES)[number];

export interface OvenSettings {
  appliance: Appliance;
  temperature: number | null;
  minutes: number | null;
  mode: OvenMode | null;
}

export function ovenMode(value: unknown): OvenMode | null {
  return OVEN_MODES.find(mode => mode === value) ?? null;
}

export function appliance(value: unknown): Appliance | null {
  return APPLIANCES.find(option => option === value) ?? null;
}

export function ovenTemperature(value: unknown): number | null {
  const degrees = Math.round(Number(value));
  return degrees > 0 ? Math.min(degrees, RECIPE_LIMITS.ovenTemperature) : null;
}

export function ovenMinutes(value: unknown): number | null {
  const minutes = Math.round(Number(value));
  return minutes > 0 ? Math.min(minutes, RECIPE_LIMITS.ovenMinutes) : null;
}

export function ovenOfRecipe(
  recipe: { oven_temperature?: unknown; oven_time?: unknown; oven_mode?: unknown; appliance?: unknown } | null | undefined,
): OvenSettings | null {
  const saved = appliance(recipe?.appliance);
  const device = saved ?? 'OVEN';
  const temperature = ovenTemperature(recipe?.oven_temperature);
  const minutes = ovenMinutes(recipe?.oven_time);
  const mode = device === 'OVEN' ? ovenMode(recipe?.oven_mode) : null;
  if (temperature === null && minutes === null && mode === null && saved === null) return null;
  return { appliance: device, temperature, minutes, mode };
}

export function ovenModeLabel(mode: OvenMode): string {
  return t(`oven.mode.${mode}`);
}

export function applianceLabel(device: Appliance): string {
  return t(`oven.appliance.${device}`);
}

export function preheatLabel(device: Appliance): string {
  return t(`oven.preheat.${device}`);
}

export function ovenPayload(temperature: string, minutes: string, mode: OvenMode | null, device: Appliance | null) {
  return {
    appliance: device,
    oven_temperature: ovenTemperature(temperature),
    oven_time: ovenMinutes(minutes),
    oven_mode: device === 'AIR_FRYER' ? null : mode,
  };
}
