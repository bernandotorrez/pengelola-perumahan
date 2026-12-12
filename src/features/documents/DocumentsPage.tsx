import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Folder } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { createDocumentSignedUrl, listDocumentFolders, listDocuments } from './api';

export function DocumentsPage() {
  const { t } = useTranslation();
  const [selectedFolder, setSelectedFolder] = useState('all');
  const [search, setSearch] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const foldersQuery = useQuery({
    queryKey: ['documents', 'folders'],
    queryFn: listDocumentFolders,
  });
  const docsQuery = useQuery({
    queryKey: ['documents', 'list', selectedFolder],
    queryFn: () => listDocuments(selectedFolder),
  });

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (docsQuery.data ?? []).filter(
      (d) =>
        !q ||
        d.title.toLowerCase().includes(q) ||
        (d.description?.toLowerCase().includes(q) ?? false),
    );
  }, [docsQuery.data, search]);

  async function handleDownload(id: string, filePath: string) {
    setDownloadingId(id);
    try {
      const signedUrl = await createDocumentSignedUrl(filePath);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setDownloadingId(null);
    }
  }

  const folders = foldersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dokumen & Laporan Resmi"
        subtitle="Arsip laporan keuangan bulanan, peraturan warga, dan formulir resmi KIR 2."
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter folder dokumen">
        <Button
          type="button"
          size="sm"
          variant={selectedFolder === 'all' ? 'primary' : 'outline'}
          onClick={() => setSelectedFolder('all')}
        >
          Semua Folder
        </Button>
        {folders.map((folder) => (
          <Button
            key={folder.id}
            type="button"
            size="sm"
            variant={selectedFolder === folder.id ? 'primary' : 'outline'}
            onClick={() => setSelectedFolder(folder.id)}
          >
            <Folder className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{folder.name}</span>
          </Button>
        ))}
      </div>

      <Input
        aria-label="Cari judul dokumen"
        placeholder="Cari judul dokumen atau laporan..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {docsQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada dokumen"
          description="Laporan keuangan dan dokumen resmi akan tampil di sini."
        />
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => (
            <Card key={doc.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <div>
                  <p className="font-semibold text-text">{doc.title}</p>
                  {doc.description ? (
                    <p className="text-sm text-text-muted">{doc.description}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-text-muted">
                    Versi {doc.current_version} · {formatDate(doc.doc_date ?? doc.created_at)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={downloadingId === doc.id}
                  onClick={() => handleDownload(doc.id, doc.file_path)}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Unduh</span>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
