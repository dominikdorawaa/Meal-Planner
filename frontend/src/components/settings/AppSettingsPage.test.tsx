import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppSettingsPage } from './AppSettingsPage';
import { getLanguage } from '../../i18n';
import { readHeightUnit } from './settingsFormat';

const mocks = vi.hoisted(() => ({
  withdrawHealthConsent: vi.fn(),
  applyProfile: vi.fn(),
  navigate: vi.fn(),
  profile: null as Record<string, unknown> | null,
}));

vi.mock('../../lib/apiClient', () => ({
  api: { profile: { withdrawHealthConsent: mocks.withdrawHealthConsent } },
}));

vi.mock('../../lib/AppDataContext', () => ({
  useAppData: () => ({ profile: mocks.profile, applyProfile: mocks.applyProfile }),
}));

vi.mock('react-router-dom', async importOriginal => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mocks.navigate,
}));

const renderPage = () => render(<MemoryRouter><AppSettingsPage depth={1} onBack={vi.fn()} /></MemoryRouter>);

beforeEach(() => {
  mocks.profile = { target_kcal: 2000, health_consent_at: '2026-12-09T10:00:00Z' };
  mocks.withdrawHealthConsent.mockResolvedValue({ target_kcal: null, health_consent_at: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('AppSettingsPage', () => {
  it('links to the privacy policy', () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Polityka prywatności/ }));

    expect(mocks.navigate).toHaveBeenCalledWith('/privacy');
  });

  it('shows when the health data consent was given', () => {
    renderPage();

    expect(screen.getByText('Zgoda na dane o zdrowiu')).toBeTruthy();
    expect(screen.getByText('Udzielona 9 grudnia 2026')).toBeTruthy();
  });

  it('hides the consent rows when there is no consent', () => {
    mocks.profile = { target_kcal: 2000, health_consent_at: null };
    renderPage();

    expect(screen.queryByText('Zgoda na dane o zdrowiu')).toBeNull();
    expect(screen.queryByRole('button', { name: /Wycofaj zgodę/ })).toBeNull();
  });

  it('withdraws the consent after confirmation and goes back to the setup', async () => {
    localStorage.setItem('mp_onboarding_draft', JSON.stringify({ step: 'result', healthConsent: true }));
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Wycofaj zgodę na dane o zdrowiu/ }));
    const sheet = within(screen.getByRole('alertdialog'));
    expect(sheet.getByText('Wycofać zgodę na dane o zdrowiu?')).toBeTruthy();
    await act(async () => {
      fireEvent.click(sheet.getByRole('button', { name: 'Wycofaj zgodę' }));
    });

    expect(mocks.withdrawHealthConsent).toHaveBeenCalledOnce();
    expect(mocks.applyProfile).toHaveBeenCalledWith({ target_kcal: null, health_consent_at: null });
    expect(localStorage.getItem('mp_onboarding_draft')).toBeNull();
    expect(mocks.navigate).toHaveBeenCalledWith('/onboarding');
  });

  it('keeps the consent when the confirmation is cancelled', () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Wycofaj zgodę na dane o zdrowiu/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Anuluj' }));

    expect(mocks.withdrawHealthConsent).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('tells the user when withdrawing the consent fails', async () => {
    mocks.withdrawHealthConsent.mockRejectedValue(new Error('Server error (500)'));
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Wycofaj zgodę na dane o zdrowiu/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Wycofaj zgodę' }));
    });

    expect(screen.getByRole('alert').textContent).toBe('Nie udało się wycofać zgody. Spróbuj ponownie.');
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.applyProfile).not.toHaveBeenCalled();
  });

  it('remembers the chosen height unit', () => {
    renderPage();

    fireEvent.click(screen.getByRole('radio', { name: 'Stopy i cale (ft, in)' }));

    expect(readHeightUnit()).toBe('ft');
    expect(screen.getByRole('radio', { name: 'Stopy i cale (ft, in)' }).getAttribute('aria-checked')).toBe('true');
  });

  it('shows English as the app language when the device language was English', () => {
    localStorage.setItem('mp_language', 'en');
    renderPage();

    const select = screen.getByRole('combobox', { name: 'App' }) as HTMLSelectElement;

    expect(select.value).toBe('en');
    expect(select.selectedOptions[0].textContent).toBe('English');
  });

  it('offers only Polish for the product database', () => {
    renderPage();

    const options = Array.from((screen.getByRole('combobox', { name: 'Baza produktów' }) as HTMLSelectElement).options);

    expect(options.map(option => option.value)).toEqual(['pl']);
  });

  it('saves English when chosen as the app language', () => {
    renderPage();

    fireEvent.change(screen.getByRole('combobox', { name: 'Aplikacja' }), { target: { value: 'en' } });

    expect(getLanguage()).toBe('en');
  });

  it('saves the chosen app and product language', () => {
    renderPage();

    fireEvent.change(screen.getByRole('combobox', { name: 'Aplikacja' }), { target: { value: 'pl' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Baza produktów' }), { target: { value: 'pl' } });

    expect(getLanguage()).toBe('pl');
    expect(localStorage.getItem('mp_language')).toBe('pl');
  });
});
