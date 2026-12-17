import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import idTranslation from '../locales/id.json';

void i18n.use(initReactI18next).init({
  resources: {
    id: {
      translation: idTranslation,
    },
  },
  lng: 'id',
  fallbackLng: 'id',
  interpolation: {
    escapeValue: false,
  },
  // Role names can be replaced per estate after login (RoleLabelsSync); screens must redraw when that happens.
  react: { bindI18nStore: 'added' },
});

export { i18n };
