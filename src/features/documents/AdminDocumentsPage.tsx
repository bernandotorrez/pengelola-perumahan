import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileText, Folder, FolderPlus, Lock, Pencil, Upload } from '@/components/icons';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { hasAnyRole } from '@/lib/permissions';
import {
  archiveDocument,
  listDocumentFolders,
  restoreDocument,
  searchDocuments,
  type ArchivedDocumentItem,
  type DocumentFolderRow,
  type DocumentItem,
} from './api';
import { DocumentFormDialog } from './DocumentFormDialog';
import { DocumentLibrary, type DocumentManageActions } from './DocumentLibrary';
import { FolderDialog } from './FolderDialog';
import { NewVersionDialog } from './NewVersionDialog';

type FormTarget = { kind: 'closed' } | { kind: 'create' } | { kind: 'edit'; doc: DocumentItem };

export function AdminDocumentsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const canManageAll = hasAnyRole(claims, ['sekretaris', 'super_admin']);
  const canManageFinance = hasAnyRole(claims, ['bendahara']);

  const foldersQuery = useQuery({
    queryKey: ['documents', 'folders'],
    queryFn: listDocumentFolders,
  });
  const allDocsQuery = useQuery({
    queryKey: ['documents', 'list', '', 'all', 'all'],
    queryFn: () => searchDocuments(),
  });
  const folders = useMemo(() => foldersQuery.data ?? [], [foldersQuery.data]);
  const docs = allDocsQuery.data ?? [];

  const [form, setForm] = useState<FormTarget>({ kind: 'closed' });
  const [versionDoc, setVersionDoc] = useState<DocumentItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DocumentItem | null>(null);
  const [folderDialog, setFolderDialog] = useState<{
    open: boolean;
    folder: DocumentFolderRow | null;
  }>({
    open: false,
    folder: null,
  });

  const archive = useMutation({
    mutationFn: (doc: DocumentItem) => archiveDocument(doc.id),
    onSuccess: async () => {
      toast.success(t('documents.toast.archived'));
      setArchiveTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err: unknown) => {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    },
  });

  const restore = useMutation({
    mutationFn: (doc: ArchivedDocumentItem) => restoreDocument(doc.id),
    onSuccess: async () => {
      toast.success(t('documents.toast.restored'));
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err: unknown) => {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    },
  });

  const canManage = useCallback(
    (_doc: DocumentItem, folder: DocumentFolderRow | undefined) =>
      canManageAll || (canManageFinance && folder?.system_code === 'finance_reports'),
    [canManageAll, canManageFinance],
  );

  const manage: DocumentManageActions = {
    canManage,
    onEdit: (doc) => setForm({ kind: 'edit', doc }),
    onNewVersion: setVersionDoc,
    onArchive: setArchiveTarget,
    onRestore: canManageAll || canManageFinance ? (doc) => restore.mutate(doc) : undefined,
    restoringId: restore.isPending ? restore.variables?.id : null,
  };

  const canUpload = canManageAll || canManageFinance;
  const uploadFolders = canManageAll
    ? folders
    : folders.filter((f) => f.system_code === 'finance_reports');
  const restrictedCount = docs.filter((d) => d.access_level === 'restricted').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('documents.admin.title')}
        subtitle={t('documents.admin.subtitle')}
        actions={
          canUpload ? (
            <div className="flex flex-wrap gap-2">
              {canManageAll ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setFolderDialog({ open: true, folder: null })}
                >
                  <FolderPlus className="size-4" aria-hidden="true" />
                  <span>{t('documents.folders.new')}</span>
                </Button>
              ) : null}
              <Button type="button" size="sm" onClick={() => setForm({ kind: 'create' })}>
                <Upload className="size-4" aria-hidden="true" />
                <span>{t('documents.admin.upload')}</span>
              </Button>
            </div>
          ) : null
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard label={t('documents.stats.total')} value={docs.length} icon={FileText} />
        <StatCard
          label={t('documents.stats.folders')}
          value={folders.length}
          icon={Folder}
          tone="info"
        />
        <StatCard
          label={t('documents.stats.restricted')}
          value={restrictedCount}
          icon={Lock}
          tone="warning"
          hint={t('documents.stats.restricted_hint')}
        />
      </StatGrid>

      <DocumentLibrary showAccess manage={manage} />

      {canManageAll ? (
        <DataPanel title={t('documents.folders.title')} count={folders.length} flush>
          <div {...scrollRegionProps('Tabel dokumen')}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t('documents.folders.name')}</th>
                  <th scope="col">{t('documents.folders.default_access')}</th>
                  <th scope="col">{t('documents.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {folders.map((folder) => (
                  <tr key={folder.id}>
                    <td data-label={t('documents.folders.name')} className="font-semibold">
                      {folder.name}
                    </td>
                    <td data-label={t('documents.folders.default_access')}>
                      {t(`documents.access.${folder.default_access}`)}
                    </td>
                    <td data-label={t('documents.columns.actions')}>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={t('documents.folders.rename_for', { name: folder.name })}
                        onClick={() => setFolderDialog({ open: true, folder })}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        <span>{t('documents.folders.rename')}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataPanel>
      ) : null}

      <DocumentFormDialog
        open={form.kind !== 'closed'}
        doc={form.kind === 'edit' ? form.doc : null}
        folders={form.kind === 'edit' ? folders : uploadFolders}
        estateId={estateId}
        onClose={() => setForm({ kind: 'closed' })}
      />
      <NewVersionDialog doc={versionDoc} estateId={estateId} onClose={() => setVersionDoc(null)} />
      <FolderDialog
        open={folderDialog.open}
        folder={folderDialog.folder}
        estateId={estateId}
        onClose={() => setFolderDialog({ open: false, folder: null })}
      />
      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => (open ? undefined : setArchiveTarget(null))}
        title={t('documents.archive.title')}
        description={t('documents.archive.description', { title: archiveTarget?.title ?? '' })}
        confirmLabel={t('documents.archive.confirm')}
        cancelLabel={t('common.cancel')}
        variant="destructive"
        loading={archive.isPending}
        onConfirm={() => archiveTarget && archive.mutate(archiveTarget)}
      />
    </div>
  );
}
