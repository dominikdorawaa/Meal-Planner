import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AddRecipe from './AddRecipe';
import { t } from '../i18n';
import { MEASURE_KINDS, measure, withMeasures } from '../lib/measureFixtures';
import { ApiError } from '../lib/apiClient';
import { installBackNavigation } from '../lib/backNavigation';

const mocks = vi.hoisted(() => ({
  getRecipe: vi.fn(),
  createRecipe: vi.fn(),
  updateRecipe: vi.fn(),
  searchProducts: vi.fn(),
  createProduct: vi.fn(),
  findProductByBarCode: vi.fn(),
  showSavedRecipe: vi.fn(),
  uploadImage: vi.fn(),
  saveImportedRecipe: vi.fn(),
  dismissImportedRecipe: vi.fn(),
  resizeRecipePhoto: vi.fn(),
  appData: { userMeals: [] as unknown[], recipes: [] as unknown[], loading: false },
}));

vi.mock('../lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/apiClient')>()),
  api: {
    recipes: { getById: mocks.getRecipe, create: mocks.createRecipe, update: mocks.updateRecipe, uploadImage: mocks.uploadImage },
    products: { search: mocks.searchProducts, create: mocks.createProduct },
    measureKinds: { list: () => Promise.resolve(MEASURE_KINDS) },
    recipeImports: { saveRecipe: mocks.saveImportedRecipe, dismissRecipe: mocks.dismissImportedRecipe },
  },
}));

vi.mock('../lib/recipePhoto', () => ({
  resizeRecipePhoto: mocks.resizeRecipePhoto,
}));

vi.mock('../lib/AppDataContext', () => ({
  useAppData: () => ({ user: { userId: 'user-1' }, showSavedRecipe: mocks.showSavedRecipe, ...mocks.appData }),
}));

vi.mock('../lib/barcodeLookup', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/barcodeLookup')>()),
  findProductByBarCode: mocks.findProductByBarCode,
}));

vi.mock('../lib/useExistingBarCodeProduct', () => ({
  useExistingBarCodeProduct: () => ({ checking: false, product: null }),
}));

vi.mock('../components/LazyBarcodeScanner', () => ({
  LazyBarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button onClick={() => onDetected('5900820000318')}>detect code</button>
  ),
}));

const SKYR = withMeasures({ id: 'p1', name: 'Skyr', brand: 'Piątnica', kcal: 65, protein: 12, fat: 0, carbs: 4, unit: '100g' }, measure('package', 450));
const PACKAGES = t('amount.countOf', { name: 'opakowania' });
const EGG = { id: 'p3', name: 'Jajko', kcal: 75, protein: 6, fat: 5, carbs: 0, unit: 'pc' };
const OATS = { id: 'p2', name: 'Płatki owsiane', kcal: 370, protein: 13, fat: 7, carbs: 60, unit: '100g' };
const alertMock = vi.fn();

function renderAddRecipe(path = '/add-recipe') {
  return render(
    <MemoryRouter initialEntries={['/recipes', path]} initialIndex={1}>
      <Routes>
        <Route path="/recipes" element={<p>recipes screen</p>} />
        <Route path="/add-recipe" element={<AddRecipe />} />
        <Route path="/edit-recipe/:id" element={<AddRecipe />} />
        <Route path="/recipe/:id" element={<p>details screen</p>} />
      </Routes>
    </MemoryRouter>
  );
}

function searchField() {
  return screen.getByPlaceholderText(t('recipeIngredients.searchPlaceholder')) as HTMLInputElement;
}

function openSearch() {
  fireEvent.click(screen.getByRole('button', { name: /Dodaj składnik/ }));
  return searchField();
}

async function pickSkyr() {
  fireEvent.change(openSearch(), { target: { value: 'sky' } });
  fireEvent.click(await screen.findByRole('button', { name: /Skyr/ }));
}

function ingredientRow(name: string) {
  return screen.getByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name })) });
}

beforeEach(() => {
  vi.stubGlobal('alert', alertMock);
  mocks.appData = { userMeals: [], recipes: [], loading: false };
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.searchProducts.mockImplementation(async ({ query }: { query: string }) => ({
    items: [SKYR, OATS, EGG].filter(product => product.name.toLowerCase().includes(query.toLowerCase())),
    page: 0,
    size: 20,
    has_next: false,
  }));
  mocks.createRecipe.mockResolvedValue({ id: 'r1' });
  mocks.updateRecipe.mockResolvedValue({ id: 'r1' });
  mocks.showSavedRecipe.mockReturnValue(undefined);
  mocks.resizeRecipePhoto.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
  mocks.uploadImage.mockResolvedValue('https://storage.example.com/recipe-images/u1/photo.jpg');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AddRecipe ingredient search', () => {
  it('opens an empty search with the keyboard ready and searches only from three letters', async () => {
    renderAddRecipe();

    const field = openSearch();
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(screen.getByText(t('recipeIngredients.minChars'))).toBeTruthy();

    fireEvent.change(field, { target: { value: 'sk' } });
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(mocks.searchProducts).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'sky' } });
    expect(await screen.findByRole('button', { name: /Skyr/ })).toBeTruthy();
    expect(mocks.searchProducts).toHaveBeenCalledWith(expect.objectContaining({ query: 'sky' }));
    expect(openSearch().getAttribute('autocomplete')).toBe('off');
  });

  it('shows recently used products before searching and adds one through the amount screen', async () => {
    mocks.appData = {
      userMeals: [{ created_at: '2026-10-02T08:00:00Z', product: OATS }],
      recipes: [{ own: true, created_at: '2026-10-01T08:00:00Z', ingredients: [{ created_at: '2026-10-03T08:00:00Z', product: EGG }] }],
      loading: false,
    };
    renderAddRecipe();

    const field = openSearch();
    const recent = screen.getByRole('region', { name: t('recipeIngredients.recentTitle') });
    expect(within(recent).getAllByRole('button').map(button => button.textContent)).toEqual([
      expect.stringContaining('Jajko'),
      expect.stringContaining('Płatki owsiane'),
    ]);
    expect(screen.getByText(t('recipeIngredients.minChars'))).toBeTruthy();

    fireEvent.change(field, { target: { value: 'ja' } });
    expect(screen.getByRole('region', { name: t('recipeIngredients.recentTitle') })).toBeTruthy();

    fireEvent.change(field, { target: { value: 'sky' } });
    expect(screen.queryByRole('region', { name: t('recipeIngredients.recentTitle') })).toBeNull();

    fireEvent.change(field, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Płatki owsiane/ }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
    expect(ingredientRow('Płatki owsiane')).toBeTruthy();
  });

  it('shows only the search hint while there is no history or it is still loading', () => {
    mocks.appData = { userMeals: [{ product: OATS }], recipes: [], loading: true };
    renderAddRecipe();
    openSearch();

    expect(screen.getByText(t('recipeIngredients.minChars'))).toBeTruthy();
    expect(screen.queryByRole('region', { name: t('recipeIngredients.recentTitle') })).toBeNull();
    expect(screen.queryByRole('button', { name: /Płatki owsiane/ })).toBeNull();
  });

  it('adds a product only after choosing its amount, in packages when the package weight is known', async () => {
    renderAddRecipe();
    await pickSkyr();

    const packages = screen.getByLabelText(PACKAGES);
    fireEvent.change(packages, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    const row = ingredientRow('Skyr');
    expect(within(row).getByText('2 opakowania (900 g)')).toBeTruthy();
    expect(within(row).getByText('585 kcal')).toBeTruthy();
    expect(screen.queryByPlaceholderText(t('recipeIngredients.searchPlaceholder'))).toBeNull();
  });

  it('shows nutrition per piece for products counted per piece', async () => {
    renderAddRecipe();
    fireEvent.change(openSearch(), { target: { value: 'jaj' } });

    const egg = await screen.findByRole('button', { name: /Jajko/ });
    expect(within(egg).getByText(t('recipeIngredients.perAmount', { amount: '1 szt.' }))).toBeTruthy();
    expect(screen.queryByText(t('recipeIngredients.perAmount', { amount: '100 g' }))).toBeNull();
  });

  it('adds 100 g by default', async () => {
    renderAddRecipe();
    await pickSkyr();

    expect((screen.getByLabelText(t('amount.grams')) as HTMLInputElement).value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    expect(within(ingredientRow('Skyr')).getByText('100 g')).toBeTruthy();
  });

  it('changes the amount of an ingredient already on the list', async () => {
    renderAddRecipe();
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    fireEvent.click(ingredientRow('Skyr'));
    fireEvent.change(screen.getByLabelText(t('amount.grams')), { target: { value: '250' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.save') }));

    expect(within(ingredientRow('Skyr')).getByText('250 g')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Skyr' })) })).toHaveLength(1);
  });

  it('closes the search without adding anything', () => {
    renderAddRecipe();
    openSearch();

    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.close') }));

    expect(screen.queryByPlaceholderText(t('recipeIngredients.searchPlaceholder'))).toBeNull();
  });

  it('removes an ingredient after confirming', async () => {
    renderAddRecipe();
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    fireEvent.click(within(ingredientRow('Skyr').parentElement as HTMLElement).getAllByRole('button').at(-1)!);
    expect(screen.getByRole('alertdialog', { name: `${t('recipeForm.removeIngredientTitle')} Skyr` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeIngredientConfirm') }));

    expect(screen.queryByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Skyr' })) })).toBeNull();
  });

  it('goes back from the amount screen to the search without adding anything', async () => {
    renderAddRecipe();
    await pickSkyr();

    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.back') }));

    expect(searchField().value).toBe('sky');
    expect(screen.queryByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Skyr' })) })).toBeNull();
  });

  it('offers adding or scanning a product when nothing matches', async () => {
    mocks.createProduct.mockResolvedValue({ ...OATS, id: 'p7', name: 'Kasza jaglana' });
    renderAddRecipe();
    fireEvent.change(openSearch(), { target: { value: 'kasza jaglana' } });

    expect(await screen.findByText(t('recipeIngredients.noResults'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('recipeIngredients.scan') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.addProduct') }));

    const sheet = within(screen.getByText('Nowy produkt').closest('[class*="rounded-t-"]') as HTMLElement);
    expect((sheet.getByPlaceholderText('np. Jogurt naturalny') as HTMLInputElement).value).toBe('kasza jaglana');
    fireEvent.change(sheet.getByPlaceholderText('np. Jogurt naturalny'), { target: { value: 'Kasza jaglana' } });
    for (const [index, value] of ['359', '11', '3', '72'].entries()) {
      fireEvent.change(sheet.getAllByPlaceholderText('0')[index], { target: { value } });
    }
    fireEvent.click(sheet.getByRole('button', { name: /Utwórz produkt/ }));

    await screen.findByRole('button', { name: t('recipeIngredients.add') });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
    expect(ingredientRow('Kasza jaglana')).toBeTruthy();
  });

  it('adds a scanned product through the amount screen', async () => {
    mocks.findProductByBarCode.mockResolvedValue({ product: SKYR, prefill: null });
    renderAddRecipe();
    openSearch();

    fireEvent.click(screen.getByRole('button', { name: t('scanner.title') }));
    fireEvent.click(screen.getByText('detect code'));

    fireEvent.click(await screen.findByRole('button', { name: t('recipeIngredients.add') }));
    expect(ingredientRow('Skyr')).toBeTruthy();
  });

  it('opens the new product form with the scanned code when the product is missing', async () => {
    mocks.findProductByBarCode.mockResolvedValue({ product: null, prefill: { name: 'Skyr', package_weight: 450 } });
    renderAddRecipe();
    openSearch();

    fireEvent.click(screen.getByRole('button', { name: t('scanner.title') }));
    fireEvent.click(screen.getByText('detect code'));

    await waitFor(() => expect((screen.getByLabelText(t('product.barCode')) as HTMLInputElement).value).toBe('5900820000318'));
    expect((await screen.findByLabelText(t('productForm.measureAmount', { name: 'opakowanie', unit: 'g' })) as HTMLInputElement).value).toBe('450');
  });
});

describe('AddRecipe saving', () => {
  it('saves ingredients with their unit and product and the recipe totals', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByPlaceholderText('np. Owsianka z malinami'), { target: { value: 'Miska skyru' } });
    await pickSkyr();
    fireEvent.focus(screen.getByLabelText(PACKAGES));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.createRecipe).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Miska skyru',
      kcal: 293,
      protein: 54,
      fat: 0,
      carbs: 18,
      ingredients: [{ name: 'Skyr', amount: 1, unit: 'package', product: { id: 'p1' } }],
    }));
  });

  it('keeps the oven of an edited recipe and lets the user turn its mode off', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Zapiekanka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      oven_temperature: 190, oven_time: 50, oven_mode: 'FAN', ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');

    const fan = await screen.findByRole('button', { name: t('oven.mode.FAN') });
    expect((screen.getByLabelText(t('recipeForm.ovenTemperature')) as HTMLInputElement).value).toBe('190');
    expect((screen.getByLabelText(t('recipeForm.ovenMinutes')) as HTMLInputElement).value).toBe('50');
    expect(fan.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(fan);
    expect(fan.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({ appliance: 'OVEN', oven_temperature: 190, oven_time: 50, oven_mode: null }));
  });

  it('loads, checks and saves the source link of an edited recipe', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Zapiekanka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      ingredients: [], source_url: 'https://aniagotuje.pl/zapiekanka',
    });
    renderAddRecipe('/edit-recipe/r1');

    const source = await screen.findByDisplayValue('https://aniagotuje.pl/zapiekanka');
    const save = screen.getByRole('button', { name: 'Zapisz' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(source, { target: { value: 'aniagotuje' } });
    expect(screen.getByText(t('recipeForm.sourceInvalid'))).toBeTruthy();
    expect(source.getAttribute('aria-invalid')).toBe('true');
    expect(save.disabled).toBe(true);
    fireEvent.change(source, { target: { value: '  ' } });
    expect(screen.queryByText(t('recipeForm.sourceInvalid'))).toBeNull();
    fireEvent.click(save);

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({ source_url: null }));
  });

  it('saves a new recipe with a typed source link', async () => {
    renderAddRecipe();

    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Placki' } });
    fireEvent.change(screen.getByLabelText(t('recipeForm.source')), { target: { value: ' https://aniagotuje.pl/placki ' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createRecipe.mock.calls[0][0]).toMatchObject({ source_url: 'https://aniagotuje.pl/placki' });
  });

  it('drops the oven when the user switches it off and brings it back when switched on', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Zapiekanka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      oven_temperature: 190, oven_mode: 'FAN', ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');

    const oven = await screen.findByRole('switch', { name: t('recipeForm.oven') });
    expect(oven.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(oven);
    expect(oven.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByLabelText(t('recipeForm.ovenTemperature'))).toBeNull();
    fireEvent.click(oven);
    expect((screen.getByLabelText(t('recipeForm.ovenTemperature')) as HTMLInputElement).value).toBe('190');
    expect((screen.getByRole('button', { name: t('recipeForm.save') }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(oven);
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({ appliance: null, oven_temperature: null, oven_mode: null }));
  });

  it('saves an air fryer recipe without oven modes', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Frytki', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      oven_temperature: 200, oven_mode: 'FAN', ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');

    fireEvent.click(await screen.findByRole('button', { name: t('oven.appliance.AIR_FRYER') }));
    expect(screen.queryByRole('group', { name: t('recipeForm.ovenMode') })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({ appliance: 'AIR_FRYER', oven_temperature: 200, oven_mode: null }));
  });

  it('keeps a chosen oven switched on when it has no temperature or mode', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Zapiekanka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      appliance: 'OVEN', ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');

    expect((await screen.findByRole('switch', { name: t('recipeForm.oven') })).getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Zapiekanka z serem' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({ appliance: 'OVEN', oven_temperature: null, oven_mode: null }));
  });

  it('switches the oven on by itself for a saved air fryer recipe', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Frytki', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      appliance: 'AIR_FRYER', ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');

    expect((await screen.findByRole('switch', { name: t('recipeForm.oven') })).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: t('oven.appliance.AIR_FRYER') }).getAttribute('aria-pressed')).toBe('true');
  });

  it('counts ingredients of an edited recipe from their products', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      ingredients: [
        { id: 'i1', name: 'Płatki owsiane', amount: 50, unit: 'g', product: OATS },
      ],
    });
    renderAddRecipe('/edit-recipe/r1');

    expect(within(await screen.findByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Płatki owsiane' })) }))
      .getByText('185 kcal')).toBeTruthy();
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({
      kcal: 250,
      ingredients: [
        { name: 'Płatki owsiane', amount: 50, unit: 'g', product: { id: 'p2' } },
        { name: 'Skyr', amount: 100, unit: 'g', product: { id: 'p1' } },
      ],
    }));
  });

  it('keeps both save buttons disabled until the edited recipe changes', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [], ingredients: [],
    });
    renderAddRecipe('/edit-recipe/r1');
    const saveButtons = () => [
      screen.getByRole('button', { name: t('recipeForm.save') }),
      screen.getByRole('button', { name: t('recipeForm.saveRecipe') }),
    ] as HTMLButtonElement[];

    await waitFor(() => expect((screen.getByLabelText(t('recipeForm.name')) as HTMLInputElement).value).toBe('Owsianka'));
    expect(saveButtons().map(button => button.disabled)).toEqual([true, true]);

    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Owsianka z malinami' } });
    expect(saveButtons().map(button => button.disabled)).toEqual([false, false]);

    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Owsianka' } });
    expect(saveButtons().map(button => button.disabled)).toEqual([true, true]);
  });
});

describe('AddRecipe ingredients without a product', () => {
  function editRecipeWithLegacyIngredients() {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      ingredients: [
        { id: 'i1', name: 'Skyr', amount: 150, unit: 'g', product: SKYR },
        { id: 'i2', name: 'płatki owsiane', amount: 40, unit: 'g', product: null },
        { id: 'i3', name: 'Jajko', amount: 2, unit: 'szklanka' },
      ],
    });
    renderAddRecipe('/edit-recipe/r1');
  }

  function missingProductRow(name: string) {
    return screen.getByRole('button', { name: t('recipeForm.chooseProduct', { name }) });
  }

  it('opens the product search for the first ingredient without a product and blocks saving', async () => {
    editRecipeWithLegacyIngredients();

    expect((await screen.findByPlaceholderText(t('recipeIngredients.searchPlaceholder')) as HTMLInputElement).value).toBe('płatki owsiane');
    expect(screen.getByText(t('recipeIngredients.chooseFor', { name: 'płatki owsiane' }), { selector: '[role="status"]' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Płatki owsiane/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.close') }));

    expect(searchField).toThrow();
    expect(within(missingProductRow('Jajko')).getByText(t('recipeForm.chooseProduct', { name: 'Jajko' }))).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(t('recipeForm.productsMissing'));
    expect((screen.getByRole('button', { name: 'Zapisz' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));
    expect(mocks.updateRecipe).not.toHaveBeenCalled();
  });

  it('replaces each ingredient with the chosen product and its amount and then saves', async () => {
    editRecipeWithLegacyIngredients();
    fireEvent.click(await screen.findByRole('button', { name: /Płatki owsiane/ }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.save') }));

    expect(searchField).toThrow();
    expect(within(ingredientRow('Płatki owsiane')).getByText('40 g')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Zapisz' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(missingProductRow('Jajko'));
    expect(searchField().value).toBe('Jajko');
    fireEvent.click(await screen.findByRole('button', { name: /Jajko\s*75 kcal/ }));
    expect(screen.getByText(t('recipeIngredients.unitUnavailable', { amount: '2 szklanka' }), { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.save') }));

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({
      ingredients: [
        { name: 'Skyr', amount: 150, unit: 'g', product: { id: 'p1' } },
        { name: 'Płatki owsiane', amount: 40, unit: 'g', product: { id: 'p2' } },
        { name: 'Jajko', amount: 1, unit: 'piece', product: { id: 'p3' } },
      ],
    }));
  });

  it('keeps the ingredient without a product when its search is closed from the amount screen', async () => {
    editRecipeWithLegacyIngredients();
    fireEvent.click(await screen.findByRole('button', { name: /Płatki owsiane/ }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.back') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.close') }));

    expect(missingProductRow('płatki owsiane')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Dodaj składnik/ }));
    expect(searchField().value).toBe('');
    expect(screen.queryByText(t('recipeIngredients.chooseFor', { name: 'płatki owsiane' }), { selector: '[role="status"]' })).toBeNull();
  });
});

describe('AddRecipe editing an ingredient', () => {
  it('adds an ingredient in any measure of the product and edits it in that measure', async () => {
    const honey = withMeasures({ id: 'p7', name: 'Miód', kcal: 320, protein: 0, fat: 0, carbs: 80, unit: '100g' },
      measure('tbsp', 25, true), measure('tsp', 8));
    mocks.searchProducts.mockResolvedValue({ items: [honey], page: 0, size: 20, has_next: false });
    renderAddRecipe();
    fireEvent.change(openSearch(), { target: { value: 'mio' } });
    fireEvent.click(await screen.findByRole('button', { name: /Miód/ }));

    const spoons = screen.getByLabelText(t('amount.countOf', { name: 'łyżki' })) as HTMLInputElement;
    expect(spoons.value).toBe('1');
    expect(screen.getByText(t('amount.measureOf', { name: 'łyżka', amount: '25 g' }))).toBeTruthy();
    fireEvent.change(spoons, { target: { value: '2' } });
    expect(screen.getByText(t('amount.measureOf', { name: 'łyżki', amount: '50 g' }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    const row = ingredientRow('Miód');
    expect(within(row).getByText('2 łyżki (50 g)')).toBeTruthy();
    expect(within(row).getByText('160 kcal')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Miód' })) }));
    expect((screen.getByLabelText(t('amount.countOf', { name: 'łyżki' })) as HTMLInputElement).value).toBe('2');
    fireEvent.change(screen.getByLabelText(t('amount.countOf', { name: 'łyżeczki' })), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.save') }));

    expect(within(ingredientRow('Miód')).getByText('3 łyżeczki (24 g)')).toBeTruthy();
  });

  it('keeps the saved amount visible when its unit is no longer available', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1,
      ingredients: [{ id: 'i1', name: 'Płatki owsiane', amount: 1, unit: 'package', product: OATS }],
    });
    renderAddRecipe('/edit-recipe/r1');

    fireEvent.click(await screen.findByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Płatki owsiane' })) }));

    expect(screen.getByText(t('recipeIngredients.unitUnavailable', { amount: '1 opak.' }))).toBeTruthy();
    expect((screen.getByLabelText(t('amount.grams')) as HTMLInputElement).value).toBe('100');
  });
});

describe('AddRecipe leaving', () => {
  it('leaves at once when nothing was changed', () => {
    renderAddRecipe();

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));

    expect(screen.getByText('recipes screen')).toBeTruthy();
  });

  it('asks before discarding changes and stays when asked to', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByPlaceholderText('np. Owsianka z malinami'), { target: { value: 'Miska skyru' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    expect(screen.getByText(t('recipe.leaveTitle'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipe.leaveStay') }));

    expect(screen.queryByText(t('recipe.leaveTitle'))).toBeNull();
    expect((screen.getByPlaceholderText('np. Owsianka z malinami') as HTMLInputElement).value).toBe('Miska skyru');

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipe.leaveDiscard') }));
    expect(await screen.findByText('recipes screen')).toBeTruthy();
    expect(mocks.createRecipe).not.toHaveBeenCalled();
  });

  it('asks after a step was written and keeps the recipe when the dialog is dismissed', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: /Dodaj krok/ }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.stepText', { number: 1 })), { target: { value: 'Wymieszaj' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    fireEvent.click(screen.getByRole('alertdialog').parentElement!);

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByDisplayValue('Wymieszaj')).toBeTruthy();
  });

  it('does not ask after the recipe was loaded for editing without changes', async () => {
    mocks.getRecipe.mockResolvedValue({ id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, ingredients: [] });
    renderAddRecipe('/edit-recipe/r1');
    await screen.findByDisplayValue('Owsianka');

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));

    expect(screen.getByText('recipes screen')).toBeTruthy();
  });
});

function photoFile(name = 'photo.png') {
  return new File(['big photo'], name, { type: 'image/png' });
}

function choosePhotos(source: 'camera' | 'gallery', files = [photoFile()]) {
  fireEvent.click(screen.getByRole('button', { name: t('recipeForm.photoAdd') }));
  expect(screen.getByRole('button', { name: new RegExp(t('recipePhoto.camera')) })).toBeTruthy();
  fireEvent.change(screen.getByTestId(`recipe-photo-${source}`), { target: { files } });
  return files;
}

const viewPhoto = (index: number) => t('recipePhotoViewer.open', { index });
const viewer = () => screen.getByRole('dialog', { name: t('recipePhotoViewer.title') });
const framingSheet = () => screen.getByRole('dialog', { name: t('recipePhoto.focusTitle') });
const viewerCounter = () => within(viewer()).getByTestId('recipe-photo-viewer-counter').textContent;
const viewerAdd = () => within(viewer()).queryByRole('button', { name: new RegExp(t('recipePhotoViewer.add')) });

function openFraming(index: number) {
  fireEvent.click(screen.getByRole('button', { name: viewPhoto(index) }));
  fireEvent.click(within(viewer()).getByRole('button', { name: t('recipePhotoViewer.frame') }));
}

function closeViewer() {
  fireEvent.click(within(viewer()).getByRole('button', { name: t('recipePhotoViewer.close') }));
}

function editedRecipeWithOnePhoto() {
  mocks.getRecipe.mockResolvedValue({
    id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, own: true, ingredients: [],
    images: [{ url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 50 }],
  });
  renderAddRecipe('/edit-recipe/r1');
}

function editedRecipeWithPhotos() {
  mocks.getRecipe.mockResolvedValue({
    id: 'r1', name: 'Owsianka', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, own: true, ingredients: [],
    images: [
      { url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 50 },
      { url: 'https://storage.example.com/b.jpg', focus_x: 30, focus_y: 40 },
      { url: 'https://storage.example.com/c.jpg', focus_x: 50, focus_y: 50 },
    ],
  });
  renderAddRecipe('/edit-recipe/r1');
}

async function saveAndReadImages() {
  fireEvent.click(screen.getByRole('button', { name: t('recipeForm.save') }));
  await screen.findByText('recipes screen');
  const call = mocks.updateRecipe.mock.calls[0] ?? [null, mocks.createRecipe.mock.calls[0][0]];
  return call[1].images;
}

describe('AddRecipe photos', () => {
  it('resizes and uploads the chosen photo and saves it centered with the recipe', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Sałatka' } });
    expect(screen.getByText(t('recipeForm.photoLimitHint', { count: 3 }))).toBeTruthy();

    const [file] = choosePhotos('gallery');

    expect(screen.queryByRole('dialog')).toBeNull();
    await screen.findByRole('button', { name: viewPhoto(1) });
    expect(mocks.resizeRecipePhoto).toHaveBeenCalledWith(file);
    expect(mocks.uploadImage).toHaveBeenCalledWith(expect.any(Blob));
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://storage.example.com/recipe-images/u1/photo.jpg');
    expect(screen.getByText(t('recipeForm.photoMain'))).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();

    expect(await saveAndReadImages()).toEqual([
      { url: 'https://storage.example.com/recipe-images/u1/photo.jpg', focus_x: 50, focus_y: 50 },
    ]);
  });

  it('takes a photo with the camera and disables saving while it uploads', async () => {
    let finishUpload: (url: string) => void = () => {};
    mocks.uploadImage.mockReturnValue(new Promise<string>(resolve => { finishUpload = resolve; }));
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Sałatka' } });

    choosePhotos('camera');

    expect(await screen.findByText(t('recipeForm.photoUploading'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('recipeForm.save') }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: t('recipeForm.photoAdd') }).hasAttribute('disabled')).toBe(true);
    finishUpload('https://storage.example.com/camera.jpg');
    await screen.findByRole('button', { name: viewPhoto(1) });
    expect(screen.getByRole('button', { name: t('recipeForm.save') }).hasAttribute('disabled')).toBe(false);
  });

  it('uploads several photos at once and skips the ones over the limit', async () => {
    ['a', 'b', 'c'].forEach(name => mocks.uploadImage.mockResolvedValueOnce(`https://storage.example.com/${name}.jpg`));
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Sałatka' } });

    const files = choosePhotos('gallery', ['a', 'b', 'c', 'd'].map(name => photoFile(`${name}.png`)));

    await screen.findByRole('button', { name: viewPhoto(3) });
    expect(mocks.resizeRecipePhoto).toHaveBeenCalledTimes(3);
    mocks.resizeRecipePhoto.mock.calls.forEach(([file], index) => expect(file).toBe(files[index]));
    expect(screen.getByRole('alert').textContent).toBe(t('recipeForm.photoLimit', { count: 3 }));
    expect(screen.queryByRole('button', { name: t('recipeForm.photoAdd') })).toBeNull();
    expect((await saveAndReadImages()).map((image: { url: string }) => image.url)).toEqual([
      'https://storage.example.com/a.jpg',
      'https://storage.example.com/b.jpg',
      'https://storage.example.com/c.jpg',
    ]);
  });

  it('shows the server message when the upload is rejected', async () => {
    mocks.uploadImage.mockRejectedValue(new ApiError('Zdjęcie jest za duże.', 413));
    renderAddRecipe();

    choosePhotos('gallery');

    expect((await screen.findByRole('alert')).textContent).toBe('Zdjęcie jest za duże.');
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows a general message when the photo cannot be read', async () => {
    mocks.resizeRecipePhoto.mockRejectedValue(new Error('Unsupported image'));
    renderAddRecipe();

    choosePhotos('gallery');

    expect((await screen.findByRole('alert')).textContent).toBe(t('recipeForm.photoFailed'));
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it('ignores closing the file picker without a photo and closes the sheet with cancel', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.photoAdd') }));

    fireEvent.change(screen.getByTestId('recipe-photo-gallery'), { target: { files: [] } });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('common.cancel') }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.resizeRecipePhoto).not.toHaveBeenCalled();
  });

  it('makes another photo the main one and removes a photo from the thumbnails', async () => {
    editedRecipeWithPhotos();

    fireEvent.click(await screen.findByRole('button', { name: t('recipeForm.photoMakeMain', { index: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.photoRemove', { index: 3 }) }));

    expect(await saveAndReadImages()).toEqual([
      { url: 'https://storage.example.com/c.jpg', focus_x: 50, focus_y: 50 },
      { url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 50 },
    ]);
  });

  it('sets the framing of a photo and makes it main from the framing sheet', async () => {
    editedRecipeWithPhotos();
    await screen.findByRole('button', { name: viewPhoto(2) });

    openFraming(2);
    fireEvent.keyDown(screen.getByTestId('recipe-photo-focus-frame'), { key: 'ArrowRight' });
    fireEvent.click(within(framingSheet()).getByRole('button', { name: new RegExp(t('recipePhoto.makeMain')) }));

    expect(screen.queryByRole('dialog', { name: t('recipePhoto.focusTitle') })).toBeNull();
    expect(viewerCounter()).toBe('1/3');
    closeViewer();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await saveAndReadImages()).toEqual([
      { url: 'https://storage.example.com/b.jpg', focus_x: 35, focus_y: 40 },
      { url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 50 },
      { url: 'https://storage.example.com/c.jpg', focus_x: 50, focus_y: 50 },
    ]);
  });

  it('keeps the framing after done, discards it on close and removes a photo from the sheet', async () => {
    editedRecipeWithPhotos();
    await screen.findByRole('button', { name: viewPhoto(1) });

    openFraming(1);
    expect(within(framingSheet()).queryByRole('button', { name: new RegExp(t('recipePhoto.makeMain')) })).toBeNull();
    fireEvent.keyDown(screen.getByTestId('recipe-photo-focus-frame'), { key: 'ArrowDown' });
    fireEvent.click(within(framingSheet()).getByRole('button', { name: t('recipePhoto.done') }));
    closeViewer();

    openFraming(3);
    fireEvent.keyDown(screen.getByTestId('recipe-photo-focus-frame'), { key: 'ArrowUp' });
    fireEvent.click(framingSheet().parentElement!);
    closeViewer();

    openFraming(2);
    fireEvent.click(within(framingSheet()).getByRole('button', { name: new RegExp(t('recipePhoto.remove')) }));
    expect(viewerCounter()).toBe('2/2');
    closeViewer();

    expect(await saveAndReadImages()).toEqual([
      { url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 55 },
      { url: 'https://storage.example.com/c.jpg', focus_x: 50, focus_y: 50 },
    ]);
  });

  it('shows the tapped photo in full and makes it main or removes it from the preview', async () => {
    editedRecipeWithPhotos();

    fireEvent.click(await screen.findByRole('button', { name: viewPhoto(3) }));
    expect(viewerCounter()).toBe('3/3');
    expect(within(viewer()).getAllByRole('img').map(photo => photo.getAttribute('src'))).toEqual([
      'https://storage.example.com/a.jpg',
      'https://storage.example.com/b.jpg',
      'https://storage.example.com/c.jpg',
    ]);
    expect(viewerAdd()).toBeNull();

    fireEvent.click(within(viewer()).getByRole('button', { name: t('recipePhoto.makeMain') }));
    expect(viewerCounter()).toBe('1/3');
    fireEvent.click(within(viewer()).getByRole('button', { name: t('recipePhotoViewer.remove') }));
    expect(viewerCounter()).toBe('1/2');
    expect(viewerAdd()).toBeTruthy();
    closeViewer();

    expect(await saveAndReadImages()).toEqual([
      { url: 'https://storage.example.com/a.jpg', focus_x: 50, focus_y: 50 },
      { url: 'https://storage.example.com/b.jpg', focus_x: 30, focus_y: 40 },
    ]);
  });

  it('adds another photo straight from the preview and shows it there', async () => {
    let finishUpload: (url: string) => void = () => {};
    mocks.uploadImage.mockReturnValue(new Promise<string>(resolve => { finishUpload = resolve; }));
    editedRecipeWithOnePhoto();

    fireEvent.click(await screen.findByRole('button', { name: viewPhoto(1) }));
    fireEvent.click(viewerAdd()!);
    fireEvent.change(screen.getByTestId('recipe-photo-camera'), { target: { files: [photoFile()] } });

    expect((await within(viewer()).findByRole('button', { name: t('recipeForm.photoUploading') })).hasAttribute('disabled')).toBe(true);
    finishUpload('https://storage.example.com/new.jpg');
    await waitFor(() => expect(viewerCounter()).toBe('2/2'));
    expect(viewerAdd()?.hasAttribute('disabled')).toBe(false);
  });

  it('shows in the preview why a photo from it was not added', async () => {
    mocks.uploadImage.mockRejectedValue(new ApiError('Zdjęcie jest za duże.', 413));
    editedRecipeWithOnePhoto();

    fireEvent.click(await screen.findByRole('button', { name: viewPhoto(1) }));
    fireEvent.click(viewerAdd()!);
    fireEvent.change(screen.getByTestId('recipe-photo-gallery'), { target: { files: [photoFile()] } });

    expect((await within(viewer()).findByRole('alert')).textContent).toBe('Zdjęcie jest za duże.');
  });

  it('closes the framing sheet with escape before the preview', async () => {
    editedRecipeWithPhotos();
    await screen.findByRole('button', { name: viewPhoto(1) });

    openFraming(1);
    expect(document.activeElement).toBe(framingSheet());
    expect(screen.getByRole('dialog', { name: t('recipePhotoViewer.title'), hidden: true }).hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: t('recipePhoto.focusTitle') })).toBeNull();
    expect(viewer().hasAttribute('inert')).toBe(false);
    expect(document.activeElement?.textContent).toContain(t('recipePhotoViewer.frame'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the preview when its last photo is removed', async () => {
    editedRecipeWithOnePhoto();

    fireEvent.click(await screen.findByRole('button', { name: viewPhoto(1) }));
    fireEvent.click(within(viewer()).getByRole('button', { name: t('recipePhotoViewer.remove') }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: t('recipeForm.photoAdd') })).toBeTruthy();
  });

  it('closes the preview with the back button before asking about unsaved changes', async () => {
    const uninstall = installBackNavigation();
    try {
      editedRecipeWithPhotos();
      fireEvent.change(await screen.findByDisplayValue('Owsianka'), { target: { value: 'Owsianka z jabłkiem' } });
      fireEvent.click(screen.getByRole('button', { name: viewPhoto(1) }));
      await waitFor(() => expect(window.history.state?.overlayGuard).toBe(true));

      window.history.back();

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(screen.queryByText(t('recipe.leaveTitle'))).toBeNull();
    } finally {
      uninstall();
    }
  });
});

describe('AddRecipe portions and errors', () => {
  it('saves nutrition of one portion and a trimmed name', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: '  Miska skyru  ' } });
    fireEvent.change(screen.getByLabelText(t('recipeForm.portions')), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText(t('recipeForm.prepTime')), { target: { value: '15' } });
    expect(screen.queryByLabelText(t('recipeForm.ovenTemperature'))).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: t('recipeForm.oven') }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.ovenTemperature')), { target: { value: '180' } });
    fireEvent.change(screen.getByLabelText(t('recipeForm.ovenMinutes')), { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: t('oven.mode.GRILL') }));
    fireEvent.click(screen.getByRole('button', { name: t('oven.mode.FAN') }));
    await pickSkyr();
    fireEvent.change(screen.getByLabelText(t('amount.grams')), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.save') }));

    await screen.findByText('recipes screen');
    expect(mocks.createRecipe).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Miska skyru',
      portions: 4,
      prep_time: 15,
      appliance: 'OVEN',
      oven_temperature: 180,
      oven_time: 35,
      oven_mode: 'FAN',
      kcal: 65,
      protein: 12,
      carbs: 4,
    }));
  });

  it('does not allow saving a name made only of spaces', () => {
    renderAddRecipe();

    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: '   ' } });

    expect(screen.getByRole('button', { name: t('recipeForm.save') }).hasAttribute('disabled')).toBe(true);
  });

  it('shows why the recipe was not saved and lets the user try again', async () => {
    mocks.createRecipe.mockRejectedValueOnce(new Error('Brak dostępu.'));
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Sałatka' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.save') }));

    expect((await screen.findByRole('alert')).textContent).toBe(t('recipeForm.saveFailed', { message: 'Brak dostępu.' }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.save') }));
    await screen.findByText('recipes screen');
  });

  it('opens the details instead of the form for a recipe of someone else', async () => {
    mocks.getRecipe.mockResolvedValue({ id: 'r2', name: 'Sałatka bazowa', own: false, ingredients: [] });
    renderAddRecipe('/edit-recipe/r2');

    expect(await screen.findByText('details screen')).toBeTruthy();
  });

  it('goes back to the list when the edited recipe cannot be loaded', async () => {
    mocks.getRecipe.mockRejectedValue(new Error('Not found'));
    renderAddRecipe('/edit-recipe/r9');

    expect(await screen.findByText('recipes screen')).toBeTruthy();
  });

  it('removes a step after confirming', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeForm.addStep')) }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.stepText', { number: 1 })), { target: { value: 'Wymieszaj' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeStep', { number: 1 }) }));
    const sheet = within(screen.getByRole('alertdialog', { name: `${t('recipeForm.removeStepTitle')} ${t('recipeForm.step', { number: 1 })}` }));
    expect(sheet.getByText('Wymieszaj')).toBeTruthy();
    expect(sheet.getByText(t('recipeForm.removeStepText'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }));
    expect(screen.getByDisplayValue('Wymieszaj')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeStep', { number: 1 }) }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeStepConfirm') }));
    expect(screen.queryByDisplayValue('Wymieszaj')).toBeNull();
  });
});

describe('AddRecipe steps', () => {
  it('loads named and plain text steps and saves them with names in order', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Makaron', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, ingredients: [],
      steps: [{ name: 'Sos', text: 'Podsmaż czosnek' }, { name: null, text: 'Ugotuj makaron' }, { name: null, text: '' }],
      instructions: ['Podsmaż czosnek', 'Ugotuj makaron', ''],
    });
    renderAddRecipe('/edit-recipe/r1');

    expect(await screen.findByDisplayValue('Sos')).toBeTruthy();
    expect(screen.getByDisplayValue('Ugotuj makaron')).toBeTruthy();
    const secondName = screen.getByLabelText(t('recipeForm.stepName', { number: 2 })) as HTMLInputElement;
    expect(secondName.placeholder).toBe(t('recipeForm.step', { number: 2 }));
    fireEvent.change(secondName, { target: { value: '  ' + 'a'.repeat(70) } });
    expect(secondName.value).toBe('a'.repeat(60));
    fireEvent.change(secondName, { target: { value: '  Makaron ' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeForm.addStep')) }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.stepName', { number: 4 })), { target: { value: 'Podanie' } });

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe).toHaveBeenCalledWith('r1', expect.objectContaining({
      steps: [
        { name: 'Sos', text: 'Podsmaż czosnek' },
        { name: 'Makaron', text: 'Ugotuj makaron' },
        { name: 'Podanie', text: '' },
      ],
      instructions: ['Podsmaż czosnek', 'Ugotuj makaron', 'Podanie'],
    }));
  });

  it('names the step in the removal question', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeForm.addStep')) }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.stepName', { number: 1 })), { target: { value: 'Sos' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeStep', { number: 1 }) }));

    expect(screen.getByRole('alertdialog', { name: `${t('recipeForm.removeStepTitle')} Sos` })).toBeTruthy();
  });

  it('treats a changed step name as an unsaved change', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeForm.addStep')) }));
    fireEvent.change(screen.getByLabelText(t('recipeForm.stepName', { number: 1 })), { target: { value: 'Sos' } });

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));

    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });
});

describe('AddRecipe limits', () => {
  it('does not accept more than 50 portions or a day of preparation', () => {
    renderAddRecipe();

    const portions = screen.getByLabelText(t('recipeForm.portions')) as HTMLInputElement;
    fireEvent.change(portions, { target: { value: '50' } });
    fireEvent.change(portions, { target: { value: '51' } });
    expect(portions.value).toBe('50');
    expect(portions.getAttribute('autocomplete')).toBe('off');

    const prepTime = screen.getByLabelText(t('recipeForm.prepTime')) as HTMLInputElement;
    fireEvent.change(prepTime, { target: { value: '1441' } });
    expect(prepTime.value).toBe('');
    expect(prepTime.getAttribute('inputmode')).toBe('numeric');
    expect(screen.getByLabelText(t('recipeForm.name')).getAttribute('autocomplete')).toBe('off');
  });

  it('blocks saving with zero portions', () => {
    renderAddRecipe();
    fireEvent.change(screen.getByLabelText(t('recipeForm.name')), { target: { value: 'Sałatka' } });

    fireEvent.change(screen.getByLabelText(t('recipeForm.portions')), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: t('recipeForm.save') }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText(t('recipeForm.portions')), { target: { value: '2' } });
    expect(screen.getByRole('button', { name: t('recipeForm.save') }).hasAttribute('disabled')).toBe(false);
  });

  it('limits ingredient amounts by unit and blocks adding zero', async () => {
    renderAddRecipe();
    await pickSkyr();

    const grams = screen.getByLabelText(t('amount.grams')) as HTMLInputElement;
    fireEvent.change(grams, { target: { value: '5001' } });
    expect(grams.value).toBe('100');
    const packages = screen.getByLabelText(PACKAGES) as HTMLInputElement;
    fireEvent.change(packages, { target: { value: '101' } });
    expect(packages.value).toBe('1');

    fireEvent.change(grams, { target: { value: '0' } });
    expect(screen.getByRole('button', { name: t('recipeIngredients.add') }).hasAttribute('disabled')).toBe(true);
  });

  it('shortens the calories of a very large ingredient', async () => {
    renderAddRecipe();
    await pickSkyr();

    fireEvent.change(screen.getByLabelText(PACKAGES), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    expect(within(ingredientRow('Skyr')).getByText('29,3 tys. kcal')).toBeTruthy();
  });
});

describe('AddRecipe imported recipe', () => {
  const imported = {
    name: 'Omlet',
    portions: 2,
    prep_time: 15,
    oven_temperature: 200,
    oven_time: 20,
    oven_mode: 'TOP_BOTTOM',
    image_url: 'https://cdn.example.com/dish.jpg',
    steps: [{ name: null, text: 'Roztrzep jajka.' }],
    ingredients: [
      { name: 'Jajka', amount: 3, unit: 'piece', product: EGG },
      { name: 'Pasta gochujang', amount: 1, unit: 'tbsp', product: null },
    ],
  };

  function renderImported(state: unknown) {
    return render(
      <MemoryRouter initialEntries={['/recipes', { pathname: '/add-recipe', state }]} initialIndex={1}>
        <Routes>
          <Route path="/recipes" element={<p>recipes screen</p>} />
          <Route path="/add-recipe" element={<AddRecipe />} />
          <Route path="/import-recipe" element={<p>import screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('fills the form with the imported recipe and asks to check it', () => {
    const { container } = renderImported({ importedRecipe: imported });
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

    expect(screen.getByText(t('recipeForm.importedHint'))).toBeTruthy();
    expect(value(t('recipeForm.name'))).toBe('Omlet');
    expect(value(t('recipeForm.prepTime'))).toBe('15');
    expect(value(t('recipeForm.portions'))).toBe('2');
    expect(value(t('recipeForm.ovenTemperature'))).toBe('200');
    expect(value(t('recipeForm.ovenMinutes'))).toBe('20');
    expect(screen.getByRole('button', { name: t('oven.mode.TOP_BOTTOM') }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByDisplayValue('Roztrzep jajka.')).toBeTruthy();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example.com/dish.jpg');
    expect(screen.getByRole('button', { name: t('recipeForm.chooseProduct', { name: 'Pasta gochujang' }) })).toBeTruthy();
    expect((screen.getByRole('button', { name: t('recipeForm.saveRecipe') }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(t('recipeForm.importQuestion'))).toBeNull();
  });

  it('saves the imported recipe once every ingredient has a product', async () => {
    renderImported({ importedRecipe: imported });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeIngredient', { name: 'Pasta gochujang' }) }));
    fireEvent.click(await screen.findByRole('button', { name: t('recipeForm.removeIngredientConfirm') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createRecipe.mock.calls[0][0]).toMatchObject({
      name: 'Omlet',
      prep_time: 15,
      appliance: 'OVEN',
      oven_temperature: 200,
      oven_time: 20,
      oven_mode: 'TOP_BOTTOM',
      portions: 2,
      images: [{ url: 'https://cdn.example.com/dish.jpg' }],
      ingredients: [{ name: 'Jajka', amount: 3, unit: 'piece', product: { id: 'p3' } }],
    });
  });

  it('keeps the source link of an imported recipe', async () => {
    renderImported({ importedRecipe: { ...imported, source_url: 'https://www.kwestiasmaku.com/przepis/omlet' } });

    expect((screen.getByLabelText(t('recipeForm.source')) as HTMLInputElement).value)
      .toBe('https://www.kwestiasmaku.com/przepis/omlet');
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeIngredient', { name: 'Pasta gochujang' }) }));
    fireEvent.click(await screen.findByRole('button', { name: t('recipeForm.removeIngredientConfirm') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createRecipe.mock.calls[0][0]).toMatchObject({ source_url: 'https://www.kwestiasmaku.com/przepis/omlet' });
  });

  it('saves a recipe from a background import through the import', async () => {
    mocks.saveImportedRecipe.mockResolvedValue({ id: 'r9' });
    renderImported({ importedRecipe: imported, importJob: { id: 'job-1', index: 2 } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeIngredient', { name: 'Pasta gochujang' }) }));
    fireEvent.click(await screen.findByRole('button', { name: t('recipeForm.removeIngredientConfirm') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.saveImportedRecipe).toHaveBeenCalled());
    expect(mocks.saveImportedRecipe.mock.calls[0].slice(0, 2)).toEqual(['job-1', 2]);
    expect(mocks.saveImportedRecipe.mock.calls[0][2]).toMatchObject({ name: 'Omlet', portions: 2 });
    expect(mocks.createRecipe).not.toHaveBeenCalled();
  });

  it('dismisses a recipe from a background import and goes back to the list', async () => {
    mocks.dismissImportedRecipe.mockResolvedValue(undefined);
    renderImported({ importedRecipe: imported, importJob: { id: 'job-1', index: 0 } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.dismissImport') }));

    expect(await screen.findByText('recipes screen')).toBeTruthy();
    expect(mocks.dismissImportedRecipe).toHaveBeenCalledWith('job-1', 0);
  });

  it('keeps the form open when dismissing fails', async () => {
    mocks.dismissImportedRecipe.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce('offline');
    renderImported({ importedRecipe: imported, importJob: { id: 'job-1', index: 0 } });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.dismissImport') }));
    expect(await screen.findByText(t('recipeForm.dismissImportFailed', { message: 'offline' }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.dismissImport') }));

    expect(await screen.findByText(t('recipeForm.dismissImportFailed', { message: '' }).trim())).toBeTruthy();
    expect(screen.queryByText('recipes screen')).toBeNull();
  });

  it('hides dismissing for a recipe that is not from a background import', () => {
    renderImported({ importedRecipe: imported, importJob: { id: 7 } });

    expect(screen.queryByRole('button', { name: t('recipeForm.dismissImport') })).toBeNull();
  });

  const PASTE = withMeasures(
    { id: undefined as unknown as string, name: 'Pasta gochujang', kcal: 210, protein: 4, fat: 1.5, carbs: 45, unit: '100g', status: 'PENDING' },
    measure('tbsp', 18),
  );
  const withEstimate = {
    ...imported,
    ingredients: [
      imported.ingredients[0],
      { name: 'Gochujang', amount: 2, unit: 'tbsp', product: PASTE, estimated: true, search: 'gochujang' },
    ],
  };

  it('shows the chosen product and swaps it for another variant in one tap', async () => {
    const SEMI = { id: 'm2', name: 'Mleko 2%', kcal: 50, protein: 3.4, fat: 2, carbs: 4.8, unit: '100ml' };
    const FULL = { id: 'm3', name: 'Mleko 3,2%', kcal: 60, protein: 3.2, fat: 3.2, carbs: 4.7, unit: '100ml' };
    const CARTON = { id: 'm4', name: 'Mleko w kartonie', kcal: 500, protein: 34, fat: 20, carbs: 48, unit: 'pc' };
    renderImported({
      importedRecipe: {
        ...imported,
        ingredients: [
          imported.ingredients[0],
          {
            name: 'Mleko', amount: 500, unit: 'ml', product: SEMI,
            variants: [
              { label: '2%', amount: 500, unit: 'ml', product: SEMI },
              { label: '3,2%', amount: 500, unit: 'ml', product: FULL },
              { label: 'karton', amount: 1, unit: 'piece', product: CARTON },
            ],
          },
        ],
      },
    });

    expect(ingredientRow('Jajka').textContent).toContain('Jajko');
    expect(ingredientRow('Mleko').textContent).toContain('Mleko 2%');
    expect(ingredientRow('Mleko').textContent).not.toContain('kcal');
    expect(screen.queryByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Mleko', variant: '2%' }) })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Mleko', variant: '3,2%' }) }));

    expect(ingredientRow('Mleko').textContent).toContain('Mleko 3,2%');
    expect(ingredientRow('Mleko').textContent).not.toContain('kcal');
    expect(screen.getByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Mleko', variant: '2%' }) })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Mleko', variant: '3,2%' }) })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Mleko', variant: 'karton' }) }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createRecipe.mock.calls[0][0].ingredients[1]).toEqual({
      name: 'Mleko', amount: 1, unit: 'piece', product: { id: 'm4' },
    });
  });

  it('shows the chosen product instead of calories when it differs from the ingredient name', () => {
    const RICE = { id: 'r1', name: 'Ryż biały', kcal: 350, protein: 7, fat: 1, carbs: 78, unit: '100g' };
    renderImported({
      importedRecipe: { ...imported, ingredients: [imported.ingredients[0], { name: 'Ryż', amount: 100, unit: 'g', product: RICE }] },
    });

    const rice = ingredientRow('Ryż');
    expect(within(rice).getByText('Ryż biały')).toBeTruthy();
    expect(within(rice).queryByText(/kcal/)).toBeNull();
  });

  it('swaps an ingredient for another food the recipe allows and renames it', async () => {
    const RICE = { id: 'r1', name: 'Ryż biały', kcal: 350, protein: 7, fat: 1, carbs: 78, unit: '100g' };
    const MILLET = { id: 'k1', name: 'Kasza jaglana', kcal: 360, protein: 10, fat: 3, carbs: 70, unit: '100g' };
    renderImported({
      importedRecipe: {
        ...imported,
        ingredients: [
          imported.ingredients[0],
          {
            name: 'Ryż', amount: 100, unit: 'g', product: RICE,
            variants: [
              { label: 'Ryż', amount: 100, unit: 'g', product: RICE, name: 'Ryż' },
              { label: 'Kasza jaglana', amount: 120, unit: 'g', product: MILLET, name: 'Kasza jaglana' },
            ],
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Ryż', variant: 'Kasza jaglana' }) }));

    expect(screen.getByRole('button', { name: t('recipeForm.swapVariantFor', { name: 'Kasza jaglana', variant: 'Ryż' }) })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createRecipe.mock.calls[0][0].ingredients[1]).toEqual({
      name: 'Kasza jaglana', amount: 120, unit: 'g', product: { id: 'k1' },
    });
  });

  it('marks estimated products and creates them as own products when saving', async () => {
    mocks.createProduct.mockResolvedValue({ ...PASTE, id: 'p9' });
    renderImported({ importedRecipe: withEstimate });

    const item = within(ingredientRow('Gochujang').closest('li') as HTMLElement);
    expect(item.getByText(t('recipeForm.estimatedProduct'))).toBeTruthy();
    expect(ingredientRow('Gochujang').textContent).not.toContain('kcal');
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.estimateConfirmFor', { name: 'Gochujang' }) }));
    expect(screen.queryByText(t('recipeForm.estimatedProduct'))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createProduct).toHaveBeenCalledWith({
      name: 'Pasta gochujang',
      kcal: 210,
      protein: 4,
      fat: 1.5,
      carbs: 45,
      unit: '100g',
      measures: [{ code: 'tbsp', base_amount: 18, default: false }],
    });
    expect(mocks.createRecipe.mock.calls[0][0].ingredients[1]).toEqual({
      name: 'Gochujang', amount: 2, unit: 'tbsp', product: { id: 'p9' },
    });
  });

  it('creates an estimated product only once when saving the recipe fails', async () => {
    mocks.createProduct.mockResolvedValue({ ...PASTE, id: 'p9' });
    mocks.createRecipe.mockRejectedValueOnce(new Error('offline'));
    renderImported({ importedRecipe: withEstimate });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));
    expect(await screen.findByText(t('recipeForm.saveFailed', { message: 'offline' }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalledTimes(2));
    expect(mocks.createProduct).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t('recipeForm.estimatedProduct'))).toBeNull();
  });

  it('creates estimated products together and retries only the failed one', async () => {
    const sauce = { ...PASTE, name: 'Sos rybny' };
    mocks.createProduct.mockImplementation((product: { name: string }) => product.name === sauce.name
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({ ...PASTE, id: 'p9' }));
    mocks.createRecipe.mockResolvedValue({ id: 'r9', name: 'Bibimbap' });
    renderImported({
      importedRecipe: {
        ...withEstimate,
        ingredients: [{ name: 'Sos rybny', amount: 1, unit: 'tbsp', product: sauce, estimated: true, search: 'sos rybny' }, ...withEstimate.ingredients],
      },
    });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));
    expect(await screen.findByText(t('recipeForm.saveFailed', { message: 'offline' }))).toBeTruthy();
    expect(mocks.createProduct).toHaveBeenCalledTimes(2);
    expect(mocks.createRecipe).not.toHaveBeenCalled();

    mocks.createProduct.mockResolvedValue({ ...sauce, id: 'p10' });
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));
    await waitFor(() => expect(mocks.showSavedRecipe).toHaveBeenCalledWith({ id: 'r9', name: 'Bibimbap' }));
    expect(mocks.createProduct).toHaveBeenCalledTimes(3);
  });

  it('keeps ingredient changes made while a failed save was running', async () => {
    let finishCreating: (product: unknown) => void = () => {};
    mocks.createProduct.mockReturnValue(new Promise(resolve => { finishCreating = resolve; }));
    mocks.createRecipe.mockRejectedValueOnce(new Error('offline'));
    renderImported({ importedRecipe: withEstimate });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeIngredient', { name: 'Jajka' }) }));
    fireEvent.click(await screen.findByRole('button', { name: t('recipeForm.removeIngredientConfirm') }));
    finishCreating({ ...PASTE, id: 'p9' });

    expect(await screen.findByText(t('recipeForm.saveFailed', { message: 'offline' }))).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Jajka' })) })).toBeNull();
    expect(screen.queryByText(t('recipeForm.estimatedProduct'))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));

    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalledTimes(2));
    expect(mocks.createProduct).toHaveBeenCalledTimes(1);
    expect(mocks.createRecipe.mock.calls[1][0].ingredients).toEqual([
      { name: 'Gochujang', amount: 2, unit: 'tbsp', product: { id: 'p9' } },
    ]);
  });

  it('lets the user correct estimated values before using the product', async () => {
    mocks.createProduct.mockResolvedValue({ ...PASTE, id: 'p9', kcal: 180 });
    renderImported({ importedRecipe: withEstimate });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.estimateCorrectFor', { name: 'Gochujang' }) }));
    const sheet = within(screen.getByText('Nowy produkt').closest('[class*="rounded-t-"]') as HTMLElement);
    expect((sheet.getByPlaceholderText('np. Jogurt naturalny') as HTMLInputElement).value).toBe('Pasta gochujang');
    expect(sheet.getByDisplayValue('210')).toBeTruthy();
    fireEvent.change(sheet.getByDisplayValue('210'), { target: { value: '180' } });
    fireEvent.click(sheet.getByRole('button', { name: /Utwórz produkt/ }));

    await waitFor(() => expect(screen.queryByText(t('recipeForm.estimatedProduct'))).toBeNull());
    expect(mocks.createProduct.mock.calls[0][0]).toMatchObject({ name: 'Pasta gochujang', kcal: 180, unit: '100g' });
    expect(ingredientRow('Gochujang').textContent).toContain('Pasta gochujang');
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.saveRecipe') }));
    await waitFor(() => expect(mocks.createRecipe).toHaveBeenCalled());
    expect(mocks.createProduct).toHaveBeenCalledTimes(1);
    expect(mocks.createRecipe.mock.calls[0][0].ingredients[1]).toMatchObject({ amount: 2, unit: 'tbsp', product: { id: 'p9' } });
  });

  it('uses the default amount when the corrected product lacks the measure and closes without changes', async () => {
    mocks.createProduct.mockResolvedValue({ ...OATS, id: 'p9', name: 'Pasta gochujang' });
    renderImported({ importedRecipe: withEstimate });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.estimateCorrectFor', { name: 'Gochujang' }) }));
    fireEvent.click(screen.getByRole('button', { name: t('productForm.close') }));
    expect(screen.getByText(t('recipeForm.estimatedProduct'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.estimateCorrectFor', { name: 'Gochujang' }) }));
    const sheet = within(screen.getByText('Nowy produkt').closest('[class*="rounded-t-"]') as HTMLElement);
    fireEvent.click(sheet.getByRole('button', { name: /Utwórz produkt/ }));

    await waitFor(() => expect(screen.queryByText(t('recipeForm.estimatedProduct'))).toBeNull());
    expect(ingredientRow('Gochujang').textContent).toContain('100 g');
  });

  it('searches with the imported search phrase when choosing a missing product', async () => {
    renderImported({
      importedRecipe: {
        ...imported,
        ingredients: [{ name: 'Płatki owsiane górskie', amount: 50, unit: 'g', product: null, search: 'płatki' }],
      },
    });

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.chooseProduct', { name: 'Płatki owsiane górskie' }) }));

    expect(searchField().value).toBe('płatki');
  });

  it('ignores state that is not an imported recipe and offers the import', () => {
    renderImported({ importedRecipe: { name: 'Broken' } });

    expect((screen.getByLabelText(t('recipeForm.name')) as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeForm.importAction')) }));

    expect(screen.getByText('import screen')).toBeTruthy();
  });

  it('splits imported ingredients into the sections found in the source', () => {
    renderImported({
      importedRecipe: {
        ...imported,
        ingredients: [
          { name: 'Jajka', amount: 3, unit: 'piece', product: EGG, section: null },
          { name: 'Pasta gochujang', amount: 1, unit: 'tbsp', product: null, section: 'Sos' },
        ],
      },
    });
    const field = (number: number) => screen.getByLabelText(t('recipeForm.sectionName', { number })) as HTMLInputElement;

    expect(field(1).value).toBe(t('recipeForm.sectionFallback', { number: 1 }));
    expect(field(2).value).toBe('Sos');
    expect(field(2).closest('label')?.textContent).toBe('Sos:');
    expect(screen.getByRole('button', { name: t('recipeForm.addIngredientTo', { name: 'Sos' }) })).toBeTruthy();
  });
});

describe('AddRecipe ingredient sections', () => {
  function sectionField(number: number) {
    return screen.getByLabelText(t('recipeForm.sectionName', { number })) as HTMLInputElement;
  }

  async function addOatsTo(sectionName: string) {
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.addIngredientTo', { name: sectionName }) }));
    fireEvent.change(searchField(), { target: { value: 'pła' } });
    fireEvent.click(await screen.findByRole('button', { name: /Płatki owsiane/ }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
  }

  it('splits the ingredients into named sections and saves the section of each ingredient', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByPlaceholderText('np. Owsianka z malinami'), { target: { value: 'Kurczak z sosem' } });
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.splitIngredients') }));
    expect(sectionField(1).value).toBe(t('recipeForm.firstSection'));
    expect(screen.getByText(t('recipeForm.sectionEmpty'))).toBeTruthy();
    fireEvent.change(sectionField(2), { target: { value: 'Sos' } });
    await addOatsTo('Sos');

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.createRecipe.mock.calls[0][0].ingredients).toEqual([
      { name: 'Skyr', amount: 100, unit: 'g', section: t('recipeForm.firstSection'), product: { id: 'p1' } },
      { name: 'Płatki owsiane', amount: 100, unit: 'g', section: 'Sos', product: { id: 'p2' } },
    ]);
  });

  it('blocks saving while two sections with ingredients have the same name', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByPlaceholderText('np. Owsianka z malinami'), { target: { value: 'Kurczak' } });
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.splitIngredients') }));
    fireEvent.change(sectionField(1), { target: { value: 'Sos' } });
    fireEvent.change(sectionField(2), { target: { value: 'sos ' } });
    expect(screen.queryByRole('alert')).toBeNull();

    await addOatsTo('sos');

    expect(screen.getAllByRole('alert').map(alert => alert.textContent)).toEqual([
      t('recipeForm.sectionDuplicate'),
      t('recipeForm.sectionDuplicate'),
    ]);
    expect(sectionField(2).getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByRole('button', { name: 'Zapisz' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(sectionField(2), { target: { value: 'Marynata' } });

    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByRole('button', { name: 'Zapisz' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('names an unnamed section by its number when saving', async () => {
    renderAddRecipe();
    fireEvent.change(screen.getByPlaceholderText('np. Owsianka z malinami'), { target: { value: 'Kurczak' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.splitIngredients') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.addSection') }));
    expect(sectionField(3).value).toBe('');

    await addOatsTo(t('recipeForm.sectionFallback', { number: 2 }));
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.createRecipe.mock.calls[0][0].ingredients).toEqual([
      { name: 'Płatki owsiane', amount: 100, unit: 'g', section: t('recipeForm.sectionFallback', { number: 2 }), product: { id: 'p2' } },
    ]);
  });

  it('removes an empty section at once and goes back to a plain list', () => {
    renderAddRecipe();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.splitIngredients') }));

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeSection', { name: t('recipeForm.sectionFallback', { number: 2 }) }) }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByLabelText(t('recipeForm.sectionName', { number: 1 }))).toBeNull();
    expect(screen.getByRole('button', { name: t('recipeForm.splitIngredients') })).toBeTruthy();
  });

  it('shows the saved sections of an edited recipe and removes one with its ingredients after confirming', async () => {
    mocks.getRecipe.mockResolvedValue({
      id: 'r1', name: 'Kurczak', kcal: 500, protein: 20, fat: 10, carbs: 80, portions: 1, instructions: [],
      ingredients: [
        { id: 'i1', name: 'Skyr', amount: 150, unit: 'g', section: 'Marynata', product: SKYR },
        { id: 'i2', name: 'Płatki owsiane', amount: 40, unit: 'g', section: 'Sos', product: OATS },
      ],
    });
    renderAddRecipe('/edit-recipe/r1');

    await waitFor(() => expect(sectionField(1).value).toBe('Marynata'));
    expect(sectionField(2).value).toBe('Sos');
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeSection', { name: 'Sos' }) }));
    expect(screen.getByText(t('recipeForm.removeSectionText', { count: 1 }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeSectionConfirm') }));

    expect(screen.queryByLabelText(t('recipeForm.sectionName', { number: 1 }))).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(t('recipeIngredients.edit', { name: 'Płatki owsiane' })) })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await screen.findByText('recipes screen');
    expect(mocks.updateRecipe.mock.calls[0][1].ingredients).toEqual([
      { name: 'Skyr', amount: 150, unit: 'g', product: { id: 'p1' } },
    ]);
  });

  it('keeps a section when its removal is cancelled', async () => {
    renderAddRecipe();
    await pickSkyr();
    fireEvent.click(screen.getByRole('button', { name: t('recipeIngredients.add') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.splitIngredients') }));

    fireEvent.click(screen.getByRole('button', { name: t('recipeForm.removeSection', { name: t('recipeForm.firstSection') }) }));
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }));

    expect(sectionField(1).value).toBe(t('recipeForm.firstSection'));
    expect(ingredientRow('Skyr')).toBeTruthy();
  });
});
