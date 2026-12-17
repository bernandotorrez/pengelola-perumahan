import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CircleSlash, Eye, Lock } from '@/components/icons';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { useAuth } from '@/features/auth/useAuth';
import { hasAnyRole } from '@/lib/permissions';
import {
  deleteCamera,
  listCameraBlocks,
  listManagedCameras,
  saveCamera,
  type CameraDraft,
  type ManagedCamera,
} from './api';
import { CameraForm } from './CameraForm';
import { LiveViewDialog } from './LiveView';
import { streamUrl } from './stream';

export function AdminCamerasPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const canManage = hasAnyRole(claims, ['super_admin', 'sekretaris']) && claims?.aal === 'aal2';
  const estateId = claims?.estate_id ?? '';
  const client = useQueryClient();
  const addButtonId = useId();
  const dialogTrigger = useRef<HTMLElement>(null);
  const [editor, setEditor] = useState<{ camera: ManagedCamera | null } | null>(null);
  const [removing, setRemoving] = useState<ManagedCamera | null>(null);

  const cameras = useQuery({
    queryKey: ['cameras', 'admin', estateId, session?.user.id, claims?.claims_version, claims?.aal],
    enabled: Boolean(estateId),
    queryFn: listManagedCameras,
  });
  const blocks = useQuery({
    queryKey: ['cameras', 'blocks', estateId],
    enabled: Boolean(estateId),
    queryFn: () => listCameraBlocks(estateId),
  });
  const save = useMutation({
    mutationFn: ({ id, draft }: { id: string | null; draft: CameraDraft }) => saveCamera(estateId, id, draft),
    onSuccess: () => {
      setEditor(null);
      void client.invalidateQueries({ queryKey: ['cameras'] });
      toast.success(t('cctv.saved'));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCamera(estateId, id),
    onSuccess: () => {
      dialogTrigger.current = document.getElementById(addButtonId);
      setRemoving(null);
      void client.invalidateQueries({ queryKey: ['cameras'] });
      toast.success(t('cctv.deleted'));
    },
  });

  function openEditor(camera: ManagedCamera | null, trigger: HTMLButtonElement) {
    dialogTrigger.current = trigger;
    save.reset();
    setEditor({ camera });
  }

  function returnFocus(event: Event) {
    event.preventDefault();
    const trigger = dialogTrigger.current?.isConnected
      ? dialogTrigger.current
      : document.getElementById(addButtonId);
    trigger?.focus();
  }

  const blockNames = new Map(blocks.data?.map(({ id, name, code }) => [id, name ?? code]));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('cctv.admin')}
        actions={canManage && (
          <Button
            id={addButtonId}
            disabled={!blocks.isSuccess}
            onClick={(event) => openEditor(null, event.currentTarget)}
          >
            {t('cctv.add')}
          </Button>
        )}
      />
      {cameras.isPending || blocks.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : cameras.isError || blocks.isError ? (
        <Alert
          title={t('cctv.load_error')}
          variant="danger"
          action={
            <Button variant="outline" onClick={() => { void cameras.refetch(); void blocks.refetch(); }}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : cameras.data.length === 0 ? (
        <EmptyState title={t('cctv.empty_admin')} icon={<Camera aria-hidden="true" />} />
      ) : (
        <>
          <StatGrid>
            <StatCard label={t('cctv.stat_total')} value={cameras.data.length} icon={Camera} />
            <StatCard
              label={t('cctv.stat_public')}
              value={cameras.data.filter((camera) => camera.visibility === 'public').length}
              icon={Eye}
              tone="info"
            />
            <StatCard
              label={t('cctv.stat_internal')}
              value={cameras.data.filter((camera) => camera.visibility === 'internal').length}
              icon={Lock}
              tone="warning"
            />
            <StatCard
              label={t('cctv.stat_inactive')}
              value={cameras.data.filter((camera) => !camera.is_active).length}
              icon={CircleSlash}
            />
          </StatGrid>
          <DataPanel title={t('cctv.list_title')} count={cameras.data.length} flush>
            <div {...scrollRegionProps(t('cctv.table_label'))}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('cctv.col_camera')}</th>
                    <th scope="col">{t('cctv.col_location')}</th>
                    <th scope="col">{t('cctv.col_visibility')}</th>
                    <th scope="col">{t('cctv.col_status')}</th>
                    <th scope="col">{t('cctv.col_live')}</th>
                    {canManage && <th scope="col">{t('cctv.col_actions')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {cameras.data.map((camera) => (
                    <tr key={camera.id}>
                      <td data-label={t('cctv.col_camera')} className="font-semibold break-words">
                        {camera.name}
                      </td>
                      <td data-label={t('cctv.col_location')} className="break-words">
                        {[camera.location_text, camera.block_id && blockNames.get(camera.block_id)]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                      <td data-label={t('cctv.col_visibility')}>{t(`cctv.${camera.visibility}`)}</td>
                      <td data-label={t('cctv.col_status')}>
                        {t(camera.is_active ? 'cctv.active' : 'cctv.inactive')}
                      </td>
                      <td data-label={t('cctv.col_live')}>
                        {streamUrl(camera) ? (
                          <LiveViewDialog camera={camera} label={t('cctv.test_live')} variant="outline" showStatus />
                        ) : (
                          <span className="text-text-muted">{t('cctv.no_live')}</span>
                        )}
                      </td>
                      {canManage && (
                        <td data-label={t('cctv.col_actions')}>
                          <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(event) => openEditor(camera, event.currentTarget)}
                            >
                              {t('common.edit')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(event) => {
                                dialogTrigger.current = event.currentTarget;
                                remove.reset();
                                setRemoving(camera);
                              }}
                            >
                              {t('common.delete')}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </>
      )}
      <Dialog open={canManage && editor !== null} onOpenChange={(open) => !open && !save.isPending && setEditor(null)}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle>{t(editor?.camera ? 'cctv.edit' : 'cctv.add')}</DialogTitle>
            <DialogDescription>{t('cctv.edit_description')}</DialogDescription>
          </DialogHeader>
          {editor && (
            <CameraForm
              camera={editor.camera}
              blocks={blocks.data ?? []}
              saving={save.isPending}
              failed={save.isError}
              onCancel={() => setEditor(null)}
              onSave={(draft) => save.mutate({ id: editor.camera?.id ?? null, draft })}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={canManage && removing !== null} onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle className="break-words">{t('cctv.delete_title', { name: removing?.name })}</DialogTitle>
            <DialogDescription>{t('cctv.delete_description')}</DialogDescription>
          </DialogHeader>
          {remove.isError && <Alert title={t('cctv.delete_error')} variant="danger" />}
          <DialogFooter>
            <Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" loading={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
              {t('cctv.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
