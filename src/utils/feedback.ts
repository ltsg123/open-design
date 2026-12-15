import { formatMessage, type Language } from '../i18n';
import { REPOSITORY_URL, RELEASE_VERSION } from './releaseInfo';

export const feedbackUrl = new URL(REPOSITORY_URL + '/issues/new');
feedbackUrl.searchParams.set('title', '[v' + RELEASE_VERSION + '] ');

export function feedbackDocument(details: string, language: Language) {
  return {
    name: `open-design-feedback-${new Date().toISOString().slice(0, 10)}.md`,
    markdown: formatMessage(language, "# Open Design feedback\n\nPlugin version {0}\n\n{1}\n", RELEASE_VERSION, details.trim()),
  };
}
