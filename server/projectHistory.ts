import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { CanvasPage, DesignProject } from '../src/types/design';
import type { Checkpoint, CheckpointKind, Handoff, HistoryCommand, HistoryResponse } from '../src/types/review';
import { getProjectPages, syncProjectPages } from '../src/utils/pageHelpers';
import { projectCopy } from '../src/utils/projectCopy';
import type { BoardStore } from './boardStore';

// Kept outside the exportable artboard files. Only numeric revisions produced by
// this store may be read. Project copies never share the source history.
function folder(store: BoardStore, id: string) {
  const dir = join(store.boardDir(id), 'history');
  mkdirSync(dir, { recursive: true });
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid history directory');
  return dir;
}

function writeAtomic(target: string, contents: Buffer | string) {
  const tmp = target + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, contents, { mode: 0o600 });
  renameSync(tmp, target);
}

function snapshots(dir: string): Checkpoint[] {
  const entries: Checkpoint[] = [];
  for (const name of readdirSync(dir)) {
    const match = /^(\d+)-(manual|edit|assistant|result|restore)\.json\.gz$/.exec(name);
    if (!match) continue;
    const stat = lstatSync(join(dir, name));
    if (stat.isFile()) entries.push({ revision: Number(match[1]), kind: match[2] as CheckpointKind, at: stat.mtimeMs, bytes: stat.size });
  }
  return entries.sort((a, b) => b.revision - a.revision);
}

function withPages(project: DesignProject, pages: CanvasPage[]) {
  const active = pages.find(p => p.id === project.activePageId) || pages[0];
  const { headings, stickyNotes, artboards, comments, shapes, strokes } = active;
  return syncProjectPages({ ...project, pages, headings, stickyNotes, artboards, comments, shapes, strokes });
}

export function checkpoint(store: BoardStore, project: DesignProject, kind: CheckpointKind) {
  if (!project.revision) return;
  const dir = folder(store, project.id);
  // Repeated requests for the same immutable revision share one snapshot.
  const kinds: CheckpointKind[] = ['manual', 'edit', 'assistant', 'result', 'restore'];
  if (kinds.some(k => existsSync(join(dir, `${project.revision}-${k}.json.gz`)))) return;
  const { headings, stickyNotes, artboards, comments, shapes, strokes, ...meta } = project;
  const source = JSON.stringify({ ...meta, pages: getProjectPages(project) });
  writeAtomic(join(dir, `${project.revision}-${kind}.json.gz`), gzipSync(source, { level: 1 }));
}

function snapshot(store: BoardStore, current: DesignProject, revision: number) {
  if (revision === current.revision) return current;
  const dir = folder(store, current.id);
  const entry = snapshots(dir).find(item => item.revision === revision);
  if (!entry) throw Error('Checkpoint unavailable');
  const file = join(dir, `${entry.revision}-${entry.kind}.json.gz`);
  const project = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as DesignProject;
  if (project.id !== current.id || project.revision !== revision || !project.pages?.length) throw Error('Invalid checkpoint');
  return withPages(project, project.pages);
}

export function projectHistory(store: BoardStore, current: DesignProject, command: HistoryCommand): HistoryResponse {
  const dir = folder(store, current.id);
  const handoffFile = join(dir, 'handoff.json');
  switch (command.action) {
    case 'save':
    case 'list': {
      if (command.action === 'save') checkpoint(store, current, 'manual');
      const handoff = existsSync(handoffFile) && lstatSync(handoffFile).isFile()
        ? JSON.parse(readFileSync(handoffFile, 'utf8')) as Handoff : undefined;
      return { entries: snapshots(dir), handoff };
    }
    case 'read': return { snapshot: snapshot(store, current, command.revision) };
    case 'duplicate': {
      const source = snapshot(store, current, command.revision);
      const titles = new Set(store.listSummaries().map(p => p.canvasTitle || p.title));
      let n = 2;
      const base = source.canvasTitle || source.title;
      while (titles.has(base + ' (' + n + ')')) n++;
      const title = base + ' (' + n + ')';
      const copy = projectCopy(source, 'design-' + randomUUID(), title, command.includeComments === true);
      return { copyId: store.createIfAbsent(copy).id };
    }
    case 'restore': {
      if (command.expectedRevision !== current.revision) throw Error('Stale restore');
      const from = snapshot(store, current, command.revision);
      const old = getProjectPages(from).flatMap(p => p.artboards).find(b => b.id === command.artboardId);
      const pages = getProjectPages(current);
      if (!old || !pages.some(pg => pg.artboards.some(b => b.id === old.id))) throw Error('Artboard unavailable');
      checkpoint(store, current, 'restore');
      store.saveBoard(withPages(current, pages.map(pg => ({
        ...pg, artboards: pg.artboards.map(b => b.id === old.id ? old : b),
      }))));
      return { restored: true };
    }
    case 'handoff': {
      const h = command.handoff;
      if (h?.revision !== current.revision || typeof h.markdown !== 'string' || !h.markdown.trim() ||
          !Array.isArray(h.artboardIds) || !h.artboardIds.every(id => typeof id === 'string')) throw Error('Invalid handoff');
      const handoff = { revision: h.revision, markdown: h.markdown, artboardIds: h.artboardIds };
      writeAtomic(handoffFile, JSON.stringify(handoff));
      return { handoff };
    }
    default: throw Error('Unknown history action');
  }
}
