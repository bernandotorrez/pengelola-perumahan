import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppearanceProvider, useAppearance } from './useAppearance';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: null }),
}));

function AppearanceProbe() {
  const { theme, textScale, resolvedTheme, setTheme, setTextScale } = useAppearance();
  return (
    <div>
      <span data-testid="state">{`${theme}|${resolvedTheme}|${textScale}`}</span>
      <button type="button" onClick={() => setTheme('dark')}>
        Dark
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        Light
      </button>
      <button type="button" onClick={() => setTextScale(1.25)}>
        Large
      </button>
    </div>
  );
}

describe('AppearanceProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.removeProperty('--text-scale');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts in light mode on devices that prefer dark mode', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
    render(
      <AppearanceProvider>
        <AppearanceProbe />
      </AppearanceProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('light|light|1');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('persists theme and textScale in localStorage and DOM attributes', async () => {
    const user = userEvent.setup();
    render(
      <AppearanceProvider>
        <AppearanceProbe />
      </AppearanceProvider>,
    );

    expect(screen.getByTestId('state')).toHaveTextContent('light|light|1');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Dark' }));
    await user.click(screen.getByRole('button', { name: 'Large' }));

    expect(screen.getByTestId('state')).toHaveTextContent('dark|dark|1.25');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.25');
    expect(window.localStorage.getItem('wk.appearance')).toBe(
      JSON.stringify({ theme: 'dark', textScale: 1.25 }),
    );
  });

  it('hydrates stored settings on mount', () => {
    window.localStorage.setItem(
      'wk.appearance',
      JSON.stringify({ theme: 'dark', textScale: 1.125 }),
    );
    render(
      <AppearanceProvider>
        <AppearanceProbe />
      </AppearanceProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('dark|dark|1.125');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.125');
  });
});
