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
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toAppError } from '@/lib/errors';
import {
  createDocumentFolder,
  renameDocumentFolder,
  type DocAccessLevel,
  type DocumentFolderRow,
} from './api';

type FolderAccess = Exclude<DocAccessLevel, 'restricted'>;

function FolderForm({
  folder,
  estateId,
  onClose,
}: {
  folder: DocumentFolderRow | null;
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [name, setName] = useState(folder?.name ?? '');
  const [access, setAccess] = useState<FolderAccess>('board');
  const [submitted, setSubmitted] = useState(false);
  const trimmed = name.trim();
  const invalid = trimmed.length < 2 || trimmed.length > 80;

  const save = useMutation({
    mutationFn: async () => {
      if (folder) {
        await renameDocumentFolder(folder.id, trimmed);
      } else {
        await createDocumentFolder({ estateId, name: trimmed, defaultAccess: access });
      }
    },
    onSuccess: async () => {
      toast.success(t(folder ? 'documents.toast.folder_renamed' : 'documents.toast.folder_created'));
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
    if (!invalid) save.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormField
        label={t('documents.folders.name')}
        required
        error={submitted && invalid ? t('documents.errors.invalid_folder_name') : undefined}
      >
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </FormField>
      {folder ? null : (
        <FormField label={t('documents.folders.default_access')} hint={t('documents.folders.default_access_hint')}>
          <Select value={access} onValueChange={(v) => setAccess(v as FolderAccess)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="residents">{t('documents.access.residents')}</SelectItem>
              <SelectItem value="board">{t('documents.access.board')}</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      )}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

export function FolderDialog({
  open,
  folder,
  estateId,
  onClose,
}: {
  open: boolean;
  /** `null` creates a folder; a folder renames it. */
  folder: DocumentFolderRow | null;
  estateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(folder ? 'documents.folders.rename_title' : 'documents.folders.new_title')}</DialogTitle>
          <DialogDescription>{t('documents.folders.description')}</DialogDescription>
        </DialogHeader>
        <FolderForm key={folder?.id ?? 'new'} folder={folder} estateId={estateId} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
