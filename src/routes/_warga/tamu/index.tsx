import { createFileRoute } from '@tanstack/react-router';
import { z } from '@/lib/zod';
import { VisitorPassListPage } from '@/features/visitors/VisitorPassListPage';

export const Route = createFileRoute('/_warga/tamu/')({
  validateSearch: (search): { permintaan?: string } => {
    const request = z.uuid().safeParse(search.permintaan);
    return request.success ? { permintaan: request.data } : {};
  },
  component: VisitorPassListRoute,
});

function VisitorPassListRoute() {
  const { permintaan } = Route.useSearch();
  return <VisitorPassListPage requestId={permintaan} />;
}
