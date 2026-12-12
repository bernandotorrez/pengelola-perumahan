import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Ban, CheckCircle2, HelpCircle } from '@/components/icons';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { verifyReceiptPublic } from './api';

export function PublicReceiptVerifyPage({ code }: { code: string }) {
  const query = useQuery({
    queryKey: ['public', 'receipt-verify', code],
    queryFn: () => verifyReceiptPublic(code),
  });

  const res = query.data;

  return (
    <div className="mx-auto max-w-lg space-y-6 px-4 py-8">
      <PageHeader
        title="Verifikasi Keaslian Kuitansi"
        subtitle={`Kode verifikasi: ${code.toUpperCase()}`}
      />

      {query.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : !res || res.status === 'not_found' ? (
        <Card>
          <CardContent className="space-y-3 pt-6 text-center">
            <HelpCircle className="mx-auto h-10 w-10 text-danger-text" aria-hidden="true" />
            <h2 className="text-lg font-bold text-text">Kuitansi Tidak Ditemukan</h2>
            <p className="text-sm text-text-muted">
              Kode verifikasi ini tidak terdaftar dalam sistem SatuPagar.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              {res.status === 'valid' ? (
                <CheckCircle2 className="h-6 w-6 text-success-text" aria-hidden="true" />
              ) : (
                <Ban className="h-6 w-6 text-danger-text" aria-hidden="true" />
              )}
              <CardTitle>
                {res.status === 'valid'
                  ? 'Kuitansi Resmi & Sah'
                  : 'Kuitansi Dibatalkan'}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="text-text-muted">Perumahan: </span>
              <strong>{res.estate_name}</strong>
            </p>
            <p>
              <span className="text-text-muted">Nomor kuitansi: </span>
              <strong>{res.number}</strong>
            </p>
            <p>
              <span className="text-text-muted">Rumah: </span>
              <strong>{res.unit_label}</strong>
            </p>
            <p>
              <span className="text-text-muted">Nominal: </span>
              <strong className="num">
                <Money amount={res.total ?? 0} />
              </strong>
            </p>
            {res.issued_at ? (
              <p>
                <span className="text-text-muted">Tanggal terbit: </span>
                <strong>{formatDateTime(res.issued_at)}</strong>
              </p>
            ) : null}
            {res.voided_at ? (
              <p className="rounded-[8px] bg-danger-soft px-3 py-2 text-danger-text">
                Alasan pembatalan: {res.void_reason || 'Dibatalkan oleh bendahara'}
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}

      <div className="text-center">
        <Button asChild variant="outline" size="sm">
          <Link to="/masuk">Masuk ke SatuPagar</Link>
        </Button>
      </div>
    </div>
  );
}
