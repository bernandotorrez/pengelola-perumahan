import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '@/components/brand/Logo';
import { Menu, X } from '@/components/icons';
import { APP_NAME } from '@/lib/brand';
import { container, focusDark } from './styles';

const LINKS = [
  ['#tampilan', 'devices'],
  ['#cara', 'how'],
  ['#fitur', 'features'],
  ['#harga', 'price'],
  ['#tanya', 'faq'],
] as const;

/** Site header that stays at the top while the page scrolls. Below `md` the links fold into a menu. */
export function LandingHeader({ demoHref }: { demoHref: string | null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const link = `rounded-md py-2.5 font-semibold text-primary-50 no-underline hover:text-white ${focusDark}`;
  const close = () => setOpen(false);

  return (
    <header
      className={`sticky top-0 z-50 bg-primary-700 transition-shadow ${scrolled ? 'shadow-[0_6px_20px_rgba(4,58,48,0.28)]' : ''}`}
    >
      <div className={`${container} flex items-center justify-between gap-4 py-3`}>
        <a
          href="#atas"
          onClick={close}
          className={`inline-flex items-center gap-2.5 rounded-md text-[22px] font-extrabold tracking-tight text-white no-underline ${focusDark}`}
        >
          <LogoMark className="size-[34px]" />
          {APP_NAME}
        </a>

        <nav aria-label={t('landing.nav.label')} className="hidden items-center gap-x-7 md:flex">
          {LINKS.map(([href, key]) => (
            <a key={href} href={href} className={link}>
              {t(`landing.nav.${key}`)}
            </a>
          ))}
          {demoHref ? (
            <a
              href={demoHref}
              className={`rounded-xl bg-accent-600 px-[22px] py-3 font-semibold text-white no-underline hover:bg-accent-700 ${focusDark}`}
            >
              {t('landing.nav.demo')}
            </a>
          ) : null}
        </nav>

        <button
          type="button"
          aria-expanded={open}
          aria-controls="landing-menu"
          aria-label={t(open ? 'landing.nav.closeMenu' : 'landing.nav.openMenu')}
          onClick={() => setOpen((value) => !value)}
          className={`inline-flex size-11 items-center justify-center rounded-lg text-2xl text-white hover:bg-primary-800 md:hidden ${focusDark}`}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open ? (
        <nav
          id="landing-menu"
          aria-label={t('landing.nav.label')}
          className="border-t border-primary-600 bg-primary-700 md:hidden"
        >
          <div className={`${container} flex flex-col py-2`}>
            {LINKS.map(([href, key]) => (
              <a key={href} href={href} onClick={close} className={`${link} min-h-11 py-3 text-lg`}>
                {t(`landing.nav.${key}`)}
              </a>
            ))}
            {demoHref ? (
              <a
                href={demoHref}
                onClick={close}
                className={`my-2 rounded-xl bg-accent-600 px-5 py-3 text-center text-lg font-semibold text-white no-underline hover:bg-accent-700 ${focusDark}`}
              >
                {t('landing.nav.demo')}
              </a>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
