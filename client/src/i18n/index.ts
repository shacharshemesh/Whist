import { createStored } from '../lib/stored';
import { messages, type Language } from './messages';

const languageStore = createStored('Whist.language');

export function useLanguage() {
  const saved = languageStore.use();
  const language: Language =
    saved === 'en' || saved === 'he' ? saved : navigator.language.startsWith('he') ? 'he' : 'en';
  return { language, dir: language === 'he' ? 'rtl' : 'ltr', t: messages[language], setLanguage: languageStore.set } as const;
}
