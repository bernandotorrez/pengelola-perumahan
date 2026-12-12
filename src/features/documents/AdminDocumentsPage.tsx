import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Upload } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import {
  createDocumentSignedUrl,
  listDocumentFolders,
  listDocuments,
  uploadDocumentFile,
  type DocAccessLevel,
} from './api';

export function AdminDocumentsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';

  const foldersQuery = useQuery({
    queryKey: ['documents', 'folders'],
    queryFn: listDocumentFolders,
  });
  const docsQuery = useQuery({
    queryKey: ['documents', 'list', 'admin'],
    queryFn: () => listDocuments(),
  });

  const [open, setOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [accessLevel, setAccessLevel] = useState<DocAccessLevel>('residents');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const folders = foldersQuery.data ?? [];
  const effectiveFolderId = folderDraft || folders[0]?.id || '';

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    const file = files[0];
    if (!estateId || !effectiveFolderId || !title.trim() || !file) {
      toast.error('Folder, judul, dan file dokumen wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      await uploadDocumentFile({
        estateId,
        folderId: effectiveFolderId,
        title,
        description,
        accessLevel,
        file,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
      });
      toast.success('Dokumen berhasil diunggah.');
      setOpen(false);
      setTitle('');
      setDescription('');
      setFiles([]);
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload(path: string) {
    try {
      const url = await createDocumentSignedUrl(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  const docs = docsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kelola Dokumen"
        subtitle="Unggah dan atur tingkat akses dokumen resmi perumahan."
        actions={
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Unggah Dokumen</span>
          </Button>
        }
      />

      {docsQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada dokumen tersimpan"
        />
      ) : (
        <div className="space-y-3">
          {docs.map((doc) => (
            <Card key={doc.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <div>
                  <p className="font-semibold text-text">{doc.title}</p>
                  <p className="text-xs text-text-muted">
                    Akses: {t(`enums.doc_access_level.${doc.access_level}`, doc.access_level)} ·{' '}
                    Versi {doc.current_version} · {formatDate(doc.doc_date ?? doc.created_at)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleDownload(doc.file_path)}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Unduh</span>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unggah Dokumen Resmi</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
            <FormField label="Folder" required>
              <Select value={effectiveFolderId} onValueChange={setFolderDraft}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Judul dokumen" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </FormField>

            <FormField label="Keterangan (opsional)">
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </FormField>

            <FormField label="Siapa yang boleh melihat">
              <Select
                value={accessLevel}
                onValueChange={(v) => setAccessLevel(v as DocAccessLevel)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="residents">Semua Warga</SelectItem>
                  <SelectItem value="board">Pengurus Saja</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="File dokumen (PDF/Gambar/Excel/Word, maks 20 MB)" required>
              <FileUpload
                accept={[
                  'application/pdf',
                  'image/jpeg',
                  'image/png',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                ]}
                maxBytes={20 * 1024 * 1024}
                maxFiles={1}
                value={files}
                onChange={setFiles}
              />
            </FormField>

            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Simpan Dokumen
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
