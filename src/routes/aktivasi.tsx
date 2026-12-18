import { createFileRoute } from '@tanstack/react-router';
import { ActivationPage } from '@/features/residents/registration/ActivationPage';

export const Route = createFileRoute('/aktivasi')({
  component: ActivationPage,
});
