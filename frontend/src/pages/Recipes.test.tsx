import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RECIPES_VIEW_STORAGE_KEY, Recipes } from './Recipes';
import { t } from '../i18n';

const data = vi.hoisted(() => ({
  recipes: [] as unknown[],
  mealHistory: [] as unknown[],
  mealHistoryFailed: false,
  user: null,
  loading: false,
  loadFailed: { recipes: false },
  refreshRecipes: vi.fn(),
}));

const api = vi.hoisted(() => ({
  recipes: { save: vi.fn(), unsave: vi.fn() },
  recipeImports: { quota: vi.fn(), start: vi.fn(), list: vi.fn(), dismiss: vi.fn(), restore: vi.fn(), restoreRecipe: vi.fn() },
}));

vi.mock('../lib/AppDataContext', () => ({
  useAppData: () => data,
}));

vi.mock('../lib/apiClient', () => ({ ApiError: class extends Error {}, api }));

vi.mock('../components/BottomNav', () => ({
  BottomNav: () => <nav />,
}));

const OATMEAL = { id: 'r1', name: 'Oatmeal', kcal: 412.6, protein: 12.34, fat: 8, carbs: 61, prep_time: 10, own: true, saved: false };
const SALMON = { id: 'r2', name: 'Baked salmon', kcal: 650, protein: 45, fat: 30, carbs: 10, prep_time: 0, own: false, saved: true };
const PASTA = { id: 'r3', name: 'Pasta', kcal: 380, protein: 14, fat: 9, carbs: 55, prep_time: 75, own: false, saved: false };

function renderRecipes(recipes: unknown[] = [OATMEAL, SALMON, PASTA], loading = false, state?: unknown) {
  data.recipes = recipes;
  data.loading = loading;
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/recipes', state }]}>
      <Routes>
        <Route path="/recipes" element={<Recipes />} />
        <Route path="/recipe/:id" element={<p>details screen</p>} />
        <Route path="/add-recipe" element={<ImportStateScreen name="new recipe screen" />} />
        <Route path="/import-recipe" element={<ImportStateScreen name="import recipe screen" />} />
      </Routes>
    </MemoryRouter>
  );
}

function ImportStateScreen({ name }: { name: string }) {
  const state = useLocation().state as { importJob?: { id: string; index: number }; importId?: string } | null;
  const detail = state?.importJob ? ` ${state.importJob.id} #${state.importJob.index}` : state?.importId ? ` ${state.importId}` : '';
  return <p>{name}{detail}</p>;
}

function names() {
  return screen.queryAllByRole('listitem').map(item => item.querySelector('.line-clamp-2')?.textContent);
}

function item(name: string) {
  return screen.getAllByRole('listitem').find(entry => entry.textContent?.includes(name)) as HTMLElement;
}

function showAll() {
  fireEvent.click(screen.getByRole('radio', { name: t('recipes.scope.all') }));
}

function openFilters() {
  fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.open') }));
}

function showButton(count: number, form: 'one' | 'few' | 'many') {
  return screen.getByRole('button', { name: t(`recipes.filters.show.${form}`, { count }) });
}

function heart(name: string, saved: boolean) {
  return screen.getByRole('button', { name: t(saved ? 'recipes.unsaveNamed' : 'recipes.saveNamed', { name }) });
}

beforeEach(() => {
  data.mealHistory = [];
  data.mealHistoryFailed = false;
  data.loadFailed = { recipes: false };
  data.refreshRecipes = vi.fn().mockResolvedValue(undefined);
  api.recipes.save = vi.fn().mockResolvedValue(undefined);
  api.recipes.unsave = vi.fn().mockResolvedValue(undefined);
  api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [], quota: null });
  api.recipeImports.quota = vi.fn().mockResolvedValue({ remaining: 3, limit: 5, resets_at: '2099-01-01T00:00:00Z', available: true });
  api.recipeImports.dismiss = vi.fn().mockResolvedValue(undefined);
  api.recipeImports.restore = vi.fn().mockResolvedValue(undefined);
  api.recipeImports.restoreRecipe = vi.fn().mockResolvedValue(undefined);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Recipes list', () => {
  it('shows own and saved recipes by default and every recipe in the all scope', () => {
    renderRecipes();

    expect(names()).toEqual(['Baked salmon', 'Oatmeal']);
    expect(screen.getByText(t('recipes.count.few', { count: 2 }))).toBeTruthy();

    showAll();
    expect(names()).toEqual(['Baked salmon', 'Oatmeal', 'Pasta']);
    expect(screen.getByRole('radio', { name: t('recipes.scope.all') }).getAttribute('aria-checked')).toBe('true');
  });

  it('uses the singular and plural counter forms', () => {
    renderRecipes([OATMEAL]);
    expect(screen.getByText(t('recipes.count.one', { count: 1 }))).toBeTruthy();
    cleanup();

    renderRecipes([1, 2, 3, 4, 5].map(index => ({ ...OATMEAL, id: `r${index}`, name: `Oatmeal ${index}` })));
    expect(screen.getByText(t('recipes.count.many', { count: 5 }))).toBeTruthy();
  });

  it('shows rounded calories and macros in rows', () => {
    renderRecipes();

    const row = within(item('Oatmeal'));
    expect(row.getByText('413')).toBeTruthy();
    expect(item('Oatmeal').textContent).toContain(`${t('plan.summary.proteinShort')} 12`);
    expect(item('Oatmeal').textContent).toContain(`${t('plan.summary.fatShort')} 8`);
    expect(item('Oatmeal').textContent).toContain(`${t('plan.summary.carbsShort')} 61`);
  });

  it('puts recently planned recipes first', () => {
    data.mealHistory = [
      { recipe: { id: 'r1' }, created_at: '2026-11-10T10:00:00Z' },
      { recipe: 'r2', created_at: '2026-11-01T10:00:00Z' },
    ];
    renderRecipes();

    expect(names()).toEqual(['Oatmeal', 'Baked salmon']);
  });

  it('changes the sorting from the menu', () => {
    renderRecipes();
    showAll();

    const sortButton = screen.getByRole('button', { name: `${t('recipes.sort.label')}: ${t('recipes.sort.recent')}` });
    fireEvent.click(sortButton);
    expect(sortButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: t('recipes.sort.kcal') }));
    expect(names()).toEqual(['Pasta', 'Oatmeal', 'Baked salmon']);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: `${t('recipes.sort.label')}: ${t('recipes.sort.kcal')}` }));
    expect(screen.getByRole('menuitemradio', { name: t('recipes.sort.kcal') }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: t('recipes.sort.protein') }));
    expect(names()).toEqual(['Baked salmon', 'Pasta', 'Oatmeal']);
  });

  it('closes the sorting menu when tapping outside', () => {
    renderRecipes();

    fireEvent.click(screen.getByRole('button', { name: `${t('recipes.sort.label')}: ${t('recipes.sort.recent')}` }));
    fireEvent.click(document.querySelector('[data-outside-press-layer]') as HTMLElement);

    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('switches to tiles, remembers the choice and shows calories with time on the photo', () => {
    renderRecipes();

    fireEvent.click(screen.getByRole('button', { name: t('recipes.view.grid') }));
    expect(localStorage.getItem(RECIPES_VIEW_STORAGE_KEY)).toBe('grid');
    expect(within(item('Oatmeal')).getByText(`413 ${t('recipes.kcal')}`)).toBeTruthy();
    expect(within(item('Oatmeal')).getByText(t('recipes.minutes', { count: 10 }))).toBeTruthy();
    expect(within(item('Baked salmon')).queryByText('timer')).toBeNull();
    cleanup();

    renderRecipes();
    expect(screen.getByRole('button', { name: t('recipes.view.list') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.view.list') }));
    expect(localStorage.getItem(RECIPES_VIEW_STORAGE_KEY)).toBe('list');
  });

  it('falls back to the list when storage is unavailable', () => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    const blocked = (key: string) => {
      if (key === RECIPES_VIEW_STORAGE_KEY) throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      blocked(key);
      return getItem.call(this, key);
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      blocked(key);
      setItem.call(this, key, value);
    });
    renderRecipes();

    expect(screen.getByRole('button', { name: t('recipes.view.grid') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.view.grid') }));
    expect(screen.getByRole('button', { name: t('recipes.view.list') })).toBeTruthy();
  });

  it('opens a recipe and the new recipe form', () => {
    renderRecipes();

    fireEvent.click(within(item('Oatmeal')).getAllByRole('button')[0]);
    expect(screen.getByText('details screen')).toBeTruthy();
    cleanup();

    renderRecipes();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.new') }));
    expect(screen.getByText('new recipe screen')).toBeTruthy();
    cleanup();

    renderRecipes();
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.title') }));
    expect(screen.getByRole('dialog', { name: t('recipeImport.title') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens a recipe from a tile', () => {
    localStorage.setItem(RECIPES_VIEW_STORAGE_KEY, 'grid');
    renderRecipes();

    fireEvent.click(within(item('Oatmeal')).getAllByRole('button')[0]);
    expect(screen.getByText('details screen')).toBeTruthy();
  });

  it('shows a skeleton while recipes load', () => {
    renderRecipes([], true);

    expect(screen.getByRole('status', { name: t('recipes.loading') })).toBeTruthy();
    expect(screen.queryByText(t('recipes.empty.mine'))).toBeNull();
    cleanup();

    localStorage.setItem(RECIPES_VIEW_STORAGE_KEY, 'grid');
    renderRecipes([], true);
    expect(screen.getByRole('status', { name: t('recipes.loading') }).querySelector('.grid')).toBeTruthy();
  });

  it('invites to add a recipe or browse all when there are none of your own', () => {
    renderRecipes([PASTA]);

    expect(screen.getByText(t('recipes.empty.mine'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.empty.browseAll')) }));
    expect(names()).toEqual(['Pasta']);
    cleanup();

    renderRecipes([]);
    showAll();
    expect(screen.getByText(t('recipes.empty.all'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(t('recipes.empty.browseAll')) })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.empty.add')) }));
    expect(screen.getByText('new recipe screen')).toBeTruthy();
    cleanup();

    renderRecipes([]);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.empty.importHint')) }));
    expect(screen.getByRole('dialog', { name: t('recipeImport.title') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Saving recipes from the list', () => {
  it('saves a recipe with the heart', async () => {
    renderRecipes();
    showAll();

    fireEvent.click(heart('Pasta', false));

    expect(heart('Pasta', true).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(data.refreshRecipes).toHaveBeenCalled());
    expect(api.recipes.save).toHaveBeenCalledWith('r3');
  });

  it('hides an unsaved recipe from your list and brings it back with undo', async () => {
    renderRecipes();

    fireEvent.click(heart('Baked salmon', true));

    expect(names()).toEqual(['Oatmeal']);
    expect(screen.getByText(t('recipes.unsaved'))).toBeTruthy();
    await waitFor(() => expect(api.recipes.unsave).toHaveBeenCalledWith('r2'));

    fireEvent.click(screen.getByRole('button', { name: t('plan.snackbar.undo') }));
    await waitFor(() => expect(api.recipes.save).toHaveBeenCalledWith('r2'));
    expect(names()).toEqual(['Baked salmon', 'Oatmeal']);
    expect(screen.queryByText(t('recipes.unsaved'))).toBeNull();
  });

  it('keeps your own recipe in the list after unsaving it', async () => {
    renderRecipes([{ ...OATMEAL, saved: true }]);

    fireEvent.click(heart('Oatmeal', true));

    expect(names()).toEqual(['Oatmeal']);
    expect(screen.queryByText(t('recipes.unsaved'))).toBeNull();
    await waitFor(() => expect(api.recipes.unsave).toHaveBeenCalledWith('r1'));
  });

  it('saves from a tile without opening the recipe', async () => {
    localStorage.setItem(RECIPES_VIEW_STORAGE_KEY, 'grid');
    renderRecipes();

    fireEvent.click(heart('Oatmeal', false));

    expect(screen.queryByText('details screen')).toBeNull();
    await waitFor(() => expect(api.recipes.save).toHaveBeenCalledWith('r1'));
  });

  it('restores the heart and explains when saving fails', async () => {
    api.recipes.save = vi.fn().mockRejectedValue(new Error('offline'));
    renderRecipes();
    showAll();

    fireEvent.click(heart('Pasta', false));

    expect(await screen.findByText(t('recipeDetails.savedFailed'))).toBeTruthy();
    expect(heart('Pasta', false).getAttribute('aria-pressed')).toBe('false');
  });

  it('hides the snackbar after its time', () => {
    vi.useFakeTimers();
    try {
      renderRecipes();
      fireEvent.click(heart('Baked salmon', true));
      expect(screen.getByText(t('recipes.unsaved'))).toBeTruthy();

      act(() => { vi.advanceTimersByTime(7000); });
      expect(screen.queryByText(t('recipes.unsaved'))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Recipes search and filters', () => {
  it('searches by name and clears the search', () => {
    renderRecipes();
    showAll();

    expect(screen.getByLabelText(t('recipes.searchPlaceholder')).getAttribute('autocomplete')).toBe('off');
    fireEvent.change(screen.getByLabelText(t('recipes.searchPlaceholder')), { target: { value: 'OAT' } });
    expect(names()).toEqual(['Oatmeal']);

    fireEvent.click(screen.getByRole('button', { name: t('recipes.clearSearch') }));
    expect(names()).toHaveLength(3);
  });

  it('toggles quick presets right on the list', () => {
    renderRecipes();
    showAll();

    const preset = screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.lowfat')) });
    fireEvent.click(preset);
    expect(preset.getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Oatmeal', 'Pasta']);

    fireEvent.click(preset);
    expect(names()).toHaveLength(3);
  });

  it('applies sheet filters with a live result count and shows how many are set', () => {
    renderRecipes();
    showAll();
    openFilters();

    expect(screen.getByRole('dialog', { name: t('recipes.filters.title') })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(t('recipes.filters.kcal')), { target: { value: '450' } });
    fireEvent.change(screen.getByLabelText(t('recipes.filters.protein')), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(t('recipes.filters.carbs')), { target: { value: '70' } });
    expect(screen.getByText(t('recipes.filters.upTo', { value: 450 }))).toBeTruthy();
    expect(screen.getByText(t('recipes.filters.atLeastGrams', { value: 10 }))).toBeTruthy();
    expect(screen.getByText(t('recipes.filters.upToGrams', { value: 70 }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.prepTimeUpTo', { count: 15 }) }));
    expect(showButton(1, 'one')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.prepTimeUpTo', { count: 15 }) }));
    fireEvent.click(showButton(2, 'few'));

    expect(names()).toEqual(['Oatmeal', 'Pasta']);
    expect(screen.getByRole('button', { name: t('recipes.filters.openActive', { count: 3 }) }).textContent).toContain('3');
  });

  it('turns sliders back to no limit at their ends and resets without touching presets', () => {
    renderRecipes();
    showAll();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.lowfat')) }));
    openFilters();

    fireEvent.change(screen.getByLabelText(t('recipes.filters.kcal')), { target: { value: '1500' } });
    fireEvent.change(screen.getByLabelText(t('recipes.filters.protein')), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(t('recipes.filters.carbs')), { target: { value: '200' } });
    expect(screen.getAllByText(t('recipes.filters.noLimitShort'))).toHaveLength(2);
    expect(screen.getAllByText(t('recipes.filters.any')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.prepTimeLong') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.reset') }));
    expect(screen.getByRole('button', { name: t('recipes.filters.prepTimeLong') }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(showButton(2, 'few'));
    expect(names()).toEqual(['Oatmeal', 'Pasta']);
  });

  it('closes the sheet without applying from the close button or outside', () => {
    renderRecipes();
    showAll();
    openFilters();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.prepTimeLong') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(names()).toHaveLength(3);

    openFilters();
    fireEvent.click(screen.getByRole('button', { name: t('recipes.filters.prepTimeLong') }));
    fireEvent.click(screen.getByTestId('recipe-filters-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(names()).toHaveLength(3);
  });

  it('explains empty filter results, lists closest recipes and removes conditions one by one', () => {
    renderRecipes();
    showAll();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.highprotein')) }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.lowcal')) }));

    expect(screen.getByText(t('recipes.noResults.title'))).toBeTruthy();
    expect(screen.getByText(t('recipes.noResults.filters'))).toBeTruthy();
    const near = within(screen.getByRole('region', { name: t('recipes.near.title') }));
    expect(near.getByText(t('recipes.missing.kcal', { value: 650 }))).toBeTruthy();
    expect(near.getByText(t('recipes.missing.protein', { value: 14 }))).toBeTruthy();

    const label = t('recipes.filters.quick.lowcal');
    fireEvent.click(screen.getByRole('button', { name: t('recipes.noResults.remove', { label }) }));
    expect(names()).toEqual(['Baked salmon']);
  });

  it('explains empty search results without closest recipes and clears everything', () => {
    renderRecipes();
    fireEvent.change(screen.getByLabelText(t('recipes.searchPlaceholder')), { target: { value: 'pizza' } });

    expect(screen.getByText(t('recipes.noResults.search'))).toBeTruthy();
    expect(screen.queryByRole('region', { name: t('recipes.near.title') })).toBeNull();
    expect(screen.queryByText(t('recipes.empty.mine'))).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('recipes.noResults.remove', { label: t('recipes.searchChip', { query: 'pizza' }) }) }));
    expect(names()).toHaveLength(2);

    fireEvent.change(screen.getByLabelText(t('recipes.searchPlaceholder')), { target: { value: 'pizza' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.quick')) }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipes.noResults.clearAll')) }));
    expect(names()).toHaveLength(2);
    expect(screen.getByRole('button', { name: new RegExp(t('recipes.filters.quick.quick')) }).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('Recipes imports waiting for review', () => {
  const OMELETTE = { name: 'Omlet', portions: 2, prep_time: 10, image_url: null, steps: [], ingredients: [] };
  const job = (id: string, status: string, extra: object = {}) => ({ id, status, recipes: [], error: null, created_at: '2026-12-05T10:00:00Z', ...extra });

  it('opens a finished import in the form', async () => {
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [job('a', 'READY', { recipes: [{ index: 0, recipe: { ...OMELETTE, image_url: 'https://example.com/omelette.jpg' } }] })], quota: null });
    renderRecipes();

    fireEvent.click(await screen.findByRole('button', { name: t('recipeImports.check') }));

    expect(await screen.findByText('new recipe screen a #0')).toBeTruthy();
  });

  it('keeps a long list of imports short until it is expanded', async () => {
    const names = ['Omlet', 'Naleśniki', 'Zupa', 'Curry'];
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [
      job('a', 'READY', { recipes: names.map((name, index) => ({ index, recipe: { ...OMELETTE, name } })) }),
      job('c', 'READY'),
    ], quota: null });
    renderRecipes();

    fireEvent.click(await screen.findByRole('button', { name: t('recipeImports.showAll', { count: 4 }) }));
    expect(screen.getByRole('button', { name: t('recipeImports.showLess') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Curry/ }));

    expect(await screen.findByText('new recipe screen a #3')).toBeTruthy();
  });

  it('checks running imports again until they finish', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.recipeImports.list = vi.fn()
      .mockResolvedValueOnce({ imports: [job('a', 'QUEUED')], quota: null })
      .mockResolvedValue({ imports: [job('a', 'MATCHING')], quota: null });
    renderRecipes();

    expect(await screen.findByText(t('recipeImport.stage.QUEUED'))).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(await screen.findByText(t('recipeImport.stage.MATCHING'))).toBeTruthy();
    expect(api.recipeImports.list).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('imports from the sheet and shows the progress on the list', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    let started: (value: unknown) => void = () => undefined;
    api.recipeImports.start = vi.fn().mockReturnValue(new Promise(resolve => { started = resolve; }));
    renderRecipes();
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.title') }));
    expect(await screen.findByText('3 z 5 na dziś')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(t('recipeImport.field')), { target: { value: 'https://vm.tiktok.com/abc/' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.submit') }));
    expect(await screen.findByText(t('recipeImport.sending'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [job('a', 'READING')], quota: null });
    await act(async () => started(job('a', 'QUEUED')));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText(t('recipeImport.stage.READING'))).toBeTruthy();
    expect(api.recipeImports.start).toHaveBeenCalledWith({ url: 'https://vm.tiktok.com/abc/' });
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    scrollTo.mockRestore();
  });

  it('keeps the sheet open with the reason when an import cannot start', async () => {
    api.recipeImports.start = vi.fn().mockRejectedValue(new Error('offline'));
    renderRecipes();
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.title') }));

    fireEvent.change(screen.getByTestId('recipe-import-pdf'), { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });

    expect(await screen.findByText(t('recipeImport.failed'))).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('replaces a failed import with another one', async () => {
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [job('a', 'FAILED')], quota: null });
    renderRecipes();

    fireEvent.click(await screen.findByRole('button', { name: t('recipeImports.importAnother') }));

    expect(screen.getByRole('dialog', { name: t('recipeImport.title') })).toBeTruthy();
    expect(api.recipeImports.dismiss).toHaveBeenCalledWith('a');
    expect(screen.queryByText(t('recipeImports.failed'))).toBeNull();
  });

  it('names the page each running or failed import comes from', async () => {
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [
      job('a', 'READING', { source_label: 'kwestiasmaku.com' }),
      job('b', 'FAILED', { source_label: 'aniagotuje.pl', error: 'Nie udało się otworzyć strony.' }),
    ], quota: null });
    renderRecipes();

    expect(await screen.findByText('kwestiasmaku.com')).toBeTruthy();
    expect(screen.getByText(t('recipeImport.stage.READING'))).toBeTruthy();
    expect(screen.getByText('aniagotuje.pl')).toBeTruthy();
    expect(screen.getByText('Nie udało się otworzyć strony.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeImports.dismiss') }));
    expect(api.recipeImports.dismiss).toHaveBeenCalledWith('b');
  });

  it('dismisses a failed import and lets the user undo it', async () => {
    api.recipeImports.list = vi.fn()
      .mockResolvedValueOnce({ imports: [job('a', 'FAILED', { error: 'Nie znaleźliśmy tu przepisu.' })], quota: null })
      .mockResolvedValue({ imports: [job('a', 'FAILED', { error: null })], quota: null });
    renderRecipes();

    expect(await screen.findByText(t('recipeImports.failed'))).toBeTruthy();
    expect(screen.getByText('Nie znaleźliśmy tu przepisu.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeImports.dismiss') }));

    expect(await screen.findByText(t('recipeImports.dismissed'))).toBeTruthy();
    expect(screen.queryByText('Nie znaleźliśmy tu przepisu.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('plan.snackbar.undo') }));

    await waitFor(() => expect(api.recipeImports.restore).toHaveBeenCalledWith('a'));
    expect(await screen.findByText(t('recipeImports.failed'), { selector: 'li span' })).toBeTruthy();
  });

  it('reloads the imports when dismissing or restoring fails', async () => {
    api.recipeImports.list = vi.fn().mockResolvedValue({ imports: [job('a', 'FAILED', { error: 'Błąd' })], quota: null });
    api.recipeImports.dismiss = vi.fn().mockRejectedValue(new Error('offline'));
    renderRecipes();

    fireEvent.click(await screen.findByRole('button', { name: t('recipeImports.dismiss') }));

    await waitFor(() => expect(api.recipeImports.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(t('recipeImports.dismissed'))).toBeNull();

    api.recipeImports.dismiss = vi.fn().mockResolvedValue(undefined);
    api.recipeImports.restore = vi.fn().mockRejectedValue(new Error('offline'));
    fireEvent.click(await screen.findByRole('button', { name: t('recipeImports.dismiss') }));
    fireEvent.click(await screen.findByRole('button', { name: t('plan.snackbar.undo') }));

    expect(await screen.findByText(t('recipeImports.restoreFailed'))).toBeTruthy();
  });

  it('offers to undo a recipe dismissed from the import form', async () => {
    renderRecipes(undefined, false, { dismissedImport: { id: 'a', index: 1 } });

    expect(screen.getByText(t('recipeForm.importDismissed'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('plan.snackbar.undo') }));

    await waitFor(() => expect(api.recipeImports.restoreRecipe).toHaveBeenCalledWith('a', 1));
    expect(screen.queryByText(t('recipeForm.importDismissed'))).toBeNull();
    await waitFor(() => expect(api.recipeImports.list).toHaveBeenCalledTimes(2));
  });

  it('tells the user when an undone dismissal cannot be restored', async () => {
    api.recipeImports.restoreRecipe = vi.fn().mockRejectedValue(new Error('offline'));
    renderRecipes(undefined, false, { dismissedImport: { id: 'a', index: 1 } });

    fireEvent.click(screen.getByRole('button', { name: t('plan.snackbar.undo') }));

    expect(await screen.findByText(t('recipeImports.restoreFailed'))).toBeTruthy();
  });

  it('ignores unknown navigation state and keeps the list without imports', async () => {
    api.recipeImports.list = vi.fn().mockRejectedValue(new Error('offline'));
    renderRecipes(undefined, false, { dismissedImport: { id: 5 } });

    await waitFor(() => expect(api.recipeImports.list).toHaveBeenCalled());
    expect(screen.queryByText(t('recipeForm.importDismissed'))).toBeNull();
    expect(screen.queryByRole('region', { name: t('recipeImports.title') })).toBeNull();
  });
});

describe('Recipes that could not be loaded', () => {
  it('reports missing history only for the recently used order and keeps the list', () => {
    data.mealHistoryFailed = true;
    renderRecipes();
    expect(screen.getByRole('alert').textContent).toContain(t('loadFailed.history'));
    expect(screen.getByText('Oatmeal')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${t('recipes.sort.label')}`) }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: t('recipes.sort.name') }));

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers a retry instead of an empty list', async () => {
    data.loadFailed = { recipes: true };
    renderRecipes([]);

    expect(screen.getByRole('alert').textContent).toContain(t('loadFailed.recipes'));
    expect(screen.queryByText(t('recipes.empty.mine'))).toBeNull();
    expect(screen.queryByText(t('recipes.count.many', { count: 0 }))).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('loadFailed.retry') }));

    await waitFor(() => expect(data.refreshRecipes).toHaveBeenCalledOnce());
  });
});
