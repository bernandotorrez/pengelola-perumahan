import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PullToRefresh } from './PullToRefresh';

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(installed = true) {
  vi.stubGlobal('matchMedia', () => ({ matches: installed }));
  const client = new QueryClient();
  const refresh = vi.spyOn(client, 'refetchQueries');
  render(
    <QueryClientProvider client={client}>
      <main><PullToRefresh /><textarea defaultValue="Draf" /></main>
    </QueryClientProvider>,
  );
  return { refresh, main: screen.getByRole('main') };
}

function drag(target: HTMLElement, y: number, x = 0) {
  fireEvent.touchStart(target, { touches: [{ clientX: 0, clientY: 0 }] });
  fireEvent.touchMove(target, { touches: [{ clientX: x, clientY: y }], cancelable: true });
}

it('refreshes active queries on release and keeps the draft', async () => {
  const { refresh, main } = setup();
  drag(main, 100);
  expect(screen.getByRole('status')).toHaveTextContent('Lepaskan');
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.touchEnd(main);
  await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('textbox')).toHaveValue('Draf');
});

it('ignores short, horizontal, cancelled, field and scrolled gestures', () => {
  const { refresh, main } = setup();
  drag(main, 30);
  fireEvent.touchEnd(main);
  drag(main, 90, 150);
  fireEvent.touchEnd(main);
  drag(main, 100);
  fireEvent.touchCancel(main);
  fireEvent.touchEnd(main);
  drag(screen.getByRole('textbox'), 100);
  fireEvent.touchEnd(main);
  vi.stubGlobal('scrollY', 20);
  drag(main, 100);
  fireEvent.touchEnd(main);
  expect(refresh).not.toHaveBeenCalled();
});

it('leaves browser gestures alone outside installed mode', () => {
  const { refresh, main } = setup(false);
  drag(main, 100);
  fireEvent.touchEnd(main);
  expect(refresh).not.toHaveBeenCalled();
});
