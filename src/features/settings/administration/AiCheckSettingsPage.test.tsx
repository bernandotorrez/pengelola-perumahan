import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aiApi from '@/features/billing/aiProofApi';
import { AiCheckSettingsPage } from './AiCheckSettingsPage';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  };
});

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/features/billing/aiProofApi', () => ({
  getAiCheckSettings: vi.fn(),
  setAiCheckSettings: vi.fn(async () => undefined),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AiCheckSettingsPage />
    </QueryClientProvider>,
  );
}

describe('AiCheckSettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiApi.getAiCheckSettings).mockResolvedValue({
      enabled: false,
      model: 'gemini/gemini-3.1-flash-lite',
      key_hint: '1234',
      has_key: true,
    });
  });

  it('shows only a masked key hint and never fills the key field', async () => {
    renderPage();
    expect(await screen.findByText(/Terpasang/)).toHaveTextContent('••••1234');
    expect(screen.getByLabelText('Kunci API ai.sumopod.com')).toHaveValue('');
  });

  it('shows an error instead of an empty form when the settings cannot be loaded', async () => {
    vi.mocked(aiApi.getAiCheckSettings).mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText('Pengaturan tidak dapat dimuat.')).toBeInTheDocument();
    expect(screen.queryByText('Belum ada kunci')).not.toBeInTheDocument();
  });

  it('warns that the receipt images go to a third party', async () => {
    renderPage();
    expect(await screen.findByText(/dikirim ke ai\.sumopod\.com/)).toBeInTheDocument();
  });

  it('cannot be switched on without a key', async () => {
    vi.mocked(aiApi.getAiCheckSettings).mockResolvedValue({
      enabled: false,
      model: 'gemini/gemini-3.1-flash-lite',
      key_hint: null,
      has_key: false,
    });
    const user = userEvent.setup();
    renderPage();
    const toggle = await screen.findByRole('switch', { name: 'Aktifkan pengecekan AI' });
    expect(toggle).toBeDisabled();
    await user.type(screen.getByLabelText('Kunci API ai.sumopod.com'), 'sk-baru-12345678');
    expect(toggle).toBeEnabled();
  });

  it('saves the switch and a new key together', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Terpasang/);
    await user.click(screen.getByRole('switch', { name: 'Aktifkan pengecekan AI' }));
    await user.type(screen.getByLabelText('Kunci API ai.sumopod.com'), 'sk-baru-12345678');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(aiApi.setAiCheckSettings).toHaveBeenCalledWith({
        enabled: true,
        model: 'gemini/gemini-3.1-flash-lite',
        apiKey: 'sk-baru-12345678',
      }),
    );
  });

  it('keeps the stored key when only the switch changes', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Terpasang/);
    await user.click(screen.getByRole('switch', { name: 'Aktifkan pengecekan AI' }));
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(aiApi.setAiCheckSettings).toHaveBeenCalledTimes(1));
    expect(aiApi.setAiCheckSettings).toHaveBeenCalledWith({
      enabled: true,
      model: 'gemini/gemini-3.1-flash-lite',
      apiKey: undefined,
    });
  });

  it('removes the key after confirmation and switches the feature off', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/Terpasang/);
    await user.click(screen.getByRole('button', { name: 'Hapus kunci' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Hapus' }));
    await waitFor(() =>
      expect(aiApi.setAiCheckSettings).toHaveBeenCalledWith({
        enabled: false,
        model: 'gemini/gemini-3.1-flash-lite',
        apiKey: '',
      }),
    );
  });
});
