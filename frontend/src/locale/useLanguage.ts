import languages from './translation/translation';

const activeLang: Record<string, string> = {
  ...(languages.en_us as Record<string, string>),
  ...(languages.zh_cn as Record<string, string>),
};

const getLabel = (key: any) => {
  try {
    if (!key) return '';
    const strKey = String(key).trim();

    if (activeLang[strKey]) return activeLang[strKey];

    const lowerCaseKey = strKey
      .toLowerCase()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (activeLang[lowerCaseKey]) return activeLang[lowerCaseKey];

    const removeUnderscore = strKey.replace(/_/g, ' ').split(' ').filter(Boolean);
    return removeUnderscore
      .map((word: string) => word[0].toUpperCase() + word.substring(1))
      .join(' ');
  } catch {
    return String(key || '');
  }
};

const useLanguage = () => {
  const translate = (value: any) => getLabel(value);
  return translate;
};

export default useLanguage;
