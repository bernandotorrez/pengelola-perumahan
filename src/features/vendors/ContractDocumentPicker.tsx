import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '@/components/ui/form-field';
import { listDocumentFolders, searchDocuments } from '@/features/documents/api';
import { groupContractDocuments } from './contractDocuments';

/**
 * Optional link from a contract to a document the user can already read. The list comes from
 * search_documents, so documents the caller cannot see (or archived ones) are never offered.
 */
export function ContractDocumentPicker({
  value,
  currentTitle,
  onChange,
}: {
  value: string | null;
  /** Title of the document already attached, when it is still readable. */
  currentTitle: string | null;
  onChange: (documentId: string | null) => void;
}) {
  const { t } = useTranslation();
  const folders = useQuery({ queryKey: ['documents', 'folders'], queryFn: listDocumentFolders });
  const documents = useQuery({
    queryKey: ['documents', 'list', '', 'all', 'all'],
    queryFn: () => searchDocuments(),
  });
  const groups = useMemo(
    () => groupContractDocuments(folders.data ?? [], documents.data ?? []),
    [folders.data, documents.data],
  );
  const listed = groups.some((group) => group.documents.some((doc) => doc.id === value));
  const loading = folders.isPending || documents.isPending;
  const failed = folders.isError || documents.isError;

  return (
    <FormField
      label={t('vendors.contract_document')}
      hint={failed ? t('vendors.contract_document_failed') : t('vendors.contract_document_hint')}
    >
      <select
        className="sp-field"
        name="document"
        value={value ?? ''}
        disabled={loading && !value}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">
          {loading ? t('vendors.contract_document_loading') : t('vendors.contract_document_none')}
        </option>
        {value && !listed && (
          <option value={value}>{currentTitle ?? t('vendors.contract_document_unavailable')}</option>
        )}
        {groups.map((group) => (
          <optgroup key={group.folderId} label={group.folderName}>
            {group.documents.map((doc) => (
              <option key={doc.id} value={doc.id}>{doc.title}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </FormField>
  );
}
