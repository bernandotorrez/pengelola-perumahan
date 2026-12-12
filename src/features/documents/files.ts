export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;

const DOCUMENT_FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Extension list for `FileUpload`; the extension check keeps the error message readable. */
export const DOCUMENT_ACCEPT = Object.keys(DOCUMENT_FILE_TYPES).map((ext) => `.${ext}`);

export type DocumentFileErrorKey =
  | 'documents.errors.file_empty'
  | 'documents.errors.invalid_file_type_detail'
  | 'documents.errors.file_too_large_detail';

export interface DocumentFileError {
  key: DocumentFileErrorKey;
  values: Record<string, string>;
}

export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
}

/** MIME type from the file extension. Browsers report empty or wrong types for DOCX/XLSX, so this is the source of truth. */
export function resolveDocumentMime(fileName: string): string | null {
  return DOCUMENT_FILE_TYPES[fileExtension(fileName)] ?? null;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateDocumentFile(file: { name: string; size: number }): DocumentFileError | null {
  if (!resolveDocumentMime(file.name)) {
    return {
      key: 'documents.errors.invalid_file_type_detail',
      values: { types: 'PDF, DOCX, XLSX, JPG, PNG' },
    };
  }
  if (file.size <= 0) return { key: 'documents.errors.file_empty', values: {} };
  if (file.size > DOCUMENT_MAX_BYTES) {
    return {
      key: 'documents.errors.file_too_large_detail',
      values: { size: formatFileSize(file.size), max: formatFileSize(DOCUMENT_MAX_BYTES) },
    };
  }
  return null;
}

export type PreviewKind = 'pdf' | 'image';

export function previewKind(mime: string): PreviewKind | null {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/jpeg' || mime === 'image/png') return 'image';
  return null;
}

/** Download name: the original file name when known, else the title plus the stored extension. */
export function downloadName(fileName: string | null, title: string, filePath: string): string {
  if (fileName) return fileName;
  const ext = fileExtension(filePath);
  return ext ? `${title}.${ext}` : title;
}
