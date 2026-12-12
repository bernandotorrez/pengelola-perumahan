import { useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { APP_NAME } from '@/lib/brand';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, backTo, actions }: PageHeaderProps) {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = `${title} — ${APP_NAME}`;
  }, [title]);

  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2">
        {backTo ? (
          <Link
            to={backTo}
            aria-label={t('common.back')}
            className="sp-focus inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-border-control bg-surface text-text hover:bg-surface-subtle"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
        ) : null}
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-2xl leading-8 font-extrabold tracking-tight text-text outline-none sm:text-[1.75rem] sm:leading-9">
            {title}
          </h1>
          {subtitle ? <p className="mt-1 text-base text-text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
