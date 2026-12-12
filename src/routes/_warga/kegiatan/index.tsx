import { createFileRoute } from '@tanstack/react-router';
import { EventDirectoryPage } from '@/features/events/EventDirectoryPage';

export const Route = createFileRoute('/_warga/kegiatan/')({ component: EventDirectoryPage });
