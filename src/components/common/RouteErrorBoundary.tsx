import type { ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toAppError } from '@/lib/errors';

export function RouteErrorBoundary({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const appError = toAppError(error);

  return (
    <div
      role="alert"
      className="mx-auto my-8 max-w-md rounded-[14px] border border-divider bg-surface p-6 shadow-sm"
    >
      <h1 className="text-xl font-bold text-text">{t('common.error_title')}</h1>
      <p className="mt-2 text-base text-text-muted">{t(appError.messageKey, t('errors.unknown'))}</p>
      <button
        type="button"
        onClick={() => reset()}
        className="focus-ring mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-action px-4 py-2 text-base font-semibold text-on-action hover:bg-action-hover"
      >
        {t('common.retry')}
      </button>
    </div>
  );
}
