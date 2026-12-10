import { useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, backTo, actions }: PageHeaderProps) {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = `${title} — Warga KIR`;
  }, [title]);

  return (
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-divider pb-3">
      <div className="flex min-w-0 items-start gap-2">
        {backTo ? (
          <Link
            to={backTo}
            aria-label={t('common.back')}
            className="focus-ring inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-border-control bg-surface text-text hover:bg-surface-subtle"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        ) : null}
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-2xl font-bold tracking-tight text-text outline-none">
            {title}
          </h1>
          {subtitle ? <p className="mt-0.5 text-sm text-text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
