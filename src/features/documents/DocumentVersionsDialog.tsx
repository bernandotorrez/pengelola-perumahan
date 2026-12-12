import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Download, Eye } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { listDocumentVersions, type DocumentItem } from './api';
import { downloadName, formatFileSize, previewKind } from './files';
import type { PreviewTarget } from './DocumentPreviewDialog';

export function DocumentVersionsDialog({
  doc,
  onClose,
  onPreview,
  onDownload,
}: {
  doc: DocumentItem | null;
  onClose: () => void;
  onPreview: (target: PreviewTarget) => void;
  onDownload: (path: string, fileName: string) => void;
}) {
  const { t } = useTranslation();
  const versionsQuery = useQuery({
    queryKey: ['documents', 'versions', doc?.id],
    queryFn: () => listDocumentVersions(doc?.id ?? ''),
    enabled: doc !== null,
  });
  const versions = versionsQuery.data ?? [];

  return (
    <Dialog open={doc !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('documents.versions.title', { title: doc?.title ?? '' })}</DialogTitle>
          <DialogDescription>{t('documents.versions.description')}</DialogDescription>
        </DialogHeader>
        {versionsQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : versions.length === 0 ? (
          <p className="text-sm text-text-muted">{t('documents.versions.empty')}</p>
        ) : (
          <ol className="space-y-3">
            {versions.map((v) => {
              const name = downloadName(v.file_name, doc?.title ?? '', v.file_path);
              return (
                <li
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider p-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-text">
                      {t('documents.versions.version', { version: v.version })}
                      {v.version === doc?.current_version ? (
                        <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success-text">
                          {t('documents.versions.latest')}
                        </span>
                      ) : null}
                    </p>
                    <p className="num text-xs text-text-muted">
                      {formatDateTime(v.created_at)} · {formatFileSize(v.size_bytes)}
                    </p>
                    <p className="truncate text-sm text-text-muted">{name}</p>
                    {v.note ? <p className="text-sm text-text">{v.note}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {previewKind(v.mime_type) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={t('documents.versions.preview_version', { version: v.version })}
                        onClick={() =>
                          onPreview({
                            title: `${doc?.title ?? ''} (v${v.version})`,
                            filePath: v.file_path,
                            mimeType: v.mime_type,
                            downloadName: name,
                          })
                        }
                      >
                        <Eye className="size-4" aria-hidden="true" />
                        <span>{t('documents.actions.preview')}</span>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={t('documents.versions.download_version', { version: v.version })}
                      onClick={() => onDownload(v.file_path, name)}
                    >
                      <Download className="size-4" aria-hidden="true" />
                      <span>{t('documents.actions.download')}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
