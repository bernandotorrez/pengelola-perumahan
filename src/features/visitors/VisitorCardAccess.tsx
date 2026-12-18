import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { getMyVisitorCode } from './api';
import { VisitorCardShare } from './VisitorCardShare';

interface CardAccessProps {
  passId: string;
  estateId: string;
  hostId: string;
}

export function VisitorCardAccess({ passId, estateId, hostId }: CardAccessProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const queryKey = ['visitor-code', estateId, hostId, passId];
  const code = useQuery({
    queryKey,
    queryFn: () => getMyVisitorCode(passId),
    gcTime: 0,
    retry: false,
  });
  const replace = useMutation({
    mutationFn: async () => {
      await getMyVisitorCode(passId, true);
    },
    onSuccess: async () => {
      setOpen(false);
      await client.invalidateQueries({ queryKey });
    },
    onError: () => toast.error(t('visitors.code_error')),
  });

  if (code.isPending) return <Skeleton className="mx-auto aspect-square w-full max-w-[260px]" />;
  if (code.isError) return (
    <div role="alert" className="space-y-2">
      <p>{t('visitors.code_error')}</p>
      <Button variant="outline" onClick={() => void code.refetch()}>{t('visitors.retry')}</Button>
    </div>
  );
  if (code.data) return <VisitorCardShare passId={passId} token={code.data} />;
  return (
    <div className="space-y-3">
      <p>{t('visitors.legacy')}</p>
      <Button onClick={() => setOpen(true)}>{t('visitors.replace')}</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('visitors.replace')}
        description={t('visitors.replace_warning')}
        confirmLabel={t('visitors.replace')}
        loading={replace.isPending}
        onConfirm={() => replace.mutate()}
      />
    </div>
  );
}
