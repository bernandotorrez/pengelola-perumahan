import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useOperationsAccess } from '@/features/maintenance/access';
import { MutationError } from '@/features/maintenance/MutationError';
import { getVendorBank, setVendorBank, type BankAccount, type Vendor } from './api';

/**
 * Everyone on the board sees the masked label. Only the finance roles can read the full account
 * (RLS on vendor_bank_accounts), and even they must press the reveal button first.
 */
export function VendorBankPanel({ vendor }: { vendor: Vendor }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canReadBank, canWriteBank } = useOperationsAccess();
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const bank = useQuery({
    queryKey: ['vendors', estateId, vendor.id, 'bank', ...scope],
    queryFn: () => getVendorBank(estateId, vendor.id),
    enabled: Boolean(estateId) && canReadBank && Boolean(vendor.bank_account_masked),
  });
  const save = useMutation({
    mutationFn: (account: BankAccount | null) => setVendorBank(vendor.id, account),
    onSuccess: () => {
      setEditing(false);
      setRevealed(false);
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('vendors.bank_saved'));
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const account = {
      bank_name: read('bank'),
      account_number: read('number').replace(/[\s-]/g, ''),
      account_holder: read('holder'),
    };
    const valid =
      account.bank_name.length >= 2 && /^\d{5,30}$/.test(account.account_number) && account.account_holder.length >= 2;
    setInvalid(!valid);
    if (valid) save.mutate(account);
  }

  const full = bank.data;
  return (
    <Card className="space-y-3">
      <CardTitle>{t('vendors.bank_account')}</CardTitle>
      {vendor.bank_account_masked ? (
        <p className="num font-semibold" data-testid="bank-masked">{vendor.bank_account_masked}</p>
      ) : (
        <p className="text-text-muted">{t('vendors.no_bank')}</p>
      )}
      {!canReadBank && vendor.bank_account_masked && (
        <p className="text-sm text-text-muted">{t('vendors.bank_masked_hint')}</p>
      )}
      {canReadBank && vendor.bank_account_masked && (
        <>
          {bank.isError && <MutationError error={bank.error} />}
          {full && revealed ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div><dt className="text-sm text-text-muted">{t('vendors.bank_name')}</dt><dd className="font-semibold">{full.bank_name}</dd></div>
              <div><dt className="text-sm text-text-muted">{t('vendors.account_number')}</dt><dd className="num font-semibold">{full.account_number}</dd></div>
              <div><dt className="text-sm text-text-muted">{t('vendors.account_holder')}</dt><dd className="font-semibold">{full.account_holder}</dd></div>
            </dl>
          ) : null}
          {full && (
            <Button variant="outline" size="sm" onClick={() => setRevealed((value) => !value)}>
              {t(revealed ? 'vendors.hide_bank' : 'vendors.reveal_bank')}
            </Button>
          )}
        </>
      )}
      {canWriteBank && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => { save.reset(); setInvalid(false); setEditing(true); }}>
            {t(vendor.bank_account_masked ? 'vendors.replace_bank' : 'vendors.set_bank')}
          </Button>
          {vendor.bank_account_masked && (
            <Button variant="ghost" size="sm" loading={save.isPending} onClick={() => save.mutate(null)}>
              {t('vendors.remove_bank')}
            </Button>
          )}
        </div>
      )}
      {editing && (
        <form className="space-y-3" onSubmit={submit} noValidate>
          <p className="text-sm text-text-muted">{t('vendors.bank_write_hint')}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label={t('vendors.bank_name')} required>
              <Input name="bank" maxLength={60} autoComplete="off" />
            </FormField>
            <FormField label={t('vendors.account_number')} required>
              <Input name="number" inputMode="numeric" maxLength={40} autoComplete="off" />
            </FormField>
            <FormField label={t('vendors.account_holder')} required>
              <Input name="holder" maxLength={100} autoComplete="off" />
            </FormField>
          </div>
          {invalid && <p role="alert" className="text-sm font-medium text-danger-text">{t('vendors.invalid_bank_account')}</p>}
          <MutationError error={save.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
