import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { notifyRecipeImportsChanged, useRecipeImportJob, useRecipeImportJobs } from './recipeImportJobs';
import { ApiError } from './apiClient';
import type { RecipeImportJob } from './recipeImport';

const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));

vi.mock('./apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('./apiClient')>()),
  api: { recipeImports: { list: mocks.list, get: mocks.get } },
}));

const RUNNING: RecipeImportJob = { id: 'job-1', status: 'READING', recipes: [], error: null, created_at: '2026-12-06T10:00:00Z' };
const READY: RecipeImportJob = { ...RUNNING, status: 'READY' };

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('useRecipeImportJobs', () => {
  it('keeps checking running imports after a failed check', async () => {
    mocks.list
      .mockResolvedValueOnce({ imports: [RUNNING], quota: null })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ imports: [READY], quota: null });
    const { result } = renderHook(() => useRecipeImportJobs());
    await waitFor(() => expect(result.current.jobs).toEqual([RUNNING]));

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    await waitFor(() => expect(result.current.jobs).toEqual([READY]));
    expect(mocks.list).toHaveBeenCalledTimes(3);
  });

  it('reloads when an import was started elsewhere', async () => {
    mocks.list.mockResolvedValueOnce({ imports: [], quota: null }).mockResolvedValue({ imports: [READY], quota: null });
    const { result } = renderHook(() => useRecipeImportJobs());
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));

    act(() => notifyRecipeImportsChanged());

    await waitFor(() => expect(result.current.jobs).toEqual([READY]));
  });
});

describe('useRecipeImportJob', () => {
  it('keeps checking after a failed check until the import finishes', async () => {
    const onFinished = vi.fn();
    mocks.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(READY);
    const { result } = renderHook(() => useRecipeImportJob('job-1', onFinished));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    await waitFor(() => expect(onFinished).toHaveBeenCalledWith(READY));
    expect(result.current.job).toEqual(READY);
  });

  it('stops checking an import that no longer exists', async () => {
    mocks.get.mockRejectedValue(new ApiError('Not found', 404));
    const { result } = renderHook(() => useRecipeImportJob('job-1', vi.fn()));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));

    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });

    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(result.current.job).toBeNull();
  });
});
