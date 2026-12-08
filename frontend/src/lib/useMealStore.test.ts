import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useMealStore } from './useMealStore'

const api = vi.hoisted(() => ({ getRange: vi.fn(), recent: vi.fn() }))

vi.mock('./apiClient', () => ({ api: { meals: api } }))

const meal = (id: string, meal_date: string) => ({ id, meal_date })
const onLoad = vi.fn()
let userId: string | null = 'user-1'
const isCurrentUser = (id: string) => id === userId

function renderStore() {
  return renderHook(({ id }) => useMealStore(id, isCurrentUser, onLoad), { initialProps: { id: 'user-1' as string | null } }).result
}

const ids = (meals: { id: string }[]) => meals.map(({ id }) => id).sort()

function deferred() {
  let resolve: (meals: unknown[]) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12) })
  userId = 'user-1'
  api.getRange.mockResolvedValue([])
  api.recent.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('useMealStore', () => {
  it('starts with the three weeks around today', async () => {
    api.getRange.mockResolvedValue([meal('m1', '2026-10-14'), meal('outside', '2025-01-01')])
    const store = renderStore()
    expect(store.current.mealDays.statusOf('2026-10-14')).toBe('loading')

    await act(() => store.current.refreshMeals())

    expect(api.getRange.mock.calls).toEqual([['2026-10-07', '2026-10-27']])
    expect(ids(store.current.userMeals)).toEqual(['m1'])
    expect(store.current.mealDays.statusOf('2026-10-27')).toBe('loaded')
    expect(store.current.mealDays.statusOf('2026-10-28')).toBe('loading')
    expect(onLoad).toHaveBeenLastCalledWith(true)
  })

  it('loads only the days that are missing and keeps the rest', async () => {
    api.getRange.mockResolvedValueOnce([meal('m1', '2026-10-27')])
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    api.getRange.mockResolvedValueOnce([meal('m2', '2026-10-29')])

    await act(() => store.current.mealDays.load('2026-10-21', '2026-10-30'))
    await act(() => store.current.mealDays.load('2026-10-21', '2026-10-30'))

    expect(api.getRange.mock.calls.slice(1)).toEqual([['2026-10-28', '2026-10-30']])
    expect(ids(store.current.userMeals)).toEqual(['m1', 'm2'])
  })

  it('refreshes every loaded day, with separate requests for distant weeks', async () => {
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    await act(() => store.current.mealDays.load('2025-01-01', '2025-01-02'))
    api.getRange.mockClear()

    await act(() => store.current.refreshMeals())

    expect(api.getRange.mock.calls).toEqual([['2025-01-01', '2025-01-02'], ['2026-10-07', '2026-10-27']])
  })

  it('replaces the meals of refreshed days, also when an older answer arrives later', async () => {
    const older = deferred()
    api.getRange.mockReturnValueOnce(older.promise)
    const store = renderStore()
    act(() => { void store.current.mealDays.load('2026-12-01', '2026-12-01') })
    api.getRange.mockImplementation(async (from: string) => (from === '2026-12-01' ? [meal('new', '2026-12-01')] : []))

    await act(() => store.current.refreshMeals())
    await act(async () => older.resolve([meal('old', '2026-12-01')]))

    expect(ids(store.current.userMeals)).toEqual(['new'])
  })

  it('reports failed days and loads them again on retry', async () => {
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    api.getRange.mockRejectedValueOnce(new Error('down'))
    await act(() => store.current.mealDays.load('2026-11-01', '2026-11-02'))
    expect(store.current.mealDays.statusOf('2026-11-02')).toBe('failed')
    expect(onLoad).toHaveBeenLastCalledWith(false)
    api.getRange.mockResolvedValueOnce([meal('m1', '2026-11-02')])

    await act(() => store.current.mealDays.retry())

    expect(api.getRange).toHaveBeenLastCalledWith('2026-11-01', '2026-11-02')
    expect(store.current.mealDays.statusOf('2026-11-02')).toBe('loaded')
    expect(ids(store.current.userMeals)).toEqual(['m1'])
  })

  it('keeps loaded days when refreshing them fails', async () => {
    api.getRange.mockResolvedValueOnce([meal('m1', '2026-10-14')])
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    api.getRange.mockRejectedValueOnce(new Error('down'))

    await act(() => store.current.refreshMeals())

    expect(ids(store.current.userMeals)).toEqual(['m1'])
    expect(store.current.mealDays.statusOf('2026-10-14')).toBe('loaded')
  })

  it('joins recently used items with the loaded days and keeps them when refreshing fails', async () => {
    api.getRange.mockResolvedValue([meal('m1', '2026-10-14')])
    api.recent.mockResolvedValueOnce([{ created_at: '2025-01-01T10:00:00Z', recipe: { id: 'r1' } }])
    api.recent.mockRejectedValueOnce(new Error('down'))
    const store = renderStore()

    await act(() => store.current.refreshMeals())
    await act(() => store.current.refreshMeals())

    expect(store.current.mealHistory).toEqual([{ created_at: '2025-01-01T10:00:00Z', recipe: { id: 'r1' } }, meal('m1', '2026-10-14')])
  })

  it('reports missing history until it loads for the first time, without failing the plan', async () => {
    api.recent.mockRejectedValueOnce(new Error('down'))
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    expect(store.current.mealHistoryFailed).toBe(true)
    expect(store.current.mealDays.statusOf('2026-10-14')).toBe('loaded')
    expect(onLoad).not.toHaveBeenCalledWith(false)
    api.getRange.mockClear()

    await act(() => store.current.refreshMealHistory())
    expect(store.current.mealHistoryFailed).toBe(false)
    expect(api.getRange).not.toHaveBeenCalled()

    api.recent.mockRejectedValueOnce(new Error('down'))
    await act(() => store.current.refreshMealHistory())
    expect(store.current.mealHistoryFailed).toBe(false)
  })

  it('ignores an older list of recent items that arrives later', async () => {
    const older = deferred()
    api.recent.mockReturnValueOnce(older.promise).mockResolvedValueOnce([{ recipe: { id: 'new' } }])
    const store = renderStore()
    act(() => { void store.current.refreshMeals() })
    await act(() => store.current.refreshMeals())

    await act(async () => older.resolve([{ recipe: { id: 'old' } }]))

    expect(store.current.mealHistory).toEqual([{ recipe: { id: 'new' } }])
  })

  it('forgets everything after a reset and ignores answers meant for the previous user', async () => {
    const late = deferred()
    const lateRecent = deferred()
    const store = renderStore()
    await act(() => store.current.refreshMeals())
    api.getRange.mockReturnValueOnce(late.promise)
    api.recent.mockReturnValueOnce(lateRecent.promise)
    act(() => { void store.current.refreshMeals() })
    userId = 'user-2'
    act(() => store.current.resetMeals())

    await act(async () => {
      late.resolve([meal('m1', '2026-10-14')])
      lateRecent.resolve([{ recipe: { id: 'r1' } }])
    })

    expect(store.current.mealHistory).toEqual([])
    expect(store.current.mealDays.statusOf('2026-10-14')).toBe('loading')
  })

  it('loads nothing without a user or for a broken date', async () => {
    const { result, rerender } = renderHook(({ id }) => useMealStore(id, isCurrentUser, onLoad), { initialProps: { id: 'user-1' as string | null } })
    await act(() => result.current.mealDays.load('broken', '2026-10-14'))
    rerender({ id: null })
    await act(() => result.current.refreshMeals())
    await act(() => result.current.mealDays.load('2026-10-14', '2026-10-14'))

    expect(api.getRange).not.toHaveBeenCalled()
    expect(api.recent).not.toHaveBeenCalled()
  })
})
