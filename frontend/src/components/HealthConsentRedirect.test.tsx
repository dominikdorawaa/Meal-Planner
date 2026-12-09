import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HealthConsentRedirect } from './HealthConsentRedirect';
import type { ProfileStatus } from '../lib/AppDataContext';

const appData = vi.hoisted(() => ({ profileStatus: 'ready' as ProfileStatus }));

vi.mock('../lib/AppDataContext', () => ({
  useAppData: () => appData,
}));

function Where() {
  return <p>at {useLocation().pathname}</p>;
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <HealthConsentRedirect />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  appData.profileStatus = 'ready';
});

describe('HealthConsentRedirect', () => {
  it.each(['/', '/recipes', '/profile', '/cart'])('asks for consent from %s when the plan has no consent', path => {
    appData.profileStatus = 'needsConsent';
    open(path);

    expect(screen.getByText('at /health-consent')).toBeTruthy();
  });

  it.each(['/health-consent', '/privacy'])('lets the user stay on %s', path => {
    appData.profileStatus = 'needsConsent';
    open(path);

    expect(screen.getByText(`at ${path}`)).toBeTruthy();
  });

  it.each(['ready', 'loading', 'needsOnboarding', 'failed'] as const)('does nothing when the profile is %s', status => {
    appData.profileStatus = status;
    open('/recipes');

    expect(screen.getByText('at /recipes')).toBeTruthy();
  });
});
