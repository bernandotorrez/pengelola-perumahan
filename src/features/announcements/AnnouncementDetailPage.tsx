import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Download, Eye, Pin } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { SafeMarkdown } from '@/components/common/SafeMarkdown';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import {
  createAnnouncementAttachmentUrl,
  getAnnouncementById,
  getAnnouncementReadStats,
  markAnnouncementRead,
} from './api';

export function AnnouncementDetailPage({ announcementId }: { announcementId: string }) {
  const { t } = useTranslation();
  const { session, claims } = useAuth();
  const queryClient = useQueryClient();
  const [downloadingPath, setDownloadingPath] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['announcements', 'detail', announcementId],
    queryFn: () => getAnnouncementById(announcementId),
  });

  const ann = detailQuery.data;
  const canViewStats = Boolean(
    ann &&
      (ann.author_id === session?.user.id ||
        hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris'])),
  );

  const statsQuery = useQuery({
    queryKey: ['announcements', 'stats', announcementId],
    queryFn: () => getAnnouncementReadStats(announcementId),
    enabled: Boolean(ann?.status === 'published' && canViewStats),
  });

  useEffect(() => {
    if (!ann || ann.status !== 'published') return;
    let active = true;
    void markAnnouncementRead(ann.id).then(() => {
      if (active) {
        void queryClient.invalidateQueries({ queryKey: ['announcements', 'reads'] });
      }
    });
    return () => {
      active = false;
    };
  }, [ann, queryClient]);

  async function handleDownload(path: string) {
    setDownloadingPath(path);
    try {
      const signedUrl = await createAnnouncementAttachmentUrl(path);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setDownloadingPath(null);
    }
  }

  if (detailQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (!ann) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link to="/info">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Info</span>
          </Link>
        </Button>
        <EmptyState
          title="Pengumuman tidak ditemukan"
          description="Pengumuman mungkin telah kedaluwarsa atau bukan untuk audiens Anda."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/info">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Info</span>
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          {ann.is_pinned ? (
            <span className="inline-flex items-center rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-medium text-info-text">
              <Pin className="mr-1 h-3 w-3" aria-hidden="true" />
              Disematkan
            </span>
          ) : null}
          <span className="inline-flex items-center rounded-full border border-divider px-2.5 py-0.5 text-xs font-medium text-text-muted">
            {t(`enums.announcement_category.${ann.category}`)}
          </span>
        </div>
      </div>

      <PageHeader
        title={ann.title}
        subtitle={`Terbit ${formatDateTime(ann.published_at ?? ann.created_at)}`}
      />

      {canViewStats && statsQuery.data ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 pt-4 text-sm">
            <Eye className="h-4 w-4 text-action" aria-hidden="true" />
            <span className="font-medium text-text">
              Dibaca {statsQuery.data.read_units} / {statsQuery.data.audience_units} rumah (
              {statsQuery.data.read_users} akun)
            </span>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="pt-6">
          <SafeMarkdown content={ann.body_md} />
        </CardContent>
      </Card>

      {ann.attachment_paths.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lampiran</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {ann.attachment_paths.map((path, idx) => (
              <Button
                key={path}
                type="button"
                variant="outline"
                size="sm"
                loading={downloadingPath === path}
                onClick={() => handleDownload(path)}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh Lampiran {idx + 1}</span>
              </Button>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
