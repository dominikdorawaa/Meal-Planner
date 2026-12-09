import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage, t } from '../i18n';
import { api, ApiError, clearSession, getStoredUser, hasSession } from './apiClient';

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

const USER_RESPONSE = { user_id: 'user-1', email: 'alice@example.com', name: 'Alice', role: 'ADMIN' };

async function signIn(token = 'token') {
  fetchMock.mockResolvedValueOnce(jsonResponse(200, USER_RESPONSE));
  await api.auth.signIn(async () => token);
  fetchMock.mockReset();
}

afterEach(() => {
  clearSession();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function sentHeaders(): Record<string, string> {
  return fetchMock.mock.calls[0][1].headers;
}

describe('apiClient', () => {
  it('sends the default Polish language with every request', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []));

    await api.recipes.getAll();

    expect(sentHeaders()['Accept-Language']).toBe('pl');
  });

  it('sends the language chosen by the user', async () => {
    setLanguage('en');
    fetchMock.mockResolvedValue(jsonResponse(200, []));

    await api.recipes.getAll();

    expect(sentHeaders()['Accept-Language']).toBe('en');
  });

  it('accepts a successful response without a body', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await expect(api.meals.delete('meal-1')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });

  it.each([
    ['/api/meals?from=2026-10-07&to=2026-10-27', () => api.meals.getRange('2026-10-07', '2026-10-27')],
    ['/api/meals/recent', () => api.meals.recent()],
    ['/api/meals/meal-1', () => api.meals.getById('meal-1')],
  ])('loads meals from %s', async (path, load) => {
    fetchMock.mockResolvedValue(jsonResponse(200, [{ id: 'meal-1' }]));

    await expect(load()).resolves.toEqual([{ id: 'meal-1' }]);
    expect(String(fetchMock.mock.calls[0][0]).endsWith(path)).toBe(true);
  });

  it.each([
    ['POST', () => api.profile.giveHealthConsent()],
    ['DELETE', () => api.profile.withdrawHealthConsent()],
  ])('sends %s to the health data consent endpoint', async (method, send) => {
    await signIn();
    fetchMock.mockResolvedValue(jsonResponse(200, { health_consent_at: null }));

    await expect(send()).resolves.toEqual({ health_consent_at: null });
    expect(String(fetchMock.mock.calls[0][0]).endsWith('/api/profile/health-consent')).toBe(true);
    expect(fetchMock.mock.calls[0][1].method).toBe(method);
  });

  it('accepts a 204 response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(api.meals.delete('meal-1')).resolves.toBeUndefined();
  });

  it('shows the message returned by the backend for a bad request without logging out', async () => {
    await signIn();
    fetchMock.mockResolvedValue(jsonResponse(400, { error: 'Invalid email format' }));

    await expect(api.post('/api/meals', {})).rejects.toThrow('Invalid email format');
    expect(hasSession()).toBe(true);
  });

  it('shows the message returned by the backend for a server error without logging out', async () => {
    await signIn();
    fetchMock.mockResolvedValue(jsonResponse(500, { error: 'Internal server error.' }));

    await expect(api.get('/api/meals')).rejects.toThrow('Internal server error.');
    expect(hasSession()).toBe(true);
  });

  it('uses a translated fallback when the error body is not JSON', async () => {
    setLanguage('en');
    fetchMock.mockResolvedValue(new Response('oops', { status: 502 }));

    await expect(api.get('/api/meals')).rejects.toThrow('Server error (502)');
  });

  it('uses a translated fallback when the error body has no message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, {}));

    await expect(api.get('/api/meals')).rejects.toThrow(t('api.serverError', { status: 500 }));
  });

  it('logs out and reports an expired session on 401 with a token', async () => {
    await signIn();
    const listener = vi.fn();
    window.addEventListener('auth-change', listener);
    fetchMock.mockResolvedValue(jsonResponse(401, { error: 'Authentication required.' }));

    await expect(api.get('/api/meals')).rejects.toThrow(t('api.sessionExpired'));
    expect(hasSession()).toBe(false);
    expect(getStoredUser()).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener('auth-change', listener);
  });

  it('keeps the session and shows the backend message on 403', async () => {
    await signIn();
    const listener = vi.fn();
    window.addEventListener('auth-change', listener);
    fetchMock.mockResolvedValue(jsonResponse(403, { error: 'Not allowed.' }));

    await expect(api.get('/api/meals')).rejects.toMatchObject({ message: 'Not allowed.', status: 403 });
    expect(hasSession()).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener('auth-change', listener);
  });

  it('shows the backend message on 401 without a token', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { error: 'Authentication required.' }));

    await expect(api.get('/api/meals')).rejects.toThrow('Authentication required.');
    expect(sentHeaders().Authorization).toBeUndefined();
  });

  it('signs in with the Clerk token and stores the account returned by the backend', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, USER_RESPONSE));

    const user = await api.auth.signIn(async () => 'clerk-token');

    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/auth\/me$/);
    expect(sentHeaders().Authorization).toBe('Bearer clerk-token');
    expect(user).toEqual({ userId: 'user-1', email: 'alice@example.com', name: 'Alice', role: 'ADMIN' });
    expect(getStoredUser()?.role).toBe('ADMIN');
    expect(hasSession()).toBe(true);
  });

  it('asks Clerk for a fresh token before every request', async () => {
    let issued = 0;
    fetchMock.mockImplementation(async () => jsonResponse(200, USER_RESPONSE));
    await api.auth.signIn(async () => `token-${++issued}`);

    await api.recipes.getAll();

    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer token-2');
  });

  it('forgets the session when the backend does not accept the Clerk account', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { error: 'Authentication required.' }));

    await expect(api.auth.signIn(async () => 'clerk-token')).rejects.toMatchObject({ status: 401 });
    expect(hasSession()).toBe(false);
    expect(getStoredUser()).toBeNull();
  });

  it('keeps no session when the backend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(api.auth.signIn(async () => 'clerk-token')).rejects.toThrow('Failed to fetch');
    expect(hasSession()).toBe(false);
  });

  it('does not keep an account when the user signs out while it is loading', async () => {
    let respond: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>(resolve => { respond = resolve; }));
    const signingIn = api.auth.signIn(async () => 'clerk-token');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    api.auth.logout();
    respond(jsonResponse(200, USER_RESPONSE));

    await expect(signingIn).rejects.toThrow(t('api.sessionExpired'));
    expect(getStoredUser()).toBeNull();
    expect(hasSession()).toBe(false);
  });

  it('removes the token saved by the old login', () => {
    localStorage.setItem('mp_auth_token', 'old-token');

    api.auth.logout();

    expect(localStorage.getItem('mp_auth_token')).toBeNull();
  });

  it('searches products with paging and only the filters that are set', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [], page: 1, size: 20, has_next: false }));

    await api.products.search({
      query: '  zolty ser ',
      page: 1,
      size: 20,
      filters: { maxKcal: '200', minProtein: '', maxFat: undefined, maxCarbs: '30' },
    });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/api/products/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'zolty ser', page: '1', size: '20', max_kcal: '200', max_carbs: '30',
    });
  });

  it('checks for an existing product without asking Open Food Facts', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 'p1' }));

    await expect(api.products.getExistingByBarCode('5900820000318')).resolves.toEqual({ id: 'p1' });

    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe('/api/products/barcode/5900820000318/existing');
  });

  it('keeps the HTTP status of a failed request', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { error: 'Nie znaleziono zasobu.' }));

    const error = await api.products.getByBarCode('5900820000318').catch(failure => failure);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
    expect(error.message).toBe('Nie znaleziono zasobu.');
    expect(error.body).toEqual({ error: 'Nie znaleziono zasobu.' });
  });

  it('calls the saved, own, own version and measure kind endpoints', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, []));
    const calls: [() => Promise<unknown>, string, string][] = [
      [() => api.products.saved(), 'GET', '/api/products/saved'],
      [() => api.products.own(), 'GET', '/api/products/own'],
      [() => api.products.save('p1'), 'POST', '/api/products/p1/saved'],
      [() => api.products.unsave('p1'), 'DELETE', '/api/products/p1/saved'],
      [() => api.products.update('p1', { name: 'Skyr' }), 'PUT', '/api/products/p1'],
      [() => api.products.createOwnVersion('p1', { name: 'Skyr' }), 'POST', '/api/products/p1/own-version'],
      [() => api.measureKinds.list(), 'GET', '/api/measure-kinds'],
      [() => api.recipes.saved(), 'GET', '/api/recipes/saved'],
      [() => api.recipes.save('r1'), 'POST', '/api/recipes/r1/saved'],
      [() => api.recipes.unsave('r1'), 'DELETE', '/api/recipes/r1/saved'],
    ];

    for (const [call, method, path] of calls) {
      fetchMock.mockClear();
      await call();
      expect(fetchMock.mock.calls[0][1].method).toBe(method);
      expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe(path);
    }
  });
});

describe('apiClient recipes', () => {
  it('uploads a recipe photo as a form without a JSON content type', async () => {
    await signIn();
    fetchMock.mockResolvedValue(jsonResponse(200, { url: 'https://storage.example.com/photo.jpg' }));
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' });

    await expect(api.recipes.uploadImage(photo)).resolves.toBe('https://storage.example.com/photo.jpg');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/recipes\/images$/);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBeUndefined();
    expect(init.headers.Authorization).toBe('Bearer token');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('file')).toBeInstanceOf(Blob);
  });

  it.each([
    ['restore', () => api.recipes.restore('r1'), 'PATCH', '/api/recipes/r1/restore'],
    ['saved list', () => api.recipes.saved(), 'GET', '/api/recipes/saved'],
    ['save', () => api.recipes.save('r1'), 'POST', '/api/recipes/r1/saved'],
    ['unsave', () => api.recipes.unsave('r1'), 'DELETE', '/api/recipes/r1/saved'],
  ])('calls the %s endpoint', async (_name, call, method, path) => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await call();

    expect(fetchMock.mock.calls[0][0]).toMatch(new RegExp(`${path}$`));
    expect(fetchMock.mock.calls[0][1].method).toBe(method);
  });
});

describe('apiClient base address', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function requestedUrl(): Promise<string> {
    vi.resetModules();
    fetchMock.mockResolvedValue(jsonResponse(200, []));
    const { api: freshApi } = await import('./apiClient');

    await freshApi.recipes.getAll();

    return fetchMock.mock.calls[0][0];
  }

  it('uses the production backend in production when no address is configured', async () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.stubEnv('MODE', 'production');

    expect(await requestedUrl()).toMatch(/^https:\/\/api\.mealories\.com\/api\//);
  });

  it('uses the local backend in development when no address is configured', async () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.stubEnv('MODE', 'development');

    expect(await requestedUrl()).toMatch(/^http:\/\/localhost:8080\/api\//);
  });

  it('prefers the configured address', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com');
    vi.stubEnv('MODE', 'production');

    expect(await requestedUrl()).toMatch(/^https:\/\/api\.example\.com\/api\//);
  });
});

describe('recipe imports api', () => {
  it('reads the import quota', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { remaining: 5, limit: 5, resets_at: '2026-11-30T00:00:00Z', available: true }));

    expect((await api.recipeImports.quota()).remaining).toBe(5);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/recipe-imports\/quota$/);
  });

  it('starts a background import with the photos and text as a form', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { id: 'job-1', status: 'QUEUED', recipes: [] }));
    const photo = new Blob(['x'], { type: 'image/jpeg' });

    expect((await api.recipeImports.start({ photos: [photo, photo], text: 'Omlet' })).id).toBe('job-1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/recipe-imports\/jobs$/);
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect(form.get('text')).toBe('Omlet');
    expect((form.getAll('files') as File[]).map(file => file.name)).toEqual(['recipe-import-1.jpg', 'recipe-import-2.jpg']);
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('sends a PDF file with its name or a link', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(202, { id: 'job-1' })));
    const pdf = new File(['%PDF-1.7'], 'nalesniki.pdf', { type: 'application/pdf' });

    await api.recipeImports.start({ pdf });
    await api.recipeImports.start({ url: 'https://aniagotuje.pl/omlet' });

    const pdfForm = fetchMock.mock.calls[0][1].body as FormData;
    expect((pdfForm.getAll('files') as File[]).map(file => file.name)).toEqual(['nalesniki.pdf']);
    expect(pdfForm.has('url')).toBe(false);
    const linkForm = fetchMock.mock.calls[1][1].body as FormData;
    expect(linkForm.get('url')).toBe('https://aniagotuje.pl/omlet');
    expect(linkForm.has('files')).toBe(false);
  });

  it('sends only the parts that are given', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { id: 'job-1' }));

    await api.recipeImports.start({ text: 'Omlet' });

    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.has('files')).toBe(false);
  });

  it('reads imports and saves, dismisses and restores their recipes', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { imports: [], quota: null })));

    await api.recipeImports.list();
    await api.recipeImports.get('job-1');
    await api.recipeImports.saveRecipe('job-1', 1, { name: 'Omlet' });
    await api.recipeImports.dismissRecipe('job-1', 1);
    await api.recipeImports.restoreRecipe('job-1', 1);
    await api.recipeImports.dismiss('job-1');
    await api.recipeImports.restore('job-1');

    expect(fetchMock.mock.calls.map(([url, init]) => `${init.method} ${String(url).replace(/^.*\/api/, '/api')}`)).toEqual([
      'GET /api/recipe-imports/jobs',
      'GET /api/recipe-imports/jobs/job-1',
      'POST /api/recipe-imports/jobs/job-1/recipes/1',
      'DELETE /api/recipe-imports/jobs/job-1/recipes/1',
      'POST /api/recipe-imports/jobs/job-1/recipes/1/restore',
      'DELETE /api/recipe-imports/jobs/job-1',
      'POST /api/recipe-imports/jobs/job-1/restore',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ name: 'Omlet' });
  });

  it('does not show the server wake up notice while checking a running import', async () => {
    vi.useFakeTimers();
    const events = vi.fn();
    window.addEventListener('backend-loading', events);
    let respond: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>(resolve => { respond = resolve; }));

    const pending = api.recipeImports.get('job-1');
    await vi.advanceTimersByTimeAsync(15_000);
    respond(jsonResponse(200, { id: 'job-1' }));
    await pending;

    expect(events).not.toHaveBeenCalled();
    window.removeEventListener('backend-loading', events);
    vi.useRealTimers();
  });
});
