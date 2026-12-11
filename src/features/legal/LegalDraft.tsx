import { useTranslation } from 'react-i18next';
import privacy from '../../../docs/legal/kebijakan-privasi.md?raw';
import terms from '../../../docs/legal/syarat-penggunaan.md?raw';
import { SafeMarkdown } from '@/components/common/SafeMarkdown';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';

const sources = { privacy, terms };

export type LegalDocument = keyof typeof sources;

export default function LegalDraft({ document }: { document: LegalDocument }) {
  const { t } = useTranslation();
  const body = sources[document].split(/^---[\t ]*\r?$/m)[1]?.trim();

  return (
    <>
      <Alert variant="warning" title={t('legal.draftTitle')}>
        {t('legal.draftFields')}
      </Alert>
      {body && (
        <Card className="px-4 py-5 sm:px-6">
          <SafeMarkdown content={body} className="space-y-4 leading-relaxed wrap-break-word" />
        </Card>
      )}
    </>
  );
}
