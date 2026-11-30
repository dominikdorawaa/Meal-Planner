import { describe, expect, it } from 'vitest';
import { countdownTo, importedRecipeDraft, isImportedRecipe, type ImportedRecipe } from './recipeImport';

const RECIPE: ImportedRecipe = {
  name: 'Omlet',
  portions: 2.5,
  prep_time: 15,
  image_url: 'https://cdn.example.com/dish.jpg',
  steps: [{ name: 'Start', text: 'Roztrzep jajka.' }, { name: null, text: 'Smaż.' }],
  ingredients: [{ name: 'Jajka', amount: 3, unit: 'piece', product: null }],
};

describe('importedRecipeDraft', () => {
  it('turns an imported recipe into form values', () => {
    const draft = importedRecipeDraft(RECIPE);

    expect(draft.name).toBe('Omlet');
    expect(draft.prepTime).toBe('15');
    expect(draft.portions).toBe('2.5');
    expect(draft.images).toEqual([{ url: 'https://cdn.example.com/dish.jpg', focus_x: 50, focus_y: 50 }]);
    expect(draft.ingredients).toEqual([{ name: 'Jajka', amount: 3, unit: 'piece', product: null, estimated: false }]);
    expect(draft.instructions.map(({ name, text }) => [name, text])).toEqual([['Start', 'Roztrzep jajka.'], ['', 'Smaż.']]);
  });

  it('leaves unknown time, photo and portions at form defaults', () => {
    const draft = importedRecipeDraft({
      ...RECIPE,
      prep_time: 0,
      portions: 0,
      image_url: null,
      ingredients: [{ name: 'Sól', amount: Number.NaN, unit: 'pinch', product: undefined as never }],
    });

    expect(draft.prepTime).toBe('');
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
    });

    expect(draft.ingredients.map(({ estimated, search }) => [estimated, search])).toEqual([[true, 'gochujang'], [false, undefined]]);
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
