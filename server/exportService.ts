import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { deliveryArchive, exportBaseName, projectArchive, renderBoardFiles } from '../src/utils/exportFiles';
import { feedbackDocument } from '../src/utils/feedback';
import { strToU8, zipSync } from 'fflate';
import { createChromeRenderer, RenderInput } from './chromeRenderer';
import type { PdfPaper } from '../src/utils/outputOptions';
import { DesignProject } from '../src/types/design';
import { getProjectPages } from '../src/utils/pageHelpers';

const execFileAsync = promisify(execFile);

export type ExportFormat = 'html' | 'html-zip' | 'png' | 'jpeg' | 'pdf' | 'svg';

export interface ExportResult {
  ok: boolean;
  format: ExportFormat;
  filePath?: string;
  fileName?: string;
  sizeBytes?: number;
  error?: string;
}

export function getDownloadsDir(): string {
  const dl = process.env.DESIGN_CANVAS_EXPORT_DIR || path.join(os.homedir(), 'Downloads');
  try {
    fs.mkdirSync(dl, { recursive: true });
    return dl;
  } catch {
    return os.tmpdir();
  }
}

const MAX_EXPORT_BYTES = 128 * 1024 * 1024;

export interface ArtboardExportInput {
  html: string;
  svgContent?: string;
  fileName: string;
  format: ExportFormat;
  width?: number;
  height?: number;
  scale?: .5 | 1 | 2 | 4;
  paper?: PdfPaper;
  background?: string;
  selector?: string;
  destination?: 'file' | 'clipboard';
}

function renderInput(params: ArtboardExportInput): RenderInput {
  // Changing the layout viewport can switch CSS breakpoints. Reject unsafe
  // dimensions explicitly instead of silently rendering another design.
  const width = Math.max(1, Math.round(params.width || 1440));
  const height = Math.max(1, Math.round(params.height || 1024));
  const scale = params.scale || 2;
  if (width > 16384 || height > 16384) throw new Error('画板宽高不能超过 16384 像素，请调整尺寸后导出');
  if (params.format === 'png' && !params.selector && width * height * scale ** 2 > 200_000_000) {
    throw new Error('画板过大，请使用 PNG 1× 或 PDF 导出');
  }
  return { html: params.html, selector: params.selector, scale, width, height, paper: params.paper, background: params.background };
}

function saveExport(data: Uint8Array, fileName: string, format: string) {
  if (data.byteLength > MAX_EXPORT_BYTES) throw new Error('文件超过 128 MB，请分开导出画板');
  const dir = getDownloadsDir();
  const stem = exportBaseName(fileName);
  for (let i = 0; i < 1000; i++) {
    const name = `${stem}${i ? ' (' + i + ')' : ''}.${format}`;
    const outPath = path.join(dir, name);
    let fd: number;
    try { fd = fs.openSync(outPath, 'wx', 0o600); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue; throw error; }
    try { fs.writeFileSync(fd, data); }
    catch (error) { fs.unlinkSync(outPath); throw error; }
    finally { fs.closeSync(fd); }
    return { ok: true, format, filePath: outPath, fileName: name, sizeBytes: data.byteLength };
  }
  throw new Error('同名导出文件过多，请更改名称');
}

/** Same archive as a native browser download, for hosts without downloadFile. */
export function saveFeedbackToDisk(details: string, language: 'en' | 'zh-CN') {
  const report = feedbackDocument(details, language);
  return saveExport(Buffer.from(report.markdown, 'utf8'), path.parse(report.name).name, 'md');
}

export async function exportArtboardToDisk(params: ArtboardExportInput): Promise<ExportResult & { data?: string; mimeType?: string }> {
  const { format } = params;
  let renderer: Awaited<ReturnType<typeof createChromeRenderer>> | undefined;
  try {
    let data: Buffer;
    if (format === 'html') data = Buffer.from(params.html);
    else if (format === 'html-zip') data = Buffer.from(zipSync({ [`${exportBaseName(params.fileName)}.html`]: strToU8(params.html) }));
    else if (format === 'svg' && params.svgContent && !params.selector) data = Buffer.from(params.svgContent);
    else {
      renderer = await createChromeRenderer();
      data = await renderer.render(renderInput(params), format);
    }
    if (params.destination === 'clipboard') {
      if (data.length > 32 * 1024 * 1024) throw new Error('复制内容过大，请使用文件导出');
      const mimeType = { png: 'image/png', jpeg: 'image/jpeg', pdf: 'application/pdf', svg: 'image/svg+xml', 'html-zip': 'application/zip', html: 'text/html' }[format];
      return { ok: true, format, data: data.toString('base64'), mimeType, sizeBytes: data.length };
    }
    return { ...saveExport(data, params.fileName, format === 'html-zip' ? 'zip' : format), format };
  } catch (err) {
    return { ok: false, format, error: err instanceof Error ? err.message : `导出 ${format} 失败` };
  } finally {
    await renderer?.close();
  }
}

export type BatchExportFormat = 'pdf' | 'png-zip' | 'delivery-zip' | 'project-zip';

export async function exportProjectToDisk(project: DesignProject, format: BatchExportFormat, pageId?: string,
  options: { artboardIds?: string[]; scale?: 1 | 2; paper?: PdfPaper; fileName?: string } = {},
): Promise<Omit<ExportResult, 'format'> & { format: string }> {
  let renderer: Awaited<ReturnType<typeof createChromeRenderer>> | undefined;
  try {
    const allPages = getProjectPages(project);
    const pages = format === 'project-zip' ? allPages : allPages.filter((p) => p.id === (pageId || project.activePageId || allPages[0]?.id));
    if (!pages.length) throw new Error('页面不存在');
    const chosen = options.artboardIds && new Set(options.artboardIds);
    const boards = pages.flatMap(page => page.artboards.filter(ab => !ab.hidden && (!chosen || chosen.has(ab.id))));
    if (chosen && chosen.size !== boards.length) throw new Error('部分画板已移动或删除，请重新选择');
    if (!boards.length && format !== 'project-zip') throw new Error('当前页面没有可导出的画板');
    if (format === 'delivery-zip') {
      if (!chosen?.size) throw new Error('请先选择要交付的画板');
      return saveExport(deliveryArchive(boards), options.fileName || project.title + '-delivery', 'zip');
    }
    if (format === 'project-zip') {
      return saveExport(projectArchive(project), options.fileName || `${project.title}-project`, 'zip');
    }
    renderer = await createChromeRenderer();
    const output = format === 'pdf' ? 'pdf' : 'png';
    const data = await renderBoardFiles(boards, output, board =>
      renderer!.render(renderInput({ ...board, format: output, paper: options.paper, scale: options.scale || 2 }), output), output === 'png');
    return saveExport(data, options.fileName || `${project.title}-all-artboards`, output === 'pdf' ? 'pdf' : 'zip');
  } catch (err) {
    return { ok: false, format, error: err instanceof Error ? err.message : '批量导出失败' };
  } finally {
    await renderer?.close();
  }
}

export async function revealExportedPath(
  targetPath: string,
  allowedRoots: string[],
): Promise<{ ok: boolean; error?: string }> {
  let realTarget: string;
  try {
    realTarget = fs.realpathSync(path.resolve(targetPath));
  } catch {
    return { ok: false, error: 'File or directory does not exist' };
  }
  const allowed = allowedRoots.some((root) => {
    try {
      const realRoot = fs.realpathSync(path.resolve(root));
      return realTarget === realRoot || realTarget.startsWith(`${realRoot}${path.sep}`);
    } catch {
      return false;
    }
  });
  if (!allowed) {
    return { ok: false, error: 'Path outside allowed directories' };
  }
  try {
    if (process.platform === 'darwin') {
      const stat = fs.statSync(realTarget);
      await execFileAsync('open', stat.isDirectory() ? [realTarget] : ['-R', realTarget], {
        timeout: 5000,
      });
      return { ok: true };
    }
    return { ok: false, error: 'Reveal only supported on macOS' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Reveal failed' };
  }
}

export async function writeSystemClipboard(text: string, html?: string, svg?: string): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  if (html || svg) {
    const formats = new Map([['public.utf8-plain-text', text], ['public.html', html], ['public.svg-image', svg]]);
    if ([...formats.values()].some(value => value && Buffer.byteLength(value) > 32 * 1024 * 1024)) return false;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-clipboard-'));
    try {
      const files: string[] = [];
      for (const [type, value] of formats) {
        if (value === undefined) continue;
        const file = path.join(dir, type);
        fs.writeFileSync(file, value, { mode: 0o600 });
        files.push(type, file);
      }
      const script = `ObjC.import('AppKit'); function run(args) {
        const item = $.NSPasteboardItem.alloc.init;
        for (let i = 0; i < args.length; i += 2) {
          const bytes = $.NSData.dataWithContentsOfFile(args[i + 1]);
          if (!item.setDataForType(bytes, args[i])) throw Error('Invalid clipboard data');
        }
        const board = $.NSPasteboard.generalPasteboard;
        board.clearContents;
        if (!board.writeObjects($.NSArray.arrayWithObject(item))) throw Error('Clipboard unavailable');
      }`;
      await execFileAsync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, ...files], { timeout: 10000 });
      return true;
    } catch { return false; }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  return new Promise((resolve) => {
    try {
      const child = spawn('pbcopy', [], { stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
      child.stdin.write(text, 'utf-8');
      child.stdin.end();
    } catch {
      resolve(false);
    }
  });
}

/** WebViews may deny the image clipboard even when their text clipboard works. */
export async function writeClipboardPng(encoded: string): Promise<boolean> {
  if (process.platform !== 'darwin' || !encoded || encoded.length > Math.ceil(32 * 1024 * 1024 / 3) * 4) return false;
  const image = Buffer.from(encoded, 'base64');
  if (!image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-copy-'));
  try {
    const file = path.join(dir, 'selection.png');
    fs.writeFileSync(file, image, { mode: 0o600 });
    const script = `ObjC.import('AppKit'); function run(args) {
      const data = $.NSData.dataWithContentsOfFile(args[0]);
      if (!data || !data.length) throw Error('Empty PNG');
      const board = $.NSPasteboard.generalPasteboard;
      board.clearContents;
      if (!board.setDataForType(data, 'public.png')) throw Error('Clipboard unavailable');
    }`;
    await execFileAsync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, file], { timeout: 10000 });
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
