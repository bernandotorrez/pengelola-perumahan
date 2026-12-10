import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/akun/keamanan/mfa')({
  component: () => <PlaceholderPage title="Verifikasi Dua Langkah (MFA)" backTo="/akun/keamanan" />,
});
