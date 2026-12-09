export const ONBOARDING_DRAFT_KEY = 'mp_onboarding_draft';

export function clearOnboardingDraft(): void {
  try {
    localStorage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    return;
  }
}
