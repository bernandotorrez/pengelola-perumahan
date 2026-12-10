import { Link } from '@tanstack/react-router';
import { Siren } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PanicNavButtonProps {
  active?: boolean;
}

export function PanicNavButton({ active = false }: PanicNavButtonProps) {
  const { t } = useTranslation();

  return (
    <Link
      to="/darurat"
      aria-current={active ? 'page' : undefined}
      className="focus-ring -mt-4 flex flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 text-center no-underline"
    >
      <span className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-surface bg-panic text-white shadow-md">
        <Siren className="h-7 w-7" aria-hidden="true" />
      </span>
      <span className={`text-xs ${active ? 'font-bold text-danger-text' : 'font-semibold text-text'}`}>
        {t('nav.panic')}
      </span>
    </Link>
  );
}
