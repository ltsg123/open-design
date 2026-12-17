import type { DesignProject } from '../types/design';
import { getProjectPages, syncProjectPages } from './pageHelpers';

// Recovery and manual copies start their own history. Keep the conversation
// text, but neither chat receipts nor revision links belong to the new project.
export function projectCopy(source: DesignProject, id: string, title: string, includeComments: boolean) {
  const pages = getProjectPages(source).map(page => ({
    ...page,
    comments: includeComments ? page.comments.map(comment => ({
      ...comment, delivery: undefined,
      replies: comment.replies?.map(({ before, after, ...reply }) => reply),
    })) : [],
  }));
  const active = pages.find(page => page.id === source.activePageId) ?? pages[0];
  return syncProjectPages({ ...source, id, title, canvasTitle: title, revision: 0, pages, comments: active.comments });
}
