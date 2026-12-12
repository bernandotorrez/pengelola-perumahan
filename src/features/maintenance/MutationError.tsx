import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { toAppError } from '@/lib/errors';

export function MutationError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (error == null) return null;
  return <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>;
}
