import { createFileRoute } from '@tanstack/react-router';
import { EmergencyPage } from '@/features/panic/EmergencyPage';

export const Route = createFileRoute('/_warga/darurat/')({ component: EmergencyPage });
