import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Database } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type BillingParty = Database['public']['Enums']['billing_party'];

export function UnitOwnerSection({
  unitId,
  unitLabel,
  currentBillingParty,
  canEdit,
}: {
  unitId: string;
  unitLabel: string;
  currentBillingParty: BillingParty;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const ownerQuery = useQuery({
    queryKey: ['unit-owners', unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('unit_owners')
        .select('*')
        .eq('unit_id', unitId)
        .is('until', null)
        .order('is_primary', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: Boolean(unitId),
  });

  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [billingParty, setBillingParty] = useState<BillingParty>(currentBillingParty);
  const [saving, setSaving] = useState(false);

  const owner = ownerQuery.data;

  function openEdit() {
    setFullName(owner?.full_name ?? '');
    setPhone(owner?.phone ?? null);
    setEmail(owner?.email ?? '');
    setBillingParty(currentBillingParty);
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error('Nama pemilik minimal 2 huruf.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('upsert_unit_owner', {
        p_unit_id: unitId,
        p_full_name: fullName.trim(),
        p_phone: phone ?? undefined,
        p_email: email.trim() || undefined,
        p_billing_party: billingParty,
      });
      if (error) throw error;
      toast.success(`Data pemilik rumah ${unitLabel} diperbarui.`);
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['unit-owners', unitId] });
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle>Pemilik Rumah & Penanggung IPL</CardTitle>
        {canEdit ? (
          <Button type="button" size="sm" variant="outline" onClick={openEdit}>
            Ubah Pemilik / Penanggung
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <span className="block text-text-muted">Nama pemilik</span>
          <strong>{owner?.full_name ?? 'Mengikuti KK pemilik'}</strong>
        </div>
        <div>
          <span className="block text-text-muted">Kontak pemilik</span>
          <strong className="num">{owner?.phone ?? owner?.email ?? '-'}</strong>
        </div>
        <div>
          <span className="block text-text-muted">Penanggung tagihan IPL</span>
          <strong>{currentBillingParty === 'tenant' ? 'Penyewa (tenant)' : 'Pemilik (owner)'}</strong>
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atur Pemilik & Penanggung IPL — {unitLabel}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Nama lengkap pemilik" required>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </FormField>
            <FormField label="Nomor WhatsApp / HP pemilik">
              <PhoneInput value={phone} onValueChange={setPhone} />
            </FormField>
            <FormField label="Email pemilik (opsional)">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </FormField>
            <FormField label="Penanggung tagihan IPL" required>
              <Select
                value={billingParty}
                onValueChange={(v) => setBillingParty(v as BillingParty)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Pemilik rumah (owner)</SelectItem>
                  <SelectItem value="tenant">Penghuni / Penyewa (tenant)</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={saving}>
                {t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
