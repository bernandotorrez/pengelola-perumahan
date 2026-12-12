import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';
import { renderWithRouter } from '@/test/renderWithRouter';

describe('RouteFocus and PageHeader', () => {
  it('moves focus to h1 and updates document.title on navigation', async () => {
    const { router } = renderWithRouter(null, {
      path: '/',
      extraRoutes: {
        '/': () => (
          <main id="main">
            <PageHeader title="Beranda" />
          </main>
        ),
        '/info': () => (
          <main id="main">
            <PageHeader title="Info" />
          </main>
        ),
      },
    });

    await screen.findByRole('heading', { level: 1, name: 'Beranda' });

    await act(async () => {
      await router.navigate({ to: '/info' });
    });

    await waitFor(() => {
      const heading = screen.getByRole('heading', { level: 1, name: 'Info' });
      expect(heading).toHaveFocus();
      expect(document.title).toBe('Info — SatuPagar');
    });
  });
});
