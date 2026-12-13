import { createFileRoute } from '@tanstack/react-router';
import { PlatformEstatesPage } from '@/features/platform/PlatformEstatesPage';

export const Route = createFileRoute('/platform/')({
  component: PlatformEstatesPage,
});
