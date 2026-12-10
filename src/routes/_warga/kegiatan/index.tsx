import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/kegiatan/')({
  component: () => <PlaceholderPage title="Kegiatan Warga" />,
});
