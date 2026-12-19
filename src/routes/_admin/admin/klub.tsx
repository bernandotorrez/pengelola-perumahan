import { createFileRoute } from '@tanstack/react-router';
import { AdminClubsPage } from '@/features/clubs/AdminClubsPage';

export const Route = createFileRoute('/_admin/admin/klub')({ component: AdminClubsPage });
