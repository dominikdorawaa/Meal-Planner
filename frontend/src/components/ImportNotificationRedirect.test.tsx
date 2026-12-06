import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { ImportNotificationRedirect } from './ImportNotificationRedirect';
import { clearPushStubs, stubPush } from '../lib/pushFixtures';

function Screen() {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>{`${pathname}${search} ${state?.importId ?? ''}`.trim()}</button>;
}

function renderAt(path: string) {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <ImportNotificationRedirect />
        <Screen />
      </MemoryRouter>
    </StrictMode>
  );
}

afterEach(() => {
  cleanup();
  clearPushStubs();
});

describe('ImportNotificationRedirect', () => {
  it('opens the linked import with the recipe list behind it', async () => {
    renderAt('/recipes?import=job-1');

    fireEvent.click(await screen.findByText('/import-recipe job-1'));

    expect(await screen.findByText('/recipes')).toBeTruthy();
  });

  it('opens the import when a notification is tapped in the running app', async () => {
    const { sendMessage, listeners } = stubPush('granted');
    const { unmount } = renderAt('/cart');

    const port = { postMessage: vi.fn() };

    act(() => sendMessage({ type: 'something-else', importId: 'job-2' }, [port]));
    expect(port.postMessage).not.toHaveBeenCalled();
    expect(screen.getByText('/cart')).toBeTruthy();
    act(() => sendMessage({ type: 'open-recipe-import', importId: 'job-2' }, [port]));
    expect(port.postMessage).toHaveBeenCalledOnce();

    expect(await screen.findByText('/import-recipe job-2')).toBeTruthy();
    unmount();
    expect(listeners.size).toBe(0);
  });
});
