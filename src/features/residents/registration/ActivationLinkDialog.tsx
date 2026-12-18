import { Copy, MessageCircle } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { APP_NAME } from '@/lib/brand';
import { formatDateTime } from '@/lib/format';
import { buildActivationLink, buildWhatsAppUrl } from './activationLink';

export interface ActivationShare {
  fullName: string;
  /** Normalised to the 62… form. */
  phone: string | null;
  token: string;
  expiresAt: string;
}

/**
 * Shows a one-time activation link and the WhatsApp button. The link exists only in this component's props and
 * is gone as soon as the dialog closes; it is never kept in a query cache, storage or the URL.
 */
export function ActivationLinkDialog({
  share,
  onClose,
}: {
  share: ActivationShare | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const estateName = useTenantName();

  if (!share) return null;
  const link = buildActivationLink(window.location.origin, share.token);
  const message = t('residentRegistration.whatsappMessage', {
    name: share.fullName,
    app: APP_NAME,
    estate: estateName ?? APP_NAME,
    expires: formatDateTime(share.expiresAt),
    link,
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('residentRegistration.copied'));
    } catch {
      toast.error(t('residentRegistration.copyFailed'));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('residentRegistration.dialogTitle')}</DialogTitle>
          <DialogDescription>
            {t('residentRegistration.dialogDescription', { name: share.fullName })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label htmlFor="activation-link" className="mb-1.5 block text-sm font-semibold text-text">
              {t('residentRegistration.linkLabel')}
            </label>
            <Input id="activation-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <Alert variant="warning" title={t('residentRegistration.oneTimeTitle')}>
            <p>{t('residentRegistration.oneTimeBody', { expires: formatDateTime(share.expiresAt) })}</p>
          </Alert>
          {share.phone ? null : <Alert variant="info">{t('residentRegistration.noPhone')}</Alert>}
        </div>

        <DialogFooter className="mt-5 flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => void copy()}>
            <Copy className="size-4" aria-hidden="true" />
            {t('residentRegistration.copyLink')}
          </Button>
          {share.phone ? (
            <Button
              type="button"
              onClick={() =>
                window.open(buildWhatsAppUrl(share.phone as string, message), '_blank', 'noopener,noreferrer')
              }
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {t('residentRegistration.sendWhatsapp')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
