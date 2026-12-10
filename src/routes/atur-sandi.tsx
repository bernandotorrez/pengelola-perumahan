import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';

export const Route = createFileRoute('/atur-sandi')({
  component: AturSandiPage,
});

function AturSandiPage() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader title="Atur Kata Sandi Baru" />
      <Card>
        <CardContent>
          <ResetPasswordForm />
        </CardContent>
      </Card>
    </main>
  );
}
