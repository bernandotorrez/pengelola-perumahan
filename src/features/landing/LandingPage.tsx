import { useTranslation } from 'react-i18next';
import { DevicesSection } from './DevicesSection';
import { CtaSection, FaqSection, LandingFooter } from './FaqCtaFooter';
import { FeaturesSection } from './FeaturesSection';
import { HeroSection } from './HeroSection';
import { LandingHeader } from './LandingHeader';
import { HowSection, PainsSection, ReasonsSection, RolesSection } from './InfoSections';
import { FeatureCards } from './FeatureCards';
import { StatsSection } from './StatsSection';
import { PricingSection } from './PricingSection';
import { useLandingSeo, useLandingSeoData } from './useLandingSeo';
import { salesWhatsappUrl } from './content';
import { page } from './styles';

/** Public marketing page for the platform host: what SatuPagar does, how it looks, and what it costs. */
export function LandingPage() {
  const { t } = useTranslation();
  const demoHref = salesWhatsappUrl(t('landing.cta.demoMessage'));
  const seo = useLandingSeoData();
  useLandingSeo(seo);

  return (
    <div className={`${page} font-sans leading-relaxed`}>
      <LandingHeader demoHref={demoHref} />
      <HeroSection />
      <main id="main" tabIndex={-1} className="outline-none">
        <FeatureCards />
        <PainsSection />
        <DevicesSection />
        <FeaturesSection />
        <HowSection />
        <StatsSection />
        <ReasonsSection />
        <RolesSection />
        <PricingSection demoHref={demoHref} />
        <FaqSection />
        <CtaSection demoHref={demoHref} />
      </main>
      <LandingFooter />
    </div>
  );
}
