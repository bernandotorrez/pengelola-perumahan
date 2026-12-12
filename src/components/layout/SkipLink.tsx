import { useTranslation } from 'react-i18next';

export function SkipLink() {
  const { t } = useTranslation();

  return (
    <a
      href="#main"
      className="sp-focus sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-xl focus:bg-action focus:px-4 focus:py-2 focus:text-base focus:font-semibold focus:text-on-action focus:shadow-lg"
    >
      {t('common.skip_to_content')}
    </a>
  );
}
