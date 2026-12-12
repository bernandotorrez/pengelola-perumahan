import { describe, expect, it } from 'vitest';
import { metaFieldErrors, parseTags } from './api';
import {
  DOCUMENT_MAX_BYTES,
  downloadName,
  formatFileSize,
  previewKind,
  resolveDocumentMime,
  validateDocumentFile,
} from './files';

describe('validateDocumentFile', () => {
  it.each(['laporan.pdf', 'surat.DOCX', 'kas.xlsx', 'foto.jpg', 'foto.jpeg', 'denah.png'])(
    'accepts %s',
    (name) => {
      expect(validateDocumentFile({ name, size: 1024 })).toBeNull();
    },
  );

  it('rejects unsupported extensions with the list of allowed formats', () => {
    expect(validateDocumentFile({ name: 'virus.exe', size: 1024 })).toEqual({
      key: 'documents.errors.invalid_file_type_detail',
      values: { types: 'PDF, DOCX, XLSX, JPG, PNG' },
    });
    expect(validateDocumentFile({ name: 'tanpa-ekstensi', size: 1024 })?.key).toBe(
      'documents.errors.invalid_file_type_detail',
    );
  });

  it('rejects empty files and files above 20 MB with readable sizes', () => {
    expect(validateDocumentFile({ name: 'a.pdf', size: 0 })?.key).toBe('documents.errors.file_empty');
    expect(validateDocumentFile({ name: 'a.pdf', size: DOCUMENT_MAX_BYTES })).toBeNull();
    expect(validateDocumentFile({ name: 'a.pdf', size: DOCUMENT_MAX_BYTES + 1 })).toEqual({
      key: 'documents.errors.file_too_large_detail',
      values: { size: '20.0 MB', max: '20.0 MB' },
    });
    expect(validateDocumentFile({ name: 'a.pdf', size: 25 * 1024 * 1024 })?.values.size).toBe('25.0 MB');
  });
});

describe('file helpers', () => {
  it('derives MIME from the extension, not from the browser', () => {
    expect(resolveDocumentMime('Laporan.PDF')).toBe('application/pdf');
    expect(resolveDocumentMime('x.docx')).toContain('wordprocessingml');
    expect(resolveDocumentMime('x.zip')).toBeNull();
  });

  it('previews only PDFs and images', () => {
    expect(previewKind('application/pdf')).toBe('pdf');
    expect(previewKind('image/png')).toBe('image');
    expect(previewKind('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBeNull();
  });

  it('formats sizes and download names', () => {
    expect(formatFileSize(512)).toBe('1 KB');
    expect(formatFileSize(1536 * 1024)).toBe('1.5 MB');
    expect(downloadName('asli.pdf', 'Judul', 'e/d/x.pdf')).toBe('asli.pdf');
    expect(downloadName(null, 'Judul', 'e/d/x.pdf')).toBe('Judul.pdf');
  });
});

describe('parseTags and metaFieldErrors', () => {
  it('splits, lowercases and de-duplicates tags', () => {
    expect(parseTags(' Peraturan, KEBERSIHAN ,peraturan\n warga   baru ,,')).toEqual([
      'peraturan',
      'kebersihan',
      'warga baru',
    ]);
    expect(parseTags('')).toEqual([]);
  });

  const valid = {
    title: 'Tata Tertib',
    description: '',
    folderId: 'f1',
    tags: [],
    accessLevel: 'residents',
    accessRoles: [],
    docDate: '',
  };

  it('accepts a valid form', () => {
    expect(metaFieldErrors(valid)).toEqual({});
  });

  it('reports one message key per field', () => {
    expect(
      metaFieldErrors({
        ...valid,
        title: 'x',
        folderId: '',
        tags: Array.from({ length: 11 }, (_, i) => `t${i}`),
      }),
    ).toEqual({
      title: 'documents.errors.invalid_title',
      folderId: 'documents.errors.folder_required',
      tags: 'documents.errors.invalid_tags',
    });
  });

  it('requires roles for restricted documents only', () => {
    expect(metaFieldErrors({ ...valid, accessLevel: 'restricted' })).toEqual({
      accessRoles: 'documents.errors.roles_required',
    });
    expect(metaFieldErrors({ ...valid, accessLevel: 'restricted', accessRoles: ['bendahara'] })).toEqual({});
  });

  it('rejects tags longer than 30 characters', () => {
    expect(metaFieldErrors({ ...valid, tags: ['x'.repeat(31)] }).tags).toBe('documents.errors.invalid_tags');
  });
});
