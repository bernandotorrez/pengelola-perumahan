import { createFileRoute } from '@tanstack/react-router';
import { AdminMeetingsPage } from '@/features/meetings/AdminMeetingsPage';

export const Route = createFileRoute('/_admin/admin/rapat')({ component: AdminMeetingsPage });
