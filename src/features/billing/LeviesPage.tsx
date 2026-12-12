import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Receipt } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { createAndPublishLevy, listLevies } from './api';

export function LeviesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const leviesQuery = useQuery({ queryKey: ['billing', 'levies'], queryFn: listLevies });
  const rtsQuery = useQuery({
    queryKey: ['structure', 'rts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('rts').select('id, number, name').order('number');
      if (error) throw error;
      return data ?? [];
    },
  });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | null>(50000);
  const [dueDate, setDueDate] = useState('');
  const [selectedRts, setSelectedRts] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function handlePublishLevy(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !amount || amount <= 0 || !dueDate) {
      toast.error('Nama iuran, nominal, dan tanggal jatuh tempo wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const cnt = await createAndPublishLevy({
        name,
        description,
        amount,
        dueDate,
        audienceRtIds: selectedRts,
      });
      toast.success(`Iuran insidental diterbitkan untuk ${cnt} rumah.`);
      setOpen(false);
      setName('');
      setDescription('');
      setSelectedRts([]);
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  const levies = leviesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Iuran Insidental"
        subtitle="Kelola pungutan khusus seperti HUT RI, perbaikan gerbang, atau acara warga."
        actions={
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Iuran Insidental</span>
          </Button>
        }
      />

      {leviesQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : levies.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada iuran insidental"
          description="Buat iuran baru bila ada kegiatan atau perbaikan khusus warga."
        />
      ) : (
        <div className="space-y-3">
          {levies.map((levy) => (
            <Card key={levy.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle className="text-base">{levy.name}</CardTitle>
                  <StatusBadge domain="publish" value={levy.status} />
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
                <div>
                  {levy.description ? <p className="text-text">{levy.description}</p> : null}
                  <p className="mt-1 inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    <span>Jatuh tempo {formatDate(levy.due_date)}</span>
                  </p>
                </div>
                <span className="num text-base font-bold text-text">
                  <Money amount={levy.amount} />
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat & Terbitkan Iuran Insidental</DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePublishLevy} className="space-y-4">
            <FormField label="Nama iuran" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Iuran 17 Agustus 2026"
                required
              />
            </FormField>

            <FormField label="Keterangan (opsional)">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Nominal per rumah" required>
                <MoneyInput value={amount} onValueChange={setAmount} />
              </FormField>
              <FormField label="Jatuh tempo" required>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </FormField>
            </div>

            <div className="space-y-2 rounded-xl border border-divider p-3">
              <p className="text-sm font-medium text-text">
                Target RT (kosongkan untuk semua RT)
              </p>
              <div className="flex flex-wrap gap-4">
                {(rtsQuery.data ?? []).map((rt) => {
                  const boxId = `levy-rt-${rt.id}`;
                  const checked = selectedRts.includes(rt.id);
                  return (
                    <div key={rt.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        id={boxId}
                        checked={checked}
                        onCheckedChange={(next) => {
                          setSelectedRts((prev) =>
                            next ? [...prev, rt.id] : prev.filter((id) => id !== rt.id),
                          );
                        }}
                      />
                      <label htmlFor={boxId} className="cursor-pointer">
                        {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Terbitkan Tagihan Iuran
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
