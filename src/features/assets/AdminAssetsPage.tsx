import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleAlert, CircleCheck, HandHeart, Package } from '@/components/icons';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { usePageState } from '@/components/common/usePageState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { hasAnyRole } from '@/lib/permissions';
import { AssetEditor } from './AssetEditor';
import { AssetFacts, AssetPhotos } from './AssetPresentation';
import {
  getAssetCounts,
  listAssetContacts,
  listAssetsPage,
  saveAsset,
  type Asset,
  type AssetDraft,
} from './api';

export function AdminAssetsPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const canManage = hasAnyRole(claims, ['super_admin', 'sekretaris']) && claims?.aal === 'aal2';
  const [editor, setEditor] = useState<{ asset: Asset | null } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const addButtonId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const queryScope = [session?.user.id, claims?.claims_version, claims?.aal];

  const paging = usePageState('assets');
  const assets = useQuery({
    queryKey: ['assets', estateId, 'admin', ...queryScope, paging.page, paging.pageSize],
    queryFn: () => listAssetsPage(estateId, paging.page, paging.pageSize),
    enabled: Boolean(estateId),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ['assets', estateId, 'admin-counts', ...queryScope],
    queryFn: () => getAssetCounts(estateId),
    enabled: Boolean(estateId),
  });
  const { clampTo } = paging;
  const assetsTotal = assets.data?.total;
  useEffect(() => {
    if (assetsTotal !== undefined) clampTo(assetsTotal);
  }, [assetsTotal, clampTo]);
  const contacts = useQuery({
    queryKey: ['assets', estateId, 'contacts', ...queryScope],
    queryFn: () => listAssetContacts(estateId),
    enabled: Boolean(estateId) && canManage,
  });

  useEffect(() => {
    if (editor) editorRef.current?.focus();
  }, [editor]);

  function close() {
    setEditor(null);
    (triggerRef.current?.isConnected ? triggerRef.current : document.getElementById(addButtonId))?.focus();
  }

  const save = useMutation({
    mutationFn: ({ asset, draft, files }: { asset: Asset | null; draft: AssetDraft; files: File[] }) =>
      saveAsset(estateId, asset, draft, files),
    onSuccess: () => {
      close();
      void client.invalidateQueries({ queryKey: ['assets', estateId] });
      toast.success(t('assets.saved'));
    },
  });

  function open(asset: Asset | null, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    save.reset();
    setEditor({ asset });
  }

  const contactNames = new Map(contacts.data?.map(({ id, full_name }) => [id, full_name]));

  return (
    <div className="space-y-4">
      <PageHeader title={t('assets.admin')} actions={
        <>
          <Button asChild variant="outline">
            <Link to="/admin/aset" search={{ tab: 'pinjaman' }}>{t('assets.loan_queue')}</Link>
          </Button>
          {canManage && <Button id={addButtonId} onClick={(event) => open(null, event.currentTarget)}>{t('assets.add')}</Button>}
        </>
      } />
      {canManage && editor && (
        <div ref={editorRef} tabIndex={-1} className="outline-none">
          {contacts.isPending && <p role="status">{t('common.loading')}</p>}
          {contacts.isError && (
            <Alert variant="danger" title={t('assets.contacts_error')} action={
              <Button variant="outline" onClick={() => void contacts.refetch()}>{t('common.retry')}</Button>
            } />
          )}
          {contacts.isSuccess && (
            <AssetEditor key={editor.asset?.id ?? 'new'} asset={editor.asset} contacts={contacts.data}
              saving={save.isPending} failed={save.isError} onClose={close}
              onSave={(draft, files) => save.mutate({ asset: editor.asset, draft, files })} />
          )}
        </div>
      )}
      {assets.isPending && <p role="status">{t('common.loading')}</p>}
      {assets.isError && (
        <Alert variant="danger" title={t('assets.load_error')} action={
          <Button variant="outline" onClick={() => void assets.refetch()}>{t('common.retry')}</Button>
        } />
      )}
      {assets.isSuccess && (assets.data.total === 0 ? (
        <EmptyState title={t('assets.admin_empty')} icon={<Package aria-hidden="true" />} />
      ) : (
        <>
        <StatGrid>
          <StatCard label={t('assets.stat_total')} value={counts.data?.total ?? assets.data.total} icon={Package} />
          <StatCard
            label={t('assets.active')}
            value={counts.data?.active ?? 0}
            icon={CircleCheck}
            tone="success"
          />
          <StatCard
            label={t('assets.borrowable')}
            value={counts.data?.borrowable ?? 0}
            icon={HandHeart}
            tone="info"
          />
          <StatCard
            label={t('assets.stat_attention')}
            value={counts.data?.attention ?? 0}
            icon={CircleAlert}
            tone="warning"
          />
        </StatGrid>
        <DataPanel title={t('assets.list_title')} count={assets.data.total}>
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {assets.data.rows.map((asset) => (
            <li key={asset.id} className="min-w-0">
              <Card className="space-y-3 break-words">
                <div>
                  <CardTitle>{asset.name}</CardTitle>
                  <CardDescription>
                    {asset.category ? `${asset.category} · ` : ''}{t(asset.is_active ? 'assets.active' : 'assets.inactive')}
                  </CardDescription>
                  {asset.pic_user_id && contactNames.has(asset.pic_user_id) && (
                    <CardDescription>{t('assets.pic_name', { name: contactNames.get(asset.pic_user_id) })}</CardDescription>
                  )}
                </div>
                <AssetPhotos paths={asset.photo_paths.slice(0, 1)} name={asset.name} />
                <AssetFacts asset={asset} />
                {canManage && (
                  <Button variant="outline" aria-label={t('assets.edit_asset', { name: asset.name })}
                    onClick={(event) => open(asset, event.currentTarget)}>{t('common.edit')}</Button>
                )}
              </Card>
            </li>
          ))}
        </ul>
        <PaginationBar
          page={paging.page}
          pageSize={paging.pageSize}
          total={assets.data.total}
          onPageChange={paging.setPage}
          onPageSizeChange={paging.setPageSize}
          loading={assets.isPlaceholderData}
        />
        </DataPanel>
        </>
      ))}
    </div>
  );
}
