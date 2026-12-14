import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useInstallPrompt } from '@/features/pwa/useInstallPrompt';

export function InstallAppPrompt() {
  const { t } = useTranslation();
  const { mode, install, dismiss } = useInstallPrompt();
  if (!mode) return null;

  return (
    <section
      aria-labelledby="install-title"
      className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-2xl border border-divider bg-surface p-4 shadow-lg md:bottom-4"
    >
      <div className="flex items-start gap-3">
        <img
          src="/icons/icon-192.png"
          alt=""
          width={48}
          height={48}
          className="size-12 rounded-xl"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="install-title" className="font-semibold text-text">
            {t('pwa.install_title')}
          </h2>
          <p className="text-sm text-text-muted">
            {mode === 'ios' ? t('pwa.install_ios') : t('pwa.install_body')}
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" onClick={dismiss}>
          {mode === 'ios' ? t('pwa.understood') : t('pwa.later')}
        </Button>
        {mode === 'native' && <Button onClick={() => void install()}>{t('pwa.install')}</Button>}
      </div>
    </section>
  );
}
