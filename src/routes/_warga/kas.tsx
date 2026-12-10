import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/kas')({
  component: () => <PlaceholderPage title="Ringkasan Kas" />,
});
