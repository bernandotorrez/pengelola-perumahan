import { createFileRoute } from '@tanstack/react-router';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';

export const Route = createFileRoute('/atur-sandi')({
  component: AturSandiPage,
});

function AturSandiPage() {
  return (
    <AuthLayout>
      <PageHeader title="Atur Kata Sandi Baru" />
      <Card>
        <CardContent>
          <ResetPasswordForm />
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
