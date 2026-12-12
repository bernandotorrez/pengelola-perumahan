import { i18n } from '@/app/i18n';
import { formatDate, formatDateTime, formatRupiah } from '@/lib/format';

/** Translator signature shared with i18next's `t`, kept minimal so tests can pass the real one. */
export type Translate = (key: string, options?: Record<string, string | number>) => string;

/** The app's i18n instance as a plain translator. */
export const translate: Translate = (key, options = {}) => i18n.t(key, options);

export interface PdfField {
  label: string;
  value: string;
}

export interface PdfSection {
  key: string;
  title: string;
  /** True when the export holds a list of items; false for a single record. */
  isList: boolean;
  /** One entry per item (a single entry for a record). Empty means "no data". */
  records: PdfField[][];
}

export interface PdfExportModel {
  generatedAt: string | null;
  name: string | null;
  email: string | null;
  sections: PdfSection[];
}

/** Meta keys shown in the document header instead of as sections. */
const META_KEYS = new Set(['format_version', 'generated_at']);

/** Technical identifiers and paths that mean nothing to a person reading the copy. */
const HIDDEN_FIELDS = new Set(['id', 'user_id', 'payment_id', 'bill_id', 'poll_id', 'avatar_path', 'link']);

/**
 * Defence in depth: the export RPC never returns NIK/KK material, but the PDF must not become the place where a
 * raw identity number leaks if that ever changes.
 */
const FORBIDDEN_KEY = /^(nik|kk_number|nik_enc|kk_enc|nik_hash|kk_hash|token|token_hash)$/;
const LONG_NUMBER = /\b\d{16}\b/g;
const MASK = '••••';

/** Raw enum value -> i18n namespace used elsewhere in the app. */
const ENUM_NAMESPACES: Record<string, string> = {
  relationship: 'enums.relationship',
  gender: 'enums.gender',
  residency_status: 'enums.residency_status',
  household_occupancy: 'enums.household_occupancy',
  household_status: 'status.household',
  method: 'enums.payment_method',
  bill_type: 'enums.bill_type',
  role: 'enums.app_role',
};

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function humanizeKey(key: string): string {
  const spaced = key.replaceAll('_', ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function fieldLabel(key: string, t: Translate): string {
  return t(`privacy_tools.pdf.fields.${key}`, { defaultValue: humanizeKey(key) });
}

function formatScalar(key: string, value: unknown, t: Translate): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return t(value ? 'privacy_tools.pdf.yes' : 'privacy_tools.pdf.no');
  if (typeof value === 'number') return key.endsWith('_rupiah') ? formatRupiah(value) : String(value);
  if (typeof value !== 'string') return '-';
  if (ISO_DATETIME.test(value)) return formatDateTime(value);
  if (ISO_DATE.test(value)) return formatDate(`${value}T12:00:00Z`);
  const namespace = ENUM_NAMESPACES[key];
  const text = namespace ? t(`${namespace}.${value}`, { defaultValue: value }) : value;
  return text.replace(LONG_NUMBER, MASK);
}

function formatValue(key: string, value: unknown, t: Translate): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return '-';
    return value
      .map((item) =>
        isRecord(item) ? fieldsOf(item, t).map((f) => `${f.label}: ${f.value}`).join('; ') : formatScalar(key, item, t),
      )
      .join('\n');
  }
  if (isRecord(value)) {
    return fieldsOf(value, t).map((f) => `${f.label}: ${f.value}`).join('; ') || '-';
  }
  return formatScalar(key, value, t);
}

function fieldsOf(record: Record<string, unknown>, t: Translate): PdfField[] {
  return Object.entries(record)
    .filter(([key]) => !HIDDEN_FIELDS.has(key) && !FORBIDDEN_KEY.test(key))
    .map(([key, value]) => ({ label: fieldLabel(key, t), value: formatValue(key, value, t) }));
}

/** Turns the export JSON into printable sections. Pure: no React, no network. */
export function buildExportModel(data: unknown, t: Translate): PdfExportModel {
  const source = isRecord(data) ? data : {};
  const generated = source.generated_at;
  const account = isRecord(source.account) ? source.account : {};
  const profile = isRecord(source.profile) ? source.profile : {};

  const sections: PdfSection[] = Object.entries(source)
    .filter(([key]) => !META_KEYS.has(key))
    .map(([key, value]) => {
      const isList = Array.isArray(value);
      const items = isList ? value : [value];
      const records = items
        .filter(isRecord)
        .map((item) => fieldsOf(item, t))
        .filter((fields) => fields.length > 0);
      return {
        key,
        title: t(`privacy_tools.pdf.sections.${key}`, { defaultValue: humanizeKey(key) }),
        isList,
        records,
      };
    });

  return {
    generatedAt: typeof generated === 'string' ? formatDateTime(generated) : null,
    name: typeof profile.full_name === 'string' ? profile.full_name : null,
    email: typeof account.email === 'string' ? account.email : null,
    sections,
  };
}
