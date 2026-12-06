import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import ImportRecipe from './ImportRecipe';
import { t } from '../i18n';
import { ApiError } from '../lib/apiClient';
import type { ImportedRecipe, ImportQuota, RecipeImportJob } from '../lib/recipeImport';

const mocks = vi.hoisted(() => ({
  quota: vi.fn(),
  start: vi.fn(),
  get: vi.fn(),
  dismiss: vi.fn(),
  resizeRecipePhoto: vi.fn(),
}));

vi.mock('../lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/apiClient')>()),
  api: { recipeImports: { quota: mocks.quota, start: mocks.start, get: mocks.get, dismiss: mocks.dismiss } },
}));

vi.mock('../lib/recipePhoto', () => ({
  resizeRecipePhoto: mocks.resizeRecipePhoto,
}));

const RESETS_AT = '2026-11-30T00:00:00Z';
const QUOTA: ImportQuota = { remaining: 3, limit: 5, resets_at: RESETS_AT, available: true };
const OMELETTE: ImportedRecipe = {
  name: 'Omlet',
  portions: 2,
  prep_time: 15,
  image_url: null,
  steps: [{ name: null, text: 'Roztrzep jajka.' }],
  ingredients: [{ name: 'Jajka', amount: 3, unit: 'piece', product: null }],
};
const PANCAKES: ImportedRecipe = { ...OMELETTE, name: 'Naleśniki' };
const QUEUED: RecipeImportJob = { id: 'job-1', status: 'QUEUED', recipes: [], error: null, created_at: '2026-11-29T21:30:00Z' };
const READY: RecipeImportJob = { ...QUEUED, status: 'READY', recipes: [{ index: 0, recipe: OMELETTE }] };

function FormScreen() {
  const location = useLocation();
  const state = location.state as { importedRecipe?: ImportedRecipe; importJob?: { id: string; index: number } } | null;
  return <p>form with {state?.importedRecipe?.name} from {state?.importJob?.id} #{state?.importJob?.index}</p>;
}

function renderImport(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={['/recipes', { pathname: '/import-recipe', state }]} initialIndex={1}>
      <Routes>
        <Route path="/recipes" element={<p>recipes screen</p>} />
        <Route path="/import-recipe" element={<ImportRecipe />} />
        <Route path="/add-recipe" element={<FormScreen />} />
      </Routes>
    </MemoryRouter>
  );
}

function pickPhoto(testId = 'recipe-import-gallery') {
  const file = new File(['photo'], 'screenshot.png', { type: 'image/png' });
  fireEvent.change(screen.getByTestId(testId), { target: { files: [file] } });
  return file;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-11-29T21:30:00Z'));
  mocks.quota.mockResolvedValue(QUOTA);
  mocks.resizeRecipePhoto.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
  mocks.start.mockResolvedValue(QUEUED);
  mocks.get.mockResolvedValue(READY);
  mocks.dismiss.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('ImportRecipe', () => {
  it('opens another import requested while the screen is open', async () => {
    mocks.get.mockImplementation(async (id: string) => ({ ...READY, id, status: id === 'job-2' ? 'READY' : 'READING' }));
    function Notification() {
      const navigate = useNavigate();
      return <button onClick={() => navigate('/import-recipe', { state: { importId: 'job-2' } })}>tap notification</button>;
    }
    render(
      <MemoryRouter initialEntries={[{ pathname: '/import-recipe', state: { importId: 'job-1' } }]}>
        <Notification />
        <Routes>
          <Route path="/import-recipe" element={<ImportRecipe />} />
          <Route path="/add-recipe" element={<FormScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('job-1'));

    fireEvent.click(screen.getByText('tap notification'));

    expect(await screen.findByText('form with Omlet from job-2 #0')).toBeTruthy();
  });

  it('goes to the recipe list when the opened import was already reviewed', async () => {
    mocks.get.mockResolvedValue({ ...READY, recipes: [] });

    renderImport({ importId: 'job-1' });

    expect(await screen.findByText('recipes screen')).toBeTruthy();
  });

  it('shows how many imports are left today and when the limit renews', async () => {
    renderImport();

    expect(await screen.findByText('Zostały 3 importy na dziś')).toBeTruthy();
    expect(screen.getByText('Limit odnowi się za 2 h 30 min.')).toBeTruthy();

    await act(async () => { await vi.advanceTimersByTimeAsync(60 * 60_000); });

    expect(await screen.findByText('Limit odnowi się za 1 h 30 min.')).toBeTruthy();
  });

  it('imports a resized photo and opens the filled form', async () => {
    renderImport();

    const file = pickPhoto();

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.resizeRecipePhoto).toHaveBeenCalledWith(file, 2000, 0.85);
    expect(mocks.start).toHaveBeenCalledWith({ photos: [expect.any(Blob)] });
  });

  it('imports several photos from the gallery together', async () => {
    renderImport();
    const files = ['page-1.png', 'page-2.png'].map(name => new File(['photo'], name, { type: 'image/png' }));

    const gallery = screen.getByTestId('recipe-import-gallery') as HTMLInputElement;
    expect(gallery.multiple).toBe(true);

    fireEvent.change(gallery, { target: { files } });

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.resizeRecipePhoto).toHaveBeenCalledTimes(2);
    expect(mocks.start).toHaveBeenCalledWith({ photos: [expect.any(Blob), expect.any(Blob)] });
  });

  it('resizes the photos one at a time', async () => {
    let finishFirst: (photo: Blob) => void = () => undefined;
    mocks.resizeRecipePhoto.mockReturnValueOnce(new Promise<Blob>(resolve => { finishFirst = resolve; }));
    renderImport();
    const files = ['page-1.png', 'page-2.png'].map(name => new File(['photo'], name, { type: 'image/png' }));

    fireEvent.change(screen.getByTestId('recipe-import-gallery'), { target: { files } });

    await waitFor(() => expect(mocks.resizeRecipePhoto).toHaveBeenCalledTimes(1));
    await act(async () => { finishFirst(new Blob(['small'], { type: 'image/jpeg' })); });
    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.resizeRecipePhoto).toHaveBeenCalledTimes(2);
  });

  it('refuses more photos than one import can read', async () => {
    renderImport();
    await screen.findByText('Zostały 3 importy na dziś');
    const files = Array.from({ length: 6 }, (_, index) => new File(['photo'], `page-${index}.png`, { type: 'image/png' }));

    fireEvent.change(screen.getByTestId('recipe-import-gallery'), { target: { files } });

    expect(await screen.findByText('Możesz wybrać maksymalnie 5 zdjęć naraz.')).toBeTruthy();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('imports from the camera too', async () => {
    renderImport();

    pickPhoto('recipe-import-camera');

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
  });

  it('ignores an empty file choice', async () => {
    renderImport();
    await screen.findByText('Zostały 3 importy na dziś');

    fireEvent.change(screen.getByTestId('recipe-import-gallery'), { target: { files: [] } });

    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('imports pasted text', async () => {
    renderImport();

    const importButton = screen.getByRole('button', { name: t('recipeImport.fromText') }) as HTMLButtonElement;
    expect(importButton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t('recipeImport.textLabel')), { target: { value: '  Omlet z 3 jajek  ' } });
    fireEvent.click(importButton);

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).toHaveBeenCalledWith({ text: 'Omlet z 3 jajek' });
  });

  it('imports a recipe from a PDF file', async () => {
    renderImport();
    const input = screen.getByTestId('recipe-import-pdf') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    const pdf = new File(['%PDF-1.7'], 'nalesniki.pdf', { type: 'application/pdf' });

    expect(input.accept).toBe('application/pdf,.pdf');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipeImport.pdf')) }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [] } });
    expect(mocks.start).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [pdf] } });

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).toHaveBeenCalledWith({ pdf });
  });

  it('refuses PDF files over the size limit before sending them', () => {
    renderImport();
    const pdf = new File(['%PDF'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(pdf, 'size', { value: 10 * 1024 * 1024 + 1 });

    fireEvent.change(screen.getByTestId('recipe-import-pdf'), { target: { files: [pdf] } });

    expect(screen.getByRole('alert').textContent).toBe(t('recipeImport.pdfTooLarge'));
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('imports a recipe from a link', async () => {
    renderImport();

    const importButton = screen.getByRole('button', { name: t('recipeImport.fromLink') }) as HTMLButtonElement;
    expect(importButton.disabled).toBe(true);
    const field = screen.getByLabelText(t('recipeImport.linkLabel'));
    fireEvent.change(field, { target: { value: 'not a link' } });
    expect(importButton.disabled).toBe(true);
    fireEvent.change(field, { target: { value: ' www.kwestiasmaku.com/przepis/omlet ' } });
    fireEvent.click(importButton);

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).toHaveBeenCalledWith({ url: 'https://www.kwestiasmaku.com/przepis/omlet' });
  });

  it('imports a link when it is submitted with the keyboard', async () => {
    renderImport();

    const field = screen.getByLabelText(t('recipeImport.linkLabel'));
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(mocks.start).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'https://aniagotuje.pl/przepis/omlet' } });
    fireEvent.submit(field.closest('form') as HTMLFormElement);

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).toHaveBeenCalledWith({ url: 'https://aniagotuje.pl/przepis/omlet' });
  });

  it('pastes a link from the clipboard', async () => {
    const readText = vi.fn().mockResolvedValueOnce('  https://aniagotuje.pl/zurek  ').mockResolvedValueOnce(' ')
      .mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { readText }, configurable: true });
    try {
      renderImport();
      const field = screen.getByLabelText(t('recipeImport.linkLabel')) as HTMLInputElement;
      const paste = screen.getByRole('button', { name: t('recipeImport.paste') });

      fireEvent.click(paste);
      await waitFor(() => expect(field.value).toBe('https://aniagotuje.pl/zurek'));
      fireEvent.click(paste);
      fireEvent.click(paste);
      await waitFor(() => expect(readText).toHaveBeenCalledTimes(3));

      expect(field.value).toBe('https://aniagotuje.pl/zurek');
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('hides the paste button when the clipboard cannot be read', () => {
    renderImport();

    expect(screen.queryByRole('button', { name: t('recipeImport.paste') })).toBeNull();
  });

  it('imports a link pasted into the text field as a link', async () => {
    renderImport();

    fireEvent.change(screen.getByLabelText(t('recipeImport.textLabel')), { target: { value: ' https://aniagotuje.pl/omlet ' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.fromText') }));

    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).toHaveBeenCalledWith({ url: 'https://aniagotuje.pl/omlet' });
  });

  it('shows which page is being read', async () => {
    mocks.start.mockResolvedValue({ ...QUEUED, source_label: 'kwestiasmaku.com' });
    mocks.get.mockResolvedValue({ ...QUEUED, status: 'READING', source_label: 'kwestiasmaku.com' });
    renderImport();

    fireEvent.change(screen.getByLabelText(t('recipeImport.linkLabel')), { target: { value: 'https://kwestiasmaku.com/omlet' } });
    fireEvent.click(screen.getByRole('button', { name: t('recipeImport.fromLink') }));

    expect(await screen.findByText('kwestiasmaku.com')).toBeTruthy();
  });

  it('shows each stage while the import runs in the background', async () => {
    mocks.get
      .mockResolvedValueOnce({ ...QUEUED, status: 'READING' })
      .mockResolvedValueOnce({ ...QUEUED, status: 'MATCHING' })
      .mockResolvedValue(READY);
    renderImport();

    pickPhoto();

    expect(await screen.findByText(t('recipeImport.stage.READING'))).toBeTruthy();
    expect(screen.getByText(t('recipeImport.backgroundHint'))).toBeTruthy();
    expect((screen.getByRole('button', { name: new RegExp(t('recipeImport.camera')) }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(await screen.findByText(t('recipeImport.stage.MATCHING'))).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
  });

  it('tells the user the recipe is being sent before the import starts', async () => {
    let started: (job: RecipeImportJob) => void = () => {};
    mocks.start.mockReturnValue(new Promise(resolve => { started = resolve; }));
    mocks.get.mockResolvedValue({ ...QUEUED });
    renderImport();

    pickPhoto();

    expect(await screen.findByText(t('recipeImport.sending'))).toBeTruthy();
    await act(async () => started(QUEUED));
    expect(await screen.findByText(t('recipeImport.stage.QUEUED'))).toBeTruthy();
  });

  it('continues showing an import opened from the recipe list', async () => {
    mocks.get.mockResolvedValueOnce({ ...QUEUED, status: 'MATCHING' }).mockResolvedValue(READY);
    renderImport({ importId: 'job-1' });

    expect(await screen.findByText(t('recipeImport.stage.MATCHING'))).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith('job-1');
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(await screen.findByText('form with Omlet from job-1 #0')).toBeTruthy();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('lets the user choose when several recipes were found', async () => {
    mocks.get.mockResolvedValue({ ...READY, recipes: [{ index: 0, recipe: OMELETTE }, { index: 1, recipe: PANCAKES }] });
    renderImport();

    pickPhoto();

    expect(await screen.findByText('Znaleźliśmy 2 przepisy. Wybierz jeden.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Naleśniki/ }));

    expect(await screen.findByText('form with Naleśniki from job-1 #1')).toBeTruthy();
  });

  it('shows why a background import failed and clears it from the list', async () => {
    mocks.get.mockResolvedValue({ ...QUEUED, status: 'FAILED', error: 'Nie znaleźliśmy tu przepisu.' });
    renderImport();
    await screen.findByText('Zostały 3 importy na dziś');
    mocks.quota.mockResolvedValue({ ...QUOTA, remaining: 1 });

    pickPhoto();

    expect(await screen.findByText('Nie znaleźliśmy tu przepisu.')).toBeTruthy();
    expect(mocks.dismiss).toHaveBeenCalledWith('job-1');
    expect(await screen.findByText('Został 1 import na dziś')).toBeTruthy();
  });

  it('shows a generic reason when a failed import has none', async () => {
    mocks.get.mockResolvedValue({ ...QUEUED, status: 'FAILED', error: null });
    mocks.dismiss.mockRejectedValue(new Error('offline'));
    renderImport();

    pickPhoto();

    expect(await screen.findByText(t('recipeImport.failed'))).toBeTruthy();
  });

  it('shows the server message and refreshes the quota when the import cannot start', async () => {
    mocks.start.mockRejectedValue(new ApiError('Nie znaleźliśmy tu przepisu.', 422));
    renderImport();
    await screen.findByText('Zostały 3 importy na dziś');
    mocks.quota.mockResolvedValue({ ...QUOTA, remaining: 1 });

    pickPhoto();

    expect(await screen.findByText('Nie znaleźliśmy tu przepisu.')).toBeTruthy();
    expect(await screen.findByText('Został 1 import na dziś')).toBeTruthy();
  });

  it('shows a generic message for unexpected errors', async () => {
    mocks.start.mockRejectedValue(new Error('network'));
    mocks.quota.mockResolvedValueOnce(QUOTA).mockRejectedValueOnce(new Error('offline'));
    renderImport();

    pickPhoto();

    expect(await screen.findByText(t('recipeImport.failed'))).toBeTruthy();
  });

  it('tells the user when the photo cannot be opened', async () => {
    mocks.resizeRecipePhoto.mockRejectedValue(new Error('decode failed'));
    renderImport();

    pickPhoto();

    expect(await screen.findByText(t('recipeImport.photoUnreadable'))).toBeTruthy();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('counts down to new imports after the daily limit', async () => {
    mocks.quota.mockResolvedValue({ ...QUOTA, remaining: 0 });
    renderImport();

    expect(await screen.findByText('Wykorzystano dzisiejsze importy. Kolejne za 2 h 30 min.')).toBeTruthy();
    expect((screen.getByRole('button', { name: new RegExp(t('recipeImport.camera')) }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60 * 60_000 + 30_000); });

    expect(await screen.findByText('Wykorzystano dzisiejsze importy. Kolejne za 30 min.')).toBeTruthy();
  });

  it('explains when import is closed for everyone today', async () => {
    mocks.quota.mockResolvedValue({ ...QUOTA, available: false });
    renderImport();

    expect(await screen.findByText('Import jest dziś niedostępny. Wróci za 2 h 30 min.')).toBeTruthy();
  });

  it('works without quota when it cannot be loaded and closes with the close button', async () => {
    mocks.quota.mockRejectedValue(new Error('offline'));
    renderImport();

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));

    await waitFor(() => expect(screen.getByText('recipes screen')).toBeTruthy());
  });
});

describe('ImportRecipe after the limit renews or the page closes', () => {
  it('loads a fresh quota once the limit renews', async () => {
    mocks.quota.mockResolvedValueOnce({ ...QUOTA, remaining: 0, resets_at: '2026-11-29T21:31:00Z' })
      .mockResolvedValue({ ...QUOTA, remaining: 5, resets_at: '2026-11-30T21:31:00Z' });
    renderImport();
    expect(await screen.findByText('Wykorzystano dzisiejsze importy. Kolejne za 1 min.')).toBeTruthy();

    await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });

    expect(await screen.findByText('Zostało 5 importów na dziś')).toBeTruthy();
    expect((screen.getByRole('button', { name: new RegExp(t('recipeImport.camera')) }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not open the form when the user left before the import finished', async () => {
    let finish: (job: RecipeImportJob) => void = () => {};
    mocks.get.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    renderImport();
    pickPhoto();
    await screen.findByText(t('recipeImport.stage.QUEUED'));

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    await screen.findByText('recipes screen');
    await act(async () => finish(READY));

    expect(screen.getByText('recipes screen')).toBeTruthy();
    expect(screen.queryByText(/form with/)).toBeNull();
  });

  it('ignores a failed start after the user left', async () => {
    let fail: (reason: unknown) => void = () => {};
    mocks.start.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    renderImport();
    pickPhoto();
    await screen.findByText(t('recipeImport.sending'));

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    await screen.findByText('recipes screen');
    await act(async () => fail(new Error('late')));

    expect(screen.getByText('recipes screen')).toBeTruthy();
  });

  it('ignores a started import after the user left', async () => {
    let started: (job: RecipeImportJob) => void = () => {};
    mocks.start.mockReturnValue(new Promise(resolve => { started = resolve; }));
    renderImport();
    pickPhoto();
    await screen.findByText(t('recipeImport.sending'));

    fireEvent.click(screen.getByRole('button', { name: t('recipe.close') }));
    await screen.findByText('recipes screen');
    const changed = vi.fn();
    window.addEventListener('recipe-imports-changed', changed);
    await act(async () => started(QUEUED));

    expect(mocks.get).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener('recipe-imports-changed', changed);
  });
});
