import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { createDocumentSignedUrl, fetchSignedBlob } from './api';
import { previewKind, type PreviewKind } from './files';

export interface PreviewTarget {
  title: string;
  filePath: string;
  mimeType: string;
  downloadName: string;
}

async function loadPreviewSource(filePath: string, mimeType: string, kind: PreviewKind): Promise<string> {
  const signedUrl = await createDocumentSignedUrl(filePath);
  if (kind === 'image') return signedUrl;
  // PDFs are embedded from a blob: URL so the viewer does not depend on the storage server's response headers.
  return URL.createObjectURL(await fetchSignedBlob(signedUrl, mimeType));
}

function PreviewBody({ target, kind }: { target: PreviewTarget; kind: PreviewKind }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['documents', 'preview', target.filePath, target.mimeType, kind],
    queryFn: () => loadPreviewSource(target.filePath, target.mimeType, kind),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    const source = query.data;
    return () => {
      if (source?.startsWith('blob:')) URL.revokeObjectURL(source);
    };
  }, [query.data]);

  if (query.isLoading) return <Skeleton className="h-[60vh] w-full" />;
  if (query.isError || !query.data) {
    return (
      <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm font-medium text-danger-text">
        {t('documents.preview.failed')}
      </p>
    );
  }
  if (kind === 'image') {
    return (
      <img
        src={query.data}
        alt={target.title}
        className="mx-auto max-h-[65vh] max-w-full rounded-xl border border-divider object-contain"
      />
    );
  }
  return (
    <iframe
      src={query.data}
      title={t('documents.preview.frame_title', { title: target.title })}
      className="h-[65vh] w-full rounded-xl border border-divider bg-surface"
    />
  );
}

export function DocumentPreviewDialog({
  target,
  onClose,
  onDownload,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
  onDownload: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();
  const kind = target ? previewKind(target.mimeType) : null;

  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('documents.preview.title', { title: target?.title ?? '' })}</DialogTitle>
          <DialogDescription>{t('documents.preview.description')}</DialogDescription>
        </DialogHeader>
        {target && kind ? (
          <PreviewBody key={target.filePath} target={target} kind={kind} />
        ) : (
          <p className="rounded-xl bg-surface-subtle p-4 text-sm text-text-muted">
            {t('documents.preview.unavailable')}
          </p>
        )}
        <DialogFooter>
          {target ? (
            <Button type="button" variant="outline" onClick={() => onDownload(target)}>
              <Download className="size-4" aria-hidden="true" />
              <span>{t('documents.actions.download')}</span>
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
