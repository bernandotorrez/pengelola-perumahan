import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { contrastRatio } from '../../scripts/check-contrast';
import { CONTRAST_PAIRS } from '../../scripts/contrast-pairs';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

export const Route = createFileRoute('/dev/ui')({
  component: DevUiPage,
});

function DevUiPage() {
  if (!import.meta.env.DEV) {
    return (
      <main id="main" className="mx-auto max-w-3xl p-6">
        <PageHeader title="Halaman Tidak Tersedia" />
        <p className="text-text-muted">Halaman ini hanya tersedia pada mode pengembangan.</p>
      </main>
    );
  }

  return <DevUiShowcase />;
}

function DevUiShowcase() {
  const [dark, setDark] = useState(false);
  const [money, setMoney] = useState<number | null>(150000);
  const [phone, setPhone] = useState<string | null>('6281234567890');
  const [unit, setUnit] = useState('C-12');
  const [date, setDate] = useState('2026-12-10');
  const [files, setFiles] = useState<File[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    if (next) {
      document.documentElement.dataset.theme = 'dark';
    } else {
      delete document.documentElement.dataset.theme;
    }
  };

  return (
    <main id="main" className="mx-auto max-w-5xl space-y-8 p-6">
      <PageHeader
        title="Design System Asri"
        subtitle="Palet warna, kontras WCAG AA, dan seluruh komponen dasar."
        actions={
          <Button variant="outline" onClick={toggleTheme}>
            {dark ? 'Mode terang' : 'Mode gelap'}
          </Button>
        }
      />

      <section aria-labelledby="sec-palette" className="space-y-4">
        <h2 id="sec-palette" className="text-xl font-bold text-text">
          Palet &amp; Rasio Kontras
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CONTRAST_PAIRS.slice(0, 12).map((p) => {
            const ratio = contrastRatio(p.fg, p.bg);
            const isTextPair = p.min >= 4.5;
            return (
              <div
                key={p.name}
                className="flex items-center justify-between gap-2 rounded-[10px] border-2 p-3"
                style={
                  isTextPair
                    ? { backgroundColor: p.bg, color: p.fg, borderColor: 'var(--wk-divider)' }
                    : {
                        backgroundColor: p.bg,
                        color: '#1c2421',
                        borderColor: p.fg,
                      }
                }
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {!isTextPair ? (
                    <span
                      aria-hidden="true"
                      className="inline-block h-4 w-4 shrink-0 rounded"
                      style={{ backgroundColor: p.fg }}
                    />
                  ) : null}
                  <span>{p.name}</span>
                </span>
                <span className="num text-xs font-bold">{ratio.toFixed(2)}:1</span>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="sec-buttons" className="space-y-4">
        <h2 id="sec-buttons" className="text-xl font-bold text-text">
          Tombol &amp; Status
        </h2>
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="accent">Accent</Button>
              <Button disabled>Disabled</Button>
              <Button loading loadingText="Menyimpan…">
                Simpan
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge domain="bill" value="unpaid" />
              <StatusBadge domain="bill" value="pending_verification" />
              <StatusBadge domain="bill" value="paid" />
              <StatusBadge domain="bill" value="waived" />
              <StatusBadge domain="panic" value="active" />
            </div>
            <p className="text-base">
              Contoh nominal: <Money amount={450000} className="font-bold" />
            </p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="sec-forms" className="space-y-4">
        <h2 id="sec-forms" className="text-xl font-bold text-text">
          Input &amp; Kontrol Form
        </h2>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Contoh Form</CardTitle>
              <CardDescription>Label, hint, state error, dan kontrol aksesibel.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <FormField label="Nama lengkap" required hint="Sesuai kartu keluarga">
              <Input placeholder="Contoh: Siti Rahayu" />
            </FormField>

            <FormField label="Input dengan error" error="Nominal tidak boleh kosong.">
              <Input defaultValue="" />
            </FormField>

            <FormField label="Nominal IPL">
              <MoneyInput value={money} onValueChange={setMoney} aria-label="Nominal IPL" />
            </FormField>

            <FormField label="Nomor WhatsApp">
              <PhoneInput value={phone} onValueChange={setPhone} aria-label="Nomor WhatsApp" />
            </FormField>

            <FormField label="Pilih rumah">
              <Combobox
                value={unit}
                onValueChange={setUnit}
                options={[
                  { value: 'C-12', label: 'C-12 (RT 03)' },
                  { value: 'A-03', label: 'A-03 (RT 01)' },
                ]}
              />
            </FormField>

            <FormField label="Tanggal transfer">
              <DatePicker value={date} onValueChange={setDate} />
            </FormField>

            <FormField label="Kategori">
              <Select defaultValue="general">
                <SelectTrigger aria-label="Kategori">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">Umum</SelectItem>
                  <SelectItem value="finance">Keuangan</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Catatan">
              <Textarea placeholder="Tulis catatan tambahan…" />
            </FormField>

            <div className="space-y-3 md:col-span-2">
              <div className="flex items-center gap-3">
                <Checkbox id="chk-demo" defaultChecked />
                <label htmlFor="chk-demo" className="text-sm font-medium text-text">
                  Saya menyetujui ketentuan
                </label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="sw-demo" />
                <label htmlFor="sw-demo" className="text-sm font-medium text-text">
                  Kirim notifikasi ke warga
                </label>
              </div>
              <RadioGroup defaultValue="a" className="flex gap-4">
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="a" id="rad-a" />
                  <label htmlFor="rad-a" className="text-sm text-text">
                    Pilihan A
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="b" id="rad-b" />
                  <label htmlFor="rad-b" className="text-sm text-text">
                    Pilihan B
                  </label>
                </div>
              </RadioGroup>
            </div>

            <div className="md:col-span-2">
              <FormField label="Unggah bukti">
                <FileUpload
                  accept={['image/jpeg', 'image/png', 'application/pdf']}
                  maxBytes={5 * 1024 * 1024}
                  maxFiles={3}
                  value={files}
                  onChange={setFiles}
                  capture
                />
              </FormField>
            </div>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="sec-feedback" className="space-y-4">
        <h2 id="sec-feedback" className="text-xl font-bold text-text">
          Alert, Tabs, Dialog, Skeleton &amp; Empty State
        </h2>
        <div className="space-y-3">
          <Alert variant="info" title="Informasi">
            Tagihan IPL bulan ini terbit setiap tanggal 1.
          </Alert>
          <Alert variant="danger" title="Perhatian">
            Ada 2 pembayaran menunggu pemeriksaan.
          </Alert>
        </div>

        <Tabs defaultValue="tab1">
          <TabsList>
            <TabsTrigger value="tab1">Ringkasan</TabsTrigger>
            <TabsTrigger value="tab2">Riwayat</TabsTrigger>
          </TabsList>
          <TabsContent value="tab1">
            <Skeleton className="h-16 w-full" />
          </TabsContent>
          <TabsContent value="tab2">
            <EmptyState
              title="Belum ada riwayat"
              description="Riwayat transaksi akan tampil setelah pembayaran disetujui."
              action={<Button onClick={() => setConfirmOpen(true)}>Buka dialog konfirmasi</Button>}
            />
          </TabsContent>
        </Tabs>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Tolak pembayaran ini?"
          description="Warga akan menerima alasan penolakan dan dapat mengunggah ulang bukti transfer."
          confirmLabel="Tolak pembayaran"
          variant="destructive"
          onConfirm={() => setConfirmOpen(false)}
        />
      </section>
    </main>
  );
}
