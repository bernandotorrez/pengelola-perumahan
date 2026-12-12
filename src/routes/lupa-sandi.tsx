import { createFileRoute } from '@tanstack/react-router';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { ForgotPasswordForm } from '@/features/auth/components/ForgotPasswordForm';

export const Route = createFileRoute('/lupa-sandi')({
  component: LupaSandiPage,
});

function LupaSandiPage() {
  return (
    <AuthLayout>
      <PageHeader title="Lupa Kata Sandi" backTo="/masuk" />
      <Card>
        <CardContent>
          <ForgotPasswordForm />
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
