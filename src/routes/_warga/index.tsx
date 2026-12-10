import { createFileRoute } from '@tanstack/react-router';
import { ResidentHomePage } from '@/features/home/ResidentHomePage';

export const Route = createFileRoute('/_warga/')({ component: ResidentHomePage });
