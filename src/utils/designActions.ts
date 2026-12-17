import { t } from '../i18n';
import type { ArtboardItem, CanvasHeadingItem, CanvasPage, DesignProject } from '../types/design';
import { canvasLayers } from './canvasLayers';
import { getProjectPages, makeUniqueArtboardFileName, syncProjectPages } from './pageHelpers';

export function detachedDocument(html: string) {
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.innerHTML = html;
  return doc;
}

export function serializeDocument(doc: Document, original: string) {
  const prefix = original.match(/^\s*<!doctype[^>]*>\s*/i)?.[0] ?? '';
  return prefix + doc.documentElement.outerHTML;
}

export function nextBoardPosition(page: DesignProject | CanvasPage) {
  const content = canvasLayers(page);
  return {
    x: content.length ? 80 + Math.max(...content.map(({ data }) => data.x + ('width' in data ? data.width : 320))) : 0,
    y: Math.min(...content.map(({ data }) => data.y), 0),
  };
}

export function includeSections(page: Pick<CanvasPage, 'headings'>, selected: string[]) {
  const ids = new Set(selected);
  for (const header of page.headings) {
    if (ids.has(header.id)) for (const child of header.sectionMembers ?? []) ids.add(child);
  }
  return ids;
}

export function createSection(project: DesignProject, selected: string[], name: string, id: string) {
  const ids = new Set(selected);
  const children = canvasLayers(project).filter(({data}) => ids.has(data.id) && !data.locked && !('sectionMembers' in data && data.sectionMembers));
  const {x,y} = nextBoardPosition(project);
  const section: CanvasHeadingItem = { id, text: name, size: 'md', sectionMembers: children.map(item => item.data.id),
    x: children.length ? Math.min(...children.map(item => item.data.x)) : x,
    y: children.length ? Math.min(...children.map(item => item.data.y)) - 94 : y };
  const moved = new Set(section.sectionMembers);
  const headings = project.headings.map(h => h.sectionMembers ?
    { ...h, sectionMembers: h.sectionMembers.filter(child => !moved.has(child)) } : h);
  return { ...project, headings: [...headings, section] };
}

export function rewriteLinks(html: string, remap: Map<string,string>) {
  if (!/data-dc-link/i.test(html)) return html;
  const doc = detachedDocument(html);
  let changed = false;
  for (const node of doc.querySelectorAll('[data-dc-link]')) {
    const target = remap.get(node.getAttribute('data-dc-link')!);
    if (target) { node.setAttribute('data-dc-link', target); changed = true; }
  }
  return changed ? serializeDocument(doc, html) : html;
}

/** Build the entire transfer before publishing the next project. Never mutate the source page. */
export function transferSelection(project: DesignProject, selected: string[], pageId: string, copy: boolean, name?: string) {
  const pages = getProjectPages(syncProjectPages(project));
  const source = pages.find(p => p.id === project.activePageId) ?? pages[0];
  const target = pageId ? pages.find(p => p.id === pageId) : {
    id: crypto.randomUUID(), name: name || t("New page"), artboards: [], headings: [], stickyNotes: [], shapes: [], comments: [],
  } as CanvasPage;
  if (!target || target === source) return null;
  const ids = includeSections(source, selected);
  const all = [...source.artboards, ...source.headings, ...source.stickyNotes, ...(source.shapes ?? [])];
  const picked = all.filter(item => ids.has(item.id));
  if (!picked.length || picked.some(item => (!copy && item.locked) || ('hidden' in item && item.hidden))) return null;
  const remap = new Map(picked.map(item => [item.id, copy ? crypto.randomUUID() : item.id]));
  const next = { ...target, artboards: [...target.artboards], headings: [...target.headings],
    stickyNotes: [...target.stickyNotes], shapes: [...(target.shapes ?? [])], comments: [...target.comments] };
  const groupMap = new Map<string,string>();
  const dx = canvasLayers(target).length ? nextBoardPosition(target).x - Math.min(...picked.map(item => item.x)) : 0;
  const position = (item: typeof all[number]) => ({
    id: remap.get(item.id)!, x: item.x + dx,
    groupPath: copy ? item.groupPath?.map(group => {
      if (!groupMap.has(group)) groupMap.set(group, crypto.randomUUID());
      return groupMap.get(group)!;
    }) : item.groupPath,
  });
  for (const board of source.artboards) if (ids.has(board.id)) {
    const clone = { ...board, ...position(board), sectionId: remap.get(board.sectionId) ?? '' };
    if (copy) {
      clone.fileName = makeUniqueArtboardFileName({ ...project, artboards: [...project.artboards, ...next.artboards] }, board.fileName);
      clone.html = rewriteLinks(board.html, remap);
      clone.originalHtml = board.originalHtml && rewriteLinks(board.originalHtml, remap);
      clone.prototypeStart = undefined;
      clone.agentVersion = clone.htmlVersion = undefined;
      if (clone.derivedFrom) clone.derivedFrom = { ...clone.derivedFrom, id: remap.get(clone.derivedFrom.id) ?? clone.derivedFrom.id };
    }
    next.artboards.push(clone);
  }
  for (const h of source.headings) if (ids.has(h.id)) next.headings.push({ ...h, ...position(h),
    sectionMembers: h.sectionMembers?.flatMap(id => remap.get(id) || []) });
  for (const s of source.stickyNotes) if (ids.has(s.id)) next.stickyNotes.push({ ...s, ...position(s) });
  for (const s of source.shapes ?? []) if (ids.has(s.id)) next.shapes.push({ ...s, ...position(s) });
  let number = Math.max(0, ...pages.flatMap(p => p.comments.map(c => c.number)));
  const keep = source.comments.filter(c => {
    const owner = c.artboardId ?? c.layerId;
    if (!owner || !remap.has(owner)) return true;
    next.comments.push({ ...c, ...(copy ? { id: crypto.randomUUID(), delivery: undefined, number: ++number } : {}),
      artboardId: c.artboardId && remap.get(c.artboardId), layerId: c.layerId && remap.get(c.layerId) });
    return copy;
  });
  const remain = <T extends {id: string}>(items: T[]) => items.filter(item => !ids.has(item.id));
  const prev = copy ? source : { ...source, comments: keep, artboards: remain(source.artboards),
    headings: remain(source.headings).map(h => h.sectionMembers ? { ...h, sectionMembers: h.sectionMembers.filter(id => !ids.has(id)) } : h),
    stickyNotes: remain(source.stickyNotes), shapes: remain(source.shapes ?? []) };
  if (!copy && source.thumbnailArtboardId && ids.has(source.thumbnailArtboardId)) {
    next.thumbnailArtboardId = source.thumbnailArtboardId;
    prev.thumbnailArtboardId = undefined;
  }
  const updated = pages.map(p => p === source ? prev : p === target ? next : p);
  if (!pageId) updated.push(next);
  return syncProjectPages({ ...project, ...pageContent(next), pages: updated, activePageId: next.id });
}

function pageContent({ artboards, headings, stickyNotes, shapes, comments, strokes }: CanvasPage) {
  return { artboards, headings, stickyNotes, shapes: shapes ?? [], comments, strokes: strokes ?? [] };
}

type State = NonNullable<ArtboardItem['derivedFrom']>['state'];
export function deriveBoard(project: DesignProject, source: ArtboardItem, state: State, selector?: string) {
  const labels = { alternative: t("Alternative"), loading: t("Loading state"), empty: t("Empty state"), error: t("Error state") };
  const doc = detachedDocument(source.html);
  const container = doc.querySelector('main, [role="main"], article, section') ?? doc.body;
  let target = container;
  if (selector) {
    try { target = doc.body.querySelector(selector) ?? container; } catch { /* No matching container. */ }
  }
  if (target.namespaceURI !== 'http://www.w3.org/1999/xhtml' || target.matches('input, img, hr, br, select, textarea, video, canvas')) target = container;
  // The variant remains editable. Preserve the shell, authored styles and tweak controls.
  const main = target as HTMLElement;
  if (state === 'alternative') {
    main.style.setProperty('display', 'grid', 'important');
    main.style.setProperty('grid-template-columns', main.children.length > 1 ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)', 'important');
    main.style.setProperty('gap', '24px', 'important');
    main.style.setProperty('align-content', 'center', 'important');
    main.style.setProperty('text-align', 'center', 'important');
  } else {
    const title = { empty: t("Nothing here yet"), loading: t("Loading…"), error: t("Unable to load") }[state];
    const note = { empty: t("Add your first item."), loading: t("Please wait a moment."), error: t("Check the connection and try again.") }[state];
    const status = doc.createElement('div');
    status.setAttribute('role', 'status');
    status.style.cssText = 'display:grid;place-content:center;text-align:center;gap:12px;min-height:180px;grid-column:1/-1;width:100%;padding:24px;box-sizing:border-box';
    const heading = doc.createElement('strong');
    heading.style.cssText = 'font-size:1.35em;font-weight:600';
    heading.textContent = title;
    const hint = doc.createElement('span');
    hint.style.opacity = '.72';
    hint.textContent = note;
    status.append(heading, hint);
    if (state === 'loading') status.prepend(doc.createElement('progress'));
    for (const style of target.querySelectorAll('style,link[rel="stylesheet"]')) doc.head.append(style);
    main.replaceChildren(status);
  }
  const html = serializeDocument(doc, source.html);
  const id = crypto.randomUUID();
  const board: ArtboardItem = {
    ...source, id, html, originalHtml: html, originalTweaks: { ...source.tweaks },
    title: source.title + ' · ' + labels[state], derivedFrom: { id: source.id, title: source.title, state },
    fileName: makeUniqueArtboardFileName(project, source.fileName), lineCount: html.split('\n').length,
    x: nextBoardPosition(project).x, y: source.y, previewMode: 'static', prototypeStart: undefined,
    locked: false, groupPath: undefined, htmlVersion: undefined, agentVersion: undefined,
  };
  return board;
}

export function routeList(project: DesignProject) {
  const entries = getProjectPages(project).flatMap(page => page.artboards.map(board => ({ board, page })));
  const all = new Map(entries.map(entry => [entry.board.id, entry]));
  return entries.filter(entry => !entry.board.hidden).map(entry => {
    const doc = detachedDocument(entry.board.html);
    const ids = new Set(Array.from(doc.querySelectorAll('[data-dc-link]'), el => el.getAttribute('data-dc-link')!));
    return { ...entry, links: Array.from(ids, id => ({ id, target: all.get(id) })) };
  });
}

export function setPrototypeStart(project: DesignProject, id: string) {
  const pages = getProjectPages(project).map(page => ({ ...page, artboards: page.artboards.map(board => ({
    ...board, prototypeStart: board.id === id || undefined,
  })) }));
  const active = pages.find(p => p.id === project.activePageId) ?? pages[0];
  return { ...project, pages, artboards: active.artboards };
}
