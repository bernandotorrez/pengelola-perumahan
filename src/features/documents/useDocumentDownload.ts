import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { toAppError } from '@/lib/errors';
import { createDocumentSignedUrl } from './api';

/**
 * Downloads a file through a signed URL that expires after 5 minutes. The URL carries `download=<name>`, so
 * the storage server answers with an attachment: clicking a link to it saves the file and leaves the app open.
 * window.open() would be blocked by Safari (and show a blank page in an installed PWA) because the signed URL
 * is only known after an await, when the tap is no longer a user gesture.
 */
export function useDocumentDownload() {
  const { t } = useTranslation();
  const [busyPath, setBusyPath] = useState<string | null>(null);

  async function download(path: string, fileName: string) {
    setBusyPath(path);
    try {
      const url = await createDocumentSignedUrl(path, fileName);
      const link = document.createElement('a');
      link.href = url;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusyPath(null);
    }
  }

  return { download, busyPath };
}
