import { describe, expect, it } from 'vitest';
import { countdownTo, importedRecipeDraft, isImportedRecipe, type ImportedRecipe } from './recipeImport';

const RECIPE: ImportedRecipe = {
  name: 'Omlet',
  portions: 2.5,
  prep_time: 15,
  oven_temperature: 180,
  oven_time: 30,
  oven_mode: 'FAN',
  appliance: 'OVEN',
  image_url: 'https://cdn.example.com/dish.jpg',
  steps: [{ name: 'Start', text: 'Roztrzep jajka.' }, { name: null, text: 'Smaż.' }],
  ingredients: [{ name: 'Jajka', amount: 3, unit: 'piece', product: null }],
};

const sectionFallback = (number: number) => `Part ${number}`;

describe('importedRecipeDraft', () => {
  it('turns an imported recipe into form values', () => {
    const draft = importedRecipeDraft(RECIPE, sectionFallback);

    expect(draft.name).toBe('Omlet');
    expect(draft.prepTime).toBe('15');
    expect(draft.ovenTemperature).toBe('180');
    expect(draft.ovenMinutes).toBe('30');
    expect(draft.ovenMode).toBe('FAN');
    expect(draft.appliance).toBe('OVEN');
    expect(draft.portions).toBe('2.5');
    expect(draft.images).toEqual([{ url: 'https://cdn.example.com/dish.jpg', focus_x: 50, focus_y: 50 }]);
    expect(draft.ingredients).toEqual([{ name: 'Jajka', amount: 3, unit: 'piece', product: null, estimated: false }]);
    expect(draft.instructions.map(({ name, text }) => [name, text])).toEqual([['Start', 'Roztrzep jajka.'], ['', 'Smaż.']]);
  });

  it('keeps the source link of the imported recipe', () => {
    expect(importedRecipeDraft(RECIPE, sectionFallback).sourceUrl).toBe('');
    expect(importedRecipeDraft({ ...RECIPE, source_url: 'https://aniagotuje.pl/omlet' }, sectionFallback).sourceUrl)
      .toBe('https://aniagotuje.pl/omlet');
  });

  it('leaves unknown time, photo and portions at form defaults', () => {
    const draft = importedRecipeDraft({
      ...RECIPE,
      prep_time: 0,
      oven_temperature: null,
      oven_time: null,
      oven_mode: 'unknown',
      appliance: 'MICROWAVE',
      portions: 0,
      image_url: null,
      ingredients: [{ name: 'Sól', amount: Number.NaN, unit: 'pinch', product: undefined as never }],
    }, sectionFallback);

    expect(draft.prepTime).toBe('');
    expect(draft.ovenTemperature).toBe('');
    expect(draft.ovenMinutes).toBe('');
    expect(draft.ovenMode).toBeNull();
    expect(draft.appliance).toBeNull();
    expect(draft.portions).toBe('1');
    expect(draft.images).toEqual([]);
    expect(draft.ingredients).toEqual([{ name: 'Sól', amount: 0, unit: 'pinch', product: null, estimated: false }]);
  });

  it('keeps the search phrase and marks estimates only when they have a product', () => {
    const paste = { id: '', name: 'Pasta gochujang', kcal: 210, protein: 4, fat: 1.5, carbs: 45 };
    const draft = importedRecipeDraft({
      ...RECIPE,
      ingredients: [
        { name: 'Gochujang', amount: 2, unit: 'tbsp', product: paste, estimated: true, search: 'gochujang' },
        { name: 'Yuzu', amount: 1, unit: 'piece', product: null, estimated: true, search: null },
      ],
    }, sectionFallback);

    expect(draft.ingredients.map(({ estimated, search }) => [estimated, search])).toEqual([[true, 'gochujang'], [false, undefined]]);
  });

  it('keeps variants only for matched products that have something to swap to', () => {
    const semi = { id: 'm2', name: 'Mleko 2%', kcal: 50, protein: 3.4, fat: 2, carbs: 4.8 };
    const full = { id: 'm3', name: 'Mleko 3,2%', kcal: 60, protein: 3.2, fat: 3.2, carbs: 4.7 };
    const variants = [
      { label: '2%', amount: 500, unit: 'ml', product: semi },
      { label: '3,2%', amount: 500, unit: 'ml', product: full },
    ];
    const draft = importedRecipeDraft({
      ...RECIPE,
      ingredients: [
        { name: 'Mleko', amount: 500, unit: 'ml', product: semi, variants },
        { name: 'Mleko', amount: 500, unit: 'ml', product: semi, variants: [variants[0]] },
        { name: 'Mleko', amount: 500, unit: 'ml', product: null, variants },
        { name: 'Mleko', amount: 500, unit: 'ml', product: semi, variants: null },
      ],
    }, sectionFallback);

    expect(draft.ingredients.map(ingredient => ingredient.variants)).toEqual([variants, undefined, undefined, undefined]);
  });
});

describe('importedRecipeDraft sections', () => {
  const ingredient = (name: string, section?: string | null) => ({ name, amount: 1, unit: 'g', product: null, section });

  it('keeps section names from the import', () => {
    const draft = importedRecipeDraft({
      ...RECIPE,
      ingredients: [ingredient('Jajka', 'Biszkopt'), ingredient('Mąka', 'Biszkopt'), ingredient('Śmietanka', ' Krem ')],
    }, sectionFallback);

    expect(draft.ingredients.map(({ name, section }) => [name, section])).toEqual([
      ['Jajka', 'Biszkopt'], ['Mąka', 'Biszkopt'], ['Śmietanka', 'Krem'],
    ]);
  });

  it('names the group without a heading like the recipe editor does', () => {
    const draft = importedRecipeDraft({
      ...RECIPE,
      ingredients: [ingredient('Jogurt', 'Sos'), ingredient('Kurczak', null), ingredient('Sól', '  ')],
    }, sectionFallback);

    expect(draft.ingredients.map(({ section }) => section)).toEqual(['Sos', 'Part 2', 'Part 2']);
  });

  it('picks a fallback name that no source heading already uses', () => {
    const draft = importedRecipeDraft({
      ...RECIPE,
      ingredients: [ingredient('Kurczak', null), ingredient('Jogurt', 'part 1'), ingredient('Ryż', 'Part 2')],
    }, sectionFallback);

    expect(draft.ingredients.map(({ section }) => section)).toEqual(['Part 3', 'part 1', 'Part 2']);
  });

  it('leaves recipes without sections unsplit', () => {
    const draft = importedRecipeDraft({ ...RECIPE, ingredients: [ingredient('Jajka'), ingredient('Mąka', '')] }, sectionFallback);

    expect(draft.ingredients.map(ingredient => 'section' in ingredient)).toEqual([false, false]);
  });
});

describe('isImportedRecipe', () => {
  it('accepts only objects shaped like an imported recipe', () => {
    expect(isImportedRecipe(RECIPE)).toBe(true);
    expect(isImportedRecipe(null)).toBe(false);
    expect(isImportedRecipe('Omlet')).toBe(false);
    expect(isImportedRecipe({ name: 'Omlet', ingredients: [] })).toBe(false);
  });
});

describe('countdownTo', () => {
  const now = Date.parse('2026-11-29T21:30:00Z');

  it('splits the time left into hours and minutes rounded up', () => {
    expect(countdownTo('2026-11-30T00:00:00Z', now)).toEqual({ hours: 2, minutes: 30 });
    expect(countdownTo('2026-11-29T21:40:30Z', now)).toEqual({ hours: 0, minutes: 11 });
  });

  it('never shows less than one minute', () => {
    expect(countdownTo('2026-11-29T21:00:00Z', now)).toEqual({ hours: 0, minutes: 1 });
  });

  it('uses the current time by default', () => {
    expect(countdownTo(new Date(Date.now() + 90 * 60_000).toISOString()).hours).toBe(1);
  });
});
