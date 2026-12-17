import type { DesignProject } from '../types/design';
import type { VisibleText } from './artboardFrame';
import { canvasLayers } from './canvasLayers';
import { detachedDocument, serializeDocument } from './designActions';

export type RenderedText = Record<string, { html: string; runs: VisibleText[] }>;
export type SearchHit = { id: string; label: string; field: 'title' | 'node' | 'heading' | 'note' | 'bullet';
  text: string; offset: number; length: number; selector?: string; index?: number };

export function findDesign(project: DesignProject, content: RenderedText, query: string, exact: boolean,
  scope?: string[], inner = false): SearchHit[] {
  if (!query) return [];
  const re = new RegExp(query.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&'), exact ? 'gu' : 'gui');
  const hits: SearchHit[] = [];
  for (const layer of canvasLayers(project)) {
    const id = layer.data.id;
    if (layer.data.locked || (scope && !scope.includes(id))) continue;
    const push = (label: string, field: SearchHit['field'], text: string, index?: number, selector?: string) => {
      for (const match of text.matchAll(re)) hits.push({ id, label, field, text, offset: match.index!, length: match[0].length, index, selector });
    };
    if (layer.kind === 'artboard') {
      const board = layer.data;
      if (!scope || !inner) push(board.title, 'title', board.title);
      const rendered = content[id];
      if (rendered?.html !== board.html) continue;
      for (const part of rendered.runs) {
        if (!scope || !inner || part.selected) push(board.title, 'node', part.text, part.child, part.selector);
      }
    } else if (layer.kind === 'heading') push(layer.data.text, 'heading', layer.data.text);
    else if (layer.kind === 'sticky') {
      const note = layer.data;
      push(note.title, 'note', note.title);
      note.bullets.forEach((line, i) => push(note.title, 'bullet', line, i));
    }
  }
  return hits;
}

/** All hits refer to one snapshot. Work from right to left so offsets never drift. */
export function replaceDesign(project: DesignProject, hits: SearchHit[], replacement: string) {
  const buckets = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const list = buckets.get(hit.id) ?? [];
    list.push(hit);
    buckets.set(hit.id, list);
  }
  const edit = (value: string, hit: SearchHit) => value.slice(0,hit.offset) + replacement + value.slice(hit.offset + hit.length);
  const artboards = project.artboards.map(board => {
    const found = buckets.get(board.id);
    if (!found || board.hidden || board.locked) return board;
    let title = board.title;
    const doc = found.some(hit => hit.field === 'node') ? detachedDocument(board.html) : null;
    for (const hit of found.reverse()) {
      if (hit.field === 'title') title = edit(title, hit);
      if (doc && hit.selector && hit.index !== undefined) {
        const parent = hit.selector === 'body' ? doc.body : doc.body.querySelector(hit.selector);
        const text = parent?.childNodes[hit.index];
        if (text?.nodeType !== Node.TEXT_NODE || parent?.closest('script,style,[data-dc-locked="true"]')) throw Error('Stale text');
        const value = text.textContent ?? '';
        if (value.slice(0, hit.offset + hit.length) !== hit.text.slice(0, hit.offset + hit.length)) throw Error('Stale offset');
        text.textContent = edit(value, hit);
      }
    }
    const html = doc ? serializeDocument(doc, board.html) : board.html;
    return { ...board, title, html, lineCount: html.split('\n').length };
  });
  const headings = project.headings.map(h => {
    const found = buckets.get(h.id);
    return !found || h.locked ? h : { ...h, text: found.reverse().reduce(edit, h.text) };
  });
  const stickyNotes = project.stickyNotes.map(note => {
    const found = buckets.get(note.id);
    if (!found || note.locked) return note;
    const bullets = note.bullets.slice();
    let title = note.title;
    for (const hit of found.reverse()) {
      if (hit.index === undefined) title = edit(title, hit);
      else bullets[hit.index] = edit(bullets[hit.index], hit);
    }
    return { ...note, bullets, title };
  });
  return { ...project, artboards, headings, stickyNotes };
}
