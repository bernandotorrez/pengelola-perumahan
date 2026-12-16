import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentFolderRow, DocumentItem } from '@/features/documents/api';
import { groupContractDocuments } from './contractDocuments';
import { ContractsPanel } from './ContractsPanel';
import * as api from './api';
import * as documents from '@/features/documents/api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 },
    session: { user: { id: 'user-1' } },
  }),
}));

const folder = (id: string, name: string, code: string, sort: number): DocumentFolderRow => ({
  id,
  estate_id: 'est-1',
  name,
  system_code: code,
  default_access: 'board',
  parent_id: null,
  sort_order: sort,
  created_at: '2026-01-01',
});
const FOLDERS = [
  folder('f-bylaws', 'AD/ART & Peraturan', 'bylaws', 1),
  folder('f-contracts', 'Kontrak Vendor', 'contracts', 7),
  folder('f-empty', 'Formulir', 'forms', 9),
];
const doc = (id: string, title: string, folderId: string): DocumentItem => ({
  id,
  folder_id: folderId,
  title,
  description: null,
  tags: [],
  access_level: 'board',
  access_roles: [],
  current_version: 1,
  file_path: `est-1/${id}/a.pdf`,
  file_name: `${title}.pdf`,
  mime_type: 'application/pdf',
  size_bytes: 10,
  doc_date: null,
  uploaded_by: null,
  created_at: '2026-01-01T00:00:00+00:00',
  updated_at: '2026-01-01T00:00:00+00:00',
});
const DOCS = [
  doc('d-1', 'Tata Tertib', 'f-bylaws'),
  doc('d-2', 'Kontrak Kebersihan 2026', 'f-contracts'),
  doc('d-3', 'Addendum Kebersihan', 'f-contracts'),
];

vi.mock('@/features/documents/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/documents/api')>()),
  listDocumentFolders: vi.fn(async () => FOLDERS),
  searchDocuments: vi.fn(async () => DOCS),
  createDocumentSignedUrl: vi.fn(async (path: string) => `https://signed.test/${path}`),
}));

const CONTRACT = {
  id: 'c-1',
  estate_id: 'est-1',
  vendor_id: 'v-1',
  title: 'Kebersihan 2026',
  value: 12_000_000,
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  status: 'active',
  reminder_days: 30,
  document_id: 'd-2',
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
  documents: { title: 'Kontrak Kebersihan 2026', file_path: 'est-1/d-2/a.pdf', file_name: 'kontrak.pdf' },
};

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listContracts: vi.fn(async () => [
    CONTRACT,
    { ...CONTRACT, id: 'c-2', title: 'Taman 2025', document_id: 'gone', documents: null },
    { ...CONTRACT, id: 'c-3', title: 'Satpam 2025', document_id: null, documents: null },
  ]),
  saveContract: vi.fn(async () => undefined),
}));

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ContractsPanel vendorId="v-1" />
    </QueryClientProvider>,
  );
}

describe('groupContractDocuments', () => {
  it('puts the contracts folder first and drops empty folders', () => {
    const groups = groupContractDocuments(FOLDERS, DOCS);
    expect(groups.map((group) => group.folderName)).toEqual(['Kontrak Vendor', 'AD/ART & Peraturan']);
    expect(groups[0]?.documents.map((item) => item.title)).toEqual(['Addendum Kebersihan', 'Kontrak Kebersihan 2026']);
  });
});

describe('ContractsPanel documents', () => {
  beforeEach(() => vi.clearAllMocks());

  it('links a contract to its document and flags documents the user can no longer read', async () => {
    const user = userEvent.setup();
    const clicked: string[] = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this.href);
      });
    renderPanel();
    const row = (await screen.findByText('Kebersihan 2026')).closest('tr') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Buka dokumen kontrak Kebersihan 2026' }));
    await waitFor(() => expect(clicked).toEqual(['https://signed.test/est-1/d-2/a.pdf']));
    clickSpy.mockRestore();
    expect(documents.createDocumentSignedUrl).toHaveBeenCalledWith('est-1/d-2/a.pdf', 'kontrak.pdf');

    const hidden = screen.getByText('Taman 2025').closest('tr') as HTMLElement;
    expect(within(hidden).getByText('Tidak tersedia')).toBeInTheDocument();
    expect(within(hidden).queryByRole('button', { name: /Buka dokumen/ })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('saves the chosen document, with the contracts folder listed first', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Tambah kontrak' }));
    const dialog = await screen.findByRole('dialog');
    const picker = within(dialog).getByLabelText('Dokumen kontrak');
    await within(dialog).findByRole('option', { name: 'Addendum Kebersihan' });
    const groups = Array.from(picker.querySelectorAll('optgroup')).map((group) => group.label);
    expect(groups).toEqual(['Kontrak Vendor', 'AD/ART & Peraturan']);

    await user.type(within(dialog).getByRole('textbox', { name: /Judul kontrak/ }), 'Kontrak Baru');
    await user.type(within(dialog).getByLabelText(/Tanggal mulai/), '2026-02-01');
    await user.selectOptions(picker, 'd-3');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(api.saveContract).toHaveBeenCalledTimes(1));
    expect(api.saveContract).toHaveBeenCalledWith(
      'est-1',
      'v-1',
      null,
      expect.objectContaining({ title: 'Kontrak Baru', document_id: 'd-3' }),
    );
  });

  it('keeps an unreadable attached document selected instead of silently clearing it', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Ubah kontrak Taman 2025' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'Addendum Kebersihan' });
    expect(within(dialog).getByRole('option', { name: /tidak lagi tersedia/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(api.saveContract).toHaveBeenCalledWith(
        'est-1',
        'v-1',
        expect.objectContaining({ id: 'c-2' }),
        expect.objectContaining({ document_id: 'gone' }),
      ),
    );
  });
});
