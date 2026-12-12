import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import { toAppError } from '@/lib/errors';
import { addDocumentVersion, type DocumentItem } from './api';
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, validateDocumentFile } from './files';

function VersionForm({
  doc,
  estateId,
  onClose,
}: {
  doc: DocumentItem;
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const file = files[0];
  const problem = file ? validateDocumentFile(file) : null;
  const fileError = !submitted
    ? undefined
    : !file
      ? t('documents.errors.file_required')
      : problem
        ? t(problem.key, problem.values)
        : undefined;

  const save = useMutation({
    mutationFn: async () => {
      if (!file) return 0;
      return addDocumentVersion({ estateId, documentId: doc.id, file, note });
    },
    onSuccess: async (version) => {
      toast.success(t('documents.toast.version_added', { version }));
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!file || problem) return;
    save.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormField label={t('documents.form.file')} hint={t('documents.form.file_hint')} required error={fileError}>
        <FileUpload
          accept={DOCUMENT_ACCEPT}
          maxBytes={DOCUMENT_MAX_BYTES}
          maxFiles={1}
          value={files}
          onChange={setFiles}
        />
      </FormField>
      <FormField label={t('documents.form.version_note')} hint={t('documents.form.version_note_hint')}>
        <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t('documents.form.save_version')}
        </Button>
      </div>
    </form>
  );
}

export function NewVersionDialog({
  doc,
  estateId,
  onClose,
}: {
  doc: DocumentItem | null;
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={doc !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('documents.form.version_title', { title: doc?.title ?? '' })}</DialogTitle>
          <DialogDescription>
            {t('documents.form.version_description', { version: (doc?.current_version ?? 0) + 1 })}
          </DialogDescription>
        </DialogHeader>
        {doc ? <VersionForm key={doc.id} doc={doc} estateId={estateId} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}
