import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, Download, Eye, FileText, History, Pencil, Upload } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import {
  listDocumentFolders,
  listDocumentYears,
  searchDocuments,
  type DocumentFolderRow,
  type DocumentItem,
} from './api';
import { DocumentPreviewDialog, type PreviewTarget } from './DocumentPreviewDialog';
import { DocumentVersionsDialog } from './DocumentVersionsDialog';
import { downloadName, formatFileSize, previewKind } from './files';
import { useDocumentDownload } from './useDocumentDownload';

const ALL = 'all';
const SEARCH_DEBOUNCE_MS = 300;

export interface DocumentManageActions {
  canManage: (doc: DocumentItem, folder: DocumentFolderRow | undefined) => boolean;
  onEdit: (doc: DocumentItem) => void;
  onNewVersion: (doc: DocumentItem) => void;
  onArchive: (doc: DocumentItem) => void;
}

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function AccessCell({ doc }: { doc: DocumentItem }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-0.5">
      <span className="font-medium">{t(`documents.access.${doc.access_level}`)}</span>
      {doc.access_level === 'restricted' ? (
        <p className="text-xs text-text-muted">
          {doc.access_roles.map((role) => t(`enums.app_role.${role}`)).join(', ')}
        </p>
      ) : null}
    </div>
  );
}

export function DocumentLibrary({
  showAccess = false,
  manage,
  toolbarActions,
}: {
  /** Show the access column (admin view). */
  showAccess?: boolean;
  manage?: DocumentManageActions;
  toolbarActions?: ReactNode;
}) {
  const { t } = useTranslation();
  const [searchText, setSearchText] = useState('');
  const [folderId, setFolderId] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const query = useDebounced(searchText.trim(), SEARCH_DEBOUNCE_MS);

  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [versionsDoc, setVersionsDoc] = useState<DocumentItem | null>(null);
  const { download, busyPath } = useDocumentDownload();

  const foldersQuery = useQuery({
    queryKey: ['documents', 'folders'],
    queryFn: listDocumentFolders,
  });
  const yearsQuery = useQuery({ queryKey: ['documents', 'years'], queryFn: listDocumentYears });
  const docsQuery = useQuery({
    queryKey: ['documents', 'list', query, folderId, year],
    queryFn: () =>
      searchDocuments({
        query,
        folderId: folderId === ALL ? undefined : folderId,
        year: year === ALL ? undefined : Number(year),
      }),
  });

  const folders = useMemo(() => foldersQuery.data ?? [], [foldersQuery.data]);
  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const docs = docsQuery.data ?? [];
  const filtering = query !== '' || folderId !== ALL || year !== ALL;

  function previewTargetFor(doc: DocumentItem): PreviewTarget {
    return {
      title: doc.title,
      filePath: doc.file_path,
      mimeType: doc.mime_type,
      downloadName: downloadName(doc.file_name, doc.title, doc.file_path),
    };
  }

  return (
    <div className="space-y-4">
      <FilterBar label={t('documents.filters.label')} actions={toolbarActions}>
        <Input
          type="search"
          aria-label={t('documents.filters.search_label')}
          placeholder={t('documents.filters.search_placeholder')}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />
        <Select value={folderId} onValueChange={setFolderId}>
          <SelectTrigger aria-label={t('documents.filters.folder_label')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('documents.filters.all_folders')}</SelectItem>
            {folders.map((folder) => (
              <SelectItem key={folder.id} value={folder.id}>
                {folder.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger aria-label={t('documents.filters.year_label')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('documents.filters.all_years')}</SelectItem>
            {(yearsQuery.data ?? []).map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBar>

      {docsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : docsQuery.isError ? (
        <Alert
          variant="danger"
          title={t('documents.list.load_failed')}
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void docsQuery.refetch()}
            >
              {t('common.retry')}
            </Button>
          }
        >
          {t('errors.unknown')}
        </Alert>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-6" aria-hidden="true" />}
          title={t(
            filtering ? 'documents.list.empty_filtered_title' : 'documents.list.empty_title',
          )}
          description={t(
            filtering
              ? 'documents.list.empty_filtered_description'
              : 'documents.list.empty_description',
          )}
        />
      ) : (
        <DataPanel title={t('documents.list.title')} count={docs.length} flush>
          <p role="status" className="sr-only">
            {t('documents.list.result_count', { count: docs.length })}
          </p>
          <div {...scrollRegionProps('Tabel dokumen')}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t('documents.columns.document')}</th>
                  <th scope="col">{t('documents.columns.folder')}</th>
                  {showAccess ? <th scope="col">{t('documents.columns.access')}</th> : null}
                  <th scope="col">{t('documents.columns.date')}</th>
                  <th scope="col">{t('documents.columns.version')}</th>
                  <th scope="col">{t('documents.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => {
                  const folder = folderById.get(doc.folder_id);
                  const name = downloadName(doc.file_name, doc.title, doc.file_path);
                  return (
                    <tr key={doc.id}>
                      <td data-label={t('documents.columns.document')} className="min-w-0">
                        <p className="font-semibold text-text">{doc.title}</p>
                        {doc.description ? (
                          <p className="line-clamp-2 text-sm text-text-muted">{doc.description}</p>
                        ) : null}
                        {doc.tags.length > 0 ? (
                          <ul
                            className="mt-1 flex flex-wrap gap-1"
                            aria-label={t('documents.columns.tags')}
                          >
                            {doc.tags.map((tag) => (
                              <li
                                key={tag}
                                className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs text-text-muted"
                              >
                                {tag}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </td>
                      <td data-label={t('documents.columns.folder')}>{folder?.name ?? '-'}</td>
                      {showAccess ? (
                        <td data-label={t('documents.columns.access')}>
                          <AccessCell doc={doc} />
                        </td>
                      ) : null}
                      <td data-label={t('documents.columns.date')} className="num">
                        {formatDate(doc.doc_date ?? doc.created_at)}
                      </td>
                      <td data-label={t('documents.columns.version')} className="num">
                        v{doc.current_version} · {formatFileSize(doc.size_bytes)}
                      </td>
                      <td data-label={t('documents.columns.actions')}>
                        <div className="flex flex-wrap justify-end gap-1.5 md:justify-start">
                          {previewKind(doc.mime_type) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={t('documents.actions.preview_for', { title: doc.title })}
                              onClick={() => setPreview(previewTargetFor(doc))}
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                              <span>{t('documents.actions.preview')}</span>
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={busyPath === doc.file_path}
                            aria-label={t('documents.actions.download_for', { title: doc.title })}
                            onClick={() => void download(doc.file_path, name)}
                          >
                            <Download className="size-3.5" aria-hidden="true" />
                            <span>{t('documents.actions.download')}</span>
                          </Button>
                          {doc.current_version > 1 || manage ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={t('documents.actions.versions_for', { title: doc.title })}
                              onClick={() => setVersionsDoc(doc)}
                            >
                              <History className="size-3.5" aria-hidden="true" />
                              <span>{t('documents.actions.versions')}</span>
                            </Button>
                          ) : null}
                          {manage?.canManage(doc, folder) ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={t('documents.actions.edit_for', { title: doc.title })}
                                onClick={() => manage.onEdit(doc)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span>{t('documents.actions.edit')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={t('documents.actions.new_version_for', {
                                  title: doc.title,
                                })}
                                onClick={() => manage.onNewVersion(doc)}
                              >
                                <Upload className="size-3.5" aria-hidden="true" />
                                <span>{t('documents.actions.new_version')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={t('documents.actions.archive_for', {
                                  title: doc.title,
                                })}
                                onClick={() => manage.onArchive(doc)}
                              >
                                <Archive className="size-3.5" aria-hidden="true" />
                                <span>{t('documents.actions.archive')}</span>
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DataPanel>
      )}

      <DocumentPreviewDialog
        target={preview}
        onClose={() => setPreview(null)}
        onDownload={(target) => void download(target.filePath, target.downloadName)}
      />
      <DocumentVersionsDialog
        doc={versionsDoc}
        onClose={() => setVersionsDoc(null)}
        onPreview={setPreview}
        onDownload={(path, fileName) => void download(path, fileName)}
      />
    </div>
  );
}
