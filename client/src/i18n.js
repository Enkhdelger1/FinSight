import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en';
import mn from './locales/mn';

export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'mn', label: 'Монгол', short: 'МН' },
];

const saved = localStorage.getItem('finsight.lang');
const browser = navigator.language?.startsWith('mn') ? 'mn' : 'en';

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, mn: { translation: mn } },
  lng: saved || browser,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (lng) => {
  localStorage.setItem('finsight.lang', lng);
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
