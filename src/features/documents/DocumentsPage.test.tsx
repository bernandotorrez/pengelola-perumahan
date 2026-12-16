import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentsPage } from './DocumentsPage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['warga'], rt_scopes: [] } }),
}));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> };
});

const base = {
  description: null,
  tags: [] as string[],
  access_level: 'residents' as const,
  access_roles: [] as api.DocumentItem['access_roles'],
  file_name: null,
  uploaded_by: null,
  updated_at: '2026-03-10T03:00:00+00:00',
};

const DOCS: api.DocumentItem[] = [
  {
    ...base,
    id: 'doc-1',
    folder_id: 'fold-1',
    title: 'Tata Tertib Warga 2026',
    description: 'Aturan kebersihan lingkungan',
    tags: ['peraturan', 'kebersihan'],
    current_version: 2,
    file_path: 'est-1/doc-1/aaa.pdf',
    file_name: 'tata-tertib.pdf',
    mime_type: 'application/pdf',
    size_bytes: 2048,
    doc_date: '2026-03-10',
    created_at: '2026-03-10T03:00:00+00:00',
  },
  {
    ...base,
    id: 'doc-2',
    folder_id: 'fold-2',
    title: 'Denah Perumahan',
    current_version: 1,
    file_path: 'est-1/doc-2/bbb.png',
    mime_type: 'image/png',
    size_bytes: 3 * 1024 * 1024,
    doc_date: null,
    created_at: '2026-01-05T03:00:00+00:00',
  },
  {
    ...base,
    id: 'doc-3',
    folder_id: 'fold-2',
    title: 'Rekap Iuran',
    current_version: 1,
    file_path: 'est-1/doc-3/ccc.xlsx',
    mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size_bytes: 9000,
    doc_date: null,
    created_at: '2025-12-20T03:00:00+00:00',
  },
];

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listDocumentFolders: vi.fn(async () => [
    { id: 'fold-1', estate_id: 'est-1', name: 'AD/ART & Peraturan', system_code: 'bylaws', default_access: 'residents', parent_id: null, sort_order: 3, created_at: '2026-01-01' },
    { id: 'fold-2', estate_id: 'est-1', name: 'Lainnya', system_code: 'other', default_access: 'board', parent_id: null, sort_order: 8, created_at: '2026-01-01' },
  ]),
  listDocumentYears: vi.fn(async () => [2026, 2025]),
  searchDocuments: vi.fn(async () => DOCS),
  listDocumentVersions: vi.fn(async () => [
    { id: 'v2', version: 2, file_path: 'est-1/doc-1/aaa.pdf', file_name: 'tata-tertib.pdf', mime_type: 'application/pdf', size_bytes: 2048, note: 'Revisi pasal 3', created_at: '2026-03-10T03:00:00+00:00' },
    { id: 'v1', version: 1, file_path: 'est-1/doc-1/old.pdf', file_name: 'tata-tertib-lama.pdf', mime_type: 'application/pdf', size_bytes: 1024, note: null, created_at: '2026-02-01T03:00:00+00:00' },
  ]),
  createDocumentSignedUrl: vi.fn(async (path: string) => `https://signed.test/${path}?token=abc`),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DocumentsPage />
    </QueryClientProvider>,
  );
}

describe('DocumentsPage (resident)', () => {
  let openSpy: ReturnType<typeof vi.fn>;

  let anchorClicks = 0;
  let clickedHref = '';

  beforeEach(() => {
    openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    clickedHref = '';
    anchorClicks = 0;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickedHref = this.href;
      anchorClicks += 1;
    });
    vi.mocked(api.searchDocuments).mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists documents with folder, tags, version and no management actions', async () => {
    renderPage();

    const row = (await screen.findByText('Tata Tertib Warga 2026')).closest('tr') as HTMLElement;
    expect(within(row).getByText('AD/ART & Peraturan')).toBeInTheDocument();
    expect(within(row).getByText('kebersihan')).toBeInTheDocument();
    expect(within(row).getByText(/v2 · 2 KB/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ubah /i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Arsipkan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Akses' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Tampilkan arsip' })).not.toBeInTheDocument();
  });

  it('searches with a debounced query and shows the filtered empty state', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Denah Perumahan');

    vi.mocked(api.searchDocuments).mockResolvedValueOnce([]);
    await user.type(screen.getByRole('searchbox', { name: 'Cari dokumen' }), 'kebersihan');

    await waitFor(() =>
      expect(api.searchDocuments).toHaveBeenLastCalledWith({
        query: 'kebersihan',
        folderId: undefined,
        year: undefined,
      }),
    );
    expect(await screen.findByText('Tidak ada dokumen yang cocok')).toBeInTheDocument();
  });

  it('downloads through a signed URL using the original file name', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Unduh Tata Tertib Warga 2026' }));

    await waitFor(() =>
      expect(api.createDocumentSignedUrl).toHaveBeenCalledWith('est-1/doc-1/aaa.pdf', 'tata-tertib.pdf'),
    );
    // Safari blocks window.open() once the click has been awaited (it gives a blank tab), so the file is
    // fetched by clicking a link in the current window; the signed URL is an attachment and leaves the page.
    await waitFor(() => expect(anchorClicks).toBe(1));
    expect(clickedHref).toBe('https://signed.test/est-1/doc-1/aaa.pdf?token=abc');
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('previews images in the app and offers no preview for spreadsheets', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Rekap Iuran')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pratinjau Rekap Iuran' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pratinjau Denah Perumahan' }));
    const image = await screen.findByRole('img', { name: 'Denah Perumahan' });
    expect(image).toHaveAttribute('src', 'https://signed.test/est-1/doc-2/bbb.png?token=abc');
  });

  it('shows version history and downloads an old version', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Riwayat versi Tata Tertib Warga 2026' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Revisi pasal 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Terbaru')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Unduh versi 1' }));
    await waitFor(() =>
      expect(api.createDocumentSignedUrl).toHaveBeenCalledWith('est-1/doc-1/old.pdf', 'tata-tertib-lama.pdf'),
    );
  });

  it('does not offer version history for single-version documents', async () => {
    renderPage();
    await screen.findByText('Denah Perumahan');
    expect(screen.queryByRole('button', { name: 'Riwayat versi Denah Perumahan' })).not.toBeInTheDocument();
  });
});
