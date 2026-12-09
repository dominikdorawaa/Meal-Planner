import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AppDataProvider, useAppData } from './AppDataContext'
import { ApiError } from './apiClient'

const CONSENT = '2026-12-09T10:00:00Z'

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  getRecipes: vi.fn(),
  getMeals: vi.fn(),
  getRecentMeals: vi.fn(),
  getShoppingItems: vi.fn(),
  getShoppingRecipes: vi.fn(),
}))

vi.mock('./apiClient', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('./apiClient')>()).ApiError,
  api: {
    profile: { get: mocks.getProfile, update: mocks.updateProfile },
    recipes: { getAll: mocks.getRecipes },
    meals: { getRange: mocks.getMeals, recent: mocks.getRecentMeals },
    shoppingList: { getItems: mocks.getShoppingItems, getRecipes: mocks.getShoppingRecipes },
  },
}))

const user = { userId: 'user-1', email: 'user@example.com', name: 'Test User' }

const oldConfig = [
  { id: 'breakfast', name: 'Breakfast', visible: true },
  { id: 'lunch', name: 'Lunch', visible: true },
]

function AppDataProbe({ changes = {}, date = '2026-10-17', excludedMealId, onError = () => {} }: { changes?: Record<string, unknown>, date?: string, excludedMealId?: string, onError?: (error: Error) => void }) {
  const data = useAppData()
  const meals = Array.isArray(data.profile?.meal_config) ? data.profile.meal_config : []
  return (
    <>
      <p data-testid="loading">{String(data.loading)}</p>
      <p data-testid="meal-names">{meals.map((meal: { name: string }) => meal.name).join(', ')}</p>
      <p data-testid="status">{data.profileStatus}</p>
      <p data-testid="profile">{JSON.stringify(data.profile)}</p>
      <p data-testid="counts">{`recipes ${data.recipes.length}, meals ${data.userMeals.length}, items ${data.shoppingList.length}, list recipes ${data.shoppingListRecipes.map(recipe => `${recipe.id}x${recipe.portions}`).join(' ')}`}</p>
      <p data-testid="failed">{Object.entries(data.loadFailed).filter(([, failed]) => failed).map(([part]) => part).join(' ')}</p>
      <p data-testid="consumed">{JSON.stringify(data.getConsumedForDay(date, excludedMealId))}</p>
      <button onClick={() => data.saveProfile(changes).catch(onError)}>Save</button>
      <button onClick={() => data.refreshProfile()}>Refresh profile</button>
      <button onClick={() => data.applyProfile({ target_kcal: 1500, health_consent_at: CONSENT })}>Apply profile</button>
      <button onClick={() => data.reload()}>Reload</button>
      <button onClick={() => data.refreshRecipes()}>Refresh recipes</button>
      <button onClick={() => data.upsertRecipe({ id: 'r2', name: 'Apple pie' })}>Upsert recipe</button>
      <p data-testid="recipe-names">{data.recipes.map(recipe => recipe.name).join(', ')}</p>
      <button onClick={() => data.refreshMeals()}>Refresh meals</button>
      <button onClick={() => data.refreshShoppingList()}>Refresh shopping list</button>
    </>
  )
}

function renderProvider(props: Parameters<typeof AppDataProbe>[0] = {}, currentUser: typeof user | null = user) {
  render(
    <AppDataProvider user={currentUser} onLogout={() => {}}>
      <AppDataProbe {...props} />
    </AppDataProvider>
  )
}

async function waitForLoad() {
  await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))
}

function text(testId: string) {
  return screen.getByTestId(testId).textContent
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.getProfile.mockResolvedValue({ target_kcal: 2000, health_consent_at: CONSENT, meal_config: JSON.stringify(oldConfig), visible_meals: '["breakfast","lunch"]' })
  mocks.getRecipes.mockResolvedValue([])
  mocks.getMeals.mockResolvedValue([])
  mocks.getRecentMeals.mockResolvedValue([])
  mocks.getShoppingItems.mockResolvedValue([])
  mocks.getShoppingRecipes.mockResolvedValue([])
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12) })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('AppDataProvider loading', () => {
  it('loads profile, recipes, meals and the shopping list for a signed in user', async () => {
    mocks.getRecipes.mockResolvedValue([{ id: 'r1' }])
    mocks.getMeals.mockResolvedValue([{ id: 'm1', meal_date: '2026-10-14' }, { id: 'm2', meal_date: '2026-10-14' }])
    mocks.getShoppingItems.mockResolvedValue([{ id: 'i1' }])
    mocks.getShoppingRecipes.mockResolvedValue([
      { recipe: { id: 'r1' }, portions: 2 },
      { recipe: { id: 'r1' }, portions: 3 },
      { recipe: { id: 'r2' }, portions: 1 },
    ])
    renderProvider()
    await waitForLoad()

    expect(text('meal-names')).toBe('Breakfast, Lunch')
    expect(text('counts')).toBe('recipes 1, meals 2, items 1, list recipes r1x3 r2x1')
  })

  it('reports every part that could not be loaded, also with a broken profile', async () => {
    mocks.getProfile.mockResolvedValue({ target_kcal: 2000, meal_config: '{broken', visible_meals: '[broken' })
    mocks.getRecipes.mockRejectedValue(new Error('down'))
    mocks.getMeals.mockRejectedValue(new Error('down'))
    mocks.getShoppingItems.mockRejectedValue(new Error('down'))
    mocks.getShoppingRecipes.mockRejectedValue(new Error('down'))
    renderProvider()
    await waitForLoad()

    expect(JSON.parse(text('profile') ?? '')).toEqual({ target_kcal: 2000, meal_config: '{broken', visible_meals: '[broken' })
    expect(text('counts')).toBe('recipes 0, meals 0, items 0, list recipes ')
    expect(text('failed')).toBe('recipes meals shoppingList shoppingListRecipes')
  })

  it('reports no failure for data that is really empty', async () => {
    renderProvider()
    await waitForLoad()

    expect(text('failed')).toBe('')
  })

  it('clears a reported failure once refreshing that part succeeds', async () => {
    mocks.getMeals.mockRejectedValueOnce(new Error('down'))
    renderProvider()
    await waitForLoad()
    expect(text('failed')).toBe('meals')
    mocks.getMeals.mockResolvedValue([{ id: 'm1', meal_date: '2026-10-14' }])

    fireEvent.click(screen.getByRole('button', { name: 'Refresh meals' }))

    await waitFor(() => expect(text('failed')).toBe(''))
    expect(text('counts')).toContain('meals 1')
  })

  it.each(['Reload', 'Refresh everything'])('keeps the loaded data when a later request fails (%s)', async (action) => {
    mocks.getRecipes.mockResolvedValue([{ id: 'r1' }])
    mocks.getMeals.mockResolvedValue([{ id: 'm1', meal_date: '2026-10-14' }])
    mocks.getShoppingItems.mockResolvedValue([{ id: 'i1' }])
    mocks.getShoppingRecipes.mockResolvedValue([{ recipe: { id: 'r1' }, portions: 2 }])
    renderProvider()
    await waitForLoad()
    for (const request of [mocks.getRecipes, mocks.getMeals, mocks.getShoppingItems, mocks.getShoppingRecipes]) {
      request.mockRejectedValue(new Error('down'))
    }

    const buttons = action === 'Reload' ? ['Reload'] : ['Refresh recipes', 'Refresh meals', 'Refresh shopping list']
    await act(async () => buttons.forEach(name => fireEvent.click(screen.getByRole('button', { name }))))
    await waitForLoad()

    expect(mocks.getMeals).toHaveBeenCalledTimes(2)
    expect(text('counts')).toBe('recipes 1, meals 1, items 1, list recipes r1x2')
    expect(text('failed')).toBe('')
  })

  it('never shows the data of the previous user when loading fails for the next one', async () => {
    mocks.getRecipes.mockResolvedValue([{ id: 'r1' }])
    mocks.getMeals.mockResolvedValue([{ id: 'm1', meal_date: '2026-10-14' }])
    mocks.getShoppingItems.mockResolvedValue([{ id: 'i1' }])
    mocks.getShoppingRecipes.mockResolvedValue([{ recipe: { id: 'r1' }, portions: 2 }])
    const view = (currentUser: typeof user) => <AppDataProvider user={currentUser} onLogout={() => {}}><AppDataProbe /></AppDataProvider>
    const { rerender } = render(view(user))
    await waitForLoad()
    let finishLate: (meals: unknown[]) => void = () => {}
    mocks.getMeals.mockReturnValueOnce(new Promise(resolve => { finishLate = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh meals' }))
    for (const request of [mocks.getProfile, mocks.getRecipes, mocks.getMeals, mocks.getShoppingItems, mocks.getShoppingRecipes]) {
      request.mockRejectedValue(new Error('down'))
    }

    rerender(view({ ...user, userId: 'user-2' }))
    await waitFor(() => expect(text('failed')).toBe('recipes meals shoppingList shoppingListRecipes'))
    await act(async () => finishLate([{ id: 'm1', meal_date: '2026-10-14' }]))

    expect(text('counts')).toBe('recipes 0, meals 0, items 0, list recipes ')
    expect(text('profile')).toBe('null')
  })

  it('is ready when the profile has a calorie goal', async () => {
    renderProvider()
    await waitForLoad()

    expect(text('status')).toBe('ready')
  })

  it('needs onboarding when the server has no profile for the user', async () => {
    mocks.getProfile.mockRejectedValue(new ApiError('Not found', 404))
    renderProvider()
    await waitForLoad()

    expect(text('profile')).toBe('null')
    expect(text('status')).toBe('needsOnboarding')
  })

  it('asks for consent when the user has a plan but has not consented to processing health data', async () => {
    mocks.getProfile.mockResolvedValue({ target_kcal: 2000, health_consent_at: null })
    renderProvider()
    await waitForLoad()

    expect(text('status')).toBe('needsConsent')
  })

  it('needs onboarding when the profile has no calorie goal', async () => {
    mocks.getProfile.mockResolvedValue({ target_kcal: 0 })
    renderProvider()
    await waitForLoad()

    expect(text('status')).toBe('needsOnboarding')
  })

  it('reports a failed profile fetch instead of a missing profile and recovers on reload', async () => {
    mocks.getProfile.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderProvider()
    await waitForLoad()

    expect(text('status')).toBe('failed')
    expect(text('profile')).toBe('null')

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))

    await waitFor(() => expect(text('status')).toBe('ready'))
    expect(text('meal-names')).toBe('Breakfast, Lunch')
    expect(mocks.getProfile).toHaveBeenCalledTimes(2)
  })

  it('treats server errors other than a missing profile as a failed fetch', async () => {
    mocks.getProfile.mockRejectedValue(new ApiError('Server error', 503))
    renderProvider()
    await waitForLoad()

    expect(text('status')).toBe('failed')
  })

  it('loads nothing without a signed in user', async () => {
    renderProvider({}, null)
    await waitForLoad()

    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh meals' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh shopping list' }))

    expect(text('profile')).toBe('null')
    expect(text('status')).toBe('loading')
    expect(mocks.getProfile).not.toHaveBeenCalled()
    expect(mocks.getMeals).not.toHaveBeenCalled()
    expect(mocks.getShoppingItems).not.toHaveBeenCalled()
  })
})

describe('AppDataProvider refresh', () => {
  it('reloads each part of the data on request', async () => {
    renderProvider()
    await waitForLoad()
    mocks.getProfile.mockResolvedValue({ target_kcal: 2000, meal_config: [{ id: 'lunch', name: 'Brunch', visible: true }] })
    mocks.getRecipes.mockResolvedValue([{ id: 'r1' }, { id: 'r2' }])
    mocks.getMeals.mockResolvedValue([{ id: 'm1', meal_date: '2026-10-14' }])
    mocks.getShoppingItems.mockResolvedValue([{ id: 'i1' }, { id: 'i2' }])
    mocks.getShoppingRecipes.mockResolvedValue([{ recipe: { id: 'r2' }, portions: 4 }])

    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh recipes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh meals' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh shopping list' }))

    await waitFor(() => expect(text('meal-names')).toBe('Brunch'))
    await waitFor(() => expect(text('counts')).toBe('recipes 2, meals 1, items 2, list recipes r2x4'))
  })

  it('shows a saved recipe at once and keeps the list when refreshing it fails', async () => {
    mocks.getRecipes.mockResolvedValue([{ id: 'r1', name: 'Bread' }, { id: 'r2', name: 'Cake' }])
    renderProvider()
    await waitFor(() => expect(text('recipe-names')).toBe('Bread, Cake'))
    mocks.getRecipes.mockRejectedValue(new Error('down'))

    fireEvent.click(screen.getByRole('button', { name: 'Upsert recipe' }))

    expect(text('recipe-names')).toBe('Apple pie, Bread')
    await waitFor(() => expect(mocks.getRecipes).toHaveBeenCalledTimes(2))
    expect(text('recipe-names')).toBe('Apple pie, Bread')
  })

  it('ignores an older recipe list that arrives after a newer one', async () => {
    renderProvider()
    await waitForLoad()
    let finishOlder: (recipes: unknown[]) => void = () => {}
    mocks.getRecipes.mockReturnValueOnce(new Promise(resolve => { finishOlder = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Upsert recipe' }))
    mocks.getRecipes.mockResolvedValueOnce([{ id: 'r2', name: 'Apple pie' }])
    fireEvent.click(screen.getByRole('button', { name: 'Refresh recipes' }))
    await act(async () => {})

    await act(async () => finishOlder([{ id: 'r1', name: 'Deleted bread' }, { id: 'r2', name: 'Apple pie' }]))

    expect(text('recipe-names')).toBe('Apple pie')
  })

  it('empties the shopping list recipes when the list has none and keeps the profile when refreshing fails', async () => {
    mocks.getShoppingRecipes.mockResolvedValue([{ recipe: { id: 'r1' }, portions: 1 }])
    renderProvider()
    await waitFor(() => expect(text('counts')).toBe('recipes 0, meals 0, items 0, list recipes r1x1'))
    mocks.getShoppingRecipes.mockResolvedValue([])
    mocks.getProfile.mockRejectedValue(new Error('down'))

    fireEvent.click(screen.getByRole('button', { name: 'Refresh shopping list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }))

    await waitFor(() => expect(text('counts')).toBe('recipes 0, meals 0, items 0, list recipes '))
    expect(text('meal-names')).toBe('Breakfast, Lunch')
    expect(text('status')).toBe('ready')
  })

  it('becomes ready when refreshing the profile succeeds after a failed start', async () => {
    mocks.getProfile.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderProvider()
    await waitForLoad()
    expect(text('status')).toBe('failed')

    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }))

    await waitFor(() => expect(text('status')).toBe('ready'))
  })

  it('needs onboarding when refreshing finds no profile', async () => {
    renderProvider()
    await waitForLoad()
    mocks.getProfile.mockRejectedValue(new ApiError('Not found', 404))

    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }))

    await waitFor(() => expect(text('status')).toBe('needsOnboarding'))
    expect(text('profile')).toBe('null')
  })
})

describe('AppDataProvider applyProfile', () => {
  it('uses a profile returned by the server without fetching it again', async () => {
    mocks.getProfile.mockResolvedValue({ target_kcal: 2000, health_consent_at: null })
    renderProvider()
    await waitForLoad()
    expect(text('status')).toBe('needsConsent')
    mocks.getProfile.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }))

    expect(text('status')).toBe('ready')
    expect(JSON.parse(text('profile') ?? '')).toEqual({ target_kcal: 1500, health_consent_at: CONSENT })
    expect(mocks.getProfile).not.toHaveBeenCalled()
  })
})

describe('AppDataProvider saveProfile', () => {
  it('shows saved meal names and order to every screen without reloading', async () => {
    const newConfig = [
      { id: 'lunch', name: 'Late lunch', visible: true },
      { id: 'breakfast', name: 'Early breakfast', visible: true },
    ]
    mocks.updateProfile.mockResolvedValue({ target_kcal: 2000, meal_config: JSON.stringify(newConfig), visible_meals: '["lunch","breakfast"]' })
    const changes = { meal_config: newConfig, visible_meals: ['lunch', 'breakfast'] }
    renderProvider({ changes })
    await waitForLoad()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(text('meal-names')).toBe('Late lunch, Early breakfast'))
    expect(JSON.parse(text('profile') ?? '')).toEqual({ target_kcal: 2000, health_consent_at: CONSENT, meal_config: newConfig, visible_meals: ['lunch', 'breakfast'] })
    expect(mocks.updateProfile).toHaveBeenCalledWith(changes)
    expect(mocks.getProfile).toHaveBeenCalledTimes(1)
  })

  it('becomes ready once a calorie goal is saved after a failed start', async () => {
    mocks.getProfile.mockRejectedValue(new TypeError('Failed to fetch'))
    mocks.updateProfile.mockResolvedValue({ target_kcal: 1800, health_consent_at: CONSENT })
    renderProvider({ changes: { target_kcal: 1800 } })
    await waitForLoad()
    expect(text('status')).toBe('failed')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(text('status')).toBe('ready'))
  })

  it('keeps the previous profile when saving fails', async () => {
    mocks.updateProfile.mockRejectedValue(new Error('Server error (500)'))
    const onError = vi.fn()
    renderProvider({ changes: { meal_config: [] }, onError })
    await waitForLoad()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error('Server error (500)')))
    expect(text('meal-names')).toBe('Breakfast, Lunch')
  })
})

describe('AppDataProvider getConsumedForDay', () => {
  const date = '2026-10-17'
  const meals = [
    { id: 'm1', meal_date: date, meal_type: 'breakfast', recipe: { id: 'r1' }, portions_consumed: 2 },
    { id: 'm2', meal_date: date, meal_type: 'lunch', product: { id: 'p1', name: 'Oats', unit: 'g', kcal: 380, protein: 13, fat: 7, carbs: 60 }, portions_consumed: 50 },
    { id: 'm3', meal_date: date, meal_type: 'lunch', product: { id: 'p2', name: 'Egg', unit: 'pc', kcal: 70, protein: 6, fat: 5, carbs: 0.5 }, portions_consumed: 2 },
    { id: 'm4', meal_date: date, meal_type: 'breakfast', manual_kcal: '100', manual_protein: '1.5', manual_fat: '2', manual_carbs: '3' },
    { id: 'm5', meal_date: date, meal_type: 'supper', manual_kcal: 999 },
    { id: 'm6', meal_date: '2026-10-18', meal_type: 'breakfast', manual_kcal: 999 },
    { id: 'm7', meal_date: date, meal_type: 'breakfast', recipe: 'missing' },
    { id: 'm8', meal_date: date, meal_type: 'breakfast', product: 'unknown' },
    { id: 'm9', meal_date: date, meal_type: 'lunch', recipe: { id: 'r1' } },
    { id: 'm10', meal_date: date, meal_type: 'lunch', product: { id: 'p1', name: 'Oats', unit: 'g', kcal: 380, protein: 13, fat: 7, carbs: 60 } },
    { id: 'm11', meal_date: date, meal_type: 'breakfast' },
  ]

  it('adds up only meals shown in the saved meal settings for the given day', async () => {
    mocks.getProfile.mockResolvedValue({ meal_config: [...oldConfig, { id: 'supper', name: 'Supper', visible: false }], visible_meals: ['breakfast', 'lunch', 'supper'] })
    mocks.getRecipes.mockResolvedValue([{ id: 'r1', kcal: 250, protein: 10, fat: 5, carbs: 30 }])
    mocks.getMeals.mockResolvedValue(meals)
    renderProvider({ date })

    await waitFor(() => expect(JSON.parse(text('consumed') ?? '')).toEqual({ kcal: 1560, protein: 63, fat: 37.5, carbs: 184 }))
  })

  it('leaves out the given plan entry from the day totals', async () => {
    mocks.getProfile.mockResolvedValue({ visible_meals: ['breakfast'] })
    mocks.getRecipes.mockResolvedValue([])
    mocks.getMeals.mockResolvedValue([
      { id: 'm1', meal_date: date, meal_type: 'breakfast', manual_kcal: 300, manual_protein: 10 },
      { id: 'm2', meal_date: date, meal_type: 'breakfast', manual_kcal: 200, manual_protein: 5 },
    ])
    renderProvider({ date, excludedMealId: 'm1' })

    await waitFor(() => expect(JSON.parse(text('consumed') ?? '')).toEqual({ kcal: 200, protein: 5, fat: 0, carbs: 0 }))
  })

  it('counts recipes that are no longer on the recipe list with the data stored in the plan entry', async () => {
    mocks.getProfile.mockResolvedValue({ visible_meals: ['breakfast'] })
    mocks.getRecipes.mockResolvedValue([])
    mocks.getMeals.mockResolvedValue([
      { id: 'm1', meal_date: date, meal_type: 'breakfast', recipe: { id: 'deleted', kcal: 300, protein: 20, fat: 10, carbs: 30 }, portions_consumed: 2 },
    ])
    renderProvider({ date })

    await waitFor(() => expect(JSON.parse(text('consumed') ?? '')).toEqual({ kcal: 600, protein: 40, fat: 20, carbs: 60 }))
  })

  it('falls back to visible meals and then to all meals when there are no meal settings', async () => {
    mocks.getProfile.mockResolvedValue({ visible_meals: ['supper'] })
    mocks.getMeals.mockResolvedValue(meals)
    renderProvider({ date })
    await waitFor(() => expect(JSON.parse(text('consumed') ?? '')).toEqual({ kcal: 999, protein: 0, fat: 0, carbs: 0 }))
    cleanup()

    mocks.getProfile.mockResolvedValue(null)
    renderProvider({ date })
    await waitFor(() => expect(JSON.parse(text('consumed') ?? '').kcal).toBe(1809))
  })
})
