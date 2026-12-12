import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import {
  createDocument,
  documentMetaSchema,
  metaFieldErrors,
  parseTags,
  RESTRICTABLE_ROLES,
  updateDocument,
  type DocAccessLevel,
  type DocumentFolderRow,
  type DocumentItem,
  type DocumentMeta,
} from './api';
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, validateDocumentFile } from './files';

const ACCESS_LEVELS: DocAccessLevel[] = ['residents', 'board', 'restricted'];

interface FormState {
  title: string;
  description: string;
  folderId: string;
  tags: string;
  accessLevel: DocAccessLevel;
  accessRoles: DocumentMeta['accessRoles'];
  docDate: string;
}

function initialState(doc: DocumentItem | null, folders: DocumentFolderRow[]): FormState {
  if (doc) {
    return {
      title: doc.title,
      description: doc.description ?? '',
      folderId: doc.folder_id,
      tags: doc.tags.join(', '),
      accessLevel: doc.access_level,
      accessRoles: doc.access_roles,
      docDate: doc.doc_date ?? '',
    };
  }
  const first = folders[0];
  return {
    title: '',
    description: '',
    folderId: first?.id ?? '',
    tags: '',
    accessLevel: first?.default_access === 'restricted' ? 'board' : (first?.default_access ?? 'board'),
    accessRoles: [],
    docDate: '',
  };
}

function FormBody({
  doc,
  folders,
  estateId,
  onClose,
}: {
  doc: DocumentItem | null;
  folders: DocumentFolderRow[];
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [state, setState] = useState(() => initialState(doc, folders));
  const [files, setFiles] = useState<File[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const isEdit = doc !== null;

  const meta = {
    title: state.title,
    description: state.description,
    folderId: state.folderId,
    tags: parseTags(state.tags),
    accessLevel: state.accessLevel,
    accessRoles: state.accessRoles,
    docDate: state.docDate,
  };
  const errors = submitted ? metaFieldErrors(meta) : {};
  const file = files[0];
  const fileProblem = file ? validateDocumentFile(file) : null;
  const fileError = !submitted || isEdit
    ? undefined
    : !file
      ? t('documents.errors.file_required')
      : fileProblem
        ? t(fileProblem.key, fileProblem.values)
        : undefined;

  const save = useMutation({
    mutationFn: async (parsed: DocumentMeta) => {
      if (doc) {
        await updateDocument(doc.id, parsed);
        return;
      }
      if (!file) return;
      await createDocument({ ...parsed, estateId, file, fileName: file.name });
    },
    onSuccess: async () => {
      toast.success(t(isEdit ? 'documents.toast.updated' : 'documents.toast.created'));
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    },
  });

  function handleFolderChange(folderId: string) {
    const folder = folders.find((f) => f.id === folderId);
    setState((prev) => ({
      ...prev,
      folderId,
      // A new document inherits the folder's default visibility; edits keep the chosen one.
      ...(isEdit || !folder || folder.default_access === 'restricted'
        ? {}
        : { accessLevel: folder.default_access, accessRoles: [] }),
    }));
  }

  function toggleRole(role: DocumentMeta['accessRoles'][number], checked: boolean) {
    setState((prev) => ({
      ...prev,
      accessRoles: checked
        ? [...prev.accessRoles.filter((r) => r !== role), role]
        : prev.accessRoles.filter((r) => r !== role),
    }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const parsed = documentMetaSchema.safeParse(meta);
    if (!parsed.success) return;
    if (!isEdit && (!file || fileProblem)) return;
    save.mutate(parsed.data);
  }

  const text = (key?: string) => (key ? t(key) : undefined);

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormField label={t('documents.form.folder')} required error={text(errors.folderId)}>
        <Select value={state.folderId} onValueChange={handleFolderChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {folders.map((folder) => (
              <SelectItem key={folder.id} value={folder.id}>
                {folder.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>

      <FormField label={t('documents.form.title')} required error={text(errors.title)}>
        <Input
          value={state.title}
          maxLength={200}
          onChange={(e) => setState((prev) => ({ ...prev, title: e.target.value }))}
        />
      </FormField>

      <FormField
        label={t('documents.form.description')}
        hint={t('documents.form.description_hint')}
        error={text(errors.description)}
      >
        <Textarea
          value={state.description}
          maxLength={2000}
          onChange={(e) => setState((prev) => ({ ...prev, description: e.target.value }))}
        />
      </FormField>

      <FormField
        label={t('documents.form.tags')}
        hint={t('documents.form.tags_hint')}
        error={text(errors.tags)}
      >
        <Input
          value={state.tags}
          onChange={(e) => setState((prev) => ({ ...prev, tags: e.target.value }))}
        />
      </FormField>

      <FormField label={t('documents.form.doc_date')} hint={t('documents.form.doc_date_hint')}>
        <DatePicker
          value={state.docDate}
          onValueChange={(docDate) => setState((prev) => ({ ...prev, docDate }))}
        />
      </FormField>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-text">{t('documents.form.access')}</legend>
        <RadioGroup
          value={state.accessLevel}
          onValueChange={(value) =>
            setState((prev) => ({ ...prev, accessLevel: value as DocAccessLevel }))
          }
        >
          {ACCESS_LEVELS.map((level) => (
            <div key={level} className="flex items-start gap-3">
              <RadioGroupItem id={`doc-access-${level}`} value={level} className="mt-0.5" />
              <Label htmlFor={`doc-access-${level}`} className="block font-normal">
                <span className="block font-semibold">{t(`documents.access.${level}`)}</span>
                <span className="block text-sm text-text-muted">
                  {t(`documents.access.${level}_hint`)}
                </span>
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>

      {state.accessLevel === 'restricted' ? (
        <fieldset className="space-y-2 rounded-xl border border-divider p-3">
          <legend className="px-1 text-sm font-semibold text-text">
            {t('documents.form.roles')}
          </legend>
          <p className="text-sm text-text-muted">{t('documents.form.roles_hint')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {RESTRICTABLE_ROLES.map((role) => (
              <div key={role} className="flex items-center gap-2">
                <Checkbox
                  id={`doc-role-${role}`}
                  checked={state.accessRoles.includes(role)}
                  onCheckedChange={(checked) => toggleRole(role, checked === true)}
                />
                <Label htmlFor={`doc-role-${role}`} className="font-normal">
                  {t(`enums.app_role.${role}`)}
                </Label>
              </div>
            ))}
          </div>
          {errors.accessRoles ? (
            <p role="alert" className="text-sm font-medium text-danger-text">
              {t(errors.accessRoles)}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {isEdit ? null : (
        <FormField label={t('documents.form.file')} hint={t('documents.form.file_hint')} required error={fileError}>
          <FileUpload
            accept={DOCUMENT_ACCEPT}
            maxBytes={DOCUMENT_MAX_BYTES}
            maxFiles={1}
            value={files}
            onChange={setFiles}
          />
        </FormField>
      )}

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t(isEdit ? 'documents.form.save_changes' : 'documents.form.upload')}
        </Button>
      </div>
    </form>
  );
}

export function DocumentFormDialog({
  open,
  doc,
  folders,
  estateId,
  onClose,
}: {
  open: boolean;
  /** `null` creates a new document; a document edits its details. */
  doc: DocumentItem | null;
  folders: DocumentFolderRow[];
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(doc ? 'documents.form.edit_title' : 'documents.form.create_title')}</DialogTitle>
          <DialogDescription>
            {t(doc ? 'documents.form.edit_description' : 'documents.form.create_description')}
          </DialogDescription>
        </DialogHeader>
        <FormBody
          key={doc?.id ?? 'new'}
          doc={doc}
          folders={folders}
          estateId={estateId}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
