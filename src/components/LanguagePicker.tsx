import { useSyncExternalStore } from 'react';
import { Languages } from 'lucide-react';
import { getPreference, setPreference, subscribeLanguage, t, type Preference } from '../i18n';

export function LanguagePicker() {
  const preference = useSyncExternalStore(subscribeLanguage, getPreference);
  return (
    <label className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#494844] hover:bg-[#F5F4F0]">
      <Languages size={15} aria-hidden />
      <span>{t('Language')}</span>
      <select aria-label={t('Language')} value={preference}
        onChange={event => setPreference(event.currentTarget.value as Preference)}
        className="ml-auto rounded border border-black/10 bg-white px-1.5 py-1 cursor-pointer">
        <option value="auto">{t('Automatic')}</option>
        <option value="en" lang="en">English</option>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
      </select>
    </label>
  );
}
