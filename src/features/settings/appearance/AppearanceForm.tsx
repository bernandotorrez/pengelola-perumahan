import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  useAppearance,
  type TextScale,
  type ThemePreference,
} from './useAppearance';

const THEME_OPTIONS: Array<{ value: ThemePreference; labelKey: string }> = [
  { value: 'system', labelKey: 'appearance.theme_system' },
  { value: 'light', labelKey: 'appearance.theme_light' },
  { value: 'dark', labelKey: 'appearance.theme_dark' },
];

const SCALE_OPTIONS: Array<{ value: TextScale; labelKey: string }> = [
  { value: 1, labelKey: 'appearance.scale_100' },
  { value: 1.125, labelKey: 'appearance.scale_112' },
  { value: 1.25, labelKey: 'appearance.scale_125' },
];

export function AppearanceForm() {
  const { t } = useTranslation();
  const { theme, textScale, setTheme, setTextScale } = useAppearance();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('appearance.theme_label')}</CardTitle>
        </CardHeader>
        <CardContent>
          <RadioGroup
            value={theme}
            onValueChange={(value) => {
              setTheme(value as ThemePreference);
              toast.success(t('appearance.saved'));
            }}
            aria-label={t('appearance.theme_label')}
          >
            {THEME_OPTIONS.map((opt) => {
              const id = `theme-${opt.value}`;
              return (
                <label
                  key={opt.value}
                  htmlFor={id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-divider px-4 py-3 hover:bg-surface-subtle"
                >
                  <RadioGroupItem id={id} value={opt.value} />
                  <span className="text-base font-medium text-text">{t(opt.labelKey)}</span>
                </label>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('appearance.scale_label')}</CardTitle>
        </CardHeader>
        <CardContent>
          <RadioGroup
            value={String(textScale)}
            onValueChange={(value) => {
              setTextScale(Number(value) as TextScale);
              toast.success(t('appearance.saved'));
            }}
            aria-label={t('appearance.scale_label')}
          >
            {SCALE_OPTIONS.map((opt) => {
              const id = `scale-${String(opt.value).replace('.', '-')}`;
              return (
                <label
                  key={opt.value}
                  htmlFor={id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-divider px-4 py-3 hover:bg-surface-subtle"
                >
                  <RadioGroupItem id={id} value={String(opt.value)} />
                  <span className="text-base font-medium text-text">{t(opt.labelKey)}</span>
                </label>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('appearance.preview_title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-base text-text">{t('appearance.preview_body')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
