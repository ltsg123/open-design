import type { ArtboardItem, CanvasComment, CanvasPage, DesignProject } from '../types/design';
import { getProjectPages } from './pageHelpers';

// Only used after a competing write or a missing acknowledgement. The store
// hydrates optional defaults and assigns HTML versions independently of the UI.
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  }
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(k => equal(left[k], right[k]));
}

function editableBoard(board: ArtboardItem) {
  const { htmlVersion, agentVersion, lineCount, ...rest } = board;
  const { opacity, borderRadius, borderColor, borderWidth, borderStyle, shadow } = board;
  return {
    ...rest,
    originalHtml: board.originalHtml || board.html,
    originalTweaks: board.originalTweaks || board.tweaks,
    originalFrameStyle: board.originalFrameStyle || { opacity, borderRadius, borderColor, borderWidth, borderStyle, shadow },
  };
}

type Identified = { id: string };

// Merge collections by identity, including deletions. A concurrent edit and
// deletion, incompatible reorder, or two edits to one item require a copy.
function mergeItems<T extends Identified>(base: T[], local: T[], remote: T[],
  comparable: (item: T) => unknown = item => item,
  mergeBoth?: (base: T, local: T, remote: T) => T | null): T[] | null {
  const index = (items: T[]) => new Map(items.map(item => [item.id, item]));
  const before = index(base), ours = index(local), theirs = index(remote);
  if (before.size !== base.length || ours.size !== local.length || theirs.size !== remote.length) return null;
  const commonIds = (items: T[]) => items.map(item => item.id).filter(id => before.has(id) && ours.has(id) && theirs.has(id));
  const reordered = !equal(commonIds(base), commonIds(local));
  if (reordered && !equal(commonIds(base), commonIds(remote)) && !equal(commonIds(local), commonIds(remote))) return null;
  const order = reordered ? [...ours.keys(), ...theirs.keys()] : [...theirs.keys(), ...ours.keys()];
  const same = (a?: T, b?: T) => a === b || (!!a && !!b && equal(comparable(a), comparable(b)));
  const result: T[] = [];
  for (const id of new Set(order)) {
    const b = before.get(id), l = ours.get(id), r = theirs.get(id);
    if (same(b, l) || same(l, r)) {
      if (r) result.push(r);
    } else if (same(b, r)) {
      if (l) result.push(l);
    } else {
      const merged = b && l && r && mergeBoth?.(b, l, r);
      if (!merged) return null;
      result.push(merged);
    }
  }
  return result;
}

// Moving a pin and receiving a status update are independent. A changed text
// or target, however, must never inherit an acknowledgement for another request.
function mergeComment(base: CanvasComment, local: CanvasComment, remote: CanvasComment): CanvasComment | null {
  const split = ({ canvasX, canvasY, offset, delivery, resolved, replies, ...request }: CanvasComment) =>
    ({ position: { canvasX, canvasY, offset }, state: { delivery, resolved }, request });
  const b = split(base), l = split(local), r = split(remote);
  if (!equal(b.request, l.request) || !equal(b.request, r.request)) return null;
  const position = equal(l.position, b.position) ? r.position : l.position;
  if (!equal(r.position, b.position) && !equal(r.position, position)) return null;
  let state = equal(l.state, b.state) ? r.state : l.state;
  if (!equal(r.state, b.state) && !equal(r.state, state)) {
    if (local.resolved || remote.resolved) return null;
    // A fast assistant can finish before the browser saves the host receipt.
    if (local.delivery === 'review' && remote.delivery === 'sent') state = l.state;
    else if (remote.delivery === 'review' && local.delivery === 'sent') state = r.state;
    else return null;
  }
  const replies = mergeItems(base.replies ?? [], local.replies ?? [], remote.replies ?? []);
  if (!replies) return null;
  return { ...b.request, ...position, ...state, replies: replies.length ? replies : undefined };
}

function mergePage(b: CanvasPage, l: CanvasPage, r: CanvasPage): CanvasPage | null {
  const page = { ...r };
  for (const key of ['name', 'thumbnailArtboardId'] as const) {
    if (l[key] === b[key]) continue;
    if (r[key] !== b[key] && r[key] !== l[key]) return null;
    Object.assign(page, { [key]: l[key] });
  }
  const artboards = mergeItems(b.artboards, l.artboards, r.artboards, editableBoard);
  const comments = mergeItems(b.comments, l.comments, r.comments, undefined, mergeComment);
  const headings = mergeItems(b.headings, l.headings, r.headings);
  const stickyNotes = mergeItems(b.stickyNotes, l.stickyNotes, r.stickyNotes);
  const shapes = mergeItems(b.shapes || [], l.shapes || [], r.shapes || []);
  const strokes = mergeItems(b.strokes || [], l.strokes || [], r.strokes || []);
  if (!artboards || !comments || !headings || !stickyNotes || !shapes || !strokes) return null;
  return { ...page, artboards, comments, headings, stickyNotes, shapes, strokes };
}

const editablePage = (page: CanvasPage) => ({ ...page, artboards: page.artboards.map(editableBoard) });
const fields = ['folder', 'title', 'canvasTitle', 'designSystem'] as const;

// A move looks like an independent deletion and insertion to a page-local
// merge. Check ownership first so a competing move cannot duplicate an ID
// across pages, and a competing deletion cannot silently resurrect an item.
function locations(pages: CanvasPage[]) {
  const result = new Map<string, string>();
  for (const page of pages) {
    for (const kind of ['artboards', 'comments', 'headings', 'stickyNotes', 'shapes', 'strokes'] as const) {
      for (const item of page[kind] ?? []) {
        const key = kind + ':' + item.id;
        if (result.has(key)) return null;
        result.set(key, page.id);
      }
    }
  }
  return result;
}

export function sameContent(a: DesignProject, b: DesignProject) {
  return a.id === b.id && equal(a.aiGuard, b.aiGuard) && a.activePageId === b.activePageId && fields.every(key => a[key] === b[key])
    && equal(a.designSources, b.designSources)
    && equal(getProjectPages(a).map(editablePage), getProjectPages(b).map(editablePage));
}

export function mergeProject(base: DesignProject, local: DesignProject, remote: DesignProject): DesignProject | null {
  if (base.id !== local.id || base.id !== remote.id) return null;
  const result = { ...remote };
  if (!equal(local.designSources, base.designSources)) {
    if (!equal(remote.designSources, base.designSources) && !equal(remote.designSources, local.designSources)) return null;
    result.designSources = local.designSources;
  }
  if (!equal(local.aiGuard, base.aiGuard)) {
    if (!equal(remote.aiGuard, base.aiGuard) && !equal(remote.aiGuard, local.aiGuard)) return null;
    result.aiGuard = local.aiGuard;
  }
  for (const field of fields) {
    if (local[field] === base[field]) continue;
    if (remote[field] !== base[field] && remote[field] !== local[field]) return null;
    result[field] = local[field];
  }
  const before = getProjectPages(base), ours = getProjectPages(local), theirs = getProjectPages(remote);
  const b = locations(before), l = locations(ours), r = locations(theirs);
  if (!b || !l || !r) return null;
  for (const key of new Set([...l.keys(), ...r.keys()])) {
    if (l.get(key) !== r.get(key) && l.get(key) !== b.get(key) && r.get(key) !== b.get(key)) return null;
  }
  const pages = mergeItems(before, ours, theirs, editablePage, mergePage);
  if (!pages?.length) return null;
  const active = pages.find(p => p.id === local.activePageId) || pages.find(p => p.id === remote.activePageId) || pages[0];
  const { headings, artboards, comments, stickyNotes, shapes, strokes } = active;
  return { ...result, pages, activePageId: active.id, headings, artboards, comments, stickyNotes, shapes, strokes };
}
