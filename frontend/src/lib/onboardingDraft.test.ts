import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearOnboardingDraft, ONBOARDING_DRAFT_KEY } from './onboardingDraft';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('clearOnboardingDraft', () => {
  it('removes the saved onboarding progress', () => {
    localStorage.setItem(ONBOARDING_DRAFT_KEY, '{"healthConsent":true}');

    clearOnboardingDraft();

    expect(localStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
  });

  it('ignores a browser that blocks storage', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => clearOnboardingDraft()).not.toThrow();
  });
});
