import { t } from '../i18n';
import type { CanvasComment, CanvasPage, DesignProject } from '../types/design';
import type { Handoff } from '../types/review';
import { getProjectPages, syncProjectPages } from './pageHelpers';

export type ReviewItem = { comment: CanvasComment; pageId: string };
export type SendComments = (request: ReviewItem[] | CanvasComment) => Promise<boolean>;

export function changeComments(project: DesignProject, change: (item: ReviewItem) => CanvasComment | undefined) {
  const pages = getProjectPages(project).map(page => ({
    ...page,
    comments: page.comments.flatMap(comment => change({ pageId: page.id, comment }) ?? []),
  }));
  const active = pages.find(p => p.id === project.activePageId) ?? pages[0];
  return syncProjectPages({ ...project, pages, comments: active.comments });
}

// Undo and redo restore the document. A delivery receipt from the host is
// independent of layout edits and cannot be undone by moving a pin or board.
export function retainReceipts(snapshot: DesignProject, current: DesignProject): DesignProject {
  const receipts = new Map<string, CanvasComment>();
  for (const page of getProjectPages(current)) {
    for (const c of page.comments) {
      if (!c.resolved && (c.delivery === 'sent' || c.delivery === 'failed')) receipts.set(c.id, c);
    }
  }
  if (!receipts.size) return snapshot;
  return changeComments(snapshot, ({ comment: c }) => {
    const actual = receipts.get(c.id);
    if (!actual || c.resolved || c.delivery === 'review' || actual.createdAt !== c.createdAt ||
        actual.text !== c.text || actual.selector !== c.selector ||
        actual.artboardId !== c.artboardId || actual.layerId !== c.layerId) return c;
    return { ...c, delivery: actual.delivery };
  });
}

export function commentLocation(page: CanvasPage, c: Pick<CanvasComment, 'selector' | 'artboardId' | 'layerId' | 'elementText'>) {
  const board = page.artboards.find(item => item.id === c.artboardId);
  const layer = page.stickyNotes.find(item => item.id === c.layerId)?.title || page.headings.find(item => item.id === c.layerId)?.text;
  return [page.name, board?.title || layer || c.layerId || t('Canvas comment'), c.selector, c.elementText?.slice(0, 60)].filter(Boolean).join(' / ');
}

export function commentRequest(project: DesignProject, items: ReviewItem[]) {
  const pages = getProjectPages(project);
  return [
    t('Please review these Open Design comments in the current chat. Update only the requested targets in place without opening another tab.'),
    `${project.canvasTitle || project.title} · projectId: ${project.id}`,
    project.aiGuard ? JSON.stringify({ aiGuard: project.aiGuard }) : '',
    ...items.map(({ comment: c, pageId }) => {
      const page = pages.find(p => p.id === pageId)!;
      return [
        commentLocation(page, c),
        [`pageId: ${pageId}`, `commentId: ${c.id}`, c.artboardId && `artboardId: ${c.artboardId}`, c.layerId && `layerId: ${c.layerId}`].filter(Boolean).join(', '),
        c.text,
      ].join('\n');
    }),
  ].filter(Boolean).join('\n\n');
}

export function commentDraftKey(project: DesignProject, boardId?: string, selector?: string, layerId?: string) {
  return 'open-design.comment.' + JSON.stringify([project.id, project.activePageId, boardId, selector, layerId]);
}

export function draftText(cache: Map<string, string>, key: string, text?: string) {
  if (text !== undefined) cache.set(key, text);
  if (cache.has(key) && text === undefined) return cache.get(key)!;
  try {
    if (text === undefined) return sessionStorage.getItem(key) ?? '';
    if (text) sessionStorage.setItem(key, text);
    else sessionStorage.removeItem(key);
  } catch { /* Restricted hosts keep drafts in the open canvas only. */ }
  return text ?? '';
}

export function handoffFor(project: DesignProject, artboardIds: string[]): Handoff {
  const pages = getProjectPages(project);
  const boards = pages.flatMap(page => page.artboards);
  const revision = project.revision ?? 0;
  const selected = new Set(artboardIds);
  const decisions: string[] = [], questions: string[] = [], links: string[] = [], sources: string[] = [], notes: string[] = [];
  const lines = [`# ${t('Implementation handoff')} · ${project.canvasTitle || project.title}`, `projectId: ${project.id} · v${revision}`];
  for (const page of pages) {
    const included = page.artboards.filter(board => selected.has(board.id));
    if (!included.length) continue;
    lines.push('', '## ' + page.name);
    for (const board of included) {
      lines.push(`- ${board.title} (${board.id}) · ${board.width}×${board.height} · ${board.fileName}`);
      const template = document.createElement('template');
      template.innerHTML = board.html;
      for (const element of template.content.querySelectorAll('[data-dc-link], a[href], [data-component]')) {
        const id = element.getAttribute('data-dc-link') || element.getAttribute('href');
        const component = element.getAttribute('data-component');
        if (component) sources.push(`${board.title} · ${component}`);
        if (!id) continue;
        const dest = boards.find(b => b.id === id || b.fileName === id);
        const label = element.textContent?.trim().slice(0, 60) || element.getAttribute('aria-label') || element.tagName;
        links.push(`${board.title} / ${label} → ${dest ? dest.title + ' (' + dest.id + ')' : id.split('?')[0]}`);
      }
    }
    for (const note of page.stickyNotes) notes.push([page.name, note.title, ...note.bullets].filter(Boolean).join(' · '));
    for (const c of page.comments) {
      if (c.artboardId && !selected.has(c.artboardId)) continue;
      const latest = c.replies?.at(-1)?.text;
      (c.resolved ? decisions : questions).push([commentLocation(page, c), c.text, latest].filter(Boolean).join(' · '));
    }
  }
  if (project.designSystem) sources.push(project.designSystem);
  if (project.designSources) {
    sources.push(project.designSources.version);
    for (const file of project.designSources.files) sources.push([file.kind, file.name, file.hash, file.missing && t('Missing')].filter(Boolean).join(' · '));
  }
  for (const [title, rows] of [
    [t('Confirmed decisions'), decisions], [t('Open questions'), questions], [t('Page notes'), notes],
    [t('Interaction links'), links], [t('Component sources'), sources],
  ] as const) {
    lines.push('', '## ' + title, ...(rows.length ? Array.from(new Set(rows)).map(row => '- ' + row) : [t('None')]));
  }
  const markdown = lines.join('\n').replace(/https?:\/\/(?:localhost|127\.[\d.]+|\[::1\])(?::\d+)?[^\s]*/gi, '[…]');
  return { revision, markdown, artboardIds };
}
