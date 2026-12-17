import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as finance from '@/features/finance/api';
import { hasIplBillsForPeriod } from './api';
import { IssueScheduleCard } from './IssueScheduleCard';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({ hasIplBillsForPeriod: vi.fn(async () => false) }));
vi.mock('@/features/finance/api', () => ({
  getFinanceSettings: vi.fn(),
  updateFinanceSettings: vi.fn(async () => undefined),
}));

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <IssueScheduleCard />
    </QueryClientProvider>,
  );
}

describe('IssueScheduleCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Only the date is faked, so timers and promises behave normally.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T05:00:00Z')); // 12:00 in Jakarta
    vi.mocked(hasIplBillsForPeriod).mockResolvedValue(false);
    vi.mocked(finance.getFinanceSettings).mockResolvedValue({
      ipl_issue_day: 25,
      ipl_due_day: 28,
      ipl_auto_issue: true,
    } as never);
  });
  afterEach(() => vi.useRealTimers());

  it('shows the saved schedule with a preview of the next issue', async () => {
    renderCard();
    expect(await screen.findByLabelText('Tanggal terbit')).toHaveValue('25');
    expect(screen.getByRole('switch', { name: 'Terbitkan otomatis' })).toBeChecked();
    expect(
      screen.getByText('Tagihan Desember 2026 terbit otomatis 25 Desember 2026, jatuh tempo 28 Desember 2026.'),
    ).toBeInTheDocument();
  });

  it('updates the preview and saves a new issue day', async () => {
    vi.mocked(hasIplBillsForPeriod).mockResolvedValue(true);
    const user = userEvent.setup();
    renderCard();
    await user.selectOptions(await screen.findByLabelText('Tanggal terbit'), '5');
    expect(
      screen.getByText('Tagihan Januari 2027 terbit otomatis 5 Januari 2027, jatuh tempo 28 Januari 2027.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan Jadwal' }));
    await waitFor(() =>
      expect(finance.updateFinanceSettings).toHaveBeenCalledWith({ ipl_issue_day: 5, ipl_auto_issue: true }),
    );
    expect(toast.success).toHaveBeenCalledWith('Jadwal terbit disimpan.');
  });

  it('asks only for December bills of this month and never promises a run that would issue nothing', async () => {
    vi.mocked(hasIplBillsForPeriod).mockResolvedValue(true);
    renderCard();
    expect(
      await screen.findByText('Tagihan Januari 2027 terbit otomatis 25 Januari 2027, jatuh tempo 28 Januari 2027.'),
    ).toBeInTheDocument();
    expect(hasIplBillsForPeriod).toHaveBeenCalledWith('2026-12-01');
  });

  it('warns when the issue day is already behind us and this month was never issued', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.selectOptions(await screen.findByLabelText('Tanggal terbit'), '5');
    expect(
      await screen.findByText(/Tagihan Desember 2026 belum terbit dan tanggal 5 sudah lewat/),
    ).toBeInTheDocument();
  });

  it('does not let the form change while saving', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(finance.updateFinanceSettings).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: 'Simpan Jadwal' }));
    expect(screen.getByLabelText('Tanggal terbit')).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Terbitkan otomatis' })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByLabelText('Tanggal terbit')).toBeEnabled());
  });

  it('can switch automatic issuing off and says bills are then issued by hand', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('switch', { name: 'Terbitkan otomatis' }));
    expect(screen.getByText(/Penerbitan otomatis mati/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan Jadwal' }));
    await waitFor(() =>
      expect(finance.updateFinanceSettings).toHaveBeenCalledWith({ ipl_issue_day: 25, ipl_auto_issue: false }),
    );
  });

  it('issues next month\'s bills when the issue day is after the due day (open on the 26th, due on the 1st)', async () => {
    vi.mocked(finance.getFinanceSettings).mockResolvedValue({
      ipl_issue_day: 26,
      ipl_due_day: 1,
      ipl_auto_issue: true,
    } as never);
    renderCard();
    expect(
      await screen.findByText('Tagihan Januari 2027 terbit otomatis 26 Desember 2026, jatuh tempo 1 Januari 2027.'),
    ).toBeInTheDocument();
    // the bills a run on the 26th would issue are January's, so that is the month to look for
    expect(hasIplBillsForPeriod).toHaveBeenCalledWith('2027-01-01');
    expect(screen.getByRole('button', { name: 'Simpan Jadwal' })).toBeEnabled();
  });

  it('moves on to the following month once those next-month bills exist', async () => {
    vi.mocked(finance.getFinanceSettings).mockResolvedValue({
      ipl_issue_day: 26,
      ipl_due_day: 1,
      ipl_auto_issue: true,
    } as never);
    vi.mocked(hasIplBillsForPeriod).mockResolvedValue(true);
    renderCard();
    expect(
      await screen.findByText('Tagihan Februari 2027 terbit otomatis 26 Januari 2027, jatuh tempo 1 Februari 2027.'),
    ).toBeInTheDocument();
  });

  it('lets an issue day after the due day be chosen and saved', async () => {
    vi.mocked(finance.getFinanceSettings).mockResolvedValue({
      ipl_issue_day: 1,
      ipl_due_day: 10,
      ipl_auto_issue: true,
    } as never);
    vi.mocked(hasIplBillsForPeriod).mockResolvedValue(true);
    const user = userEvent.setup();
    renderCard();
    await user.selectOptions(await screen.findByLabelText('Tanggal terbit'), '20');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan Jadwal' }));
    await waitFor(() =>
      expect(finance.updateFinanceSettings).toHaveBeenCalledWith({ ipl_issue_day: 20, ipl_auto_issue: true }),
    );
  });

  it('shows what the server said when saving fails', async () => {
    const user = userEvent.setup();
    vi.mocked(finance.updateFinanceSettings).mockRejectedValueOnce({
      code: 'P0001',
      message: 'finance.insufficient_permission',
    });
    renderCard();
    await user.selectOptions(await screen.findByLabelText('Tanggal terbit'), '26');
    await user.click(screen.getByRole('button', { name: 'Simpan Jadwal' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Izin keuangan Anda tidak mencukupi')),
    );
  });
});
