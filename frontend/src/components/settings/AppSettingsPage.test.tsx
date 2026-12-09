import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppSettingsPage } from './AppSettingsPage';
import { getLanguage } from '../../i18n';
import { readHeightUnit } from './settingsFormat';

const renderPage = () => render(<MemoryRouter><AppSettingsPage depth={1} onBack={vi.fn()} /></MemoryRouter>);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('AppSettingsPage', () => {
  it('links to the privacy policy', () => {
    renderPage();

    expect(screen.getByRole('link', { name: 'Polityka prywatności' }).getAttribute('href')).toBe('/privacy');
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
