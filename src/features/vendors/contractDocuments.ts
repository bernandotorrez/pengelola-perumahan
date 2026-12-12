import type { DocumentFolderRow, DocumentItem } from '@/features/documents/api';

/** System code of the "Kontrak Vendor" folder (docs/04, default document folders). */
export const CONTRACT_FOLDER_CODE = 'contracts';

export interface DocumentGroup {
  folderId: string;
  folderName: string;
  documents: DocumentItem[];
}

/**
 * Groups readable documents by folder for the contract picker. The contracts folder always comes
 * first, the other folders keep their configured order, and empty folders are dropped.
 */
export function groupContractDocuments(
  folders: DocumentFolderRow[],
  documents: DocumentItem[],
): DocumentGroup[] {
  const ordered = [...folders].sort((a, b) => {
    const rank = (folder: DocumentFolderRow) => (folder.system_code === CONTRACT_FOLDER_CODE ? 0 : 1);
    return rank(a) - rank(b) || a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'id');
  });
  return ordered
    .map((folder) => ({
      folderId: folder.id,
      folderName: folder.name,
      documents: documents
        .filter((doc) => doc.folder_id === folder.id)
        .sort((a, b) => a.title.localeCompare(b.title, 'id')),
    }))
    .filter((group) => group.documents.length > 0);
}
