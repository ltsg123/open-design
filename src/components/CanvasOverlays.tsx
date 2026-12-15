import { t } from '../i18n';
import { NoteTextStylePicker } from './NoteTextStylePicker';
import { stickyPalette, stickySwatch } from '../utils/stickyColors';
import { canvasTextSize, stickyTextSize } from '../utils/canvasText';
import { TextStylePicker } from './TextStylePicker';
import type { LineStyle } from '../utils/freehand';
import { lineDashes } from '../utils/freehand';
import { ColorPicker } from './ColorPicker';
import React, { useState } from 'react';
import { publishEndpoint, validPublishToken } from '../utils/publish';
import { MenuEntry, MenuSurface, ScreenOverlay } from './ScreenOverlay';
import {
  X,
  Download,
  Image as ImageIcon,
  Copy,
  Check,
  Sparkles,
  MessageSquare,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Trash2,
  Play,
  Maximize2,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  Lock,
  Unlock,
  ArrowUpLeft,
  ClipboardPaste,
  List,
  ListOrdered,
  Link2,
  MoreHorizontal,
  FileCode2,
  FileText,
  FileArchive,
  LayoutGrid,
  Square,
  CornerUpLeft,
} from 'lucide-react';
import {
  ArtboardItem,
  CanvasComment,
  CanvasHeadingItem,
  CanvasShapeItem,
  SelectedElementInfo,
  StickyNoteItem,
} from '../types/design';

export type ShareExportFormat = 'html' | 'pdf' | 'png' | 'zip';
export type PublishedPreview = { url: string; copied: boolean };
const sessionEndpoints = new Map<string, string>();

function savedEndpoint(key: string) {
  if (sessionEndpoints.has(key)) return sessionEndpoints.get(key)!;
  try { return localStorage.getItem(key) || ''; }
  catch { return ''; }
}

interface ShareExportPopoverProps {
  title: string;
  projectId: string;
  boardCount: number;
  hasPageArtboards: boolean;
  onClose: () => void;
  onCopyPreviewLink: (endpoint: string, token: string) => Promise<PublishedPreview | null>;
  onExport: (format: ShareExportFormat) => void;
}

export function ShareExportPopover({ title, projectId, boardCount, hasPageArtboards, onClose, onCopyPreviewLink, onExport }: ShareExportPopoverProps) {
  const hasArtboards = boardCount > 0;
  const lab = window.__DC_BRIDGE__?.localPreview;
  const storageKey = 'design-canvas:publish:' + projectId;
  const [saved, setSaved] = useState(() => savedEndpoint(storageKey));
  const [address, setAddress] = useState(saved);
  const [token, setToken] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = publishEndpoint(address);
  const invalidToken = token !== '' && !validPublishToken(token);
  const [tab, setTab] = useState<'share' | 'export'>('share');
  const [more, setMore] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<PublishedPreview | null>(null);
  const editAddress = (value: string) => {
    setAddress(value);
    setToken('');
    setPublished(null);
    setNotice('');
  };
  const storeAddress = (value: string) => {
    if (value) setAddress(value);
    else editAddress('');
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
      sessionEndpoints.delete(storageKey);
      setNotice(value ? t("Saved in this browser for this project") : t("Endpoint cleared"));
    } catch {
      // Some hosts allow reads but reject writes. Never restore a stale address in this window.
      sessionEndpoints.set(storageKey, value);
      setNotice(value ? t("Storage unavailable. Saved for this window only.") : t("Cleared the endpoint for this window"));
    }
    setSaved(value);
  };
  const exportFile = (format: ShareExportFormat) => {
    onClose();
    onExport(format);
  };
  const copyPreview = async () => {
    if (!endpoint || !hasArtboards || invalidToken || publishing) return;
    setPublishing(true);
    setPublished(null);
    setToken('');
    try {
      const result = await onCopyPreviewLink(endpoint.href, lab ? '' : token);
      if (result) {
        setPublished(result);
      }
    } finally {
      setPublishing(false);
    }
  };

  const exportRow = (label: string, description: string, icon: React.ReactNode, action: () => void, disabled = false) => (
    <button type="button" disabled={disabled} onClick={action}
      className="flex items-center gap-3 w-full px-2.5 py-2 text-left rounded-lg hover:bg-[#F3F3F1] disabled:opacity-40 cursor-pointer">
      <span className="w-7 h-7 grid place-items-center text-[#575653]">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{label}</span>
        {description && <span className="block text-xs mt-0.5 text-[#6B6A67]">{description}</span>}
      </span>
      {description ? <Download size={15} className="text-[#787775]" /> : <ChevronRight size={15} className="text-[#787775]" />}
    </button>
  );

  return <div role="dialog" aria-label={t("Share and export")} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
    className="absolute right-3 top-[44px] w-[430px] max-w-[calc(100%_-_24px)] rounded-xl border border-black/10 bg-white shadow-[0_8px_32px_-6px_#0003] z-[71] max-h-[calc(100%-52px)] overflow-y-auto studio-scroll">
    <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
      <strong className="truncate text-sm">{title}</strong>
      <button type="button" aria-label={t("Close sharing")} className="w-7 h-7 rounded-md grid place-items-center hover:bg-[#F3F3F1] cursor-pointer" onClick={onClose}><X size={16} /></button>
    </div>
    <div role="tablist" aria-label={t("Sharing options")} className="mx-4 flex bg-[#F3F3F1] p-0.5 rounded-lg">
      {(['share', 'export'] as const).map(id => <button role="tab" key={id} aria-selected={tab === id}
        onClick={() => { setTab(id); setMore(false); }}
        className={`flex-1 h-7 rounded-md text-xs font-medium cursor-pointer ${tab === id ? 'bg-white shadow-sm' : 'text-[#686765]'}`}>{id === 'share' ? t("Publish") : t("Export")}</button>)}
    </div>
    {tab === 'share' ? <div className="p-4 text-[13px] space-y-3">
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 shrink-0 rounded-full grid place-items-center bg-[#EFEFEB]"><Lock size={15}/></span>
        <div><h3 className="font-medium">{lab ? t("Local preview") : t("Custom publishing")}</h3>
          <p className="text-xs leading-5 text-[#676663] mt-0.5">{!hasArtboards ? t("Add a visible artboard first.") : lab
            ? t("Use a sample endpoint to try a local preview. Nothing is uploaded.")
            : t("Publishing uploads the project title and all visible artboards across every page ({0} total), including HTML and scripts, to the service below. Anyone with the link can view them.", boardCount)}</p>
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="publish-endpoint" className="font-medium">{t("Publishing endpoint")}</label>
          <div className="flex items-center gap-3 text-xs">
            {saved && <button type="button" disabled={publishing} onClick={() => storeAddress('')} className="text-[#6B6A67] hover:underline cursor-pointer">{t("Clear endpoint")}</button>}
            <button type="button" disabled={publishing || !endpoint || endpoint.href === saved} onClick={() => endpoint && storeAddress(endpoint.href)}
              className="font-medium hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer">{saved && endpoint?.href === saved ? t("Endpoint saved") : t("Save endpoint")}</button>
          </div>
        </div>
        <input id="publish-endpoint" type="url" aria-label={t("Publishing endpoint")} autoComplete="off" spellCheck={false} maxLength={2048} disabled={publishing}
          placeholder="https://preview.example.com/share" value={address} onChange={e => editAddress(e.target.value)}
          className="w-full rounded-md border border-black/15 px-2.5 py-2 text-xs outline-offset-1"/>
        {address && !endpoint ? <p role="alert" className="text-xs mt-1.5 text-red-700">{t("Enter a public HTTPS URL without credentials, query parameters or fragments.")}</p>
          : <p role="status" className="text-xs mt-1.5 text-[#6B6A67]">{notice || (endpoint ? t("Publish to ") + endpoint.host : t("Use your own endpoint, or leave it blank to export files."))}</p>}
      </div>
      {!lab && <label className="block text-xs text-[#575653]">{t("Publishing token (optional, used once)")}
        <input type="password" aria-label={t("Publishing token")} autoComplete="new-password" disabled={!endpoint || publishing}
          maxLength={1024} value={token} onChange={e => { setPublished(null); setToken(e.target.value); }}
          className="block w-full mt-1.5 rounded-md border border-black/15 px-2.5 py-2 text-xs"/>
        {invalidToken && <span role="alert" className="text-red-700">{t("Invalid token. Check for spaces.")}</span>}
      </label>}
      {published && <input aria-label={lab ? t("Local link") : t("Public link")} value={published.url} readOnly onFocus={event => event.currentTarget.select()}
        className="w-full rounded-md border border-black/15 px-2.5 py-1.5 text-xs" />}
      <div className="flex items-center justify-between gap-2">
        <button type="button" disabled={!hasArtboards} onClick={() => exportFile('html')} className="text-xs px-2.5 h-8 rounded-md border border-black/15 hover:bg-[#F3F3F1] disabled:opacity-40 cursor-pointer">{t("Save HTML copy")}</button>
        <button type="button" disabled={!endpoint || !hasArtboards || publishing || invalidToken || !!published} onClick={copyPreview}
          className="inline-flex items-center gap-2 px-3 h-8 rounded-md bg-[#262624] text-white text-xs font-medium hover:bg-[#393936] disabled:opacity-40 cursor-pointer">
          {published?.copied && !publishing ? <Check size={14}/> : <Link2 size={14}/>}
          {publishing ? t("Publishing…") : published ? (published.copied ? t("Link copied") : t("Link ready")) : lab ? t("Create and copy local link") : t("Publish and copy public link")}
        </button>
      </div>
    </div> : <div className="p-2.5 pt-3">
      {more ? <>
        <button type="button" onClick={() => setMore(false)} className="inline-flex items-center gap-1 text-xs text-[#64635F] rounded-md px-2 py-1.5 hover:bg-[#F3F3F1] cursor-pointer"><ChevronLeft size={14}/>{t("Back")}</button>
        <h3 className="text-xs font-medium text-[#757471] px-2.5 pt-2">{t("File format")}</h3>
        {exportRow(t("ZIP archive"), t("Project source files and assets"), <FileArchive size={19}/>, () => exportFile('zip'))}
      </> : <>
        {exportRow('HTML', t("Standalone page"), <FileCode2 size={19}/>, () => exportFile('html'), !hasArtboards)}
        {exportRow('PDF', t("Document for printing and sharing"), <FileText size={19}/>, () => exportFile('pdf'), !hasPageArtboards)}
        {exportRow('PNG', t("Image"), <ImageIcon size={19}/>, () => exportFile('png'), !hasPageArtboards)}
        <div className="border-t border-black/10 mt-1 pt-1">{exportRow(t("More formats and apps"), '', <LayoutGrid size={18}/>, () => setMore(true))}</div>
      </>}
    </div>}
  </div>;
}

// --- 2. All Comments Drawer ---

interface AllCommentsDrawerProps {
  comments: CanvasComment[];
  artboards: ArtboardItem[];
  onClose: () => void;
  onJumpToComment: (cmt: CanvasComment) => void;
  /** Absent where the canvas cannot post to the chat (the AI reads comments itself) */
  onSendToAgent?: (cmt: CanvasComment) => void;
  onResolve: (id: string) => void;
  onDelete: (id: string) => void;
}

export const AllCommentsDrawer: React.FC<AllCommentsDrawerProps> = ({
  comments,
  artboards,
  onClose,
  onJumpToComment,
  onSendToAgent,
  onResolve,
  onDelete,
}) => {
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const shown = filter === 'open' ? comments.filter((c) => !c.resolved) : comments;

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute right-3 top-[46px] w-[300px] max-w-[calc(100vw-24px)] max-h-[70vh] bg-white border border-[#141413]/[0.10] rounded-2xl shadow-[0_16px_44px_-12px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden z-50 animate-fade-in"
    >
      <div className="px-3.5 py-2.5 border-b border-[#141413]/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-[#141413]">{t("All comments")}</span>
          <div className="flex items-center bg-[#F3F2EC] p-0.5 rounded-md text-[11px]">
            <button
              onClick={() => setFilter('open')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'open' ? 'bg-white text-[#141413] font-medium shadow-2xs' : 'text-[#73716A]'
              }`}
            >
              {t("Open")}
            </button>
            <button
              onClick={() => setFilter('all')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'all' ? 'bg-white text-[#141413] font-medium shadow-2xs' : 'text-[#73716A]'
              }`}
            >
              {t("All")}
            </button>
          </div>
        </div>
        <button aria-label={t("Close comments")}
          onClick={onClose}
          className="w-6 h-6 rounded-md text-[#8C8A82] hover:text-[#141413] hover:bg-[#F3F2EC] flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-2.5 space-y-2">
        {shown.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-[#8C8A82]">
            <MessageSquare className="w-5 h-5 mx-auto mb-1.5 opacity-40" />
            {t("No comments yet")}
          </div>
        ) : (
          shown.map((cmt) => {
            const ab = artboards.find((a) => a.id === cmt.artboardId);
            return (
              <div
                key={cmt.id}
                onClick={() => onJumpToComment(cmt)}
                className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  cmt.resolved
                    ? 'bg-[#FAF9F5] border-[#141413]/[0.06] opacity-65'
                    : 'bg-white border-[#141413]/[0.09] hover:border-[#2563EB]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0">
                      {cmt.number}
                    </span>
                    <span className="text-[11.5px] font-medium text-[#141413] truncate">
                      {ab ? ab.title : t("Canvas comment")}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {!cmt.resolved && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onResolve(cmt.id);
                        }}
                        title={t("Resolve")}
                        className="text-[#2E8B57] hover:bg-[#2E8B57]/10 p-1 rounded cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(cmt.id);
                      }}
                      title={t("Delete comment")}
                      className="text-[#8C8A82] hover:text-[#B84A39] hover:bg-[#B84A39]/10 p-1 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-[12px] text-[#3B3A37] leading-relaxed mb-2">{cmt.text}</p>
                {!cmt.resolved && onSendToAgent && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSendToAgent(cmt);
                      onClose();
                    }}
                    className="w-full h-7 rounded-lg bg-[#141413] hover:bg-[#2B2B28] text-white text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#D97757]" />
                    {t("Send to AI for edits")}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// --- 3. Right-Click Context Menu (auto-clamped to viewport) ---

export const CanvasContextMenu: React.FC<{
  x: number;
  y: number;
  items: MenuEntry[];
  label?: string;
  onClose: () => void;
}> = ({ x, y, items, label, onClose }) => (
  <ScreenOverlay anchorStyle={{ position: 'fixed', left: x, top: y }} placement="below" align="start" gap={0} onClose={onClose}>
    <MenuSurface items={items} label={label} onClose={onClose} />
  </ScreenOverlay>
);

// --- 4. Contextual Floating Toolbars ---

const TEXT_COLOR_SWATCHES = ['#141413', '#3D351E', '#1D3557', '#1E4425', '#B84A39', '#2563EB', '#73716A'];

const BAR_PILL_CLS =
  'canvas-selection-toolbar flex items-center gap-1 bg-white border border-[#141413]/[0.10] rounded-xl shadow-[0_6px_24px_-4px_rgba(20,20,19,0.18),0_1px_3px_rgba(20,20,19,0.06)] px-1.5 py-1 text-[12px] whitespace-nowrap';

const DIVIDER = <span className="w-[1px] h-4 bg-[#141413]/[0.09] mx-0.5 shrink-0" />;

/** Rounded speech-bubble comment icon for object contextual floating bars */
const CommentBubbleIcon = () => (
  <svg viewBox="0 0 18 18" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M9 2.5C5.2 2.5 2.5 5.1 2.5 8.8c0 1.4.4 2.7 1.1 3.8l-.8 2.9 3.1-.7c1 .5 2 .7 3.1.7 3.8 0 6.5-2.6 6.5-6.7S12.8 2.5 9 2.5Z" strokeLinejoin="round" />
  </svg>
);

/** Border thickness icon matching container_bar.png */
const StrokeLinesIcon = () => (
  <svg viewBox="0 0 18 18" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeLinecap="round">
    <line x1="3.5" y1="4.5" x2="14.5" y2="4.5" strokeWidth="1.2" />
    <line x1="3.5" y1="8.2" x2="14.5" y2="8.2" strokeWidth="2.1" />
    <rect x="3.5" y="11.5" width="11" height="3.2" rx="1.6" strokeWidth="1.4" />
  </svg>
);

/** Corner radius arc icon matching container_bar.png */
const CornerRadiusIcon = () => (
  <svg viewBox="0 0 18 18" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <path d="M4.5 14V9.5a5 5 0 0 1 5-5H14" />
  </svg>
);

/** Padding inset icon matching container_bar.png */
const PaddingInsetIcon = () => (
  <svg viewBox="0 0 18 18" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <line x1="6" y1="3" x2="12" y2="3" />
    <line x1="6" y1="15" x2="12" y2="15" />
    <line x1="3" y1="6" x2="3" y2="12" />
    <line x1="15" y1="6" x2="15" y2="12" />
    <rect x="6.5" y="6.5" width="5" height="5" rx="1.2" />
  </svg>
);

export const StickyFloatingBar: React.FC<{
  note: StickyNoteItem;
  onUpdate: (patch: Partial<StickyNoteItem>) => void;
  onAddComment: () => void;
  onConvertToTitle: () => void;
}> = ({ note, onUpdate, onAddComment, onConvertToTitle }) => {
  const [popover, setPopover] = useState<'fill' | 'list' | null>(null);
  const fill = stickySwatch(note.color);
  const listStyle = note.listStyle ?? 'bullet';
  const listChoices = [
    { value: 'none', label: t("None"), Icon: X },
    { value: 'bullet', label: t("Bulleted list"), Icon: List },
    { value: 'number', label: t("Numbered list"), Icon: ListOrdered },
  ] as const;
  const buttonClass = 'w-7 h-7 rounded-md inline-grid place-items-center cursor-pointer hover:bg-[#F3F3F1] disabled:opacity-40';
  return (
    <div role="toolbar" aria-label={t("Selection actions")} className={BAR_PILL_CLS}
      onMouseDown={event => {
        event.stopPropagation();
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onPointerDown={event => event.stopPropagation()}>
      <NoteTextStylePicker size={stickyTextSize(note)} variant="Sticky" disabled={note.locked}
        onSize={px => onUpdate({ customSize: px })} onConvert={onConvertToTitle} />
      <ColorPicker label={t("Ink")} category="text" options={TEXT_COLOR_SWATCHES} value={note.textColor || fill.ink}
        disabled={note.locked} onChange={textColor => onUpdate({ textColor })} />
      <button title={t("Bold")} aria-pressed={!!note.bold} disabled={note.locked} onClick={() => onUpdate({ bold: !note.bold })} className={buttonClass}><Bold size={16} /></button>
      <button title={t("Italic")} aria-pressed={!!note.italic} disabled={note.locked} onClick={() => onUpdate({ italic: !note.italic })} className={buttonClass}><Italic size={16} /></button>
      {DIVIDER}
      <div className="relative">
        <button title={t("List: {0}", listChoices.find(choice => choice.value === listStyle)?.label)}
          aria-haspopup="dialog" aria-expanded={popover === 'list'} disabled={note.locked}
          onClick={() => setPopover(popover === 'list' ? null : 'list')} className={buttonClass}>
          {listStyle === 'number' ? <ListOrdered size={16} /> : <List size={16} />}
        </button>
        {popover === 'list' && <ScreenOverlay anchorStyle={{ left: '50%', top: '100%' }} placement="below" gap={5} onClose={() => setPopover(null)}>
          <div role="dialog" aria-label={t("List")} className="bg-white border border-black/10 rounded-xl shadow-xl p-1.5 flex gap-1">
            {listChoices.map(({ value, label, Icon }) => <button key={value} title={label} aria-label={label} aria-pressed={listStyle === value}
              onClick={() => { onUpdate({ listStyle: value }); setPopover(null); }}
              className={`${buttonClass} ${listStyle === value ? 'bg-[#E7EFFA] text-[#32689B]' : ''}`}><Icon size={15} /></button>)}
          </div>
        </ScreenOverlay>}
      </div>
      {DIVIDER}
      <div className="relative">
        <button title={t("Fill color")} aria-expanded={popover === 'fill'} aria-haspopup="dialog" disabled={note.locked}
          onClick={() => setPopover(popover === 'fill' ? null : 'fill')} className={buttonClass}>
          <span style={{ backgroundColor: fill.fill }} className="w-5 h-5 rounded-[4px] border" />
        </button>
        {popover === 'fill' && <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={5} onClose={() => setPopover(null)}>
          <div role="dialog" aria-label={t("Fill color")} className="bg-white border border-black/10 rounded-xl shadow-xl p-2 grid grid-cols-3 gap-2">
            {stickyPalette.map(color => <button key={color.id} aria-label={t(color.label)} title={t(color.label)} aria-pressed={note.color === color.id}
              onClick={() => { onUpdate({ color: color.id }); setPopover(null); }}
              style={{ backgroundColor: color.fill }} className="w-7 h-7 rounded-md border grid place-items-center cursor-pointer">
              {note.color === color.id && <Check size={14} />}
            </button>)}
          </div>
        </ScreenOverlay>}
      </div>
      {DIVIDER}
      <button title={note.locked ? t("Unlock position") : t("Lock position")} aria-pressed={!!note.locked} onClick={() => onUpdate({ locked: !note.locked })}
        className={buttonClass}><Lock size={16} /></button>
      {DIVIDER}
      <button title={t("Comment on this note")} onClick={onAddComment} className={buttonClass}><CommentBubbleIcon /></button>
    </div>
  );
};

export const HeadingFloatingBar: React.FC<{
  heading: CanvasHeadingItem;
  onUpdate: (patch: Partial<CanvasHeadingItem>) => void;
  onAddComment: () => void;
  onConvertToSticky?: () => void;
}> = ({ heading, onUpdate, onAddComment, onConvertToSticky }) => {
  const bold = heading.bold ?? heading.kind !== 'text';
  const toolButton = 'w-7 h-7 rounded-md inline-grid place-items-center cursor-pointer hover:bg-[#F3F3F1] disabled:opacity-40';
  return (
    <div role="toolbar" aria-label={t("Selection actions")} className={BAR_PILL_CLS}
      onMouseDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <NoteTextStylePicker size={canvasTextSize(heading)} variant="Title" disabled={heading.locked}
        onSize={(px, size) => onUpdate({ kind: 'text', size: size ?? 'md', customSize: size ? undefined : px, bold })}
        onConvert={onConvertToSticky} />
      <ColorPicker label={t("Text color")} category="text" value={heading.color || '#191919'} disabled={heading.locked} onChange={color => onUpdate({ color })} />
      <button type="button" title={t("Bold")} aria-pressed={bold} disabled={heading.locked} onClick={() => onUpdate({ bold: !bold })} className={toolButton}>
        <Bold size={16} />
      </button>
      <button type="button" title={t("Italic")} aria-pressed={!!heading.italic} disabled={heading.locked} onClick={() => onUpdate({ italic: !heading.italic })} className={toolButton}>
        <Italic size={16} />
      </button>
      {DIVIDER}
      <button type="button" title={heading.locked ? t("Unlock position") : t("Lock position")} aria-pressed={!!heading.locked} onClick={() => onUpdate({ locked: !heading.locked })} className={toolButton}>
        <Lock size={16} />
      </button>
      {DIVIDER}
      <button type="button" title={t("Add comment")} onClick={onAddComment} className={toolButton}><CommentBubbleIcon /></button>
    </div>
  );
};

// 4C. Inner Container / Shape Floating Bar — exact match to container_bar.png & container_bar2.png
// [Fill swatch] [Border] | [Radius] [Padding] | [Lock] | [💬 Comment] [···]
export const ContainerFloatingBar: React.FC<{
  fill: string;
  borderWidth: number;
  borderColor: string;
  borderRadius: number;
  padding?: number;
  showPadding?: boolean;
  locked?: boolean;
  onUpdateFill: (color: string) => void;
  onUpdateBorder: (width: number, color: string) => void;
  onUpdateRadius: (radius: number) => void;
  onUpdatePadding?: (padding: number) => void;
  onToggleLock: () => void;
  onAddComment: () => void;
  onProperties: () => void;
}> = ({
  fill,
  borderWidth,
  borderColor,
  borderRadius,
  padding = 0,
  showPadding = true,
  locked,
  onUpdateFill,
  onUpdateBorder,
  onUpdateRadius,
  onUpdatePadding,
  onToggleLock,
  onAddComment,
  onProperties,
}) => {
  const [openPop, setOpenPop] = useState<'border' | 'radius' | 'padding' | null>(null);
  const isTransparent = !fill || fill === 'transparent' || fill === 'rgba(0, 0, 0, 0)';

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      role="toolbar" aria-label={t("Selection actions")} className={`${BAR_PILL_CLS} relative`}
    >
      {/* Fill Swatch (dashed border square when transparent, matching container_bar.png!) */}
      <ColorPicker label={t("Fill color")} disabled={locked} value={isTransparent ? "" : fill} onChange={onUpdateFill} />

      {/* Border weight/color popover */}
      <div className="relative">
        <button
          title={t("Border width and color")}
          onClick={() => setOpenPop(openPop === 'border' ? null : 'border')}
          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
            openPop === 'border' ? 'bg-[#ECEBE6] text-[#141413]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
          }`}
        >
          <StrokeLinesIcon />
        </button>
        {openPop === 'border' && (
          <ScreenOverlay anchorStyle={{ left: "50%", top: 0 }} onClose={() => setOpenPop(null)}><div className="bg-white border border-[#141413]/[0.10] rounded-xl shadow-xl p-2 flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={12}
              value={borderWidth}
              onChange={(e) =>
                onUpdateBorder(Math.max(0, Number(e.target.value)), borderColor || '#D4D4D0')
              }
              className="w-12 h-7 px-1.5 rounded-md bg-[#F6F6F4] border border-[#141413]/[0.08] font-mono-code text-[11px] outline-none"
            />
            <span className="text-[10.5px] text-[#8C8A82]">px</span>
            <ColorPicker label={t("Border color")} category="border" disabled={locked} value={borderColor} onChange={(color) => onUpdateBorder(Math.max(1, borderWidth), color)} />
          </div></ScreenOverlay>
        )}
      </div>

      {DIVIDER}

      {/* Corner Radius popover */}
      <div className="relative">
        <button
          title={t("Corner radius")}
          onClick={() => setOpenPop(openPop === 'radius' ? null : 'radius')}
          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
            openPop === 'radius' ? 'bg-[#ECEBE6] text-[#141413]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
          }`}
        >
          <CornerRadiusIcon />
        </button>
        {openPop === 'radius' && (
          <ScreenOverlay anchorStyle={{ left: "50%", top: 0 }} onClose={() => setOpenPop(null)}><div className="bg-white border border-[#141413]/[0.10] rounded-xl shadow-xl p-2 flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={48}
              value={Math.min(48, borderRadius)}
              onChange={(e) => onUpdateRadius(Number(e.target.value))}
              className="studio-slider w-24"
            />
            <span className="font-mono-code text-[11px] text-[#5E5D59] w-8 text-right">
              {borderRadius}px
            </span>
          </div></ScreenOverlay>
        )}
      </div>

      {/* Padding popover */}
      {showPadding && onUpdatePadding && (
        <div className="relative">
          <button
            title={t("Padding")}
            onClick={() => setOpenPop(openPop === 'padding' ? null : 'padding')}
            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
              openPop === 'padding'
                ? 'bg-[#ECEBE6] text-[#141413]'
                : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
            }`}
          >
            <PaddingInsetIcon />
          </button>
          {openPop === 'padding' && (
            <ScreenOverlay anchorStyle={{ left: "50%", top: 0 }} onClose={() => setOpenPop(null)}><div className="bg-white border border-[#141413]/[0.10] rounded-xl shadow-xl p-2 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={64}
                value={Math.min(64, padding)}
                onChange={(e) => onUpdatePadding(Number(e.target.value))}
                className="studio-slider w-24"
              />
              <span className="font-mono-code text-[11px] text-[#5E5D59] w-8 text-right">
                {padding}px
              </span>
            </div></ScreenOverlay>
          )}
        </div>
      )}

      {DIVIDER}

      <button
        title={locked ? t("Unlock") : t("Lock")}
        onClick={onToggleLock}
        className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
          locked ? 'bg-[#2563EB]/[0.12] text-[#2563EB]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
        }`}
      >
        {locked ? <Lock className="w-[14px] h-[14px]" /> : <Unlock className="w-[14px] h-[14px]" />}
      </button>

      {DIVIDER}

      <button
        title={t("Add comment")}
        onClick={onAddComment}
        className="w-7 h-7 rounded-md text-[#3B3A37] hover:bg-[#F3F2EC] flex items-center justify-center cursor-pointer"
      >
        <CommentBubbleIcon />
      </button>

      <button title={t("Properties")} aria-label={t("Properties")} onClick={onProperties}
        className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-[#F3F2EC] cursor-pointer">
        <MoreHorizontal size={15} />
      </button>
    </div>
  );
};

// 4D. Inner DOM Text Floating Bar — exact match to inner_text_bar.png
// [TT Body/Lead/Eyebrow/Title v] [Color] [B] [I] [U] [🔗] | [List] [Align] | [Lock] | [💬 Comment] [···]
export const InnerElementFloatingBar: React.FC<{
  element: SelectedElementInfo;
  artboards: ArtboardItem[];
  onUpdateStyle: (styles: Record<string, string>) => void;
  onUpdateAttr: (attr: string, value: string | null) => void;
  onAddComment: () => void;
  onProperties: () => void;
}> = ({
  element,
  artboards,
  onUpdateStyle,
  onUpdateAttr,
  onAddComment,
  onProperties,
}) => {
  const [openPop, setOpenPop] = useState<'link' | 'list' | 'align' | null>(null);
  const [linkDraft, setLinkDraft] = useState(element.href || element.linkTarget || '');

  // If selected element is a layout/card container (NOT leaf text), show ContainerFloatingBar (container_bar.png!)
  if (element.isContainer) {
    return (
      <ContainerFloatingBar
        fill={element.styles.backgroundColor || ''}
        borderWidth={parseInt(element.styles.borderWidth || '0', 10) || 0}
        borderColor={element.styles.borderColor || '#D4D4D0'}
        borderRadius={parseInt(element.styles.borderRadius || '0', 10) || 0}
        padding={parseInt(element.styles.paddingTop || '0', 10) || 0}
        locked={element.locked}
        onUpdateFill={(c) => onUpdateStyle({ backgroundColor: c })}
        onUpdateBorder={(w, c) =>
          onUpdateStyle({
            borderWidth: `${w}px`,
            borderStyle: w > 0 ? 'solid' : 'none',
            borderColor: c,
          })
        }
        onUpdateRadius={(r) => onUpdateStyle({ borderRadius: `${r}px` })}
        onUpdatePadding={(p) => onUpdateStyle({ padding: `${p}px` })}
        onToggleLock={() => onUpdateAttr('data-dc-locked', element.locked ? null : 'true')}
        onAddComment={onAddComment}


        onProperties={onProperties}
      />
    );
  }

  const multiple = element.selectors.length > 1;
  const alignmentMixed = element.mixedStyles.includes('textAlign');
  const isBold = parseInt(element.styles.fontWeight, 10) >= 600;
  const isItalic = element.styles.fontStyle === 'italic';
  const isUnderline = (element.styles.textDecoration || '').includes('underline');

  return (
    <div
      onMouseDown={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).tagName !== 'SELECT' && (e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      role="toolbar" aria-label={t("Selection actions")} className={`${BAR_PILL_CLS} relative`}
    >
      <TextStylePicker element={element} onChange={onUpdateStyle} />

      {/* Text Color */}
      <ColorPicker label={t("Text color")} category="text" disabled={element.locked} mixed={element.mixedStyles.includes('color')} value={element.styles.color || '#141413'} onChange={(color) => onUpdateStyle({ color })} />

      <button
        title={t("Bold")} disabled={element.locked} aria-pressed={isBold}
        onClick={() => onUpdateStyle({ fontWeight: isBold ? '400' : '700' })}
        className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
          isBold ? 'bg-[#ECEBE6] text-[#141413]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
        }`}
      >
        <Bold className="w-[14px] h-[14px]" strokeWidth={2.1} />
      </button>
      <button
        title={t("Italic")} disabled={element.locked} aria-pressed={isItalic}
        onClick={() => onUpdateStyle({ fontStyle: isItalic ? 'normal' : 'italic' })}
        className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
          isItalic ? 'bg-[#ECEBE6] text-[#141413]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
        }`}
      >
        <Italic className="w-[14px] h-[14px]" strokeWidth={1.9} />
      </button>
      <button
        title={t("Underline")} disabled={element.locked} aria-pressed={isUnderline}
        onClick={() =>
          onUpdateStyle({ textDecoration: isUnderline ? 'none' : 'underline' })
        }
        className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
          isUnderline ? 'bg-[#ECEBE6] text-[#141413]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
        }`}
      >
        <Underline className="w-[14px] h-[14px]" strokeWidth={1.9} />
      </button>

      {/* Link Popover */}
      <div className="relative">
        <button
          title={t("Link target")} disabled={element.locked || multiple}
          onClick={() => {
            setLinkDraft(element.href || element.linkTarget || '');
            setOpenPop(openPop === 'link' ? null : 'link');
          }}
          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
            element.linkTarget || element.href
              ? 'bg-[#2563EB]/[0.12] text-[#2563EB]'
              : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
          }`}
        >
          <Link2 className="w-[14px] h-[14px]" />
        </button>
        {openPop === 'link' && (
          <ScreenOverlay anchorStyle={{ left: "50%", top: 0 }} onClose={() => setOpenPop(null)}><div className="w-[210px] bg-white border border-[#141413]/[0.10] rounded-xl shadow-xl p-2 space-y-1.5">
            <select
              value={element.linkTarget || ''}
              onChange={(e) => {
                onUpdateAttr('data-dc-link', e.target.value || null);
                setOpenPop(null);
              }}
              className="w-full h-7 px-2 rounded-md bg-[#F6F6F4] border border-[#141413]/[0.08] text-[11.5px] outline-none"
            >
              <option value="">{t("Link to artboard: None")}</option>
              {artboards.map((ab) => (
                <option key={ab.id} value={ab.id}>
                  {ab.title}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="https://..."
                className="flex-1 h-7 px-2 rounded-md bg-[#F6F6F4] border border-[#141413]/[0.08] text-[11px] outline-none"
              />
              <button
                onClick={() => {
                  onUpdateAttr('href', linkDraft.trim() || null);
                  setOpenPop(null);
                }}
                className="h-7 px-2 rounded-md bg-[#141413] text-white text-[11px] cursor-pointer"
              >
                {t("Apply")}
              </button>
            </div>
          </div></ScreenOverlay>
        )}
      </div>

      {DIVIDER}

      {/* List / Align — explicit choices, with the current value marked. */}
      <div className="relative">
        <button title={multiple ? t("Make lists one text at a time") : t("List style")} aria-label={multiple ? t("Make lists one text at a time") : t("List style")} aria-haspopup="dialog" aria-expanded={openPop === 'list'} disabled={element.locked || multiple} onClick={() => setOpenPop(openPop === 'list' ? null : 'list')} className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-40 ${openPop === 'list' ? 'bg-[#ECEBE6]' : 'hover:bg-[#F3F2EC]'}`}><List size={14} /></button>
        {openPop === 'list' && <ScreenOverlay anchorStyle={{ left: '50%', top: '100%' }} placement="below" gap={6} onClose={() => setOpenPop(null)}><div role="dialog" aria-label={t("List")} className="bg-white rounded-xl border border-[#141413]/10 shadow-xl p-2 flex gap-1">
          {([['none', t("None"), X], ['disc', t("Bulleted list"), List], ['decimal', t("Numbered list"), ListOrdered]] as const).map(([value, label, Icon]) => {
            const current = element.styles.display === 'list-item' ? element.styles.listStyleType || 'disc' : 'none';
            return <button key={value} title={label} aria-label={label} aria-pressed={current === value} onClick={() => onUpdateStyle({ display: value === 'none' ? 'block' : 'list-item', listStyleType: value, listStylePosition: 'inside' })} className={`w-8 h-8 rounded-md flex items-center justify-center cursor-pointer ${current === value ? 'bg-[#ECEBE6]' : 'hover:bg-[#F3F2EC]'}`}><Icon size={16} /></button>;
          })}
        </div></ScreenOverlay>}
      </div>
      <div className="relative">
        <button title={alignmentMixed ? t("Alignment: mixed") : t("Text alignment")} aria-label={alignmentMixed ? t("Alignment: mixed") : t("Text alignment")} aria-haspopup="dialog" aria-expanded={openPop === 'align'} disabled={element.locked} onClick={() => setOpenPop(openPop === 'align' ? null : 'align')} className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-40 ${openPop === 'align' ? 'bg-[#ECEBE6]' : 'hover:bg-[#F3F2EC]'}`}>
          {element.styles.textAlign === 'center' ? <AlignCenter size={14} /> : element.styles.textAlign === 'right' || element.styles.textAlign === 'end' ? <AlignRight size={14} /> : element.styles.textAlign === 'justify' ? <AlignJustify size={14} /> : <AlignLeft size={14} />}
        </button>
        {openPop === 'align' && <ScreenOverlay anchorStyle={{ left: '50%', top: '100%' }} placement="below" gap={6} onClose={() => setOpenPop(null)}><div role="dialog" aria-label={t("Alignment")} className="bg-white rounded-xl border border-[#141413]/10 shadow-xl p-2 flex gap-1">
          {([['left', t("Left"), AlignLeft], ['center', t("Center"), AlignCenter], ['right', t("Right"), AlignRight], ['justify', t("Justify"), AlignJustify]] as const).map(([value, label, Icon]) => <button key={value} title={label} aria-label={label} aria-pressed={!alignmentMixed && (element.styles.textAlign === value || (value === 'left' && element.styles.textAlign === 'start') || (value === 'right' && element.styles.textAlign === 'end'))} onClick={() => onUpdateStyle({ textAlign: value })} className={`w-8 h-8 rounded-md flex items-center justify-center cursor-pointer ${!alignmentMixed && (element.styles.textAlign === value || (value === 'left' && element.styles.textAlign === 'start')) ? 'bg-[#ECEBE6]' : 'hover:bg-[#F3F2EC]'}`}><Icon size={16} /></button>)}
        </div></ScreenOverlay>}
      </div>

      {DIVIDER}

      <button
        title={element.locked ? t("Unlock") : t("Lock")}
        onClick={() => onUpdateAttr('data-dc-locked', element.locked ? null : 'true')}
        className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
          element.locked ? 'bg-[#2563EB]/[0.12] text-[#2563EB]' : 'text-[#3B3A37] hover:bg-[#F3F2EC]'
        }`}
      >
        {element.locked ? <Lock className="w-[14px] h-[14px]" /> : <Unlock className="w-[14px] h-[14px]" />}
      </button>

      {DIVIDER}

      <button
        title={t("Add comment")}
        onClick={onAddComment}
        className="w-7 h-7 rounded-md text-[#3B3A37] hover:bg-[#F3F2EC] flex items-center justify-center cursor-pointer"
      >
        <CommentBubbleIcon />
      </button>

      <button title={t("Properties")} aria-label={t("Properties")} onClick={onProperties}
        className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-[#F3F2EC] cursor-pointer">
        <MoreHorizontal size={15} />
      </button>
    </div>
  );
};

type ShapeBarProps = {
  shape: CanvasShapeItem;
  onUpdate: (patch: Partial<CanvasShapeItem>) => void;
  onAddComment: () => void;
};

const inkButton = 'w-7 h-7 grid place-items-center rounded-md cursor-pointer hover:bg-[#F3F2EC] disabled:opacity-40 aria-pressed:bg-[#E7EEF9] aria-pressed:text-[#215AA2]';

function LineSample({ style, width = 1.5 }: { style: LineStyle; width?: number }) {
  return <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
    <path d="M2 6H16" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeDasharray={lineDashes(style, width)} />
  </svg>;
}

export function DrawingOptions({ width, style, onWidth, onStyle }: {
  width: number; style: LineStyle; onWidth: (width: number) => void; onStyle: (style: LineStyle) => void;
}) {
  return <div role="toolbar" aria-label={t("Drawing options")} className={BAR_PILL_CLS}
    onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
    {[1, 2, 4, 8].map(w => <button type="button" key={w} aria-pressed={width === w} title={`${w} px`} className={inkButton}
      onClick={() => onWidth(w)}><LineSample style="solid" width={w * 0.78} /></button>)}
    {DIVIDER}
    {(['solid', 'dashed', 'dotted'] as const).map(value => <button type="button" key={value} title={value[0].toUpperCase() + value.slice(1)}
      aria-pressed={style === value} className={inkButton} onClick={() => onStyle(value)}><LineSample style={value} /></button>)}
  </div>;
}

export function ShapeFloatingBar({ shape, onUpdate, onAddComment }: ShapeBarProps) {
  const closed = shape.kind === 'rectangle' || shape.kind === 'ellipse';
  const [options, setOptions] = useState(false);
  return <div role="toolbar" aria-label={t("Shape actions")} className={BAR_PILL_CLS}
    onMouseDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
    <ColorPicker label={closed ? t("Fill") : t("Stroke")} category={closed ? 'fill' : 'border'}
      value={closed ? shape.fill : shape.stroke} emptyOutline disabled={shape.locked}
      onChange={color => onUpdate(closed ? { fill: color } : { stroke: color })} />
    {!closed && <div className="relative">
      <button type="button" title={t("Line style")} aria-expanded={options} disabled={shape.locked} className={inkButton}
        onClick={() => setOptions(!options)}><LineSample style={shape.borderStyle || 'solid'} /></button>
      {options && <ScreenOverlay anchorStyle={{ left: '50%', top: '100%' }} placement="below" gap={6} onClose={() => setOptions(false)}>
        <DrawingOptions width={shape.strokeWidth} style={shape.borderStyle || 'solid'}
          onWidth={strokeWidth => onUpdate({ strokeWidth })} onStyle={borderStyle => onUpdate({ borderStyle })} />
      </ScreenOverlay>}
    </div>}
    {DIVIDER}
    <button type="button" title={shape.locked ? t("Unlock") : t("Lock")} aria-pressed={!!shape.locked} className={inkButton}
      onClick={() => onUpdate({ locked: !shape.locked })}><Lock size={15} /></button>
    {DIVIDER}
    <button type="button" title={t("Comment")} className={inkButton} onClick={onAddComment}><CommentBubbleIcon /></button>
  </div>;
}
