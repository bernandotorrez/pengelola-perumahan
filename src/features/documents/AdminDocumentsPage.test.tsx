import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminDocumentsPage } from './AdminDocumentsPage';
import * as api from './api';

const auth = vi.hoisted(() => ({ roles: ['sekretaris'] as string[] }));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
}));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> };
});

const folder = (id: string, name: string, code: string, access: 'residents' | 'board') => ({
  id,
  estate_id: 'est-1',
  name,
  system_code: code,
  default_access: access,
  parent_id: null,
  sort_order: 1,
  created_at: '2026-01-01',
});

const DOC: api.DocumentItem = {
  id: 'doc-1',
  folder_id: 'fold-1',
  title: 'Berkas Bendahara',
  description: null,
  tags: [],
  access_level: 'restricted',
  access_roles: ['bendahara'],
  current_version: 1,
  file_path: 'est-1/doc-1/aaa.pdf',
  file_name: null,
  mime_type: 'application/pdf',
  size_bytes: 1000,
  uploaded_by: null,
  doc_date: null,
  created_at: '2026-03-10T03:00:00+00:00',
  updated_at: '2026-03-10T03:00:00+00:00',
};

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listDocumentFolders: vi.fn(async () => [
    folder('fold-1', 'Laporan Keuangan', 'finance_reports', 'residents'),
    folder('fold-2', 'Lainnya', 'other', 'board'),
  ]),
  listDocumentYears: vi.fn(async () => [2026]),
  searchDocuments: vi.fn(async () => [DOC]),
  createDocument: vi.fn(async () => ({ id: 'new-doc' })),
  updateDocument: vi.fn(async () => undefined),
  addDocumentVersion: vi.fn(async () => 2),
  archiveDocument: vi.fn(async () => undefined),
  listArchivedDocuments: vi.fn(async () => [
    { ...DOC, id: 'doc-old', title: 'Berkas Lama', archived_at: '2026-04-01T03:00:00+00:00' },
    { ...DOC, id: 'doc-old-2', title: 'Surat Usang', folder_id: 'fold-2', archived_at: '2026-04-02T03:00:00+00:00' },
  ]),
  restoreDocument: vi.fn(async () => undefined),
  createDocumentFolder: vi.fn(async () => undefined),
  renameDocumentFolder: vi.fn(async () => undefined),
  listDocumentVersions: vi.fn(async () => []),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminDocumentsPage />
    </QueryClientProvider>,
  );
}

function pdf(name = 'laporan.pdf', size = 2048) {
  return new File([new Uint8Array(size)], name, { type: 'application/pdf' });
}

describe('AdminDocumentsPage', () => {
  beforeEach(() => {
    auth.roles = ['sekretaris'];
    vi.mocked(api.createDocument).mockClear();
    vi.mocked(api.updateDocument).mockClear();
    vi.mocked(api.addDocumentVersion).mockClear();
    vi.mocked(api.archiveDocument).mockClear();
    vi.mocked(api.restoreDocument).mockClear();
    vi.mocked(api.listArchivedDocuments).mockClear();
  });

  it('shows access, roles and the management actions for sekretaris', async () => {
    renderPage();
    const row = (await screen.findByText('Berkas Bendahara')).closest('tr') as HTMLElement;
    expect(within(row).getByText('Terbatas')).toBeInTheDocument();
    expect(within(row).getByText('Bendahara')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Ubah Berkas Bendahara' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Unggah versi baru Berkas Bendahara' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Folder baru' })).toBeInTheDocument();
  });

  it('limits a bendahara to the finance folder: no folder management, no actions elsewhere', async () => {
    auth.roles = ['bendahara'];
    vi.mocked(api.searchDocuments).mockResolvedValueOnce([DOC, { ...DOC, id: 'doc-2', title: 'Surat Lain', folder_id: 'fold-2' }]);
    renderPage();
    expect(await screen.findByText('Surat Lain')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Folder baru' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ubah Berkas Bendahara' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ubah Surat Lain' })).not.toBeInTheDocument();
  });

  it('blocks upload with clear messages for wrong type, missing file and missing title', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Unggah dokumen' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText('Pilih file', { selector: 'input' }), {
      target: { files: [new File(['x'], 'virus.exe', { type: 'application/x-msdownload' })] },
    });
    expect(await within(dialog).findByText(/Format file tidak didukung/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Unggah dokumen' }));
    expect(await within(dialog).findByText('Judul harus 2 sampai 200 karakter.')).toBeInTheDocument();
    expect(within(dialog).getByText('Pilih berkas dokumen.')).toBeInTheDocument();
    expect(api.createDocument).not.toHaveBeenCalled();
  });

  it('rejects files above 20 MB before any upload', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Unggah dokumen' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText('Pilih file', { selector: 'input' }), {
      target: { files: [pdf('besar.pdf', 21 * 1024 * 1024)] },
    });
    expect(await within(dialog).findByText(/Ukuran file 21\.0 MB terlalu besar/)).toBeInTheDocument();
    expect(api.createDocument).not.toHaveBeenCalled();
  });

  it('requires a role for terbatas documents, then uploads with tags and roles', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Unggah dokumen' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByRole('textbox', { name: /Judul dokumen/ }), '  Rekening Koran  ');
    await user.type(within(dialog).getByRole('textbox', { name: /Tag/ }), 'Audit, KEUANGAN, audit');
    await user.click(within(dialog).getByRole('radio', { name: /Terbatas/ }));
    fireEvent.change(within(dialog).getByLabelText('Pilih file', { selector: 'input' }), {
      target: { files: [pdf()] },
    });

    await user.click(within(dialog).getByRole('button', { name: 'Unggah dokumen' }));
    expect(await within(dialog).findByText('Pilih minimal satu peran untuk dokumen terbatas.')).toBeInTheDocument();
    expect(api.createDocument).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('checkbox', { name: 'Bendahara' }));
    await user.click(within(dialog).getByRole('button', { name: 'Unggah dokumen' }));

    await waitFor(() => expect(api.createDocument).toHaveBeenCalledTimes(1));
    expect(api.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        estateId: 'est-1',
        folderId: 'fold-1',
        title: 'Rekening Koran',
        tags: ['audit', 'keuangan'],
        accessLevel: 'restricted',
        accessRoles: ['bendahara'],
        fileName: 'laporan.pdf',
      }),
    );
  });

  it('uploads a new version with a note', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Unggah versi baru Berkas Bendahara' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/menjadi versi 2/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Simpan versi baru' }));
    expect(await within(dialog).findByText('Pilih berkas dokumen.')).toBeInTheDocument();
    expect(api.addDocumentVersion).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Pilih file', { selector: 'input' }), {
      target: { files: [pdf('revisi.pdf')] },
    });
    await user.type(within(dialog).getByRole('textbox', { name: /Catatan perubahan/ }), 'Revisi pasal 3');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan versi baru' }));

    await waitFor(() =>
      expect(api.addDocumentVersion).toHaveBeenCalledWith({
        estateId: 'est-1',
        documentId: 'doc-1',
        file: expect.any(File),
        note: 'Revisi pasal 3',
      }),
    );
  });

  it('edits details without asking for a file', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ubah Berkas Bendahara' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Berkas dokumen')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Bendahara' })).toBeChecked();

    const title = within(dialog).getByRole('textbox', { name: /Judul dokumen/ });
    await user.clear(title);
    await user.type(title, 'Berkas Bendahara 2026');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan perubahan' }));

    await waitFor(() =>
      expect(api.updateDocument).toHaveBeenCalledWith(
        'doc-1',
        expect.objectContaining({ title: 'Berkas Bendahara 2026', accessLevel: 'restricted', accessRoles: ['bendahara'] }),
      ),
    );
  });

  it('asks for confirmation before archiving', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Arsipkan Berkas Bendahara' }));
    const dialog = await screen.findByRole('dialog');
    expect(api.archiveDocument).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Arsipkan' }));
    await waitFor(() => expect(api.archiveDocument).toHaveBeenCalledWith('doc-1'));
  });

  it('lists archived documents on demand and restores one without a confirmation step', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Berkas Bendahara');
    expect(api.listArchivedDocuments).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: 'Tampilkan arsip' }));
    const row = (await screen.findByText('Berkas Lama')).closest('tr') as HTMLElement;
    expect(screen.queryByText('Berkas Bendahara')).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /Unduh|Arsipkan/ })).not.toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Pulihkan Berkas Lama' }));
    await waitFor(() => expect(api.restoreDocument).toHaveBeenCalledWith('doc-old'));

    await user.click(screen.getByRole('checkbox', { name: 'Tampilkan arsip' }));
    expect(await screen.findByText('Berkas Bendahara')).toBeInTheDocument();
  });

  it('offers restore only inside the finance folder to a bendahara', async () => {
    auth.roles = ['bendahara'];
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Tampilkan arsip' }));
    expect(await screen.findByRole('button', { name: 'Pulihkan Berkas Lama' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pulihkan Surat Usang' })).not.toBeInTheDocument();
  });

  it('creates and renames folders', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Folder baru' }));
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await within(dialog).findByText('Nama folder harus 2 sampai 80 karakter.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /Nama folder/ }), 'Arsip 17an');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(api.createDocumentFolder).toHaveBeenCalledWith({ estateId: 'est-1', name: 'Arsip 17an', defaultAccess: 'board' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Ubah nama folder Lainnya' }));
    dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByRole('textbox', { name: /Nama folder/ });
    await user.clear(name);
    await user.type(name, 'Arsip Lain');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(api.renameDocumentFolder).toHaveBeenCalledWith('fold-2', 'Arsip Lain'));
  });
});
