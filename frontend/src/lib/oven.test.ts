import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { appliance, applianceLabel, ovenMinutes, ovenMode, ovenModeLabel, ovenOfRecipe, ovenPayload, ovenTemperature, preheatLabel } from './oven';

describe('oven settings', () => {
  it('accepts only known oven modes', () => {
    expect(ovenMode('FAN')).toBe('FAN');
    expect(ovenMode('microwave')).toBeNull();
    expect(ovenMode(null)).toBeNull();
  });

  it('rounds the temperature, caps it and drops empty values', () => {
    expect(ovenTemperature('179.6')).toBe(180);
    expect(ovenTemperature(450)).toBe(300);
    expect(ovenTemperature('')).toBeNull();
    expect(ovenTemperature(0)).toBeNull();
    expect(ovenTemperature(undefined)).toBeNull();
  });

  it('rounds the baking time, caps it and drops empty values', () => {
    expect(ovenMinutes('24.6')).toBe(25);
    expect(ovenMinutes(5000)).toBe(1440);
    expect(ovenMinutes('')).toBeNull();
    expect(ovenMinutes(null)).toBeNull();
  });

  it('reads the oven of a recipe only when it uses one', () => {
    expect(ovenOfRecipe({ oven_temperature: 180, oven_mode: 'FAN' })).toEqual({ appliance: 'OVEN', temperature: 180, minutes: null, mode: 'FAN' });
    expect(ovenOfRecipe({ oven_temperature: null, oven_mode: 'GRILL', appliance: 'OVEN' })).toEqual({ appliance: 'OVEN', temperature: null, minutes: null, mode: 'GRILL' });
    expect(ovenOfRecipe({ appliance: 'AIR_FRYER', oven_mode: 'FAN' })).toEqual({ appliance: 'AIR_FRYER', temperature: null, minutes: null, mode: null });
    expect(ovenOfRecipe({ appliance: 'OVEN' })).toEqual({ appliance: 'OVEN', temperature: null, minutes: null, mode: null });
    expect(ovenOfRecipe({ oven_time: 25 })).toEqual({ appliance: 'OVEN', temperature: null, minutes: 25, mode: null });
    expect(ovenOfRecipe({ oven_temperature: 0, oven_time: 0, oven_mode: null })).toBeNull();
    expect(ovenOfRecipe(null)).toBeNull();
  });

  it('builds the payload sent with a recipe', () => {
    expect(ovenPayload('200', '45', 'TOP_BOTTOM', 'OVEN')).toEqual({ appliance: 'OVEN', oven_temperature: 200, oven_time: 45, oven_mode: 'TOP_BOTTOM' });
    expect(ovenPayload('190', '', 'FAN', 'AIR_FRYER')).toEqual({ appliance: 'AIR_FRYER', oven_temperature: 190, oven_time: null, oven_mode: null });
    expect(ovenPayload('', '', null, null)).toEqual({ appliance: null, oven_temperature: null, oven_time: null, oven_mode: null });
  });

  it('accepts only known appliances', () => {
    expect(appliance('AIR_FRYER')).toBe('AIR_FRYER');
    expect(appliance('MICROWAVE')).toBeNull();
  });

  it('names appliances and what to preheat', () => {
    expect(applianceLabel('AIR_FRYER')).toBe('Air fryer');
    expect(preheatLabel('OVEN')).toBe('Nagrzej piekarnik');
    expect(preheatLabel('AIR_FRYER')).toBe('Nagrzej air fryer');
  });

  it('names every mode', () => {
    expect(ovenModeLabel('TOP_BOTTOM')).toBe(t('oven.mode.TOP_BOTTOM'));
    expect(ovenModeLabel('FAN')).toBe('Termoobieg');
  });
});
