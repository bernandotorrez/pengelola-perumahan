import { createFileRoute } from '@tanstack/react-router';
import { AdminHomePage } from '@/features/home/AdminHomePage';

export const Route = createFileRoute('/_admin/admin/')({ component: AdminHomePage });
