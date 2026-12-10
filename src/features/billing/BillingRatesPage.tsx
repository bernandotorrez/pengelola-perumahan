import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CalendarPlus, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { generateMonthlyBills, listBillingRates, setBillingRate } from './api';

function currentJakartaMonthStart(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

export function BillingRatesPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';

  const ratesQuery = useQuery({
    queryKey: ['billing', 'rates'],
    queryFn: listBillingRates,
  });

  const [amount, setAmount] = useState<number | null>(150000);
  const [effectiveMonth, setEffectiveMonth] = useState(currentJakartaMonthStart());
  const [note, setNote] = useState('');
  const [savingRate, setSavingRate] = useState(false);

  const [genMonth, setGenMonth] = useState(currentJakartaMonthStart());
  const [generating, setGenerating] = useState(false);

  async function handleSaveRate(e: React.FormEvent) {
    e.preventDefault();
    if (!amount || amount <= 0 || !effectiveMonth) {
      toast.error('Nominal tarif dan bulan berlaku wajib diisi.');
      return;
    }
    setSavingRate(true);
    try {
      await setBillingRate({
        amount,
        effectiveFrom: `${effectiveMonth}-01`,
        note,
      });
      toast.success('Tarif IPL berhasil disimpan.');
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['billing', 'rates'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSavingRate(false);
    }
  }

  async function handleGenerateBills() {
    if (!estateId || !genMonth) return;
    setGenerating(true);
    try {
      const count = await generateMonthlyBills(estateId, `${genMonth}-01`);
      toast.success(
        count > 0
          ? `${count} tagihan IPL periode ${genMonth} berhasil diterbitkan.`
          : `Semua tagihan IPL periode ${genMonth} sudah diterbitkan sebelumnya.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setGenerating(false);
    }
  }

  const rates = ratesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/tagihan">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Daftar Tagihan</span>
          </Link>
        </Button>
      </div>

      <PageHeader
        title="Tarif & Penerbitan Tagihan IPL"
        subtitle="Atur nominal IPL bulanan serta terbitkan tagihan per periode secara idempoten."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Atur Tarif IPL Bulanan</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveRate} className="space-y-4">
              <FormField label="Nominal IPL per bulan" required>
                <MoneyInput value={amount} onValueChange={setAmount} />
              </FormField>

              <FormField
                label="Berlaku mulai bulan"
                hint="Perubahan tarif tidak mengubah tagihan yang sudah terbit."
                required
              >
                <Input
                  type="month"
                  value={effectiveMonth}
                  onChange={(e) => setEffectiveMonth(e.target.value)}
                  required
                />
              </FormField>

              <FormField label="Catatan perubahan (opsional)">
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Penyesuaian gaji security hasil rapat RW"
                />
              </FormField>

              <Button type="submit" loading={savingRate}>
                Simpan Tarif IPL
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Terbitkan Tagihan Bulanan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-text-muted">
              Sistem otomatis menerbitkan tagihan setiap tanggal 1 pukul 00.05 WIB. Gunakan tombol
              ini jika perlu menerbitkan manual (aman dijalankan berulang / idempoten) dan otomatis
              memotong saldo deposit rumah.
            </p>
            <FormField label="Periode tagihan (bulan)">
              <Input
                type="month"
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
              />
            </FormField>
            <Button type="button" onClick={handleGenerateBills} loading={generating}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              <span>Terbitkan Tagihan Bulan Ini</span>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Riwayat Tarif IPL</CardTitle>
        </CardHeader>
        <CardContent>
          {ratesQuery.isLoading ? (
            <Skeleton className="h-28 w-full" />
          ) : rates.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada tarif IPL"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-divider text-text-muted">
                    <th className="py-2 pr-4 font-medium">Berlaku Mulai</th>
                    <th className="py-2 pr-4 font-medium">Nominal</th>
                    <th className="py-2 font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {rates.map((r) => (
                    <tr key={r.id} className="border-b border-divider last:border-b-0">
                      <td className="py-2.5 pr-4">{formatDate(r.effective_from)}</td>
                      <td className="num py-2.5 pr-4 font-semibold">
                        <Money amount={r.amount} />
                      </td>
                      <td className="py-2.5 text-text-muted">{r.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
