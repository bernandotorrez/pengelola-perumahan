import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ExternalLink, FileText, Plus } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { downloadName } from '@/features/documents/files';
import { useDocumentDownload } from '@/features/documents/useDocumentDownload';
import { useOperationsAccess } from '@/features/maintenance/access';
import { MutationError } from '@/features/maintenance/MutationError';
import { formatDate } from '@/lib/format';
import { toAppError } from '@/lib/errors';
import { contractStatuses } from './constants';
import { listContracts, saveContract, type ContractDraft, type ContractRow } from './api';
import { ContractDocumentPicker } from './ContractDocumentPicker';

export function ContractsPanel({ vendorId }: { vendorId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const { download, busyPath } = useDocumentDownload();
  const [editor, setEditor] = useState<{ contract: ContractRow | null } | null>(null);

  const contracts = useQuery({
    queryKey: ['vendors', estateId, vendorId, 'contracts', ...scope],
    queryFn: () => listContracts(estateId, vendorId),
    enabled: Boolean(estateId),
  });
  const save = useMutation({
    mutationFn: (draft: ContractDraft) =>
      saveContract(estateId, vendorId, editor?.contract ?? null, draft),
    onSuccess: () => {
      setEditor(null);
      void client.invalidateQueries({ queryKey: ['vendors', estateId, vendorId, 'contracts'] });
      toast.success(t('vendors.contract_saved'));
    },
  });

  function open(contract: ContractRow | null) {
    save.reset();
    setEditor({ contract });
  }

  return (
    <div className="space-y-4">
      {contracts.isPending && <p role="status">{t('common.loading')}</p>}
      {contracts.isError && (
        <Alert variant="danger">{t(toAppError(contracts.error).messageKey)}</Alert>
      )}
      {contracts.isSuccess &&
        (contracts.data.length === 0 ? (
          <EmptyState
            title={t('vendors.contracts_empty')}
            icon={<FileText aria-hidden="true" />}
            action={
              canManageOperations ? (
                <Button onClick={() => open(null)}>{t('vendors.add_contract')}</Button>
              ) : undefined
            }
          />
        ) : (
          <DataPanel
            title={t('vendors.contracts')}
            description={t('vendors.contracts_hint')}
            count={contracts.data.length}
            flush
            actions={
              canManageOperations ? (
                <Button onClick={() => open(null)}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t('vendors.add_contract')}
                </Button>
              ) : undefined
            }
          >
            <div {...scrollRegionProps('Tabel kontrak vendor')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('vendors.contract_title')}</th>
                    <th scope="col">{t('vendors.contract_period')}</th>
                    <th scope="col">{t('vendors.contract_value')}</th>
                    <th scope="col">{t('vendors.status')}</th>
                    <th scope="col">{t('vendors.contract_document')}</th>
                    {canManageOperations && <th scope="col">{t('facilities.actions')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {contracts.data.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('vendors.contract_title')} className="font-semibold">
                        {item.title}
                      </td>
                      <td data-label={t('vendors.contract_period')}>
                        {formatDate(item.start_date)} -{' '}
                        {item.end_date ? formatDate(item.end_date) : t('vendors.no_end')}
                      </td>
                      <td data-label={t('vendors.contract_value')} className="num">
                        {item.value != null ? <Money amount={item.value} /> : '-'}
                      </td>
                      <td data-label={t('vendors.status')}>
                        <StatusBadge domain="contract" value={item.status} />
                      </td>
                      <td data-label={t('vendors.contract_document')}>
                        {item.documents ? (
                          <Button
                            variant="outline"
                            size="sm"
                            loading={busyPath === item.documents.file_path}
                            title={item.documents.title}
                            aria-label={t('vendors.open_document_named', { name: item.title })}
                            onClick={() =>
                              void download(
                                item.documents?.file_path ?? '',
                                downloadName(
                                  item.documents?.file_name ?? null,
                                  item.documents?.title ?? item.title,
                                  item.documents?.file_path ?? '',
                                ),
                              )
                            }
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                            {t('vendors.open_document')}
                          </Button>
                        ) : item.document_id ? (
                          <span className="text-sm text-text-muted">{t('vendors.document_unavailable')}</span>
                        ) : (
                          '-'
                        )}
                      </td>
                      {canManageOperations && (
                        <td data-label={t('facilities.actions')}>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={t('vendors.edit_contract_named', { name: item.title })}
                            onClick={() => open(item)}
                          >
                            {t('common.edit')}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        ))}
      {editor && (
        <ContractDialog
          key={editor.contract?.id ?? 'new'}
          contract={editor.contract}
          saving={save.isPending}
          error={save.error}
          onSave={(draft) => save.mutate(draft)}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}

function ContractDialog({
  contract,
  saving,
  error,
  onSave,
  onClose,
}: {
  contract: ContractRow | null;
  saving: boolean;
  error: unknown;
  onSave: (draft: ContractDraft) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<number | null>(contract?.value ?? null);
  const [documentId, setDocumentId] = useState<string | null>(contract?.document_id ?? null);
  const [problem, setProblem] = useState<'title' | 'start' | 'range' | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const title = read('title');
    const start = read('start');
    const end = read('end');
    if (title.length < 3) return setProblem('title');
    if (!start) return setProblem('start');
    if (end && end < start) return setProblem('range');
    setProblem(null);
    const reminder = Number(read('reminder'));
    onSave({
      title,
      value,
      start_date: start,
      end_date: end || null,
      status: contractStatuses.find((item) => item === read('status')) ?? 'active',
      reminder_days: Number.isInteger(reminder) && reminder >= 1 && reminder <= 180 ? reminder : 30,
      document_id: documentId,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t(contract ? 'vendors.edit_contract' : 'vendors.add_contract')}
          </DialogTitle>
          <DialogDescription>{t('vendors.contract_form_hint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <FormField
            label={t('vendors.contract_title')}
            required
            error={problem === 'title' ? t('vendors.contract_title_required') : undefined}
          >
            <Input name="title" defaultValue={contract?.title} maxLength={160} />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label={t('vendors.start_date')}
              required
              error={problem === 'start' ? t('vendors.start_required') : undefined}
            >
              <Input name="start" type="date" defaultValue={contract?.start_date} />
            </FormField>
            <FormField
              label={t('vendors.end_date')}
              error={problem === 'range' ? t('vendors.range_invalid') : undefined}
            >
              <Input name="end" type="date" defaultValue={contract?.end_date ?? ''} />
            </FormField>
            <FormField label={t('vendors.contract_value')}>
              <MoneyInput value={value} onValueChange={setValue} />
            </FormField>
            <FormField label={t('vendors.status')} required>
              <select
                className="sp-field"
                name="status"
                defaultValue={contract?.status ?? 'active'}
              >
                {contractStatuses.map((item) => (
                  <option key={item} value={item}>
                    {t(`status.contract.${item}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <div className="sm:col-span-2">
              <ContractDocumentPicker
                value={documentId}
                currentTitle={contract?.documents?.title ?? null}
                onChange={setDocumentId}
              />
            </div>
            <FormField
              label={t('vendors.reminder_days')}
              hint={t('vendors.reminder_hint')}
              required
            >
              <Input
                name="reminder"
                type="number"
                min={1}
                max={180}
                defaultValue={contract?.reminder_days ?? 30}
              />
            </FormField>
          </div>
          <MutationError error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
