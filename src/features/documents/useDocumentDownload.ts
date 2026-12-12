import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { toAppError } from '@/lib/errors';
import { createDocumentSignedUrl } from './api';

/** Opens a file through a signed URL that expires after 5 minutes. */
export function useDocumentDownload() {
  const { t } = useTranslation();
  const [busyPath, setBusyPath] = useState<string | null>(null);

  async function download(path: string, fileName: string) {
    setBusyPath(path);
    try {
      const url = await createDocumentSignedUrl(path, fileName);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusyPath(null);
    }
  }

  return { download, busyPath };
}
