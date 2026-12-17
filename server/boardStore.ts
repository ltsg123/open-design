import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ArtboardItem, CanvasPage, DesignProject } from '../src/types/design';
import { getProjectPages, syncProjectPages } from '../src/utils/pageHelpers';

/**
 * The on-disk board format, shared by every AI app that runs this MCP server.
 *
 * <boardsDir>/<projectId>/board.json          manifest (pages, notes, comments, artboard meta)
 * <boardsDir>/<projectId>/files/<id>__x.html  one file per artboard (+ its ↺ baseline)
 */

export function resolveDataDir(flagValue?: string): string {
  return flagValue || process.env.DESIGN_CANVAS_DATA_DIR || path.join(os.homedir(), '.design-canvas');
}

interface DiskArtboardMeta extends Omit<ArtboardItem, 'html' | 'originalHtml'> {
  htmlFile: string;
  htmlHash: string;
  originalHtmlFile: string;
  originalHash: string;
}

interface DiskCanvasPage extends Omit<CanvasPage, 'artboards'> {
  artboards: DiskArtboardMeta[];
}

interface DiskBoardManifest {
  aiGuard?: DesignProject['aiGuard'];
  schemaVersion: 4;
  revision: number;
  updatedAt: string;
  id: string;
  folder: string;
  title: string;
  canvasTitle: string;
  designSystem: string;
  designSources?: DesignProject['designSources'];
  activePageId: string;
  pages: DiskCanvasPage[];
}

export interface ProjectSummary {
  id: string;
  title: string;
  canvasTitle: string;
  updatedAt: string;
  revision: number;
  pageCount: number;
  artboardCount: number;
  openCommentCount: number;
}

export interface SaveOptions {
  beforeContentEdit?: (previous: DesignProject) => void;
  /** Artboards whose HTML the agent wrote in this save: their agentVersion follows htmlVersion. */
  agentWrittenIds?: Set<string>;
}

export function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) || 'board';
}

export function safeFileName(raw: string): string {
  const base = path.basename(raw || 'artboard.html').replace(/[^a-zA-Z0-9._-]/g, '-');
  return base.endsWith('.html') ? base : `${base}.html`;
}

function sha1(text: string): string {
  return crypto.createHash('sha1').update(text).digest('hex');
}

function writeFileAtomic(targetPath: string, content: string): void {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf-8');
  fs.renameSync(tmpPath, targetPath);
}

function readFileInsideDir(dir: string, relPath: string | undefined): string | undefined {
  if (!relPath) return undefined;
  try {
    const realDir = fs.realpathSync(path.resolve(dir));
    const candidate = path.resolve(realDir, relPath);
    if (!candidate.startsWith(`${realDir}${path.sep}`) || !fs.existsSync(candidate)) return undefined;
    const realCandidate = fs.realpathSync(candidate);
    if (!realCandidate.startsWith(`${realDir}${path.sep}`)) return undefined;
    return fs.readFileSync(realCandidate, 'utf-8');
  } catch {
    return undefined;
  }
}

function frameStyleOf(ab: ArtboardItem): NonNullable<ArtboardItem['originalFrameStyle']> {
  return {
    opacity: ab.opacity,
    borderRadius: ab.borderRadius,
    borderColor: ab.borderColor,
    borderWidth: ab.borderWidth,
    borderStyle: ab.borderStyle,
    shadow: ab.shadow,
  };
}

export function createBoardStore(boardsDir: string) {
  const boardDir = (projectId: string) => path.join(boardsDir, safeId(projectId));
  const manifestPath = (projectId: string) => path.join(boardDir(projectId), 'board.json');

  function readManifest(projectId: string): DiskBoardManifest | null {
    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath(projectId), 'utf-8')) as DiskBoardManifest;
      return raw && Array.isArray(raw.pages) && raw.pages.length > 0 ? raw : null;
    } catch {
      return null;
    }
  }

  function readRevision(projectId: string): number {
    return readManifest(projectId)?.revision ?? 0;
  }

  function hydrate(dir: string, meta: DiskArtboardMeta): ArtboardItem {
    const html = readFileInsideDir(dir, meta.htmlFile) ?? '<!doctype html><html><body></body></html>';
    const originalHtml = readFileInsideDir(dir, meta.originalHtmlFile) ?? html;
    const { htmlFile: _f, htmlHash: _h, originalHtmlFile: _of, originalHash: _oh, ...rest } = meta;
    return {
      ...rest,
      html,
      originalHtml,
      originalTweaks: rest.originalTweaks || rest.tweaks,
      originalFrameStyle: rest.originalFrameStyle || frameStyleOf(rest as ArtboardItem),
      lineCount: html.split('\n').length,
    };
  }

  function readBoard(projectId: string): DesignProject | null {
    const raw = readManifest(projectId);
    if (!raw) return null;
    const dir = boardDir(projectId);
    const pages: CanvasPage[] = raw.pages.map((pg) => ({
      ...pg,
      shapes: pg.shapes || [],
      strokes: pg.strokes || [],
      artboards: (pg.artboards || []).map((m) => hydrate(dir, m)),
    }));
    const active = pages.find((p) => p.id === raw.activePageId) || pages[0];
    return syncProjectPages({
      id: raw.id,
      aiGuard: raw.aiGuard,
      folder: raw.folder,
      title: raw.title,
      canvasTitle: raw.canvasTitle,
      designSystem: raw.designSystem,
      designSources: raw.designSources,
      revision: raw.revision,
      pages,
      activePageId: active.id,
      headings: active.headings,
      artboards: active.artboards,
      stickyNotes: active.stickyNotes,
      shapes: active.shapes,
      strokes: active.strokes,
      comments: active.comments,
    });
  }

  function saveBoard(project: DesignProject, opts: SaveOptions = {}): DesignProject {
    const dir = boardDir(project.id);
    const filesDir = path.join(dir, 'files');
    fs.mkdirSync(filesDir, { recursive: true });

    const prev = readManifest(project.id);
    const prevMeta = new Map<string, DiskArtboardMeta>();
    for (const pg of prev?.pages || []) for (const m of pg.artboards) prevMeta.set(m.id, m);

    const synced = syncProjectPages(project);
    const pages = getProjectPages(synced);
    const nextRevision = Math.max(prev?.revision ?? 0, project.revision || 0) + 1;
    // Compare manifest metadata and the same hashes used below. Moving boards,
    // switching pages and saving receipts need no extra HTML reads or snapshots.
    const hashes = new Map<ArtboardItem, string>();
    if (opts.beforeContentEdit && prev) {
      const content = (page: DiskCanvasPage | CanvasPage) => [
        page.id, page.name,
        page.artboards.map(b => {
          if ('htmlHash' in b) return [b.id, b.title, b.htmlHash];
          const hash = sha1(typeof b.html === 'string' ? b.html : '');
          hashes.set(b, hash);
          return [b.id, b.title, hash];
        }),
        page.headings.map(h => [h.id, h.text]),
        page.stickyNotes.map(n => [n.id, n.title, n.bullets]),
        (page.shapes ?? []).map(s => s.id), (page.strokes ?? []).map(s => s.id),
      ];
      if (!isDeepStrictEqual(prev.pages.map(content), pages.map(content))) {
        const previous = readBoard(project.id);
        if (!previous || previous.revision !== prev.revision) throw Error('Project changed before checkpoint');
        opts.beforeContentEdit(previous);
      }
    }

    const usedNames = new Set<string>();
    const keepFiles = new Set<string>();
    const uniqueName = (abId: string, fileName: string) => {
      let rel = `files/${safeId(abId)}__${safeFileName(fileName)}`;
      let idx = 2;
      while (usedNames.has(rel.toLowerCase())) {
        rel = `files/${safeId(abId)}_${idx}__${safeFileName(fileName)}`;
        idx += 1;
      }
      usedNames.add(rel.toLowerCase());
      keepFiles.add(path.basename(rel));
      return rel;
    };

    const diskPages: DiskCanvasPage[] = [];
    const normPages: CanvasPage[] = [];
    for (const pg of pages) {
      const diskAbs: DiskArtboardMeta[] = [];
      const normAbs: ArtboardItem[] = [];
      for (const ab of pg.artboards) {
        const fileName = safeFileName(ab.fileName || `${ab.id}.html`);
        const html = typeof ab.html === 'string' ? ab.html : '';
        const baseline = typeof ab.originalHtml === 'string' && ab.originalHtml ? ab.originalHtml : html;
        const htmlHash = hashes.get(ab) ?? sha1(html);
        const originalHash = sha1(baseline);
        const old = prevMeta.get(ab.id);

        const htmlVersion = !old ? ab.htmlVersion ?? 1 : old.htmlHash === htmlHash ? old.htmlVersion ?? 1 : (old.htmlVersion ?? 1) + 1;
        const agentVersion = opts.agentWrittenIds?.has(ab.id) ? htmlVersion : old ? old.agentVersion : ab.agentVersion;

        const htmlFile = uniqueName(ab.id, fileName);
        const originalHtmlFile = uniqueName(`${ab.id}__orig`, fileName);
        if (!old || old.htmlHash !== htmlHash || old.htmlFile !== htmlFile) writeFileAtomic(path.join(dir, htmlFile), html);
        if (!old || old.originalHash !== originalHash || old.originalHtmlFile !== originalHtmlFile) {
          writeFileAtomic(path.join(dir, originalHtmlFile), baseline);
        }

        const norm: ArtboardItem = {
          ...ab,
          fileName,
          html,
          originalHtml: baseline,
          originalTweaks: ab.originalTweaks || ab.tweaks,
          originalFrameStyle: ab.originalFrameStyle || frameStyleOf(ab),
          htmlVersion,
          agentVersion,
          lineCount: html.split('\n').length,
        };
        normAbs.push(norm);
        const { html: _h, originalHtml: _o, ...meta } = norm;
        diskAbs.push({ ...meta, htmlFile, htmlHash, originalHtmlFile, originalHash });
      }
      normPages.push({ ...pg, artboards: normAbs });
      diskPages.push({ ...pg, artboards: diskAbs });
    }

    const active = normPages.find((p) => p.id === synced.activePageId) || normPages[0];
    const manifest: DiskBoardManifest = {
      schemaVersion: 4,
      revision: nextRevision,
      updatedAt: new Date().toISOString(),
      id: synced.id,
      aiGuard: synced.aiGuard,
      folder: synced.folder || 'design',
      title: synced.title,
      canvasTitle: synced.canvasTitle || synced.title,
      designSystem: synced.designSystem || '',
      designSources: synced.designSources,
      activePageId: active.id,
      pages: diskPages,
    };
    writeFileAtomic(manifestPath(project.id), JSON.stringify(manifest, null, 2));

    // Remove HTML of artboards that no longer exist
    for (const f of fs.readdirSync(filesDir)) {
      if (f.endsWith('.html') && !keepFiles.has(f)) {
        try {
          fs.unlinkSync(path.join(filesDir, f));
        } catch {
          // ignore
        }
      }
    }

    return syncProjectPages({
      ...synced,
      revision: nextRevision,
      pages: normPages,
      activePageId: active.id,
      headings: active.headings,
      artboards: active.artboards,
      stickyNotes: active.stickyNotes,
      shapes: active.shapes || [],
      strokes: active.strokes || [],
      comments: active.comments,
    });
  }

  // Publish a new project as one complete directory. Concurrent opens of the same
  // thread must use the first published board, including any edits it already has.
  function createIfAbsent(project: DesignProject): DesignProject {
    fs.mkdirSync(boardsDir, { recursive: true });
    const stagingDir = fs.mkdtempSync(path.join(boardsDir, '.creating-'));
    try {
      const staging = createBoardStore(stagingDir);
      const saved = staging.saveBoard(project);
      try {
        fs.renameSync(staging.boardDir(project.id), boardDir(project.id));
        return saved;
      } catch (err) {
        const existing = readBoard(project.id);
        if (existing) return existing;
        throw err;
      }
    } finally {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
  }

  function listSummaries(): ProjectSummary[] {
    fs.mkdirSync(boardsDir, { recursive: true });
    const out: ProjectSummary[] = [];
    for (const entry of fs.readdirSync(boardsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const m = readManifest(entry.name);
      if (!m) continue;
      out.push({
        id: m.id,
        title: m.title,
        canvasTitle: m.canvasTitle,
        updatedAt: m.updatedAt,
        revision: m.revision,
        pageCount: m.pages.length,
        artboardCount: m.pages.reduce((n, p) => n + p.artboards.length, 0),
        openCommentCount: m.pages.reduce((n, p) => n + p.comments.filter((c) => !c.resolved).length, 0),
      });
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  return { boardsDir, boardDir, readBoard, readRevision, saveBoard, createIfAbsent, listSummaries };
}

export type BoardStore = ReturnType<typeof createBoardStore>;
