import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { INSTALL_DISMISSED_KEY } from '@/features/pwa/useInstallPrompt';
import { InstallAppPrompt } from './InstallAppPrompt';

function installEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = vi.fn(() => Promise.resolve());
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome }) });
  return { event, prompt };
}

function fire(event: Event) {
  act(() => {
    window.dispatchEvent(event);
  });
}

function stubDisplayMode(standalone: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: standalone, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

const TITLE = 'Pasang SatuPagar di perangkat Anda';

describe('install app prompt', () => {
  beforeEach(() => {
    localStorage.clear();
    stubDisplayMode(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stays hidden until the browser says the app can be installed', () => {
    render(<InstallAppPrompt />);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('offers the browser install dialog and hides after accepting', async () => {
    render(<InstallAppPrompt />);
    const { event, prompt } = installEvent();
    fire(event);
    expect(event.defaultPrevented).toBe(true);

    await userEvent.click(await screen.findByRole('button', { name: 'Pasang' }));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('remembers "Nanti" and stays quiet on the next visit', async () => {
    const first = render(<InstallAppPrompt />);
    fire(installEvent().event);
    await userEvent.click(await screen.findByRole('button', { name: 'Nanti' }));
    expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).not.toBeNull();
    first.unmount();

    render(<InstallAppPrompt />);
    fire(installEvent().event);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('does not show inside the installed app', () => {
    stubDisplayMode(true);
    render(<InstallAppPrompt />);
    fire(installEvent().event);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
