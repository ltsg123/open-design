import { REPOSITORY_URL, RELEASE_VERSION } from './releaseInfo';

export const feedbackUrl = new URL(REPOSITORY_URL + '/issues/new');
feedbackUrl.searchParams.set('title', '[v' + RELEASE_VERSION + '] ');

export function feedbackDocument(details: string) {
  return {
    name: `design-canvas-feedback-${new Date().toISOString().slice(0, 10)}.md`,
    markdown: `# Open Design 使用反馈\n\n插件版本：${RELEASE_VERSION}\n\n${details.trim()}\n`,
  };
}
