import { createFileRoute } from '@tanstack/react-router';
import { ClubDirectoryPage } from '@/features/clubs/ClubDirectoryPage';

export const Route = createFileRoute('/_warga/klub/')({ component: ClubDirectoryPage });
