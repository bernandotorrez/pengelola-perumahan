import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EventDirectoryPage } from './EventDirectoryPage';
import { listEvents } from './api';
import { localDate, localToIso } from './calendar';

vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'estate' }, session: { user: { id: 'resident' } } }),
}));
vi.mock('./api', () => ({
  getEventTimezone: async () => 'Asia/Jakarta',
  listEvents: vi.fn<typeof listEvents>().mockResolvedValue([]),
}));

it('fetches the selected day again even when the same date is tapped', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><EventDirectoryPage /></QueryClientProvider>);

  const calendar = await screen.findByRole('table');
  const today = within(calendar).getByRole('button', { current: 'date' });
  expect(today).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => expect(listEvents).toHaveBeenCalledTimes(1));

  fireEvent.click(today);
  await waitFor(() => expect(listEvents).toHaveBeenCalledTimes(2));

  const localToday = localDate(new Date(), 'Asia/Jakarta');
  const targetDay = localToday.endsWith('-01') ? '02' : '01';
  const other = within(calendar).getByRole('button', { name: new RegExp(`\\b0?${Number(targetDay)}\\b`) });
  fireEvent.click(other);
  await waitFor(() => expect(listEvents).toHaveBeenCalledTimes(3));
  expect(other).toHaveAttribute('aria-pressed', 'true');

  const options = vi.mocked(listEvents).mock.lastCall?.[1];
  const localMonth = localToday.slice(0, 7);
  expect(options).toMatchObject({
    activeOnly: true,
    from: localToIso(`${localMonth}-${targetDay}T00:00`, 'Asia/Jakarta'),
  });
});
