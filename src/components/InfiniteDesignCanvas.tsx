import { getLanguage, shapeName, t } from '../i18n';
import { LanguagePicker } from './LanguagePicker';
import { AllCommentsDrawer, CommentThread, type ReviewListState } from './ReviewComments';
import { ProjectReview, reviewTabs, type ReviewPanel } from './ProjectReview';
import { changeComments, commentDraftKey, commentLocation, draftText, retainReceipts, type ReviewItem, type SendComments } from '../utils/review';
import type { HistoryService } from '../types/review';
import { StartProject, type NewProject } from './StartProject';
import { CanvasCommands, type CanvasCommand, type CommandFocus } from './CanvasCommands';
import { cycleFocus, focusContext } from '../utils/keyboardScope';
import { includeSections, rewriteLinks } from '../utils/designActions';
import type { RenderedText } from '../utils/designSearch';
import { foldedLayers } from '../utils/canvasLayers';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ChevronDown,
  LayoutGrid,
  Square,
  MousePointer2,
  MessageSquare,
  MessageSquareWarning,
  Type,
  Hash,
  StickyNote,
  Pencil,
  Hand,
  Play,
  ArrowUpDown,
  ArrowLeft,
  Command,
  SlidersHorizontal,
  Download,
  RotateCcw,
  Share,
  Check,
  X,
  Plus,
  Sparkles,
  Circle,
  ArrowUpRight,
  Minus,
  Trash2,
  MoreHorizontal,
  ArrowUp,
  Lock,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  ArtboardItem,
  CanvasComment,
  CanvasHeadingItem,
  CanvasShapeItem,
  CanvasTool,
  DOMTreeNode,
  DrawStroke,
  DesignProject,
  InspectorTab,
  SelectedElementInfo,
  ShapeKind,
  StickyNoteItem,
  ArtboardTheme,
  TweakValues,
} from '../types/design';
import { clipboardEventData, previewModeFor, type CommentPosition } from '../utils/artboardFrame';
import { RELEASE_VERSION } from '../utils/releaseInfo';
import { copySvgSource } from '../utils/canvasClipboard';
import { canvasClipSvg } from '../utils/clipboardSvg';
import type { ExternalClipboardData } from '../utils/importClipboard';
import { type ClipboardFormats, type CopyToSystem, writeBrowserClipboard, CanvasClip, CopiedObject, pasteMarkup, readCanvasClip, systemClip, writeCanvasClip } from '../utils/canvasClipboard';
import { syncTweaksIntoHtml } from '../data/templates';
import { canvasLayers, groupMembers, layerProperties, patchLayers, reorderLayers } from '../utils/canvasLayers';
import { LineStroke } from './LineStroke';
import { SelectionArrangement } from './SelectionArrangement';
import { CanvasMultiSelection, resizeSelection, type SelectionLayout } from './CanvasMultiSelection';
import { appendDrawings, drawingFromStroke, lineDashes, type LineStyle } from '../utils/freehand';
import { stickySwatch } from '../utils/stickyColors';
import { appendArtboardLine } from '../utils/artboardLine';
import { lineCaps, lineEndpoints, lineInkGeometry, linePlacement } from '../utils/lineGeometry';
import { canvasTextSize, stickyTextSize } from '../utils/canvasText';
import {
  addProjectPage,
  commentTarget,
  deleteProjectPage,
  getProjectPages,
  projectThumbnail,
  makeUniqueArtboardFileName,
  renameProjectPage,
  switchProjectPage,
} from '../utils/pageHelpers';
import { linkedAssetCount } from '../utils/exportAssets';
import { exportSelectionSelector, type PreviewTools, type PdfPaper } from '../utils/outputOptions';
import { buildSharePreview } from '../utils/sharePreview';
import { ExportBoardPicker } from './ExportBoardPicker';
import { ElementScaleControl, ElementSelectionBounds } from './ElementScaleControl';
import { ArtboardLiveActions, ArtboardThumb } from './ArtboardThumb';
import { CanvasInspector, CanvasSelection } from './CanvasInspector';
import { BoardGrid } from './BoardLayout';
import {
  commentStatus,
  CanvasContextMenu,
  HeadingFloatingBar,
  InnerElementFloatingBar,
  ShapeFloatingBar,
  ShareExportPopover,
  type PublishedPreview,
  StickyFloatingBar,
  DrawingOptions,
} from './CanvasOverlays';
import { CanvasTheme, mergeArtboardThemes } from './CanvasTheme';
import { StickyTextField } from './StickyTextField';
import { AutoGrowInlineTextarea, RenameInput } from './InlineTextEditors';
import { MenuEntry, MenuSurface, ScreenOverlay } from './ScreenOverlay';

export type ExportArtboardFormat = 'html-zip' | 'png' | 'pdf';

// Frame messages and asynchronous clipboard reads may arrive after focus moved.
// Check the live owner as well as the original event target before editing a canvas.
function canvasInputBlocked(event?: KeyboardEvent | ClipboardEvent) {
  if (event?.defaultPrevented || document.querySelector('dialog[open], [data-canvas-popup]')) return true;
  const path = event?.composedPath() ?? [];
  return [document.activeElement, ...path].some(node => {
    if (!(node instanceof HTMLElement)) return false;
    // Undo a completed inspector slider gesture. A range has no native text history.
    if (node instanceof HTMLInputElement && node.type === 'range' && event instanceof KeyboardEvent &&
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') return false;
    return node.isContentEditable || node.matches('input, textarea, select');
  });
}

/** What the person is looking at, reported to the agent (Claude Design's view context). */
export interface CanvasViewReport {
  pageId: string;
  pageName: string;
  mode: 'canvas' | 'focused' | 'play';
  selectedArtboardIds: string[];
  visibleArtboardIds: string[];
  selectedElement?: { artboardId: string; selector: string; tag: string; text?: string };
}

interface ProjectSummaryItem {
  id: string;
  title: string;
  canvasTitle: string;
  artboardCount: number;
}

interface InfiniteDesignCanvasProps {
  project: DesignProject;
  browserUrl?: string;
  projectList?: ProjectSummaryItem[];
  chatProjectId?: string | null;
  onLinkProject?: () => void;
  readProjectThumbnail?: (id: string) => Promise<ArtboardItem | undefined>;
  onCopyPreviewLink: (endpoint: string, token: string) => Promise<PublishedPreview | null>;
  onSelectProjectId?: (id: string) => void;
  onCreateProject?: (kind: NewProject) => void;
  selectedArtboardId: string | null;
  focusRequest: { artboardId: string; nonce: number } | null;
  fitRequestNonce?: number;
  canSendMessage?: boolean;
  onSelectArtboard: (id: string | null) => void;
  onReplaceProject: (updater: (prev: DesignProject) => DesignProject) => void;
  onExportArtboard: (
    artboard: ArtboardItem,
    format: ExportArtboardFormat,
    scale?: 1 | 2,
  ) => Promise<boolean> | boolean | void;
  previewTools: PreviewTools;
  onExportBoards: (format: 'pdf' | 'png' | 'delivery', boards: ArtboardItem[], scale: 1 | 2, paper?: PdfPaper) => void;
  onCopyImage: (artboard: ArtboardItem, format: 'png' | 'svg', selector?: string) => Promise<boolean>;
  onExportShare: (format: 'html' | 'review' | 'zip') => void;
  onOpenFeedback?: () => void;
  updateNotice?: React.ReactNode;
  onCopyText?: CopyToSystem;
  onSendCommentToAgent: SendComments;
  onHistory: HistoryService;
  onShowToast?: (msg: string, durationMs?: number) => void;
  /** Changes when the agent rewrote the canvas: undo must not step back over its work */
  historyReset?: { undo?: DesignProject };
  onViewStateChange?: (view: CanvasViewReport) => void;
  /** Present when the AI app can show the canvas full screen */
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
}

const ARTBOARD_SHADOW_MAP: Record<string, string> = {
  none: 'none',
  soft: '0 4px 16px -6px rgba(20, 20, 19, 0.10)',
  card: '0 6px 24px -10px rgba(20, 20, 19, 0.16), 0 1px 3px rgba(20, 20, 19, 0.06)',
  elevated: '0 22px 54px -16px rgba(20, 20, 19, 0.28), 0 2px 6px rgba(20, 20, 19, 0.08)',
};

function buildBlankArtboardHtml(title: string): string {
  return `<!doctype html>
<html lang="${getLanguage()}">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: #ffffff; color: #141413; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif; }
</style>
</head>
<body>
</body>
</html>`;
}

type ResizeDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type CanvasPoint = { x: number; y: number };
type LineGesture = {
  type: 'line';
  pointerId: number;
  shape: CanvasShapeItem;
  endpoint: 'start' | 'end';
  existing: boolean;
  board?: { id: string; origin: CanvasPoint };
  anchor: CanvasPoint;
  press: CanvasPoint;
  grabOffset: CanvasPoint;
  dragged: boolean;
};

type ActiveGesture =
  | {
      type: 'pan';
      pointerId: number;
      startMouseX: number;
      startMouseY: number;
      startPanX: number;
      startPanY: number;
    }
  | {
      type: 'drag';
      pointerId: number;
      kind: 'artboard' | 'sticky' | 'heading' | 'shape';
      id: string;
      startMouseX: number;
      startMouseY: number;
      started: boolean;
      origPositions: Record<
        string,
        { kind: 'artboard' | 'sticky' | 'heading' | 'shape'; x: number; y: number }
      >;
    }
  | {
      type: 'resize';
      pointerId: number;
      kind: 'artboard' | 'shape' | 'sticky';
      id: string;
      dir: ResizeDir;
      startMouseX: number;
      startMouseY: number;
      started: boolean;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    }
  | LineGesture
  | { type: 'resizeSelection'; pointerId: number; layout: SelectionLayout; corner: ResizeDir;
      startMouseX: number; startMouseY: number; lastX?: number; lastY?: number }
  | { type: 'marquee'; pointerId: number; x1: number; y1: number }
  | { type: 'draftBox'; pointerId: number; kind: 'frame' | 'shape'; x1: number; y1: number }
  | { type: 'draw'; pointerId: number; stroke: DrawStroke; style: LineStyle };

type HeadingDraft = { heading: CanvasHeadingItem; text: string; isNew: boolean };

export const InfiniteDesignCanvas: React.FC<InfiniteDesignCanvasProps> = ({
  project,
  browserUrl,
  projectList,
  chatProjectId,
  onLinkProject,
  readProjectThumbnail,
  onCopyPreviewLink,
  onSelectProjectId,
  onCreateProject,
  selectedArtboardId,
  focusRequest,
  fitRequestNonce = 0,
  canSendMessage = true,
  onSelectArtboard,
  onReplaceProject,
  onExportArtboard,
  previewTools,
  onExportBoards,
  onCopyImage,
  onExportShare,
  onOpenFeedback,
  updateNotice,
  onCopyText,
  onSendCommentToAgent,
  onHistory,
  onShowToast,
  historyReset,
  onViewStateChange,
  onToggleFullscreen,
  isFullscreen = false,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const singleStageRef = useRef<HTMLDivElement>(null);

  const projectRef = useRef<DesignProject>(project);
  projectRef.current = project;
  const onReplaceProjectRef = useRef(onReplaceProject);
  onReplaceProjectRef.current = onReplaceProject;
  const onSelectArtboardRef = useRef(onSelectArtboard);
  onSelectArtboardRef.current = onSelectArtboard;

  const [containerWidth, setContainerWidth] = useState(1100);
  const isCompactPane = containerWidth < 800;
  const isNarrowPane = containerWidth < 820;

  // View mode: Multi-artboard Whiteboard ('canvas') vs Focused Single-Artboard ('single')
  const [viewMode, setViewMode] = useState<'canvas' | 'single'>('canvas');
  const [singleArtboardId, setSingleArtboardId] = useState<string | null>(
    project.artboards[0]?.id || null,
  );
  const [singleFitMode, setSingleFitMode] = useState<'fill' | 'fit'>('fit');
  const [singleZoomOverride, setSingleZoomOverride] = useState<number | null>(null);
  const [singleInteractMode, setSingleInteractMode] = useState<'play' | 'inspect'>('play');
  const [singleReloadNonce, setSingleReloadNonce] = useState(0);
  const [playTrail, setPlayTrail] = useState<string[]>([]);
  const [command, setCommand] = useState<CanvasCommand | null>(null);
  const [textContent, setTextContent] = useState<RenderedText>({});
  const [commandFocus, setCommandFocus] = useState<CommandFocus>('canvas');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const deleteRef = useRef<string | null>(null);
  const [singleStageSize, setSingleStageSize] = useState({ w: 960, h: 640 });
  const [artboardReloadMap, setArtboardReloadMap] = useState<Record<string, number>>({});

  // Tool & Camera State
  const [tool, setTool] = useState<CanvasTool>('select');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rectangle');
  const [zoom, setZoom] = useState(0.36);
  const [pan, setPan] = useState({ x: 40, y: 74 });
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const [isPanning, setIsPanning] = useState(false);
  const [showLayoutGuides, setShowLayoutGuides] = useState(true);

  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number }>({});

  // Selection, Marquee & In-Canvas Modes
  const [selection, setSelection] = useState<CanvasSelection>(
    selectedArtboardId ? { kind: 'artboard', id: selectedArtboardId } : null,
  );
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [draftInk, setDraftInk] = useState<DrawStroke | null>(null);
  const [inkWidth, setInkWidth] = useState(2);
  const [inkStyle, setInkStyle] = useState<LineStyle>('solid');
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null,
  );
  const [inCanvasPlayId, setInCanvasPlayId] = useState<string | null>(null);
  const [inspectingArtboardId, setInspectingArtboardId] = useState<string | null>(null);
  const [innerElement, setInnerElement] = useState<SelectedElementInfo | null>(null);
  const [boardThemes, setBoardThemes] = useState<Record<string, ArtboardTheme>>({});
  const pageTheme = React.useMemo(() => mergeArtboardThemes(project.artboards
    .filter(board => !board.hidden && boardThemes[board.id]).map(board => boardThemes[board.id]), project.designSources), [boardThemes, project.artboards, project.designSources]);
  const [domTreeMap, setDomTreeMap] = useState<Record<string, DOMTreeNode[]>>({});
  const liveActionsRef = useRef<ArtboardLiveActions | null>(null);
  const multiActions = React.useMemo(() => new Map(multiSelectedIds.map(id =>
    [id, { current: null as ArtboardLiveActions | null }])), [multiSelectedIds]);
  const beforePreview = useRef<{
    selection: CanvasSelection; multi: string[]; selectors?: string[]; zoom: number; pan: { x: number; y: number };
  } | null>(null);
  const restoreSelectors = useRef<string[] | null>(null);

  // Right 3-Tab Inspector
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('properties');
  const [preferredInspectorWidth, setPreferredInspectorWidth] = useState(336);
  const maxInspectorWidth = Math.max(1, Math.min(640, Math.floor(containerWidth * 0.75)));
  const minInspectorWidth = Math.min(240, maxInspectorWidth);
  const inspectorWidth = Math.min(maxInspectorWidth, Math.max(minInspectorWidth, preferredInspectorWidth));
  const availCanvasW = inspectorOpen ? containerWidth - inspectorWidth : containerWidth;
  const isTightToolbar = availCanvasW < 620;
  const overlayInset = isNarrowPane && inspectorOpen ? inspectorWidth + 8 : undefined;
  const propertiesVisible = inspectorOpen && inspectorTab === 'properties';
  // Single view overlays measure the shell. In canvas view a docked panel already reduces the viewport.
  const selectionOverlay = {
    rightInset: inspectorOpen && (isNarrowPane || viewMode === 'single') ? inspectorWidth : 0,
    className: availCanvasW < 240 ? 'canvas-compact-actions' : '',
  };

  // Menus, Popovers & Context Menu
  const [openMenu, setOpenMenu] = useState<
    'project' | 'pages' | 'shape' | 'prototypes' | 'zoom' | 'share' | 'comments' | null
  >(null);
  const [previewProjectId, setPreviewProjectId] = useState<string | null>(null);
  const [remoteCover, setRemoteCover] = useState<{ id: string; board?: ArtboardItem } | null>(null);
  useEffect(() => {
    if (openMenu !== 'project' || !previewProjectId || previewProjectId === project.id || !readProjectThumbnail) return;
    let active = true;
    const timer = window.setTimeout(() => {
      readProjectThumbnail(previewProjectId).then(board => {
        if (active) setRemoteCover({ id: previewProjectId, board });
      }).catch(() => { if (active) setRemoteCover(null); });
    }, 140);
    return () => { active = false; window.clearTimeout(timer); };
  }, [openMenu, previewProjectId, project.id, readProjectThumbnail]);
  const cover = !previewProjectId || previewProjectId === project.id ? projectThumbnail(project) : remoteCover?.id === previewProjectId ? remoteCover.board : undefined;
  const [playMenuArtboardId, setPlayMenuArtboardId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetKind: 'canvas' | 'artboard' | 'sticky' | 'heading' | 'shape' | 'element';
    targetId: string | null;
  } | null>(null);

  // Seamless Direct Inline Editing
  const [editingSticky, setEditingSticky] = useState<{
    id: string;
    field: 'title' | 'body';
    group: number;
  } | null>(null);
  const [headingDraft, setHeadingDraft] = useState<HeadingDraft | null>(null);
  const headingDraftRef = useRef<HeadingDraft | null>(null);
  const updateHeadingDraft = useCallback((draft: HeadingDraft | null) => {
    headingDraftRef.current = draft;
    setHeadingDraft(draft);
  }, []);
  const [editingArtboardTitleId, setEditingArtboardTitleId] = useState<string | null>(null);
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [insertedLine, setInsertedLine] = useState<{ boardId: string; id: string } | null>(null);
  const [draftLine, setDraftLine] = useState<CanvasShapeItem | null>(null);
  const [draftBox, setDraftBox] = useState<{
    kind: 'frame' | 'shape';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const clipboard = useRef<CanvasClip | string | null>(null);
  const lastPastePoint = useRef<{ x: number; y: number } | null>(null);
  const [propertyClipboard, setPropertyClipboard] = useState<{ kind: string; styles: Record<string, unknown> } | null>(null);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'png' | 'delivery' | null>(null);
  const [exportMenuArtboardId, setExportMenuArtboardId] = useState<string | null>(null);
  const [scalingElement, setScalingElement] = useState(false);
  const scaleTargetRef = useRef<string | null>(null);
  const cancelElementScale = useCallback(() => {
    liveActionsRef.current?.scaleSelected(100, 'cancel');
    setScalingElement(false);
  }, []);
  useEffect(() => {
    if (scalingElement && (JSON.stringify(innerElement?.selectors) !== scaleTargetRef.current || !innerElement)) cancelElementScale();
  }, [innerElement?.selectors, scalingElement, cancelElementScale]);

  // Comment Pinning (invoked strictly via object floating bar 💬 icon or shortcut!)
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentDraft, setEditingCommentDraft] = useState('');
  const [draftPin, setDraftPin] = useState<{
    x: number;
    y: number;
    artboardId?: string;
    layerId?: string;
    element?: Pick<CanvasComment, 'selector' | 'tagName' | 'elementText'>;
  } | null>(null);
  const [draftCommentText, setDraftCommentText] = useState('');
  const commentDrafts = useRef(new Map<string, string>());
  const [reviewPanel, setReviewPanel] = useState<ReviewPanel>();
  const [reviewJump, setReviewJump] = useState<{ pageId: string; comment?: CanvasComment }>();
  const [reviewReturn, setReviewReturn] = useState<{ pageId: string; zoom: number; pan: typeof pan; list: ReviewListState }>();
  const [reviewList, setReviewList] = useState<ReviewListState>();
  const [sendCommentImmediately, setSendCommentImmediately] = useState(false);
  const [commentPositions, setCommentPositions] = useState<Record<string, CommentPosition[]>>({});

  // Per-project isolated Undo / Redo Stacks
  const undoMapRef = useRef<Map<string, DesignProject[]>>(new Map());
  const redoMapRef = useRef<Map<string, DesignProject[]>>(new Map());
  const nextEditGroup = useRef(0);
  const nudgeGesture = useRef<{ key: string; group: number } | null>(null);
  const sliderGesture = useRef<{ id: number; pointer: number } | null>(null);
  const lastUndoGroup = useRef<number | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);

  const spaceDownRef = useRef(false);
  const [spacePan, setSpacePan] = useState(false);
  const gestureRef = useRef<ActiveGesture | null>(null);
  const gestureCleanupRef = useRef<(() => void) | null>(null);
  const fitTimerRef = useRef<number | null>(null);
  const lastFitKeyRef = useRef<string>('');
  const lastFocusNonceRef = useRef<number | null>(null);
  const prevExternalSelectedIdRef = useRef<string | null>(selectedArtboardId);
  const canUndo = (undoMapRef.current.get(project.id)?.length || 0) > 0;
  const canRedo = (redoMapRef.current.get(project.id)?.length || 0) > 0;

  const pages = getProjectPages(project);
  const activePageId = project.activePageId || pages[0].id;
  const activePage = pages.find((p) => p.id === activePageId) || pages[0];
  const folded = React.useMemo(() => foldedLayers(project), [project.headings]);
  const visibleBoards = React.useMemo(() => project.artboards.filter(ab => !ab.hidden && !folded.has(ab.id)), [project.artboards, folded]);
  const routeBoards = React.useMemo(() => getProjectPages(project).flatMap(p => p.artboards.filter(board => !board.hidden)), [project]);
  const linkTargets = React.useMemo(() => getProjectPages(project).flatMap(page => page.artboards.filter(board => !board.hidden)
    .map(board => page.id === project.activePageId ? board : { ...board, title: page.name + ' / ' + board.title })), [project]);
  const activeSingleArtboard = routeBoards.find(ab => ab.id === singleArtboardId) ?? visibleBoards[0];
  const externalPreview = viewMode === 'single' && activeSingleArtboard && !project.artboards.some(ab => ab.id === activeSingleArtboard.id);
  const staticPreview = React.useMemo(() => viewMode === 'single' && activeSingleArtboard &&
    previewModeFor(activeSingleArtboard.html, activeSingleArtboard.previewMode) === 'static', [viewMode, activeSingleArtboard]);
  const previewGroups = React.useMemo(() => {
    const groups = { prototype: [] as ArtboardItem[], static: [] as ArtboardItem[] };
    if (openMenu === 'prototypes') {
      for (const ab of visibleBoards) groups[previewModeFor(ab.html, ab.previewMode)].push(ab);
    }
    return groups;
  }, [openMenu, visibleBoards]);
  const shapes = project.shapes || [];
  const visibleShapes = !draftLine ? shapes : shapes.some(shape => shape.id === draftLine.id)
    ? shapes.map(shape => shape.id === draftLine.id ? draftLine : shape)
    : [...shapes, draftLine];

  // Clear transient page/project UI drafts whenever switching project or page
  useEffect(() => {
    beforePreview.current = null;
    restoreSelectors.current = null;
    setCommand(null);
    setTextContent({});
    setPlayTrail([]);
    setViewMode('canvas');
    setContextMenu(null);
    setPlayMenuArtboardId(null);
    setExportMenuArtboardId(null);
    setExportFormat(null);
    setOpenMenu(null);
    setDraftPin(null);
    setDraftCommentText('');
    setCommentPositions({});
    gestureCleanupRef.current?.();
    gestureRef.current = null;
    setIsPanning(false);
    setSnapGuides({});
    setDraftLine(null);
    setInsertedLine(null);
    setDraftInk(null);
    setActiveCommentId(null);
    setEditingCommentId(null);
    setMarquee(null);
    setDraftBox(null);
    updateHeadingDraft(null);
    setEditingSticky(null);
    setEditingArtboardTitleId(null);
    setRenamingPageId(null);
    setInCanvasPlayId(null);
    setInspectingArtboardId(null);
    setInnerElement(null);
    setMultiSelectedIds([]);
  }, [project.id, activePageId, updateHeadingDraft]);

  useEffect(() => {
    return () => {
      gestureCleanupRef.current?.();
      if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = () => setContainerWidth(el.clientWidth || 1100);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Report the person's view (page, selection, what is on screen) so the agent can resolve "this"
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;
  const lastViewReportRef = useRef('');
  useEffect(() => {
    if (!onViewStateChangeRef.current) return;
    const timer = window.setTimeout(() => {
      const ids = new Set(project.artboards.map((a) => a.id));
      const selectedArtboardIds = Array.from(
        new Set([...(selection?.kind === 'artboard' ? [selection.id] : []), ...multiSelectedIds.filter((id) => ids.has(id))]),
      );
      let visibleArtboardIds: string[];
      if (viewMode === 'single') {
        visibleArtboardIds = activeSingleArtboard ? [activeSingleArtboard.id] : [];
      } else {
        const el = viewportRef.current;
        const vw = el?.clientWidth || 0;
        const vh = el?.clientHeight || 0;
        visibleArtboardIds = visibleBoards
          .filter((a) => {
            const left = a.x * zoom + pan.x;
            const top = a.y * zoom + pan.y;
            return left < vw && top < vh && left + a.width * zoom > 0 && top + a.height * zoom > 0;
          })
          .map((a) => a.id);
      }
      const elementArtboardId = viewMode === 'single' ? singleArtboardId : inspectingArtboardId;
      const report: CanvasViewReport = {
        pageId: activePage.id,
        pageName: activePage.name,
        mode: viewMode === 'single' ? (singleInteractMode === 'play' && !staticPreview ? 'play' : 'focused') : inCanvasPlayId ? 'play' : 'canvas',
        selectedArtboardIds,
        visibleArtboardIds,
        selectedElement:
          innerElement && elementArtboardId
            ? {
                artboardId: elementArtboardId,
                selector: innerElement.selector,
                tag: innerElement.tagName,
                text: innerElement.text.trim().slice(0, 80) || undefined,
              }
            : undefined,
      };
      const key = JSON.stringify(report);
      if (key !== lastViewReportRef.current) {
        lastViewReportRef.current = key;
        onViewStateChangeRef.current?.(report);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    activePage.id,
    activePage.name,
    project.artboards,
    selection,
    multiSelectedIds,
    viewMode,
    singleArtboardId,
    staticPreview,
    singleInteractMode,
    inCanvasPlayId,
    inspectingArtboardId,
    innerElement,
    pan,
    zoom,
  ]);

  useEffect(() => {
    const end = (e: PointerEvent) => {
      if (sliderGesture.current?.pointer === e.pointerId) sliderGesture.current = null;
    };
    const cancel = () => { sliderGesture.current = null; };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  const updateElementStyle = (styles: Record<string, string>) =>
    liveActionsRef.current?.updateStyle(styles, sliderGesture.current?.id);

  const pushUndoSnapshot = useCallback((snapshot: DesignProject, group: number | null = null) => {
    if (group !== null && group === lastUndoGroup.current) return;
    lastUndoGroup.current = group;
    const pid = snapshot.id;
    const prevStack = undoMapRef.current.get(pid) || [];
    undoMapRef.current.set(pid, [...prevStack.slice(-39), snapshot]);
    redoMapRef.current.set(pid, []);
    setHistoryVersion((v) => v + 1);
  }, []);

  const commitChange = useCallback((updater: (prev: DesignProject) => DesignProject, group = sliderGesture.current?.id ?? null) => {
    onReplaceProjectRef.current((prev) => {
      pushUndoSnapshot(prev, group);
      return updater(prev);
    });
  }, [pushUndoSnapshot]);

  const finishHeadingEdit = useCallback(() => {
    const draft = headingDraftRef.current;
    if (!draft) return;
    updateHeadingDraft(null);
    const { heading, text, isNew } = draft;
    if (!isNew && text === heading.text) return;
    commitChange((prev) => ({
      ...prev,
      headings: isNew
        ? [...prev.headings, { ...heading, text }]
        : prev.headings.map((item) => item.id === heading.id ? { ...item, text } : item),
    }));
  }, [commitChange, updateHeadingDraft]);

  // After a rebase, undo only the local change. Older snapshots omit the peer's work.
  React.useLayoutEffect(() => {
    if (!historyReset) return;
    lastUndoGroup.current = null;
    sliderGesture.current = null;
    undoMapRef.current.set(projectRef.current.id, historyReset.undo?.id === projectRef.current.id ? [historyReset.undo] : []);
    redoMapRef.current.set(projectRef.current.id, []);
    setHistoryVersion((v) => v + 1);
  }, [historyReset]);

  const restoreHistory = useCallback((redo: boolean) => {
    const pid = projectRef.current.id;
    const restore = () => {
      if (projectRef.current.id !== pid) return;
      const from = redo ? redoMapRef.current : undoMapRef.current;
      const to = redo ? undoMapRef.current : redoMapRef.current;
      const stack = from.get(pid);
      if (!stack?.length) return;
      const next = stack[stack.length - 1];
      from.set(pid, stack.slice(0, -1));
      sliderGesture.current = null;
      lastUndoGroup.current = null;
      onReplaceProjectRef.current((latest) => {
        to.set(pid, [...(to.get(pid) || []), latest]);
        return { ...retainReceipts(next, latest), revision: latest.revision };
      });
      setHistoryVersion((v) => v + 1);
      onShowToast?.(redo ? t("Redone (⌘⇧Z)") : t("Undone (⌘Z)"));
    };
    if (liveActionsRef.current) liveActionsRef.current.afterEdits(restore);
    else restore();
  }, [onShowToast]);
  const handleUndo = useCallback(() => restoreHistory(false), [restoreHistory]);
  const handleRedo = useCallback(() => restoreHistory(true), [restoreHistory]);

  useEffect(() => {
    if (selectedArtboardId !== prevExternalSelectedIdRef.current) {
      prevExternalSelectedIdRef.current = selectedArtboardId;
      if (selectedArtboardId) {
        setSelection({ kind: 'artboard', id: selectedArtboardId });
      }
    }
  }, [selectedArtboardId]);

  const selectObject = useCallback((sel: CanvasSelection, preserveMulti = false) => {
    if (sel?.kind !== 'heading' || sel.id !== headingDraftRef.current?.heading.id) finishHeadingEdit();
    setSelection(sel);
    if (!preserveMulti) {
      const members = sel ? groupMembers(canvasLayers(projectRef.current), sel.id) : [];
      setMultiSelectedIds(members.length > 1 ? members : []);
    }
    if (sel?.kind === 'artboard') {
      prevExternalSelectedIdRef.current = sel.id;
      onSelectArtboardRef.current(sel.id);
    } else {
      prevExternalSelectedIdRef.current = null;
      onSelectArtboardRef.current(null);
    }
    if (sel?.kind !== 'sticky') setEditingSticky(null);
    setInnerElement(null);
    setInspectingArtboardId((cur) => sel?.kind === 'artboard' && sel.id === cur ? cur : null);
  }, [finishHeadingEdit]);

  const layers = React.useMemo(() => canvasLayers(project), [project]);
  const multiLayers = React.useMemo(() => {
    const ids = new Set(multiSelectedIds);
    return ids.size > 1 ? layers.filter(layer => ids.has(layer.data.id)) : [];
  }, [layers, multiSelectedIds]);
  const showMultiSelection = multiLayers.length > 1;
  const layerIndex = React.useMemo(() => new Map(layers.map((layer, i) => [layer.data.id, i + 1])), [layers]);

  function toggleObjectSelection(id: string) {
    const ids = multiSelectedIds.length ? multiSelectedIds : selection ? [selection.id] : [];
    const members = groupMembers(layers, id);
    const next = members.every(member => ids.includes(member)) ? ids.filter(member => !members.includes(member)) : [...new Set([...ids, ...members])];
    const first = next[0];
    if (first) {
      const kind = project.headings.some(item => item.id === first) ? 'heading'
        : project.artboards.some(item => item.id === first) ? 'artboard'
        : project.stickyNotes.some(item => item.id === first) ? 'sticky' : 'shape';
      selectObject({ kind, id: first }, true);
    } else selectObject(null);
    setMultiSelectedIds(next.length > 1 ? next : []);
  }

  // Open Comment Composer anchored cleanly next to any selected canvas object (matches s_074 -> t_01_15!)
  const openCommentAt = useCallback((x: number, y: number, artboardId?: string, element?: SelectedElementInfo, layerId?: string) => {
    setDraftPin({
      x: Math.round(x),
      y: Math.round(y),
      artboardId,
      layerId,
      element: element
        ? { selector: element.selector, tagName: element.tagName, elementText: element.text.trim().slice(0, 200) || undefined }
        : undefined,
    });
    setDraftCommentText(draftText(commentDrafts.current, commentDraftKey(projectRef.current, artboardId, element?.selector, layerId)));
    setSendCommentImmediately(false);
    setActiveCommentId(null);
  }, []);

  const zoomToLevelCentered = useCallback((targetZoom: number) => {
    const clamped = Math.max(0.12, Math.min(3.0, Number(targetZoom.toFixed(3))));
    const el = viewportRef.current;
    if (!el) {
      zoomRef.current = clamped;
      setZoom(clamped);
      return;
    }
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    const curZoom = zoomRef.current;
    const curPan = panRef.current;
    const ratio = clamped / curZoom;
    const nextPan = {
      x: cx - (cx - curPan.x) * ratio,
      y: cy - (cy - curPan.y) * ratio,
    };
    zoomRef.current = clamped;
    panRef.current = nextPan;
    setZoom(clamped);
    setPan(nextPan);
  }, []);

  /** Screen y below the floating toolbar (it wraps onto two rows in a narrow pane), plus a margin */
  const toolbarInset = useCallback(() => {
    const el = viewportRef.current;
    const toolbar = rootRef.current?.querySelector<HTMLElement>('[data-canvas-toolbar]');
    if (!el || !toolbar) return 74;
    return Math.max(16, toolbar.getBoundingClientRect().bottom - el.getBoundingClientRect().top) + 16;
  }, []);

  const fitToView = useCallback(() => {
    const el = viewportRef.current;
    const proj = projectRef.current;
    if (!el) return;
    const vw = el.clientWidth || 900;
    const vh = el.clientHeight || 640;
    const folded = foldedLayers(proj);
    const visibleBoards = proj.artboards.filter((a) => !a.hidden && !folded.has(a.id));
    const headingRects = Array.from(el.querySelectorAll<HTMLElement>('[data-canvas-heading]')).map(node => ({
      x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight,
    }));
    if (!visibleBoards.length && !headingRects.length) {
      zoomRef.current = 0.5;
      panRef.current = { x: 48, y: 80 };
      setZoom(0.5);
      setPan({ x: 48, y: 80 });
      return;
    }

    const bounds = [...visibleBoards, ...headingRects];
    const minX = Math.min(...bounds.map((a) => a.x));
    const boardTop = Math.min(...visibleBoards.map((a) => a.y));
    const headingTop = Math.min(...headingRects.map((h) => h.y));
    const minY = Math.min(boardTop, headingTop);
    // Artboard name labels keep their on-screen size at any zoom, so reserve screen pixels for them
    const labelSpace = boardTop <= headingTop ? 30 : 0;
    const maxX = Math.max(...bounds.map((a) => a.x + a.width));
    const maxY = Math.max(
      ...bounds.map((a) => a.y + a.height),
      ...proj.stickyNotes.map((s) => s.y + (s.height || (s.width > 340 ? 280 : 165))),
    );

    const contentW = Math.max(300, maxX - minX);
    const contentH = Math.max(240, maxY - minY);
    const padX = Math.max(48, vw * 0.06);
    const topSafe = toolbarInset() + labelSpace;
    const padBottom = 36;

    const fitScaleX = (vw - padX * 2) / contentW;
    const fitScaleY = (vh - topSafe - padBottom) / contentH;
    const rawScale = Math.min(fitScaleX, fitScaleY);
    const clampedZoom = Math.max(0.12, Math.min(1.0, Number(rawScale.toFixed(3))));
    const scaledW = contentW * clampedZoom;

    const nextPan = {
      x: Math.round((vw - scaledW) / 2 - minX * clampedZoom),
      y: Math.round(topSafe - minY * clampedZoom),
    };
    zoomRef.current = clampedZoom;
    panRef.current = nextPan;
    setZoom(clampedZoom);
    setPan(nextPan);
  }, [toolbarInset]);

  const zoomToBounds = useCallback((ab: { x: number; y: number; width: number; height: number }, maxZoom: number) => {
    const el = viewportRef.current;
    if (!el) return;
    const vw = el.clientWidth || 900;
    const vh = el.clientHeight || 640;
    const top = toolbarInset() + 30; // room for the artboard's name label
    const targetZoom = Math.min(
      maxZoom,
      Math.max(0.12, Math.min((vw * 0.86) / ab.width, ((vh - top - 24) * 0.92) / ab.height)),
    );
    const rounded = Number(targetZoom.toFixed(3));
    const centeredY = Math.round((vh + top) / 2 - (ab.y + ab.height / 2) * rounded);
    const topEdgeScreenY = ab.y * rounded + centeredY;
    const nextPan = {
      x: Math.round(vw / 2 - (ab.x + ab.width / 2) * rounded),
      y: topEdgeScreenY < top ? Math.round(top - ab.y * rounded) : centeredY,
    };
    setViewMode('canvas');
    zoomRef.current = rounded;
    panRef.current = nextPan;
    setZoom(rounded);
    setPan(nextPan);
  }, [toolbarInset]);

  const zoomToArtboard = useCallback((id: string) => {
    const board = projectRef.current.artboards.find(a => a.id === id);
    if (board) zoomToBounds(board, 1.15);
  }, [zoomToBounds]);

  const fitKey = `${project.id}::${activePageId}::${fitRequestNonce}`;
  useEffect(() => {
    if (lastFitKeyRef.current === fitKey) return;
    lastFitKeyRef.current = fitKey;
    if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    fitTimerRef.current = window.setTimeout(() => {
      fitTimerRef.current = null;
      fitToView();
    }, 30);
    return () => {
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    };
  }, [fitKey, fitToView]);

  useEffect(() => {
    if (!focusRequest || lastFocusNonceRef.current === focusRequest.nonce) return;
    lastFocusNonceRef.current = focusRequest.nonce;
    if (fitTimerRef.current !== null) {
      window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = null;
    }
    lastFitKeyRef.current = fitKey;
    zoomToArtboard(focusRequest.artboardId);
    selectObject({ kind: 'artboard', id: focusRequest.artboardId });
  }, [fitKey, focusRequest, selectObject, zoomToArtboard]);

  // The page switch clears transient popovers and schedules a fit. Apply the
  // review destination after that reset, before the scheduled fit can run.
  useEffect(() => {
    if (!reviewJump || reviewJump.pageId !== activePageId || viewMode !== 'canvas') return;
    if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    lastFitKeyRef.current = fitKey;
    const c = reviewJump.comment;
    if (c) {
      const target = commentTarget(activePage, c);
      const x = c.canvasX ?? target?.x ?? 0;
      const y = c.canvasY ?? target?.y ?? 0;
      zoomToBounds({ x: x - 180, y: y - 120, width: 360, height: 240 }, 1.15);
      setActiveCommentId(c.id);
      if (target) {
        const node = Array.from(viewportRef.current?.querySelectorAll<HTMLElement>('[data-canvas-object]') ?? [])
          .find(el => el.dataset.canvasObject === target.id);
        node?.animate([{ outline: '4px solid #3976CD' }, { outline: '4px solid transparent' }], { duration: 1400 });
      }
    } else if (reviewReturn) {
      setZoom(reviewReturn.zoom);
      setPan(reviewReturn.pan);
      setReviewList(reviewReturn.list);
      setReviewReturn(undefined);
      setOpenMenu('comments');
    }
    setReviewJump(undefined);
  }, [activePageId, fitKey, reviewJump, reviewReturn, viewMode, zoomToBounds]);



  useEffect(() => {
    const el = viewportRef.current;
    if (!el || viewMode !== 'canvas') return;

    const onNativeWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        const path = e.composedPath();
        const insideLiveArtboard = path.some(
          (n) => n instanceof HTMLElement && n.getAttribute('data-dc-live-artboard') === 'true',
        );
        if (insideLiveArtboard) return;
      }

      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        const sensitivity = e.deltaMode === 1 ? 0.14 : 0.0085;
        const factor = Math.exp(-e.deltaY * sensitivity);
        const curZoom = zoomRef.current;
        const nextZoom = Math.max(0.12, Math.min(3.0, curZoom * factor));
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const curPan = panRef.current;
        const ratio = nextZoom / curZoom;
        const nextPan = {
          x: mx - (mx - curPan.x) * ratio,
          y: my - (my - curPan.y) * ratio,
        };
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
      } else {
        const curPan = panRef.current;
        const nextPan = {
          x: curPan.x - e.deltaX,
          y: curPan.y - e.deltaY,
        };
        panRef.current = nextPan;
        setPan(nextPan);
      }
    };

    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [viewMode]);

  useEffect(() => {
    if (viewMode !== 'single' || !singleStageRef.current) return;
    const el = singleStageRef.current;
    const update = () => {
      const w = Math.max(300, Math.round(el.clientWidth));
      const h = Math.max(240, Math.round(el.clientHeight));
      setSingleStageSize({ w, h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, inspectorOpen, containerWidth]);

  const clientToCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const zoomToSelection = useCallback(() => {
    if (viewMode === 'single') {
      setSingleFitMode('fit');
      setSingleZoomOverride(null);
      return;
    }
    if (innerElement && inspectingArtboardId) {
      const board = projectRef.current.artboards.find(a => a.id === inspectingArtboardId);
      if (board) {
        const { left, top, width, height } = innerElement.rect;
        zoomToBounds({ x: board.x + left, y: board.y + top, width, height }, 3);
        return;
      }
    }
    const ids = new Set([selection?.id, ...multiSelectedIds].filter(Boolean));
    const rects = Array.from(viewportRef.current?.querySelectorAll<HTMLElement>('[data-canvas-object]') || [])
      .filter(node => ids.has(node.dataset.canvasObject))
      .map(node => node.getBoundingClientRect());
    if (!rects.length) return;
    const start = clientToCanvas(Math.min(...rects.map(r => r.left)), Math.min(...rects.map(r => r.top)));
    const end = clientToCanvas(Math.max(...rects.map(r => r.right)), Math.max(...rects.map(r => r.bottom)));
    zoomToBounds({ ...start, width: Math.max(1, end.x - start.x), height: Math.max(1, end.y - start.y) }, 3);
  }, [clientToCanvas, innerElement, inspectingArtboardId, multiSelectedIds, selection, viewMode, zoomToBounds]);


  // Unified Window-Level Pointer Engine
  const startGesture = useCallback(
    (gesture: ActiveGesture, sourceFrame?: HTMLIFrameElement, onTap?: () => void) => {
      gestureCleanupRef.current?.();
      gestureRef.current = gesture;
      const viewport = viewportRef.current;
      const isolateFrames = () => {
        sourceFrame?.setAttribute('data-canvas-press-source', '');
        viewport?.setAttribute('data-canvas-gesture', '');
      };
      // Changing iframe hit testing for a simple header tap can leave Chrome's
      // compositor targeting the iframe tag on the very next press inside it.
      if (gesture.type !== 'drag' || sourceFrame) isolateFrames();
      if (gesture.type === 'pan') setIsPanning(true);

      const teardown = () => {
        if (gesture.type === 'line' && viewport?.hasPointerCapture(gesture.pointerId)) viewport.releasePointerCapture(gesture.pointerId);
        viewport?.removeAttribute('data-canvas-gesture');
        sourceFrame?.removeAttribute('data-canvas-press-source');
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', onCancel);
        gestureCleanupRef.current = null;
      };

      const onCancel = (ev?: Event) => {
        const g = gestureRef.current;
        if (ev?.type === 'blur' && document.hasFocus()) return;
        if (ev && 'pointerId' in ev && g && (ev as PointerEvent).pointerId !== g.pointerId) return;
        teardown();
        gestureRef.current = null;
        setIsPanning(false);
        setSnapGuides({});
        setMarquee(null);
        setDraftBox(null);
        setDraftLine(null);
        setDraftInk(null);
      };

      const lineAtPointer = (g: LineGesture, e: PointerEvent, click = false) => {
        const raw = clientToCanvas(e.clientX, e.clientY);
        const free = click ? { x: g.anchor.x + 160, y: g.anchor.y }
          : { x: raw.x + g.grabOffset.x, y: raw.y + g.grabOffset.y };
        const [start, end] = g.endpoint === 'end' ? [g.anchor, free] : [free, g.anchor];
        return linePlacement(start, end);
      };

      const onPointerMove = (e: PointerEvent) => {
        const g = gestureRef.current;
        if (!g || e.pointerId !== g.pointerId) return;

        if (g.type === 'pan') {
          const nextPan = {
            x: g.startPanX + (e.clientX - g.startMouseX),
            y: g.startPanY + (e.clientY - g.startMouseY),
          };
          panRef.current = nextPan;
          setPan(nextPan);
          return;
        }

        const pt = clientToCanvas(e.clientX, e.clientY);

        if (g.type === 'line') {
          g.dragged ||= Math.hypot(e.clientX - g.press.x, e.clientY - g.press.y) >= 3;
          if (g.dragged) setDraftLine({ ...g.shape, ...lineCaps(g.shape), ...lineAtPointer(g, e) });
          return;
        }

        if (g.type === 'marquee') {
          setMarquee({ x1: g.x1, y1: g.y1, x2: pt.x, y2: pt.y });
          return;
        }

        if (g.type === 'draftBox') {
          setDraftBox({ kind: g.kind, x1: g.x1, y1: g.y1, x2: pt.x, y2: pt.y });
          return;
        }

        if (g.type === 'draw') {
          g.stroke = { ...g.stroke, points: [...g.stroke.points, pt] };
          setDraftInk(g.stroke);
          return;
        }

        if (g.type === 'drag') {
          const dist = Math.hypot(e.clientX - g.startMouseX, e.clientY - g.startMouseY);
          if (!g.started) {
            if (dist < 3) return;
            // A tap still belongs to the DOM. Only claim a board when the press
            // actually becomes a drag, including on a newly streamed, unselected board.
            if (g.kind === 'artboard') {
              setInspectingArtboardId(null);
              selectObject({ kind: 'artboard', id: g.id }, Object.keys(g.origPositions).length > 1);
            }
            isolateFrames();
            g.started = true;
            pushUndoSnapshot(projectRef.current);
          }

          let dx = (e.clientX - g.startMouseX) / zoomRef.current;
          let dy = (e.clientY - g.startMouseY) / zoomRef.current;

          const primaryOrig = g.origPositions[g.id];
          let snapX: number | undefined;
          let snapY: number | undefined;

          if (showLayoutGuides && primaryOrig && Object.keys(g.origPositions).length === 1) {
            const thresh = 10 / zoomRef.current;
            const proj = projectRef.current;
            const candX = Math.round(primaryOrig.x + dx);
            const candY = Math.round(primaryOrig.y + dy);
            const selfAb =
              g.kind === 'artboard' ? proj.artboards.find((a) => a.id === g.id) : null;

            let bestDistX = thresh;
            let bestDx = dx;
            let bestDistY = thresh;
            let bestDy = dy;

            for (const other of proj.artboards) {
              if (other.id === g.id || other.hidden) continue;
              const dLeft = Math.abs(other.x - candX);
              if (dLeft < bestDistX) {
                bestDistX = dLeft;
                bestDx = other.x - primaryOrig.x;
                snapX = other.x;
              }
              if (selfAb) {
                const dRight = Math.abs(other.x + other.width - (candX + selfAb.width));
                if (dRight < bestDistX) {
                  bestDistX = dRight;
                  bestDx = other.x + other.width - selfAb.width - primaryOrig.x;
                  snapX = other.x + other.width;
                }
              }
              const dTop = Math.abs(other.y - candY);
              if (dTop < bestDistY) {
                bestDistY = dTop;
                bestDy = other.y - primaryOrig.y;
                snapY = other.y;
              }
              if (selfAb) {
                const dBottom = Math.abs(other.y + other.height - (candY + selfAb.height));
                if (dBottom < bestDistY) {
                  bestDistY = dBottom;
                  bestDy = other.y + other.height - selfAb.height - primaryOrig.y;
                  snapY = other.y + other.height;
                }
              }
            }
            dx = bestDx;
            dy = bestDy;
          }
          setSnapGuides({ x: snapX, y: snapY });

          const entries = g.origPositions;
          onReplaceProjectRef.current((prev) => ({
            ...prev,
            artboards: prev.artboards.map((a) => {
              const orig = entries[a.id];
              return orig && orig.kind === 'artboard'
                ? { ...a, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) }
                : a;
            }),
            stickyNotes: prev.stickyNotes.map((s) => {
              const orig = entries[s.id];
              return orig && orig.kind === 'sticky'
                ? { ...s, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) }
                : s;
            }),
            headings: prev.headings.map((h) => {
              const orig = entries[h.id];
              return orig && orig.kind === 'heading'
                ? { ...h, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) }
                : h;
            }),
            shapes: (prev.shapes || []).map((sh) => {
              const orig = entries[sh.id];
              return orig && orig.kind === 'shape'
                ? { ...sh, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) }
                : sh;
            }),
          }));
          return;
        }

        if (g.type === 'resizeSelection') {
          const dx = e.clientX - g.startMouseX, dy = e.clientY - g.startMouseY;
          if (g.lastX === dx && g.lastY === dy) return;
          if (g.lastX === undefined) {
            if (Math.hypot(dx, dy) < 2) return;
            pushUndoSnapshot(projectRef.current);
          }
          g.lastX = dx;
          g.lastY = dy;
          const changes = resizeSelection(g.layout, g.corner, dx / zoomRef.current, dy / zoomRef.current);
          onReplaceProjectRef.current(prev => patchLayers(prev, changes));
          return;
        }

        if (g.type === 'resize') {
          const dist = Math.hypot(e.clientX - g.startMouseX, e.clientY - g.startMouseY);
          if (!g.started) {
            if (dist < 2) return;
            g.started = true;
            pushUndoSnapshot(projectRef.current);
          }

          const dx = (e.clientX - g.startMouseX) / zoomRef.current;
          const dy = (e.clientY - g.startMouseY) / zoomRef.current;
          const minW = g.kind === 'artboard' ? 240 : g.kind === 'sticky' ? 180 : Math.min(24, g.origW);
          const minH = g.kind === 'artboard' ? 180 : g.kind === 'sticky' ? 84 : Math.min(12, g.origH);

          let nextW = g.origW;
          let nextH = g.origH;
          let nextX = g.origX;
          let nextY = g.origY;

          if (g.dir.includes('e')) nextW = Math.max(minW, Math.round(g.origW + dx));
          if (g.dir.includes('w')) {
            nextW = Math.max(minW, Math.round(g.origW - dx));
            nextX = Math.round(g.origX + g.origW - nextW);
          }
          if (g.dir.includes('s')) nextH = Math.max(minH, Math.round(g.origH + dy));
          if (g.dir.includes('n')) {
            nextH = Math.max(minH, Math.round(g.origH - dy));
            nextY = Math.round(g.origY + g.origH - nextH);
          }

          if (g.kind === 'artboard') {
            onReplaceProjectRef.current((prev) => ({
              ...prev,
              artboards: prev.artboards.map((a) =>
                a.id === g.id ? { ...a, x: nextX, y: nextY, width: nextW, height: nextH } : a,
              ),
            }));
          } else if (g.kind === 'shape') {
            onReplaceProjectRef.current((prev) => ({
              ...prev,
              shapes: (prev.shapes || []).map((s) =>
                s.id === g.id ? { ...s, x: nextX, y: nextY, width: nextW, height: nextH } : s,
              ),
            }));
          } else if (g.kind === 'sticky') {
            onReplaceProjectRef.current((prev) => ({
              ...prev,
              stickyNotes: prev.stickyNotes.map((s) =>
                s.id === g.id
                  ? {
                      ...s,
                      x: nextX,
                      y: nextY,
                      width: nextW,
                      ...(g.dir.includes('n') || g.dir.includes('s') ? { height: nextH } : {}),
                    }
                  : s,
              ),
            }));
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const g = gestureRef.current;
        if (!g || e.pointerId !== g.pointerId) return;
        // The release can land in another document before a final move was delivered.
        if (g.type === 'drag') {
          onPointerMove(e);
          if (!g.started) onTap?.();
        }
        if (g.type === 'resizeSelection' || g.type === 'resize' || g.type === 'pan') onPointerMove(e);
        teardown();
        gestureRef.current = null;
        setIsPanning(false);
        setSnapGuides({});

        const pt = clientToCanvas(e.clientX, e.clientY);

        if (g.type === 'line') {
          const moved = g.dragged || Math.hypot(e.clientX - g.press.x, e.clientY - g.press.y) >= 3;
          setDraftLine(null);
          if (g.existing && !moved) return;
          const placement = lineAtPointer(g, e, !moved);
          if (g.existing) {
            commitChange(page => ({ ...page, shapes: (page.shapes ?? []).map(shape =>
              shape.id === g.shape.id && !shape.locked ? { ...shape, ...lineCaps(shape), ...placement } : shape) }));
          } else {
            const shape = { ...g.shape, ...placement };
            const target = g.board;
            if (target) {
              const board = projectRef.current.artboards.find(item => item.id === target.id);
              if (!board || board.locked) return;
              const local = { ...shape, x: shape.x - target.origin.x, y: shape.y - target.origin.y };
              commitChange(page => ({ ...page, artboards: page.artboards.map(item =>
                item.id === target.id ? { ...item, html: appendArtboardLine(item.html, local) } : item) }));
              selectObject({ kind: 'artboard', id: target.id });
              setInspectingArtboardId(target.id);
              setInsertedLine({ boardId: target.id, id: shape.id });
            } else {
              commitChange(page => ({ ...page, shapes: [...(page.shapes ?? []), shape] }));
              selectObject({ kind: 'shape', id: shape.id });
            }
            setTool('select');
          }
          return;
        }

        if (g.type === 'draw') {
          const last = g.stroke.points[g.stroke.points.length - 1];
          if (last.x !== pt.x || last.y !== pt.y) g.stroke.points = [...g.stroke.points, pt];
          const drawing = drawingFromStroke(g.stroke, g.style);
          commitChange(page => appendDrawings(page, [drawing]));
          setDraftInk(null);
          selectObject({ kind: 'shape', id: drawing.id });
          return;
        }

        if (g.type === 'marquee') {
          const minX = Math.min(g.x1, pt.x);
          const maxX = Math.max(g.x1, pt.x);
          const minY = Math.min(g.y1, pt.y);
          const maxY = Math.max(g.y1, pt.y);
          if (maxX - minX > 8 || maxY - minY > 8) {
            const proj = projectRef.current;
            const hits: Array<{ kind: 'artboard' | 'sticky' | 'heading' | 'shape'; id: string }> = [
              ...proj.artboards
                .filter((a) => !a.hidden && a.x + a.width > minX && a.x < maxX && a.y + a.height > minY && a.y < maxY)
                .map((a) => ({ kind: 'artboard' as const, id: a.id })),
              ...proj.stickyNotes
                .filter((s) => s.x + s.width > minX && s.x < maxX && s.y + (s.height || 220) > minY && s.y < maxY)
                .map((s) => ({ kind: 'sticky' as const, id: s.id })),
              ...Array.from(viewportRef.current?.querySelectorAll<HTMLElement>('[data-canvas-heading]') ?? [])
                .filter((node) => {
                  const rect = node.getBoundingClientRect();
                  const start = clientToCanvas(rect.left, rect.top);
                  const end = clientToCanvas(rect.right, rect.bottom);
                  return end.x > minX && start.x < maxX && end.y > minY && start.y < maxY;
                })
                .map((node) => ({ kind: 'heading' as const, id: node.dataset.canvasHeading! })),
              ...(proj.shapes || [])
                .filter((sh) => sh.x + sh.width > minX && sh.x < maxX && sh.y + sh.height > minY && sh.y < maxY)
                .map((sh) => ({ kind: 'shape' as const, id: sh.id })),
            ];
            if (hits.length === 1) {
              selectObject(hits[0]);
            } else if (hits.length > 1) {
              selectObject(hits[0], true);
              const pageLayers = canvasLayers(proj);
              setMultiSelectedIds([...new Set(hits.flatMap(hit => groupMembers(pageLayers, hit.id)))]);
            }
          }
          setMarquee(null);
        }

        if (g.type === 'draftBox') {
          const x = Math.round(Math.min(g.x1, pt.x));
          const y = Math.round(Math.min(g.y1, pt.y));
          const w = Math.round(Math.abs(pt.x - g.x1));
          const h = Math.round(Math.abs(pt.y - g.y1));

          if (g.kind === 'frame') {
            // A hand-drawn frame starts blank (no tweaks until the agent declares some)
            const tweaks: TweakValues = {};
            const proj = projectRef.current;
            const defaultW = 1440;
            const defaultH = 1024;
            const title = t("Artboard {0}", proj.artboards.length + 1);
            const blankHtml = buildBlankArtboardHtml(title);
            const newAb: ArtboardItem = {
              id: `ab-${Date.now()}`,
              title,
              fileName: makeUniqueArtboardFileName(proj, `artboard-${proj.artboards.length + 1}.html`),
              sectionId: proj.headings[0]?.id || '',
              x,
              y,
              width: w > 80 ? Math.max(240, w) : defaultW,
              height: h > 80 ? Math.max(180, h) : defaultH,
              kind: 'fixed',
              html: blankHtml,
              originalHtml: blankHtml,
              tweakControls: [],
              tweaks,
              originalTweaks: tweaks,
              lineCount: blankHtml.split('\n').length,
            };
            commitChange((prev) => ({ ...prev, artboards: [...prev.artboards, newAb] }));
            selectObject({ kind: 'artboard', id: newAb.id });
          } else {
            const flipX = pt.x < g.x1;
            const flipY = pt.y < g.y1;
            const newShape: CanvasShapeItem = {
              id: `sh-${Date.now()}`,
              kind: shapeKind,
              x,
              y,
              width: Math.max(24, w > 18 ? w : 340),
              height: Math.max(24, h > 18 ? h : 200),
              fill: '#B5B1A8',
              stroke: 'transparent',
              strokeWidth: 1,
              radius: 0,
              opacity: 1,
              flipX,
              flipY,
            };
            commitChange((prev) => ({ ...prev, shapes: [...(prev.shapes || []), newShape] }));
            selectObject({ kind: 'shape', id: newShape.id });
          }
          setDraftBox(null);
          setTool('select');
        }
      };

      gestureCleanupRef.current = teardown;
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onCancel);
    },
    [clientToCanvas, commitChange, pushUndoSnapshot, selectObject, shapeKind, showLayoutGuides],
  );

  const beginLineEndpointDrag = (shape: CanvasShapeItem, endpoint: 'start' | 'end', e: React.PointerEvent) => {
    if (shape.locked || e.button !== 0 || tool !== 'select' || spaceDownRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const ends = lineEndpoints(shape);
    const pt = clientToCanvas(e.clientX, e.clientY);
    viewportRef.current?.setPointerCapture(e.pointerId);
    startGesture({ type: 'line', pointerId: e.pointerId, shape, endpoint, existing: true,
      anchor: endpoint === 'end' ? ends.start : ends.end, press: { x: e.clientX, y: e.clientY },
      grabOffset: { x: ends[endpoint].x - pt.x, y: ends[endpoint].y - pt.y }, dragged: false });
  };

  const beginObjectDrag = useCallback(
    (
      kind: 'artboard' | 'sticky' | 'heading' | 'shape',
      id: string,
      origX: number,
      origY: number,
      e: React.PointerEvent,
      sourceFrame?: HTMLIFrameElement,
      onTap?: () => void,
    ) => {
      const proj = projectRef.current;
      const origPositions: Record<
        string,
        { kind: 'artboard' | 'sticky' | 'heading' | 'shape'; x: number; y: number }
      > = {};

      const members = [...includeSections(proj, multiSelectedIds.includes(id) ? multiSelectedIds : groupMembers(canvasLayers(proj), id))];
      if (members.length > 1) {
        for (const mid of members) {
          const ab = proj.artboards.find((a) => a.id === mid);
          if (ab && !ab.locked) origPositions[ab.id] = { kind: 'artboard', x: ab.x, y: ab.y };
          const sn = proj.stickyNotes.find((s) => s.id === mid);
          if (sn && !sn.locked) origPositions[sn.id] = { kind: 'sticky', x: sn.x, y: sn.y };
          const hd = proj.headings.find((h) => h.id === mid);
          if (hd && !hd.locked) origPositions[hd.id] = { kind: 'heading', x: hd.x, y: hd.y };
          const sh = (proj.shapes || []).find((x) => x.id === mid);
          if (sh && !sh.locked) origPositions[sh.id] = { kind: 'shape', x: sh.x, y: sh.y };
        }
      } else {
        origPositions[id] = { kind, x: origX, y: origY };
      }

      // Keep receiving the gesture when the pointer crosses a sandboxed artboard.
      if (!sourceFrame) (e.target as Element).setPointerCapture(e.pointerId);
      startGesture({
        type: 'drag',
        pointerId: e.pointerId,
        kind,
        id,
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        started: false,
        origPositions,
      }, sourceFrame, onTap);
    },
    [multiSelectedIds, startGesture],
  );

  const cycleArtboard = useCallback(
    (delta: 1 | -1) => {
      const folded = foldedLayers(projectRef.current);
      const boards = projectRef.current.artboards.filter((a) => !a.hidden && !folded.has(a.id));
      if (boards.length === 0) return;
      const curId =
        viewMode === 'single'
          ? singleArtboardId
          : selection?.kind === 'artboard'
            ? selection.id
            : null;
      const idx = boards.findIndex((a) => a.id === curId);
      const nextIdx = idx < 0 ? (delta > 0 ? 0 : boards.length - 1) : (idx + delta + boards.length) % boards.length;
      const target = boards[nextIdx];
      if (viewMode === 'single') {
        setSingleArtboardId(target.id);
        selectObject({ kind: 'artboard', id: target.id });
      } else {
        setTool('select');
        selectObject({ kind: 'artboard', id: target.id });
        zoomToArtboard(target.id);
      }
    },
    [selectObject, selection, singleArtboardId, viewMode, zoomToArtboard],
  );

  const selectedObjects = useCallback((): CopiedObject[] => {
    const page = projectRef.current;
    const ids = new Set(multiSelectedIds.length ? multiSelectedIds : selection ? [selection.id] : []);
    return canvasLayers(page).filter(item => ids.has(item.data.id));
  }, [selection, multiSelectedIds]);

  const sectionContents = useCallback(() => {
    const selected = selectedObjects();
    if (!selected.some(item => item.kind === 'heading' && item.data.sectionMembers)) return selected;
    const page = projectRef.current;
    const ids = includeSections(page, selected.map(item => item.data.id));
    return canvasLayers({ ...page, headings:page.headings.map(h => ({...h, collapsed:false})) })
      .filter(item => ids.has(item.data.id));
  }, [selectedObjects]);

  const editLayers = (items: CopiedObject[], patch: (item: CopiedObject) => Record<string, unknown>) => {
    if (items.length) commitChange(page => patchLayers(page, new Map(items.map(item => [item.data.id, patch(item)]))));
  };

  const arrangeSelection = (front: boolean) => {
    const ids = new Set(selectedObjects().map(item => item.data.id));
    const current = canvasLayers(projectRef.current);
    const ordered = reorderLayers(current, ids, front);
    if (ordered.some((layer, i) => layer !== current[i])) {
      commitChange(page => patchLayers(page, new Map(ordered.map((item, i) => [item.data.id, { stackOrder: i }]))));
    }
  };

  const groupSelection = (ungroup: boolean) => {
    const items = selectedObjects();
    if (!items.length || items.some(item => item.kind === 'artboard' || item.data.locked)) return;
    if (ungroup) {
      editLayers(items.filter(item => item.data.groupPath?.length), item => ({ groupPath: item.data.groupPath!.slice(0, -1) }));
    } else if (items.length > 1 && new Set(items.map(item => item.data.groupPath?.at(-1) ?? item.data.id)).size > 1) {
      const group = crypto.randomUUID();
      editLayers(items, item => ({ groupPath: [...(item.data.groupPath ?? []), group] }));
    }
  };

  const pasteObjects = useCallback((items: CopiedObject[], dx: number, dy: number) => {
    if (!items.length) return;
    const copies = items.map(item => ({ id: crypto.randomUUID(), item }));
    const ids = new Map(copies.map(({id,item}) => [item.data.id, id]));
    const groups = new Map<string, string>();
    const currentLayers = canvasLayers(projectRef.current);
    const nextLayer = currentLayers.length;
    const existingLayers = new Map(currentLayers.map((item, i) => [item.data.id, { stackOrder: i }]));
    commitChange(prev => {
      const page = patchLayers(prev, existingLayers);
      for (const [i, { id, item }] of copies.entries()) {
        const groupPath = item.data.groupPath?.map(group => {
          if (!groups.has(group)) groups.set(group, crypto.randomUUID());
          return groups.get(group)!;
        });
        const position = { id, groupPath, stackOrder: nextLayer + i, x: item.data.x + dx, y: item.data.y + dy };
        switch (item.kind) {
          case 'artboard':
            page.artboards.push({ ...item.data, ...position, prototypeStart: undefined,
              html: rewriteLinks(item.data.html, ids), originalHtml: item.data.originalHtml && rewriteLinks(item.data.originalHtml, ids),
              title: item.data.title + t(" copy"), fileName: makeUniqueArtboardFileName(page, item.data.fileName) });
            break;
          case 'heading': page.headings.push({ ...item.data, ...position,
            sectionMembers:item.data.sectionMembers?.flatMap(member => ids.get(member) ?? []) }); break;
          case 'sticky': page.stickyNotes.push({ ...item.data, ...position }); break;
          case 'shape': page.shapes!.push({ ...item.data, ...position }); break;
        }
      }
      return page;
    });
    selectObject({ kind: copies[0].item.kind, id: copies[0].id });
    if (copies.length > 1) setMultiSelectedIds(copies.map(copy => copy.id));
  }, [commitChange, selectObject]);

  const duplicateSelection = useCallback(() => {
    pasteObjects(sectionContents(), 80, 80);
  }, [pasteObjects, sectionContents]);

  const copySelectionToClipboard = useCallback(async (cut = false) => {
    let clip: CanvasClip;
    let text: string;
    if (innerElement) {
      const live = liveActionsRef.current;
      if (!live) return;
      const items = await live.copyElements(cut);
      if (!items.length) return;
      clip = { kind: 'elements', source: (viewMode === 'single' ? singleArtboardId : inspectingArtboardId) || '', items };
      text = items.map(item => item.styledHtml).join('\n');
    } else {
      const items = sectionContents();
      if (!items.length || (cut && items.some(item => item.data.locked))) return;
      const bounds = items.flatMap(item => {
        const node = viewportRef.current?.querySelector(`[data-canvas-object="${CSS.escape(item.data.id)}"]`);
        return node ? [node.getBoundingClientRect()] : [];
      });
      if (!bounds.length) return;
      const center = clientToCanvas(
        (Math.min(...bounds.map(r => r.left)) + Math.max(...bounds.map(r => r.right))) / 2,
        (Math.min(...bounds.map(r => r.top)) + Math.max(...bounds.map(r => r.bottom))) / 2,
      );
      clip = { kind: 'objects', items, center };
      text = items.map(item => {
        if (item.kind === 'heading') return item.data.text;
        if (item.kind === 'sticky') return [item.data.title, ...item.data.bullets].filter(Boolean).join('\n');
        return item.kind === 'artboard' ? item.data.title : item.data.kind;
      }).join('\n');
    }
    clipboard.current = clip;
    const written = writeCanvasClip(clip, text, onCopyText);
    if (cut && clip.kind === 'objects') {
      const ids = new Set(clip.items.filter(item => !item.data.locked).map(item => item.data.id));
      if (ids.size) {
        commitChange(page => ({ ...page, artboards: page.artboards.filter(item => !ids.has(item.id)),
          stickyNotes: page.stickyNotes.filter(item => !ids.has(item.id)), headings: page.headings.filter(item => !ids.has(item.id)),
          shapes: (page.shapes ?? []).filter(item => !ids.has(item.id)) }));
        selectObject(null);
      }
    }
    if (!await written) onShowToast?.(t("Clipboard unavailable. You can still paste inside this canvas."));
  }, [innerElement, inspectingArtboardId, singleArtboardId, viewMode, onCopyText, onShowToast, sectionContents, clientToCanvas, commitChange, selectObject]);

  const pasteClip = useCallback((clip: CanvasClip | null, canvasPoint?: { x: number; y: number }, reference = false) => {
    if (!clip || (viewMode === 'single' && singleInteractMode === 'play')) return;
    const boardId = canvasPoint ? null : viewMode === 'single' ? singleArtboardId : selection?.kind === 'artboard' ? selection.id : null;
    if (clip.kind === 'elements' && boardId) {
      if (viewMode === 'canvas' && boardId === inCanvasPlayId) return;
      const board = projectRef.current.artboards.find(item => item.id === boardId);
      if (!board || board.locked || innerElement?.locked || !liveActionsRef.current) return;
      const selectors = innerElement?.selectors ?? [];
      liveActionsRef.current.pasteHtml(pasteMarkup(clip, boardId, !selectors.length), selectors);
      if (clip.importNotice) onShowToast?.(clip.importNotice, 9000);
      return;
    }
    if (viewMode !== 'canvas') return;
    const view = viewportRef.current?.getBoundingClientRect();
    const point = canvasPoint ?? lastPastePoint.current ?? (view ? clientToCanvas(view.left + view.width / 2, view.top + view.height / 2) : { x: 0, y: 0 });
    if (clip.importNotice) onShowToast?.(clip.importNotice, clip.importNotice.includes('\n') ? 20000 : 9000);
    if (clip.kind === 'objects') {
      const items = reference ? clip.items.map(item => ({ ...item, data: { ...item.data, locked: true } } as CopiedObject)) : clip.items;
      pasteObjects(items, Math.round(point.x - clip.center.x), Math.round(point.y - clip.center.y));
      return;
    }
    if (clip.source === 'external:text') {
      const template = document.createElement('template');
      template.innerHTML = clip.items[0].html;
      const id = crypto.randomUUID();
      const heading: CanvasHeadingItem = { id, kind: 'text', text: template.content.textContent ?? '', locked: reference, x: Math.round(point.x), y: Math.round(point.y), size: 'md' };
      commitChange(prev => ({ ...prev, headings: [...prev.headings, heading] }));
      selectObject({ kind: 'heading', id });
      return;
    }
    const page = projectRef.current;
    let number = 1;
    while (page.artboards.some(b => b.title === t('Artboard {0}', number))) number++;
    const title = t('Artboard {0}', number);
    const html = buildBlankArtboardHtml(title).replace('</body>', () => pasteMarkup(clip, null, true) + '</body>');
    const id = crypto.randomUUID();
    const span = (edge: 'top' | 'left', size: 'height' | 'width') => Math.ceil(Math.max(...clip.items.map(({ rect }) => rect[edge] + rect[size])) - Math.min(...clip.items.map(({ rect }) => rect[edge])));
    const width = Math.max(clip.source === 'external' ? 1 : 800, span('left', 'width'));
    const height = Math.max(clip.source === 'external' ? 1 : 600, span('top', 'height'));
    const board: ArtboardItem = { id, title, locked: reference, fileName: makeUniqueArtboardFileName(page, 'artboard-' + number + '.html'),
      x: Math.round(point.x - width / 2), y: Math.round(point.y - height / 2), width, height, sectionId: '', kind: 'fixed',
      html, originalHtml: html, tweaks: {}, tweakControls: [], lineCount: html.split('\n').length };
    commitChange(prev => ({ ...prev, artboards: [...prev.artboards, board] }));
    selectObject({ kind: 'artboard', id });
  }, [inCanvasPlayId, viewMode, singleInteractMode, singleArtboardId, selection, innerElement, clientToCanvas, pasteObjects, commitChange, selectObject, onShowToast]);

  const pasteFromClipboard = useCallback(async (canvasPoint?: { x: number; y: number }, reference = false) => {
    const before = projectRef.current;
    const clip = await readCanvasClip(clipboard.current);
    if (canvasInputBlocked() || !viewportRef.current || before.activePageId !== projectRef.current.activePageId) return;
    if (clip) pasteClip(clip, canvasPoint, reference);
    else onShowToast?.(t("Paste text, HTML or SVG with ⌘V. For Figma layers, use Copy as SVG first."));
  }, [pasteClip, onShowToast]);
  const pasteSystemData = useCallback((data: ExternalClipboardData) => {
    if (canvasInputBlocked()) return;
    const clip = systemClip(data);
    if (clip) pasteClip(clip);
    else if (/data-metadata=|figma:|<!--\(figma/i.test(data.html ?? '')) onShowToast?.(t("In Figma, choose Copy/Paste as → Copy as SVG, then paste here."));
  }, [pasteClip, onShowToast]);

  const deleteSelection = useCallback(() => {
    if (multiSelectedIds.length > 1) {
      commitChange((prev) => ({
        ...prev,
        artboards: prev.artboards.filter((a) => a.locked || !multiSelectedIds.includes(a.id)),
        stickyNotes: prev.stickyNotes.filter((s) => s.locked || !multiSelectedIds.includes(s.id)),
        headings: prev.headings.filter((h) => h.locked || !multiSelectedIds.includes(h.id)),
        shapes: (prev.shapes || []).filter((sh) => sh.locked || !multiSelectedIds.includes(sh.id)),
      }));
      setMultiSelectedIds([]);
      selectObject(null);
      return;
    }
    if (!selection) return;
    const current = projectRef.current;
    const objects = selection.kind === 'artboard' ? current.artboards : selection.kind === 'sticky' ? current.stickyNotes : selection.kind === 'heading' ? current.headings : current.shapes || [];
    if (objects.find((object) => object.id === selection.id)?.locked) return;
    if (selection.kind === 'artboard') {
      commitChange((prev) => ({
        ...prev,
        artboards: prev.artboards.filter((a) => a.id !== selection.id),
      }));
    } else if (selection.kind === 'sticky') {
      commitChange((prev) => ({
        ...prev,
        stickyNotes: prev.stickyNotes.filter((s) => s.id !== selection.id),
      }));
    } else if (selection.kind === 'heading') {
      commitChange((prev) => ({
        ...prev,
        headings: prev.headings.filter((h) => h.id !== selection.id),
      }));
    } else if (selection.kind === 'shape') {
      commitChange((prev) => ({
        ...prev,
        shapes: (prev.shapes || []).filter((sh) => sh.id !== selection.id),
      }));
    }
    selectObject(null);
  }, [commitChange, multiSelectedIds, selectObject, selection]);

  const handleAlignSelection = useCallback(
    (align: 'left' | 'center' | 'right') => {
      if (selection?.kind === 'sticky') {
        commitChange((prev) => ({
          ...prev,
          stickyNotes: prev.stickyNotes.map((s) => (s.id === selection.id ? { ...s, align } : s)),
        }));
      } else if (selection?.kind === 'heading') {
        commitChange((prev) => ({
          ...prev,
          headings: prev.headings.map((h) => (h.id === selection.id ? { ...h, align } : h)),
        }));
      } else if (selection?.kind === 'artboard' || selection?.kind === 'shape') {
        const page = projectRef.current;
        const items = selection.kind === 'shape' ? page.shapes || [] : page.artboards.filter(ab => !ab.hidden);
        const target = items.find(item => item.id === selection.id);
        if (!target || target.locked || items.length < 2) return;
        const left = Math.min(...items.map(item => item.x));
        const right = Math.max(...items.map(item => item.x + item.width)) - target.width;
        const x = align === 'left' ? left : align === 'right' ? right : Math.round((left + right) / 2);
        if (x !== target.x) commitChange(prev => patchLayers(prev, new Map([[target.id, { x }]])));
      }
    },
    [commitChange, selection],
  );

  // Switching boards or following links inside a preview must not replace the return point.
  const rememberCanvas = useCallback(() => {
    if (viewMode === 'canvas' && !inCanvasPlayId) {
      beforePreview.current = { selection, multi: multiSelectedIds, selectors: innerElement?.selectors, zoom: zoomRef.current, pan: panRef.current };
    }
  }, [viewMode, inCanvasPlayId, selection, multiSelectedIds, innerElement]);

  const returnToCanvas = useCallback(() => {
    if (viewMode === 'canvas' && !inCanvasPlayId) return;
    setPlayTrail([]);
    setViewMode('canvas');
    setInCanvasPlayId(null);
    setInnerElement(null);
    setInspectingArtboardId(null);
    const saved = beforePreview.current;
    beforePreview.current = null;
    if (!saved) return;
    setZoom(saved.zoom);
    setPan(saved.pan);
    const visible = new Set(canvasLayers(projectRef.current).map(item => item.data.id));
    const target = saved.selection && visible.has(saved.selection.id) ? saved.selection : null;
    selectObject(target, true);
    setMultiSelectedIds(saved.multi.filter(id => visible.has(id)));
    if (target?.kind === 'artboard' && saved.selectors?.length) {
      restoreSelectors.current = saved.selectors;
      setInspectingArtboardId(target.id);
    }
  }, [viewMode, inCanvasPlayId, selectObject]);

  // The restored iframe queues this selection until its new document is ready.
  useEffect(() => {
    if (viewMode === 'canvas' && !inCanvasPlayId && inspectingArtboardId && restoreSelectors.current) {
      liveActionsRef.current?.selectBySelector(restoreSelectors.current);
      restoreSelectors.current = null;
    }
  }, [viewMode, inCanvasPlayId, inspectingArtboardId]);

  const singleLayout = (() => {
    if (!activeSingleArtboard) return null;
    const isFill = singleFitMode === 'fill' && singleInteractMode === 'play' && singleZoomOverride === null;
    const natW = activeSingleArtboard.width;
    const natH = activeSingleArtboard.height;
    const availW = Math.max(320, singleStageSize.w - (isFill ? 0 : 40));
    const availH = Math.max(240, singleStageSize.h - (isFill ? 0 : 28));
    const fitScale = Math.min(1, availW / natW, availH / natH);
    const activeScale = singleZoomOverride !== null ? singleZoomOverride : isFill ? 1 : fitScale;
    const frameW = isFill ? availW : Math.round(natW * activeScale);
    const frameH = isFill ? availH : Math.round(natH * activeScale);
    return {
      isFill,
      natW,
      natH,
      frameW,
      frameH,
      pct: isFill ? 100 : Math.max(1, Math.round(activeScale * 100)),
    };
  })();

  const zoomPercent = viewMode === 'single' ? singleLayout?.pct ?? 100 : Math.round(zoom * 100);
  const zoomToLevel = useCallback((level: number) => {
    if (viewMode === 'single') setSingleZoomOverride(Math.min(2, Math.max(0.25, level)));
    else zoomToLevelCentered(level);
  }, [viewMode, zoomToLevelCentered]);
  const changeZoom = useCallback((ratio: number) => {
    zoomToLevel((viewMode === 'single' ? zoomPercent / 100 : zoomRef.current) * ratio);
  }, [viewMode, zoomPercent, zoomToLevel]);
  const fitArtboards = useCallback(() => {
    if (viewMode === 'single') {
      setSingleZoomOverride(null);
      setSingleFitMode('fit');
    } else fitToView();
  }, [viewMode, fitToView]);

  const openCommand = useCallback((next: CanvasCommand | null) => {
    setOpenMenu(null);
    setContextMenu(null);
    setCommandFocus(focusContext(!!innerElement, !!selection));
    if (next && next !== 'routes' && next !== 'shortcuts') {
      if (viewMode === 'single' || inCanvasPlayId) returnToCanvas();
      setTool('select');
    }
    if (next !== 'find') setTextContent({});
    setCommand(next);
  }, [selection, innerElement, viewMode, inCanvasPlayId, returnToCanvas]);

  // Canvas keyboard shortcuts (artboard frames forward their keys here)
  useEffect(() => {
    const clearDeletion = () => { deleteRef.current = null; setDeleteTarget(null); };
    const deletionKey = () => JSON.stringify([projectRef.current.id, activePageId, selection, multiSelectedIds, innerElement?.selectors]);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || exportFormat) return;
      if (e.key === 'F6' && !document.querySelector('dialog[open], [data-canvas-popup]')) {
        e.preventDefault();
        cycleFocus(e.shiftKey);
        return;
      }
      if (e.key === 'Escape' && deleteRef.current) { clearDeletion(); return; }
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        // Dismiss just the foreground layer. Keep the selection, tool and preview.
        if (openMenu) { setOpenMenu(null); return; }
        if (draftPin) { setDraftPin(null); return; }
        if (activeCommentId) {
          if (editingCommentId) setEditingCommentId(null);
          else setActiveCommentId(null);
          return;
        }
      }
      if (canvasInputBlocked(e)) return;
      if (e.key === '?' || e.key === 'F1') { e.preventDefault(); openCommand('shortcuts'); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openCommand('find'); return; }

      const meta = e.metaKey || e.ctrlKey;
      // On macOS Option changes the character (e.g. ⌥L gives “¬”), even with Command held.
      const key = meta && e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();

      if (e.code === 'Space') {
        if (!spaceDownRef.current) {
          spaceDownRef.current = true;
          setSpacePan(true);
        }
        return;
      }
      if (meta && !e.shiftKey && !e.altKey && key === 'a' && (viewMode === 'canvas' || innerElement)) {
        e.preventDefault();
        if (innerElement) {
          liveActionsRef.current?.selectSiblings();
          return;
        }
        const items = canvasLayers(projectRef.current).filter(item => !item.data.locked);
        const first = items[0];
        selectObject(first ? { kind: first.kind, id: first.data.id } : null, true);
        setInspectingArtboardId(null);
        setMultiSelectedIds(items.length > 1 ? items.map(item => item.data.id) : []);
        return;
      }
      if (meta && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (!meta && !e.altKey && (innerElement || (viewMode === 'canvas' && tool === 'select')) &&
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        if (!selection && !innerElement) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (!e.repeat || nudgeGesture.current?.key !== e.key) {
          nudgeGesture.current = { key: e.key, group: ++nextEditGroup.current };
        }
        if (innerElement) {
          if (!innerElement.locked) liveActionsRef.current?.nudgeSelected(dx, dy, nudgeGesture.current.group);
          return;
        }
        const moving = sectionContents().filter(item => !item.data.locked);
        if (!moving.length) return;
        commitChange(page => patchLayers(page, new Map(moving
          .map(({ data }) => [data.id, { x: data.x + dx, y: data.y + dy }]))), nudgeGesture.current.group);
        return;
      }
      if (meta && e.altKey && (key === 'c' || key === 'v')) {
        e.preventDefault();
        if (innerElement) {
          if (key === 'c') setPropertyClipboard({ kind: 'element', styles: { ...innerElement.styles } });
          else if (propertyClipboard?.kind === 'element' && !innerElement.locked) liveActionsRef.current?.updateStyle(propertyClipboard.styles as Record<string, string>);
        } else {
          const items = selectedObjects();
          if (key === 'c' && items.length === 1) setPropertyClipboard({ kind: items[0].kind, styles: layerProperties(items[0]) });
          if (key === 'v' && propertyClipboard) editLayers(items.filter(item => item.kind === propertyClipboard.kind && !item.data.locked), () => propertyClipboard.styles);
        }
        return;
      }
      if (meta && e.altKey && key === 'l' && viewMode === 'canvas') {
        e.preventDefault();
        const board = selection?.kind === 'artboard' ? selection.id : undefined;
        copyLocalEditLink(board);
        return;
      }
      if (!innerElement && selection && viewMode === 'canvas') {
        const items = selectedObjects();
        if (meta && !e.altKey && key === 'l') {
          e.preventDefault();
          const locked = !items.every(item => item.data.locked);
          editLayers(items, () => ({ locked }));
          return;
        }
        if (meta && key === 'x') {
          e.preventDefault();
          void copySelectionToClipboard(true);
          return;
        }
        if (meta && key === 'g') {
          e.preventDefault();
          groupSelection(e.shiftKey);
          return;
        }
        if (!meta && !e.altKey && (key === '[' || key === ']')) {
          e.preventDefault();
          if (items.every(item => !item.data.locked)) arrangeSelection(key === ']');
          return;
        }
      }
      if (innerElement && liveActionsRef.current) {
        const live = liveActionsRef.current;
        if (meta && (key === 'c' || key === 'x')) {
          e.preventDefault();
          void copySelectionToClipboard(key === 'x');
          return;
        }
        if (meta && key === 'd') { e.preventDefault(); if (!innerElement.locked) live.duplicateSelected(); return; }
        if (meta && key === 'g') { e.preventDefault(); if (!innerElement.locked) { if (e.shiftKey) live.ungroupSelected(); else live.wrapSelected('group'); } return; }
        if (meta && key === 'l') { e.preventDefault(); live.updateAttribute('data-dc-locked', innerElement.locked ? null : 'true'); return; }
      }
      if (e.key === 'F2' && viewMode === 'canvas' && selection?.kind === 'artboard') {
        e.preventDefault();
        setEditingArtboardTitleId(selection.id);
        return;
      }
      if (meta && key === 'c' && selection && viewMode === 'canvas') {
        e.preventDefault();
        copySelectionToClipboard();
        return;
      }
      if (meta && key === 'd' && selection && viewMode === 'canvas') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (meta && !e.altKey && ['=', '+', '-', '0'].includes(e.key)) {
        e.preventDefault();
        if (e.key === '0') zoomToLevel(1);
        else changeZoom(e.key === '-' ? 1 / 1.2 : 1.2);
        return;
      }
      if (!meta && !e.altKey && e.shiftKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault();
        if (e.code === 'Digit1') fitArtboards();
        else zoomToSelection();
        return;
      }
      if (!meta && !e.altKey && e.shiftKey && key === 'g') {
        e.preventDefault();
        setShowLayoutGuides((v) => !v);
        return;
      }
      if (!meta && !e.altKey && key === 'n' && !(viewMode === 'single' && singleInteractMode === 'play')) {
        e.preventDefault();
        cycleArtboard(e.shiftKey ? -1 : 1);
        return;
      }
      // Tool keys only apply to the canvas outside an editor.
      if (!meta && !e.altKey && viewMode === 'canvas') {
        if (key === 'v') { setTool('select'); return; }
        if (key === 'h') { setTool('hand'); return; }
        if (key === 't') { setTool('text'); return; }
        if (key === 'a') { setTool('frame'); return; }
        if (key === 's') { setTool('sticky'); return; }
        if (key === 'p') { setTool('draw'); return; }
        if (key === 'r') { setShapeKind('rectangle'); setTool('shape'); return; }
        if (key === 'o') { setShapeKind('ellipse'); setTool('shape'); return; }
        if (key === 'l') {
          setShapeKind(e.shiftKey ? 'arrow' : 'line');
          setTool('shape');
          return;
        }
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (innerElement ? !innerElement.locked : viewMode === 'canvas' && selectedObjects().some(item => !item.data.locked)) {
          e.preventDefault();
          if (!e.repeat) {
            deleteRef.current = deletionKey();
            setDeleteTarget(deleteRef.current);
          }
        }
        return;
      }
      if (e.key === 'Escape') {
        if (inCanvasPlayId || (viewMode === 'single' && singleInteractMode === 'play')) {
          returnToCanvas();
          return;
        }
        if (viewMode === 'canvas' && !inCanvasPlayId) selectObject(null);
        if (gestureRef.current?.type === 'line') {
          gestureCleanupRef.current?.();
          gestureRef.current = null;
          setDraftLine(null);
        }
        setInCanvasPlayId(null);
        setInspectingArtboardId(null);
        setInnerElement(null);
        setEditingSticky(null);
        finishHeadingEdit();
        setEditingArtboardTitleId(null);
        setTool('select');
      }
    };
    const releaseSpace = () => {
      spaceDownRef.current = false;
      setSpacePan(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'Backspace' || e.key === 'Delete') && deleteRef.current) {
        const valid = deleteRef.current === deletionKey() && !e.isComposing && !canvasInputBlocked(e);
        clearDeletion();
        if (valid && innerElement && !innerElement.locked) liveActionsRef.current?.deleteSelected();
        else if (valid && !innerElement && viewMode === 'canvas') deleteSelection();
      }
      if (e.code === 'Space') releaseSpace();
      if (nudgeGesture.current?.key === e.key) nudgeGesture.current = null;
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!e.clipboardData || canvasInputBlocked(e)) return;
      e.preventDefault();
      void clipboardEventData(e.clipboardData).then(pasteSystemData);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const onWindowBlur = () => {
      clearDeletion();
      nudgeGesture.current = null;
      releaseSpace();
      // A sandboxed artboard shares the editor's focus. Other applications can replace the clipboard.
      if (!document.hasFocus()) clipboard.current = null;
    };
    const onVisibilityChange = () => { if (document.hidden) clipboard.current = null; };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    exportFormat,
    selectObject,
    selectedObjects,
    tool,
    openMenu,
    activeCommentId,
    editingCommentId,
    draftPin,
    inCanvasPlayId,
    returnToCanvas,
    openCommand,
    sectionContents,
    changeZoom,
    fitArtboards,
    zoomToLevel,
    clipboard,
    propertyClipboard,
    activePageId,
    browserUrl,
    project.id,
    commitChange,
    copySelectionToClipboard,
    cycleArtboard,
    deleteSelection,
    duplicateSelection,
    fitToView,
    finishHeadingEdit,
    handleRedo,
    handleUndo,
    innerElement,
    inspectingArtboardId,
    multiSelectedIds.length,
    pasteSystemData,
    selection,
    singleInteractMode,
    viewMode,
    zoomToSelection,
    zoomToLevelCentered,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setOpenMenu(null);
    setPlayMenuArtboardId(null);
    setContextMenu(null);
    setExportMenuArtboardId(null);
    if (e.button === 2) return;

    if (tool === 'hand' || spaceDownRef.current || e.button === 1) {
      e.preventDefault();
      // A middle press forwarded by the iframe belongs to a different document.
      if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
      startGesture({
        type: 'pan',
        pointerId: e.pointerId,
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
      });
      return;
    }

    const pt = clientToCanvas(e.clientX, e.clientY);

    if (tool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const stroke = { id: crypto.randomUUID(), points: [pt], color: '#8C8980', strokeWidth: inkWidth };
      selectObject(null);
      setDraftInk(stroke);
      startGesture({ type: 'draw', pointerId: e.pointerId, stroke, style: inkStyle });
      return;
    }

    if (tool === 'shape' && (shapeKind === 'line' || shapeKind === 'arrow')) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      selectObject(null);
      const surface = (e.target as Element).closest<HTMLElement>('[data-line-artboard]');
      const boardId = surface?.dataset.lineArtboard;
      const frame = surface?.querySelector('iframe');
      const bounds = frame?.getBoundingClientRect();
      const frameOrigin = bounds && clientToCanvas(bounds.left, bounds.top);
      const board = boardId && frame && frameOrigin ? { id: boardId, origin: {
        x: frameOrigin.x + Number(frame.dataset.lineOriginX || 0),
        y: frameOrigin.y + Number(frame.dataset.lineOriginY || 0),
      } } : undefined;
      if (board && inCanvasPlayId === board.id) setInCanvasPlayId(null);
      const shape: CanvasShapeItem = { id: 'line-' + crypto.randomUUID(), kind: shapeKind, ...linePlacement(pt, pt),
        fill: 'transparent', stroke: '#8A8378', strokeWidth: 4 };
      startGesture({ type: 'line', pointerId: e.pointerId, shape, endpoint: 'end', existing: false, board,
        anchor: pt, press: { x: e.clientX, y: e.clientY }, grabOffset: { x: 0, y: 0 }, dragged: false });
      return;
    }

    if (tool === 'frame' || tool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftBox({ kind: tool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      startGesture({ type: 'draftBox', pointerId: e.pointerId, kind: tool, x1: pt.x, y1: pt.y });
      return;
    }

    if (tool === 'sticky') {
      e.preventDefault();
      const noteW = 240;
      const note: StickyNoteItem = {
        id: `sn-${Date.now()}`,
        title: '',
        bullets: [''],
        color: 'yellow',
        listStyle: 'none',
        fontSize: 'small',
        customSize: 14,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        width: noteW,
      };
      commitChange((prev) => ({ ...prev, stickyNotes: [...prev.stickyNotes, note] }));
      selectObject({ kind: 'sticky', id: note.id });
      setEditingSticky({ id: note.id, field: 'body', group: ++nextEditGroup.current });
      setTool('select');
      return;
    }

    if (tool === 'text') {
      e.preventDefault();
      const heading: CanvasHeadingItem = {
        id: `h-${Date.now()}`,
        kind: 'text',
        text: '',
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        size: 'md',
        bold: false,
      };
      selectObject({ kind: 'heading', id: heading.id });
      updateHeadingDraft({ heading, text: '', isNew: true });
      setTool('select');
      return;
    }

    if (e.target === e.currentTarget) {
      e.currentTarget.focus({ preventScroll: true });
      selectObject(null);
      setInCanvasPlayId(null);
      setActiveCommentId(null);
      setEditingCommentId(null);
      setDraftPin(null);
      setEditingSticky(null);
      setEditingArtboardTitleId(null);
      setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      e.currentTarget.setPointerCapture(e.pointerId);
      startGesture({ type: 'marquee', pointerId: e.pointerId, x1: pt.x, y1: pt.y });
    }
  };

  // Enter Single-Artboard Fullscreen Play Mode
  const enterFullScreenPlay = useCallback(
    (abId: string) => {
      rememberCanvas();
      setPlayTrail([]);
      setSingleArtboardId(abId);
      setSingleInteractMode('play');
      setSingleZoomOverride(null);
      setViewMode('single');
      setInCanvasPlayId(null);
      setInspectingArtboardId(null);
      setInnerElement(null);
      setPlayMenuArtboardId(null);
      selectObject({ kind: 'artboard', id: abId });
    },
    [rememberCanvas, selectObject],
  );

  const playOnCanvas = (abId: string) => {
    rememberCanvas();
    setPlayTrail([]);
    setInCanvasPlayId(abId);
    setInspectingArtboardId(null);
    setInnerElement(null);
  };

  // Enter Direct In-Canvas DOM Inspect Mode on an Artboard
  const enterInspectArtboard = useCallback(
    (abId: string, openInspectorPanel = false) => {
      selectObject({ kind: 'artboard', id: abId });
      setInCanvasPlayId(null);
      setInspectingArtboardId(abId);
      if (openInspectorPanel) {
        setInspectorOpen(true);
        setInspectorTab('properties');
      }
      if (viewMode === 'single') {
        setSingleArtboardId(abId);
        setSingleInteractMode('inspect');
      }
    },
    [selectObject, viewMode],
  );

  const handlePrototypeNavigate = useCallback(
    (targetArtboardId: string, back = false) => {
      const target = routeBoards.find(a => a.id === targetArtboardId);
      if (!target) { onShowToast?.(t("Broken or hidden prototype target")); return; }
      const current = viewMode === 'single' ? singleArtboardId : inCanvasPlayId;
      setPlayTrail(prev => back ? prev.slice(0,-1) : current ? [...prev.slice(-99), current] : prev);
      if (viewMode === 'single' || !visibleBoards.some(a => a.id === target.id)) {
        setViewMode('single');
        setSingleInteractMode('play');
        setInCanvasPlayId(null);
        setSingleArtboardId(target.id);
        selectObject({ kind: 'artboard', id: target.id });
      } else {
        setInCanvasPlayId(target.id);
        selectObject({ kind: 'artboard', id: target.id });
        zoomToArtboard(target.id);
      }
      onShowToast?.(t("Prototype → {0}", target.title));
    },
    [onShowToast, selectObject, viewMode, zoomToArtboard, routeBoards, visibleBoards, singleArtboardId, inCanvasPlayId],
  );

  const pageExportBoards = project.artboards.filter(board => !board.hidden);
  const selectedExportIds = viewMode === 'single' && activeSingleArtboard
    ? [activeSingleArtboard.id]
    : pageExportBoards.filter(board => multiSelectedIds.includes(board.id) || selection?.id === board.id).map(board => board.id);
  const exportMenuItems = (ab: ArtboardItem): MenuEntry[] => {
    const width = Math.max(1, Math.round(ab.width));
    const linked = linkedAssetCount(ab.html);
    return [
      ...([1, 2] as const).map(scale => ({
        label: `PNG ${scale}×`,
        description: t('{0} px wide, full length', width * scale),
        onSelect: () => { void onExportArtboard(ab, 'png', scale); },
      })),
      { label: 'PDF', description: t("Paginated onto A4 pages (.pdf)"), onSelect: () => { void onExportArtboard(ab, 'pdf'); } },
      { label: 'HTML', description: ab.html.includes('data-dc-missing-image') ? t("Missing images · Check Properties")
        : linked ? t("{0} linked assets excluded", linked) : t("HTML with embedded assets (.zip)"), onSelect: () => { void onExportArtboard(ab, 'html-zip'); } },
    ];
  };

  const openComments = project.comments.filter((c) => !c.resolved);
  const pinCounts = new Map<string, number>();
  const measuredPin = (c: CanvasComment) => c.artboardId && c.selector
    ? commentPositions[c.artboardId]?.find(p => p.id === c.id) : undefined;
  const targetChanged = (c: CanvasComment) => Boolean(c.detached ||
    ((c.artboardId || c.layerId) && !commentTarget(activePage, c)) || measuredPin(c)?.point === null);
  const commentBindings = (board: ArtboardItem) => ({
    commentTargets: project.comments.flatMap(c => c.artboardId === board.id && c.selector && !c.detached
      ? [{ id: c.id, selector: c.selector, tagName: c.tagName }] : []),
    onCommentPositions: (positions: CommentPosition[]) =>
      setCommentPositions(prev => ({ ...prev, [board.id]: positions })),
    onHtmlEdited: (html: string, group: number | undefined, positions: CommentPosition[]) => {
      const changes = new Map(positions.map(p => [p.id, p]));
      commitChange(prev => ({
        ...prev,
        artboards: prev.artboards.map(a => a.id === board.id ? { ...a, html } : a),
        comments: prev.comments.map(c => {
          const p = changes.get(c.id);
          if (!p || c.artboardId !== board.id || !c.selector) return c;
          return p.point ? { ...c, selector: p.selector, offset: p.point } : { ...c, detached: true };
        }),
      }), group ?? null);
    },
  });
  const reattachComment = (cmt: CanvasComment) => {
    if (!selection) return;
    const target = layers.find(l => l.data.id === selection.id);
    if (!target) return;
    const board = target.kind === 'artboard' ? target.data : undefined;
    const el = board && innerElement;
    const k = viewMode === 'single' && singleLayout ? singleLayout.frameW / singleLayout.natW : 1;
    const offset = el ? {
      x: (el.rect.left + el.rect.width / 2) / k, y: (el.rect.top + el.rect.height / 2) / k,
    } : {
      x: 'width' in target.data ? target.data.width / 2 : 0,
      y: 'height' in target.data ? (target.data.height ?? 0) / 2 : 0,
    };
    commitChange(prev => ({
      ...prev,
      comments: prev.comments.map(c => c.id === cmt.id ? {
        ...c, offset, artboardId: board?.id, layerId: board ? undefined : selection.id,
        selector: el?.selector, tagName: el?.tagName, elementText: el?.text.trim().slice(0, 200),
        delivery: undefined, detached: undefined,
      } : c),
    }));
    setOpenMenu(null);
    setViewMode('canvas');
    setActiveCommentId(cmt.id);
  };

  const saveCommentEdit = (id: string) => {
    const text = editingCommentDraft.trim();
    if (text && project.comments.some(c => c.id === id && text !== c.text)) {
      commitChange(prev => ({
        ...prev, comments: prev.comments.map(c => c.id === id ? { ...c, text, delivery: undefined } : c),
      }));
    }
    setEditingCommentId(null);
  };

  const copyTextHonest = async (text: string, successToast: string, formats?: ClipboardFormats): Promise<boolean> => {
    const ok = await (onCopyText ?? writeBrowserClipboard)(text, formats);
    onShowToast?.(ok ? successToast : t("Copy failed. Check clipboard access."));
    return ok;
  };

  const copySvg = async (items: CopiedObject[], selectors?: string[]) => {
    const build = async () => {
      const boards = new Map<string,string>();
      for (const {kind, data} of items) {
        if (kind !== 'artboard') continue;
        // The playing document can run author code. Never ask it for clipboard data.
        const actions = multiActions.get(data.id)?.current ??
          (items.length === 1 || selection?.id === data.id ? liveActionsRef.current : null);
        let svg = inCanvasPlayId !== data.id ? await actions?.renderSvg(!selectors) : null;
        if (!svg) svg = await previewTools.svg(data, selectors && exportSelectionSelector(selectors));
        boards.set(data.id, svg);
      }
      const svg = canvasClipSvg({kind:'objects', items, center:{x:0,y:0}}, boards);
      if (!svg) throw Error(t("No graphic to copy in this layer"));
      if (new Blob([svg]).size > 32 * 1024 * 1024) throw Error(t("SVG too large. Copy fewer layers."));
      return svg;
    };
    try {
      onShowToast?.(t("Copying {0}…", "SVG"), 15000);
      const result = await copySvgSource(build(), onCopyText);
      // Keep the last successful SVG for hosts that allow writes but deny reads.
      if (result) clipboard.current = result;
      if (!result) onShowToast?.(t("Copy failed. Check clipboard access."));
      else if (result.includes('data-dc-raster="full"')) onShowToast?.(t("Copied SVG with a flattened image"), 4000);
      else if (result.includes('<image ')) onShowToast?.(t("Copied SVG with embedded images"), 4000);
      else onShowToast?.(t("Copied SVG source"));
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : t("Copy failed"), 4000);
    }
  };

  function copyLocalEditLink(artboardId?: string) {
    if (!browserUrl && !window.__DC_BRIDGE__) {
      onShowToast?.(t("No local edit link available. Reopen the canvas from chat."));
      return;
    }
    const url = new URL(browserUrl || window.location.href);
    url.hash = '';
    url.searchParams.set('project', project.id);
    url.searchParams.set('page', activePageId);
    if (artboardId) url.searchParams.set('artboard', artboardId);
    else url.searchParams.delete('artboard');
    void copyTextHonest(url.href, artboardId
      ? t("Local artboard edit link copied. Do not share.")
      : t("Local page edit link copied. Do not share."));
  }

  const updateComment = (item: ReviewItem, next?: CanvasComment) => commitChange(prev =>
    changeComments(prev, ({ pageId, comment }) => pageId === item.pageId && comment.id === item.comment.id ? next : comment));
  const threadActions = {
    onCompare: (view: ReviewPanel) => { setActiveCommentId(null); setOpenMenu(null); setReviewPanel(view); },
    onReply: (item: ReviewItem, text: string) => updateComment(item, {
      ...item.comment, replies: [...(item.comment.replies ?? []), { id: crypto.randomUUID(), by: 'person', text, at: new Date().toISOString() }],
    }),
  };
  const pinKey = draftPin && commentDraftKey(project, draftPin.artboardId, draftPin.element?.selector, draftPin.layerId);
  const submitDraftComment = () => {
    if (!draftPin || !draftCommentText.trim()) return;
    const nextNum = project.comments.reduce((m, c) => Math.max(m, c.number), 0) + 1;
    const created: CanvasComment = {
      id: `cmt-${Date.now()}`,
      number: nextNum,
      artboardId: draftPin.artboardId,
      layerId: draftPin.layerId,
      ...draftPin.element,
      text: draftCommentText.trim(),
      author: 'You',
      createdAt: 'Just now',
      resolved: false,
      canvasX: draftPin.x,
      canvasY: draftPin.y,
    };
    commitChange((prev) => ({
      ...prev,
      comments: [...prev.comments, created],
    }));
    if (sendCommentImmediately && canSendMessage) {
      onSendCommentToAgent(created);
    }
    if (pinKey) draftText(commentDrafts.current, pinKey, '');
    setDraftPin(null);
    setDraftCommentText('');
  };

  const visibleCount = project.artboards.filter(a => !a.hidden).length;
  const toolsButton = <button title={t('Canvas tools')} aria-label={t('Canvas tools')} aria-haspopup="dialog"
    className="h-7 flex items-center gap-2 rounded-md px-1.5 text-xs text-[#5E5D59] hover:bg-[#F3F2EC] cursor-pointer"
    onClick={() => openCommand('find')}><Command size={15}/>{containerWidth < 480 && t('Canvas tools')}</button>;
  const locateLayer = (id: string, selector?: string) => {
    openCommand(null);
    const layer = canvasLayers(projectRef.current).find(item => item.data.id === id);
    if (!layer) return;
    selectObject({ kind: layer.kind, id });
    const { data } = layer;
    zoomToBounds({ x:data.x, y:data.y, width:'width' in data ? data.width : 300, height:'height' in data ? data.height ?? 140 : 64 }, 1.15);
    if (selector && layer.kind === 'artboard') {
      setInspectingArtboardId(id);
      requestAnimationFrame(() => liveActionsRef.current?.selectBySelector(selector));
    }
  };
  const invZoom = 1 / Math.max(0.12, zoom);
  const isPlayingAnyOnCanvas = viewMode === 'canvas' && Boolean(inCanvasPlayId);
  const projectName = project.canvasTitle || project.title;
  const needsLink = chatProjectId !== undefined && chatProjectId !== project.id;
  const chatProject = needsLink && projectList?.find(p => p.id === chatProjectId);
  const chatName = chatProject && (chatProject.canvasTitle || chatProject.title);
  // Many projects still have the default name. Distinguish those before relinking.
  const sameName = chatName === projectName;
  const chatLabel = chatProjectId
    ? t("Chat uses {0}", sameName ? `${chatName} · ${chatProjectId.slice(-6)}` : chatName || chatProjectId)
    : t("No project linked to this chat");

  return (
    <CanvasTheme.Provider value={pageTheme}><div
      ref={rootRef}
      data-delete-inner={deleteTarget && innerElement ? '' : undefined}
      data-canvas-popup={openMenu || exportFormat || draftPin || (activeCommentId && openComments.some(c => c.id === activeCommentId)) ? '' : undefined}
      onKeyDownCapture={e => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) e.stopPropagation();
      }}
      onPointerDownCapture={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const slider = (e.target as Element).closest('input[type="range"], [role="slider"]');
        sliderGesture.current = slider ? { id: ++nextEditGroup.current, pointer: e.pointerId } : null;
      }}
      className="design-canvas-shell h-full w-full flex flex-col bg-[#ECECEB] select-none overflow-hidden relative"
    >
      <div role="status" aria-atomic="true" className="sr-only">
        {innerElement?.isGroup ? t("Group, “{0}” selected", innerElement.text.trim().replace(/\s+/g, ' ').slice(0, 64)) : ''}
      </div>
      {/* 1. Minimal Top Title Header Bar */}
      <header ref={node => { if (node) node.inert = !!exportFormat; }} className="h-[44px] shrink-0 px-3 bg-[#FFFFFF] border-b border-[#141413]/[0.08] flex items-center justify-between gap-2 z-30">
        <div className="relative flex items-center gap-1.5 min-w-0">
          <button
            aria-label={t("Project menu")} aria-expanded={openMenu === 'project'}
            aria-describedby={needsLink ? 'project-link-status' : undefined}
            title={needsLink ? chatLabel : undefined}
            onClick={() => { setPreviewProjectId(project.id); setOpenMenu(openMenu === 'project' ? null : 'project'); }}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[#F3F2EC] transition-colors cursor-pointer min-w-0 max-w-[300px]"
          >
            <span className="min-w-0 text-left">
              <span className="block text-[13px] font-medium text-[#141413] truncate">{projectName}</span>
              {needsLink && <span id="project-link-status" className="block truncate text-[11px] leading-3 text-[#985100]">{chatLabel}</span>}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#8C8A82] shrink-0" />
          </button>
          {!isCompactPane && <span title={t("Current Open Design version")} className="shrink-0 text-[11px] tabular-nums text-[#76746D]">v{RELEASE_VERSION}</span>}

          {openMenu === 'project' && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute left-0 top-full mt-1.5 w-[264px] max-h-[calc(100vh-60px)] overflow-y-auto studio-scroll bg-white border border-[#141413]/[0.10] rounded-xl shadow-[0_14px_38px_-10px_rgba(20,20,19,0.22)] p-1.5 z-50 animate-fade-in"
            >
              <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#706E68] flex justify-between">
                {t("Open Design projects")} <span>v{RELEASE_VERSION}</span>
              </div>
              <div role="img" aria-label={cover ? t("Project thumbnail · {0}", cover.title) : t("Project thumbnail")} className="h-[110px] flex justify-center overflow-hidden pointer-events-none rounded-md bg-[#F3F2EC] mb-1">
                {cover && (() => {
                  const ratio = Math.min(246 / cover.width, 110 / cover.height);
                  return <div ref={node => { if (node) node.inert = true; }} style={{ width: cover.width * ratio, height: cover.height * ratio }} className="overflow-hidden shrink-0">
                    <ArtboardThumb key={cover.id} html={cover.html} width={cover.width * ratio} height={cover.height * ratio} virtualWidth={cover.width} interactive={false} />
                  </div>;
                })()}
              </div>
              <LanguagePicker />
              {containerWidth < 480 && toolsButton}
              <div className="my-1 border-y border-black/10 py-1">
                {(Object.keys(reviewTabs) as ReviewPanel['tab'][]).map(tab => <button
                  key={tab} type="button" data-review-panel={tab} className="block w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#f5f4ef] cursor-pointer"
                  aria-haspopup="dialog" onClick={() => { setReviewPanel({ tab }); setOpenMenu(null); }}>
                  {t(reviewTabs[tab])}
                </button>)}
              </div>
              {needsLink ? (
                <div className="my-1 rounded-lg bg-[#FFF5E5] px-2.5 py-2 text-[12px] leading-4 text-[#75400A]">
                  <p className="truncate font-medium" title={projectName}>{t("Viewing {0}", sameName ? `${projectName} · ${project.id.slice(-6)}` : projectName)}</p>
                  <p className="truncate" title={chatLabel}>{chatLabel}</p>
                  <button type="button" disabled={!onLinkProject} onClick={onLinkProject}
                    className="mt-1.5 rounded-md border border-black/10 bg-white px-2 py-1 font-medium cursor-pointer hover:bg-[#FFFCF8] disabled:opacity-50">
                    {t("Link this project to the current chat")}
                  </button>
                </div>
              ) : chatProjectId ? (
                <p className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-[#386444]"><Check size={15}/>{t("Linked to this chat")}</p>
              ) : (
                <button type="button" onClick={() => { void copyTextHonest(`projectId: ${project.id}`, t("Paste the project ID into your chat to use this project.")); }}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-xs text-[#494844] hover:bg-[#F5F4F0] rounded-lg cursor-pointer">
                  <Hash size={15}/>{t("Copy project ID for chat")}
                </button>
              )}
              {projectList && projectList.length > 0 ? (
                projectList.map((p) => (
                  <button
                    key={p.id}
                    data-project-id={p.id}
                    onPointerEnter={() => setPreviewProjectId(p.id)}
                    onFocus={() => setPreviewProjectId(p.id)}
                    onClick={() => {
                      onSelectProjectId?.(p.id);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between gap-2 cursor-pointer ${
                      p.id === project.id
                        ? 'bg-[#F4F3EE] font-medium text-[#141413]'
                        : 'text-[#5E5D59] hover:bg-[#F8F7F4]'
                    }`}
                  >
                    <span className="truncate">{p.canvasTitle || p.title}</span>
                    {needsLink && p.id === chatProjectId && <MessageSquare size={13} className="ml-auto shrink-0 text-[#985100]" aria-label={chatLabel} />}
                    <span className="text-[10.5px] font-mono-code text-[#8C8A82] shrink-0">
                      {p.artboardCount}
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-2.5 py-1.5 text-[12px] text-[#5E5D59] truncate">
                  {project.title}
                </div>
              )}
              {onCreateProject && (
                <>
                  <div className="my-1 border-t border-[#141413]/[0.07]" />
                  <StartProject onCreate={kind => { setOpenMenu(null); onCreateProject(kind); }} />
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {containerWidth >= 480 && toolsButton}
          {updateNotice}
          {onOpenFeedback && (
            <button type="button" data-action="feedback" title={t("Send feedback")} aria-haspopup="dialog" onClick={() => { setOpenMenu(null); onOpenFeedback(); }}
              className="h-7 inline-flex items-center gap-1 rounded-lg px-1.5 text-[12px] font-medium text-[#5E5D59] hover:text-[#141413] hover:bg-[#F3F2EC] active:bg-[#EAE9E3] cursor-pointer">
              <MessageSquareWarning size={14} strokeWidth={1.75} /> {!isCompactPane && t("Feedback")}
            </button>
          )}
          <button
            title={t("Share and export")}
            aria-expanded={openMenu === 'share'}
            onClick={() => setOpenMenu(openMenu === 'share' ? null : 'share')}
            className={`h-[28px] px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              openMenu === 'share'
                ? 'bg-[#141413] text-white border-[#141413]'
                : 'border-[#141413]/[0.10] bg-white hover:bg-[#F5F4F0] text-[#141413]'
            }`}
          >
            <Share className="w-3.5 h-3.5" strokeWidth={1.75} />
            {!isCompactPane && <span>{t("Share")}</span>}
          </button>

          <button
            onClick={() => { setReviewList(undefined); setReviewReturn(undefined); setOpenMenu(openMenu === 'comments' ? null : 'comments'); }}
            title={t("Show all comments")}
            className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              openMenu === 'comments'
                ? 'bg-[#141413] text-white'
                : 'text-[#5E5D59] hover:text-[#141413] hover:bg-[#F3F2EC]'
            }`}
          >
            <MessageSquare className="w-[14.5px] h-[14.5px]" strokeWidth={1.75} />
            {openComments.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#2563EB] text-white text-[9px] font-semibold flex items-center justify-center">
                {openComments.length}
              </span>
            )}
          </button>
        </div>
      </header>
      {command && <CanvasCommands command={command} setCommand={openCommand} focus={commandFocus}
        project={project} selected={selectedObjects().map(item => item.data.id)} inner={innerElement?.selector}
        content={textContent} locate={locateLayer} play={id => { openCommand(null); enterFullScreenPlay(id); }}
        copy={text => { void copyTextHonest(text, t('Copied CSV')); }}
        commit={(next, focusId, message) => {
          openCommand(null);
          commitChange(prev => ({ ...next, revision: prev.revision }));
          if (next.activePageId !== project.activePageId) selectObject(null);
          else if (focusId) requestAnimationFrame(() => locateLayer(focusId));
          if (message) onShowToast?.(message);
        }} />}
      {deleteTarget && <div role="status" className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 bg-red-800 text-white text-xs py-2 px-3 rounded-lg z-50">{t('Release to delete. Esc cancels.')}</div>}

      {/* Share/Export 2-Tab Popover & All Comments Drawer */}
      {openMenu === 'share' && (
        <ShareExportPopover
          key={project.id}
          title={project.canvasTitle || project.title}
          projectId={project.id}
          boardCount={getProjectPages(project).reduce((n, page) => n + page.artboards.filter(ab => !ab.hidden).length, 0)}
          onClose={() => setOpenMenu(null)}
          onCopyPreviewLink={onCopyPreviewLink}
          reviewHtml={() => buildSharePreview(project, true)}
          hasPageArtboards={pageExportBoards.length > 0}
          onExport={format => {
            if (format === 'png' || format === 'pdf' || format === 'delivery') setExportFormat(format);
            else onExportShare(format);
          }}
        />
      )}

      {reviewPanel && <ProjectReview request={reviewPanel} project={project} selected={selectedExportIds}
        history={onHistory} copyText={onCopyText ?? writeBrowserClipboard} onExit={() => setReviewPanel(undefined)}
        onOpenCopy={id => onSelectProjectId?.(id)}
        onSetGuard={aiGuard => commitChange(prev => ({ ...prev, aiGuard }))}/>}
      {openMenu === 'comments' && (
        <AllCommentsDrawer project={project} previous={reviewList}
          onClose={() => setOpenMenu(null)}
          onJump={(item, list) => {
            setViewMode('canvas');
            setOpenMenu(null);
            setReviewReturn({ pageId: activePageId, zoom, pan, list });
            setReviewJump(item);
            if (item.pageId !== activePageId) onReplaceProject(prev => switchProjectPage(prev, item.pageId));
          }}
          onSend={canSendMessage ? onSendCommentToAgent : undefined}
          onCopy={text => copyTextHonest(text, t('Copied request'))}
          onChangeComment={updateComment}
          targetChanged={targetChanged}
          onReattach={selection && !showMultiSelection && (innerElement?.selectors.length ?? 0) <= 1 &&
            layers.some(l => l.data.id === selection.id) ? reattachComment : undefined}
          {...threadActions}
        />
      )}
      {reviewReturn && !openMenu && <button type="button" className="absolute left-4 bottom-4 z-40 px-3 py-2 text-xs bg-white border border-black/10 rounded-full shadow-md cursor-pointer"
        onClick={() => {
          setViewMode('canvas');
          setActiveCommentId(null);
          setReviewJump({ pageId: reviewReturn.pageId });
          if (reviewReturn.pageId !== activePageId) onReplaceProject(prev => switchProjectPage(prev, reviewReturn.pageId));
        }}>{t('Back to comments')}</button>}

      {exportFormat && <ExportBoardPicker
        boards={pageExportBoards} pageName={activePage.name} selectedIds={selectedExportIds} format={exportFormat}
        onCancel={() => setExportFormat(null)}
        pages={previewTools.pages} onExport={(chosen, scale, paper) => { onExportBoards(exportFormat, chosen, scale, paper); setExportFormat(null); }}
      />}
      {/* 2. Main Split Area: Canvas Stage + Docked Right 3-Tab Inspector */}
      <div ref={node => { if (node) node.inert = !!exportFormat; }} className={`flex-1 min-h-0 flex relative overflow-hidden ${exportFormat ? 'invisible' : ''}`}>
        <div
          className="flex-1 min-w-0 h-full relative flex flex-col overflow-hidden canvas-matte-surface"
        >
          {/* Floating Dual-Capsule Toolbar (exact match to top_pill_full / top_pill_left / single_pill_left & right!) */}
          <div
            data-canvas-toolbar=""
            style={viewMode === 'single' ? { paddingRight: overlayInset } : { right: overlayInset }}
            className={
              viewMode === 'single'
                ? 'shrink-0 px-3 py-2 bg-[#ECECEB] flex flex-wrap items-center justify-between gap-1.5 z-20'
                : `absolute top-3 left-3 right-3 z-20 flex ${isTightToolbar ? 'flex-wrap' : 'flex-nowrap'} items-center justify-between gap-1.5 pointer-events-none`
            }
          >
            {/* TOP-LEFT CAPSULE: [N Page 1 v] [⊞ ▢] | [Select ▸] [Hand ✋] [T] [#] [Sticky] [Draw ✎] [Shape □v] (NO Comment icon!) */}
            <div className="relative pointer-events-auto flex items-center bg-[#FFFFFF]/96 backdrop-blur border border-[#141413]/[0.08] shadow-[0_2px_10px_rgba(20,20,19,0.06),0_1px_2px_rgba(20,20,19,0.04)] rounded-full px-1.5 py-1 gap-0.5 max-w-full">
              {viewMode === 'canvas' && tool === 'draw' && (
                <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={6}>
                  <DrawingOptions width={inkWidth} style={inkStyle} onWidth={setInkWidth} onStyle={setInkStyle} />
                </ScreenOverlay>
              )}
              {/* Pages / Single Artboard Switcher */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu(openMenu === 'pages' ? null : 'pages')}
                  className="h-7 px-2.5 rounded-full hover:bg-[#F3F2EC] text-[12px] font-medium text-[#141413] inline-flex items-center gap-1.5 cursor-pointer max-w-[165px]"
                >
                  {viewMode === 'single' && activeSingleArtboard ? (
                    <span className="truncate">{activeSingleArtboard.title}</span>
                  ) : (
                    <>
                      {pages.length > 1 && (
                        <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#ECEBE6] text-[#5E5D59] text-[10px] font-mono-code inline-flex items-center justify-center">
                          {pages.length}
                        </span>
                      )}
                      <span className="truncate">{activePage.name}</span>
                    </>
                  )}
                  <ChevronDown className="w-3 h-3 text-[#8C8A82] shrink-0" />
                </button>

                {openMenu === 'pages' && (
                  <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={6} onClose={() => setOpenMenu(null)}
                    width={214} className="overflow-y-auto studio-scroll bg-white border border-black/10 rounded-xl shadow-xl p-1.5 text-[12px]">
                    {viewMode === 'single' ? (
                      <>
                        <div className="px-2 py-1 text-[10.5px] font-medium text-[#8C8A82]">
                          {t("Switch preview artboard")}
                        </div>
                        {visibleBoards.map((ab) => (
                          <button
                            key={ab.id}
                            onClick={() => {
                              setSingleArtboardId(ab.id);
                              selectObject({ kind: 'artboard', id: ab.id });
                              setOpenMenu(null);
                            }}
                            className={`w-full text-left px-2 py-1.5 rounded-lg text-[12px] flex items-center justify-between cursor-pointer ${
                              activeSingleArtboard?.id === ab.id
                                ? 'bg-[#F4F3EE] font-medium text-[#141413]'
                                : 'text-[#5E5D59] hover:bg-[#F8F7F4]'
                            }`}
                          >
                            <span className="truncate">{ab.title}</span>
                            {activeSingleArtboard?.id === ab.id && (
                              <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                            )}
                          </button>
                        ))}
                      </>
                    ) : (
                      <>
                        {pages.map((pg) => {
                          const isCurrent = pg.id === activePageId;
                          return (
                            <div
                              key={pg.id}
                              className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-[12px] ${
                                isCurrent
                                  ? 'bg-[#F4F3EE] font-medium text-[#141413]'
                                  : 'text-[#5E5D59] hover:bg-[#F8F7F4]'
                              }`}
                            >
                              {renamingPageId === pg.id ? (
                                <RenameInput
                                  label={t("Rename page")}
                                  name={pg.name}
                                  onFinish={next => {
                                    setRenamingPageId(null);
                                    if (next) commitChange(prev => renameProjectPage(prev, pg.id, next));
                                  }}
                                  className="w-full bg-white border border-[#2563EB] rounded px-1 text-[12px] outline-none"
                                />
                              ) : (
                                <button
                                  onClick={() => {
                                    if (activePageId !== pg.id) onReplaceProject((prev) => switchProjectPage(prev, pg.id));
                                    setOpenMenu(null);
                                  }}
                                  onDoubleClick={() => setRenamingPageId(pg.id)}
                                  className="flex-1 text-left truncate cursor-pointer"
                                >
                                  {pg.name}
                                </button>
                              )}
                              <div className="flex items-center gap-0.5 shrink-0">
                                {isCurrent && <Check className="w-3.5 h-3.5 text-[#2563EB]" />}
                                <button
                                  title={t("Rename page")}
                                  onClick={() => setRenamingPageId(pg.id)}
                                  className="w-5 h-5 rounded hover:bg-black/[0.06] text-[#8C8A82] flex items-center justify-center cursor-pointer"
                                >
                                  <MoreHorizontal className="w-3 h-3" />
                                </button>
                                {pages.length > 1 && (
                                  <button
                                    title={t("Delete page")}
                                    onClick={() => {
                                      commitChange((prev) => deleteProjectPage(prev, pg.id));
                                      setOpenMenu(null);
                                    }}
                                    className="w-5 h-5 rounded hover:bg-[#B84A39]/10 text-[#8C8A82] hover:text-[#B84A39] flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        <div className="my-1 border-t border-[#141413]/[0.07]" />
                        <button
                          onClick={() => {
                            commitChange((prev) => addProjectPage(prev));
                            setOpenMenu(null);
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg text-[12px] text-[#141413] hover:bg-[#F5F4F0] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#73716A]" />
                          <span>{t("New page")}</span>
                        </button>
                      </>
                    )}
                  </ScreenOverlay>
                )}
              </div>

              {/* View Mode Switcher: ⊞ Multi-Artboard Whiteboard vs ▢ Single Artboard Focus */}
              <div className="flex items-center bg-[#F3F2EC] p-[2px] rounded-full ml-0.5">
                <button
                  title={t("View all artboards")}
                  onClick={returnToCanvas}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'canvas'
                      ? 'bg-white text-[#141413] shadow-2xs'
                      : 'text-[#8C8A82] hover:text-[#141413]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
                <button
                  title={t("Focus on one artboard")}
                  disabled={!visibleBoards.length}
                  onClick={() => {
                    const targetId =
                      visibleBoards.find(ab => selection?.kind === 'artboard' && ab.id === selection.id)?.id ||
                      activeSingleArtboard?.id;
                    if (targetId) enterFullScreenPlay(targetId);
                  }}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'single'
                      ? 'bg-white text-[#141413] shadow-2xs'
                      : 'text-[#8C8A82] hover:text-[#141413]'
                  }`}
                >
                  <Square className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>

              {/* Edit Tools: cleanly hidden while Play on canvas is running */}
              {!isPlayingAnyOnCanvas && !externalPreview && (
                <>
                  <span className="w-[1px] h-4 bg-[#141413]/[0.09] mx-0.5" />

                  <PillIconBtn
                    title={t("Select or edit (V)")}
                    active={
                      viewMode === 'single'
                        ? singleInteractMode === 'inspect'
                        : tool === 'select'
                    }
                    accentBlue
                    onClick={() => {
                      if (viewMode === 'single') {
                        setSingleInteractMode((m) => (m === 'play' ? 'inspect' : 'play'));
                      } else {
                        setTool('select');
                      }
                    }}
                  >
                    <MousePointer2
                      className="w-[14px] h-[14px]"
                      strokeWidth={1.8}
                      fill={
                        (viewMode === 'single'
                          ? singleInteractMode === 'inspect'
                          : tool === 'select')
                          ? 'currentColor'
                          : 'none'
                      }
                    />
                  </PillIconBtn>

                  <PillIconBtn
                    title={t("Pan (H or hold Space and drag)")}
                    active={viewMode === 'canvas' && tool === 'hand'}
                    onClick={() => {
                      setViewMode('canvas');
                      setTool('hand');
                    }}
                  >
                    <Hand className="w-[14px] h-[14px]" strokeWidth={1.75} />
                  </PillIconBtn>

                  <PillIconBtn
                    title={t("Add text (T)")}
                    active={tool === 'text'}
                    onClick={() => {
                      setViewMode('canvas');
                      setTool('text');
                    }}
                  >
                    <Type className="w-[14px] h-[14px]" strokeWidth={1.8} />
                  </PillIconBtn>

                  <PillIconBtn
                    title={t("New artboard (A)")}
                    active={tool === 'frame'}
                    onClick={() => {
                      setViewMode('canvas');
                      setTool('frame');
                    }}
                  >
                    <Hash className="w-[14px] h-[14px]" strokeWidth={1.8} />
                  </PillIconBtn>

                  <PillIconBtn
                    title={t("Add sticky note (S)")}
                    active={tool === 'sticky'}
                    onClick={() => {
                      setViewMode('canvas');
                      setTool('sticky');
                    }}
                  >
                    <StickyNote className="w-[14px] h-[14px]" strokeWidth={1.75} />
                  </PillIconBtn>

                  <PillIconBtn
                    title={t("Pencil (P)")}
                    accentBlue
                    active={tool === 'draw'}
                    onClick={() => {
                      setViewMode('canvas');
                      setTool('draw');
                    }}
                  >
                    <Pencil className="w-[14px] h-[14px]" strokeWidth={1.75} />
                  </PillIconBtn>

                  <div className="relative flex items-center">
                    <button
                      type="button"
                      aria-label={shapeName(shapeKind)}
                      aria-pressed={tool === 'shape'}
                      title={({ rectangle: t("Rectangle (R)"), ellipse: t("Oval (O)"), line: t("Line (L)"), arrow: t("Arrow (⇧L)") })[shapeKind]}
                      onClick={() => {
                        setOpenMenu(null);
                        setViewMode('canvas');
                        setTool('shape');
                      }}
                      className="h-7 w-6 rounded-l-md inline-flex items-center justify-center text-[#5E5D59] hover:bg-[#F3F2EC] aria-pressed:bg-[#E7EEF9] aria-pressed:text-[#215AA2] cursor-pointer"
                    >
                      {shapeKind === 'ellipse' ? (
                        <Circle className="w-[13.5px] h-[13.5px]" strokeWidth={1.75} />
                      ) : shapeKind === 'arrow' ? (
                        <ArrowUpRight className="w-[13.5px] h-[13.5px]" strokeWidth={1.8} />
                      ) : shapeKind === 'line' ? (
                        <Minus className="w-[13.5px] h-[13.5px]" strokeWidth={1.8} />
                      ) : (
                        <Square className="w-[13.5px] h-[13.5px]" strokeWidth={1.75} />
                      )}
                    </button>
                    <button type="button" title={t("Shapes (R / O / L / ⇧L)")} aria-label={t("More shapes")}
                      aria-haspopup="menu" aria-expanded={openMenu === 'shape'}
                      onClick={() => setOpenMenu(openMenu === 'shape' ? null : 'shape')}
                      className="h-7 w-4 rounded-r-md grid place-items-center text-[#5E5D59] hover:bg-[#F3F2EC] aria-expanded:bg-[#F3F2EC] cursor-pointer">
                      <ChevronDown className="w-2.5 h-2.5" />
                    </button>

                    {openMenu === 'shape' && (
                      <ScreenOverlay anchorStyle={{ right: 0, top: '100%' }} placement="below" align="end" gap={6} onClose={() => setOpenMenu(null)}
                        width={156} className="overflow-y-auto studio-scroll bg-white border border-black/10 rounded-xl shadow-xl p-1.5 text-[12px]">
                        {(
                          [
                            { id: 'rectangle', label: t("Rectangle"), shortcut: 'R', icon: Square },
                            { id: 'ellipse', label: t("Oval"), shortcut: 'O', icon: Circle },
                            { id: 'arrow', label: t("Arrow"), shortcut: '⇧L', icon: ArrowUpRight },
                            { id: 'line', label: t("Line"), shortcut: 'L', icon: Minus },
                          ] as const
                        ).map((s) => {
                          const Icon = s.icon;
                          return (
                            <button
                              key={s.id}
                              onClick={() => {
                                setShapeKind(s.id);
                                setViewMode('canvas');
                                setTool('shape');
                                setOpenMenu(null);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                                shapeKind === s.id && tool === 'shape'
                                  ? 'bg-[#F4F3EE] font-medium text-[#141413]'
                                  : 'text-[#4A4945] hover:bg-[#F8F7F4]'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <Icon className="w-3.5 h-3.5 opacity-75" />
                                <span>{s.label}</span>
                              </span>
                              <span className="text-[11px] font-mono-code text-[#8C8A82]">
                                {s.shortcut}
                              </span>
                            </button>
                          );
                        })}
                        {(['section','table'] as const).map(action => <button key={action}
                          className="w-full px-2.5 py-1.5 text-left rounded-lg hover:bg-[#F8F7F4] cursor-pointer"
                          onClick={() => openCommand(action)}>{action === 'section' ? t('Section') : t('Table')}</button>)}
                      </ScreenOverlay>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* TOP-RIGHT CAPSULE: [Fill|Fit (Play only)] [↺] [▷ Prototypes] [🎛 Inspector] [38% v] */}
            <div className="pointer-events-auto flex items-center bg-[#FFFFFF]/96 backdrop-blur border border-[#141413]/[0.08] shadow-[0_2px_10px_rgba(20,20,19,0.06),0_1px_2px_rgba(20,20,19,0.04)] rounded-full px-1.5 py-1 gap-0.5">
              {viewMode === 'single' && (
                <>
                  {singleInteractMode === 'play' && (
                    <>
                      <div className="flex items-center bg-[#F3F2EC] p-[2px] rounded-full text-[11px] font-medium">
                        <button
                          onClick={() => {
                            setSingleZoomOverride(null);
                            setSingleFitMode('fill');
                          }}
                          className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                            singleFitMode === 'fill' && singleZoomOverride === null
                              ? 'bg-white text-[#141413] shadow-2xs'
                              : 'text-[#73716A]'
                          }`}
                        >
                          {t("Fill")}
                        </button>
                        <button
                          onClick={() => {
                            setSingleZoomOverride(null);
                            setSingleFitMode('fit');
                          }}
                          className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                            singleFitMode === 'fit' || singleZoomOverride !== null
                              ? 'bg-white text-[#141413] shadow-2xs'
                              : 'text-[#73716A]'
                          }`}
                        >
                          {t("Fit")}
                        </button>
                      </div>
                      <span className="w-[1px] h-4 bg-[#141413]/[0.09] mx-0.5" />
                    </>
                  )}

                  <button
                    onClick={() => setSingleReloadNonce((n) => n + 1)}
                    title={staticPreview ? t("Reload preview") : t("Reset prototype")}
                    className="w-7 h-7 rounded-md text-[#5E5D59] hover:bg-[#F3F2EC] hover:text-[#141413] flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {/* Prototypes Quick-Play Dropdown */}
              {playTrail.length > 0 && (viewMode === 'single' || inCanvasPlayId) &&
                <button title={t('Back one step')} aria-label={t('Back one step')} className="w-7 h-7 grid place-items-center rounded-md hover:bg-[#F3F2EC] cursor-pointer"
                  onClick={() => handlePrototypeNavigate(playTrail[playTrail.length - 1], true)}><ArrowLeft size={16}/></button>}
              <div className="relative">
                <button
                  title={t("Prototypes")}
                  disabled={!visibleBoards.length}
                  aria-expanded={openMenu === 'prototypes'}
                  onClick={() => setOpenMenu(openMenu === 'prototypes' ? null : 'prototypes')}
                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    openMenu === 'prototypes'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#5E5D59] hover:bg-[#F3F2EC] hover:text-[#141413]'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
                </button>

                {openMenu === 'prototypes' && (
                  <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={6} onClose={() => setOpenMenu(null)}
                    width={248} className="overflow-y-auto studio-scroll bg-white border border-black/10 rounded-xl shadow-xl p-1.5 text-[12px]">
                    <button className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#F5F4F0] cursor-pointer"
                      onClick={() => openCommand('routes')}>{t('Prototype routes')}</button>
                    {(['prototype', 'static'] as const).map(mode => {
                      const boards = previewGroups[mode];
                      if (!boards.length) return null;
                      const isPrototype = mode === 'prototype';
                      const label = isPrototype ? t("Run prototypes") : t("View static designs");
                      return (
                        <section key={mode} aria-label={label} className="not-first:mt-1 not-first:border-t border-black/10">
                          <h3 className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-[#73716A]">{label}</h3>
                          {boards.map(ab => {
                            const move = isPrototype ? t("Move {0} to static designs", ab.title) : t("Move {0} to prototypes", ab.title);
                            return (
                              <div key={ab.id} className="flex items-center gap-0.5">
                                <button
                                  title={ab.title}
                                  onClick={() => { enterFullScreenPlay(ab.id); setOpenMenu(null); }}
                                  className="flex-1 min-w-0 text-left px-2.5 py-1.5 rounded-lg text-[#141413] hover:bg-[#F5F4F0] truncate cursor-pointer"
                                >
                                  {ab.title}
                                </button>
                                <button
                                  title={move}
                                  aria-label={move}
                                  onClick={() => {
                                    const next = isPrototype ? 'static' : 'prototype';
                                    const previewMode = next === previewModeFor(ab.html) ? undefined : next;
                                    commitChange(prev => ({ ...prev, artboards: prev.artboards.map(board => board.id === ab.id ? { ...board, previewMode } : board) }));
                                  }}
                                  className="grid size-7 shrink-0 place-items-center rounded-lg text-[#73716A] hover:bg-[#F5F4F0] hover:text-[#141413] cursor-pointer"
                                >
                                  <ArrowUpDown size={14} />
                                </button>
                              </div>
                            );
                          })}
                        </section>
                      );
                    })}
                  </ScreenOverlay>
                )}
              </div>

              {/* Right 3-Tab Inspector Toggle */}
              <button
                title={t("Properties / Code / Tweaks")}
                disabled={!!externalPreview}
                aria-pressed={inspectorOpen}
                onClick={() => {
                  setInspectorOpen((v) => {
                    const next = !v;
                    if (next && viewMode === 'single') {
                      setSingleInteractMode('inspect');
                    }
                    return next;
                  });
                }}
                className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  inspectorOpen
                    ? 'bg-[#2563EB]/[0.13] text-[#2563EB]'
                    : 'text-[#5E5D59] hover:bg-[#F3F2EC] hover:text-[#141413]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.8} />
              </button>

              {/* Zoom Dropdown */}
              <div className="relative">
                <button
                  data-action="zoom" aria-label={t("Zoom, {0}%", zoomPercent)} aria-haspopup="menu" aria-expanded={openMenu === 'zoom'}
                  onClick={() => setOpenMenu(openMenu === 'zoom' ? null : 'zoom')}
                  className="h-7 px-2 rounded-full hover:bg-[#F3F2EC] text-[12px] font-mono-code font-medium text-[#141413] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>
                    {viewMode === 'single'
                      ? `${singleLayout?.pct ?? 100}%`
                      : `${Math.round(zoom * 100)}%`}
                  </span>
                  <ChevronDown className="w-3 h-3 text-[#8C8A82]" />
                </button>

                {openMenu === 'zoom' && (
                  <ScreenOverlay anchorStyle={{ right: 0, top: '100%' }} align="end" placement="below" gap={6} onClose={() => setOpenMenu(null)}>
                    <MenuSurface label={t("Zoom")} onClose={() => setOpenMenu(null)} items={[
                      { label: t("Zoom in"), shortcut: '⌘+', onSelect: () => changeZoom(1.2) },
                      { label: t("Zoom out"), shortcut: '⌘−', onSelect: () => changeZoom(1 / 1.2) },
                      { label: t("Fit artboards"), shortcut: '⇧1', onSelect: fitArtboards },
                      { label: t("Zoom to selection"), shortcut: '⇧2', disabled: !selection && !innerElement && !multiSelectedIds.length, onSelect: zoomToSelection },
                      { label: t("Next artboard"), shortcut: 'N', disabled: visibleCount < 2, onSelect: () => cycleArtboard(1) },
                      { label: t("Previous artboard"), shortcut: '⇧N', disabled: visibleCount < 2, onSelect: () => cycleArtboard(-1) },
                      { separator: true },
                      ...[25, 50, 75, 100, 150, 200].map(value => ({
                        label: value + '%', checked: value === zoomPercent, shortcut: value === 100 ? '⌘0' : undefined,
                        onSelect: () => zoomToLevel(value / 100),
                      })),
                      { separator: true },
                      { label: t("Object snapping"), shortcut: '⇧G', checked: showLayoutGuides, onSelect: () => setShowLayoutGuides(g => !g) },
                      { separator: true },
                      { label: t("Undo"), shortcut: '⌘Z', disabled: !canUndo, onSelect: handleUndo },
                      { label: t("Redo"), shortcut: '⇧⌘Z', disabled: !canRedo, onSelect: handleRedo },
                    ]} />
                  </ScreenOverlay>
                )}
              </div>

              {onToggleFullscreen && (
                <button
                  title={isFullscreen ? t("Exit full screen") : t("Full screen")}
                  aria-label={isFullscreen ? t("Exit full screen") : t("Full screen")}
                  onClick={onToggleFullscreen}
                  className="w-7 h-7 rounded-md flex items-center justify-center text-[#5E5D59] hover:bg-[#F3F2EC] hover:text-[#141413] transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* VIEW A: SINGLE-ARTBOARD FOCUS / FULLSCREEN PLAY MODE */}
          {viewMode === 'single' && activeSingleArtboard ? (
            <div
              ref={singleStageRef}
              data-single-stage="" tabIndex={-1}
              onPointerDown={() => {
                setOpenMenu(null);
                setContextMenu(null);
              }}
              className={`flex-1 min-h-0 flex items-center justify-center overflow-auto bg-[#ECECEB] ${
                singleLayout?.isFill ? 'p-0' : 'pt-1 pb-5 px-5'
              }`}
            >
              {singleLayout && (
                <div
                  style={{ width: singleLayout.frameW, height: singleLayout.frameH }}
                  className={`relative bg-white overflow-hidden shrink-0 transition-all duration-150 ${
                    singleLayout.isFill
                      ? 'border-t border-[#141413]/[0.08]'
                      : 'rounded-[10px] border border-[#141413]/[0.10] shadow-[0_18px_50px_-16px_rgba(20,20,19,0.22)]'
                  }`}
                >
                  <ArtboardThumb
                    key={activeSingleArtboard.id}
                    html={activeSingleArtboard.html}
                    historyVersion={historyVersion}
                    width={singleLayout.frameW}
                    height={singleLayout.frameH}
                    virtualWidth={singleLayout.isFill ? singleLayout.frameW : singleLayout.natW}
                    mode={singleInteractMode === 'play' && staticPreview ? 'thumbnail' : singleInteractMode}
                    showLineHandles={!scalingElement}
                    reloadNonce={singleReloadNonce}
                    onSelectInnerElement={setInnerElement}
                    onElementContextMenu={(x, y, info) => {
                      setInnerElement(info);
                      setContextMenu({ x, y, targetKind: 'element', targetId: activeSingleArtboard.id });
                    }}
                    onTheme={(theme) => setBoardThemes(prev => ({ ...prev, [activeSingleArtboard.id]: theme }))}
                    onDomTreeChange={(tree) =>
                      setDomTreeMap((m) => ({ ...m, [activeSingleArtboard.id]: tree }))
                    }
                    onNavigateArtboard={handlePrototypeNavigate}
                    {...commentBindings(activeSingleArtboard)}
                    onClipboardPaste={pasteSystemData}
                    actionsRef={liveActionsRef}
                  />

                  {singleInteractMode === 'inspect' && innerElement && (!innerElement.artboardLine || scalingElement) && (
                    scalingElement ? <ElementScaleControl rect={innerElement.rect} memberRects={innerElement.memberRects} zoom={1}
                        onElementMenu={(x, y) => setContextMenu({ x, y, targetKind: 'element', targetId: activeSingleArtboard.id })}
                      onScale={(n, phase, offset) => liveActionsRef.current?.scaleSelected(n, phase, offset)} onClose={() => setScalingElement(false)} /> :
                    <>
                      <ElementSelectionBounds rect={innerElement.rect} memberRects={innerElement.memberRects} zoom={1}
                        onResize={innerElement.canResizeBox ? (resize, phase) => liveActionsRef.current?.resizeBox(resize, phase) : undefined}
                        onElementMenu={(x, y) => setContextMenu({ x, y, targetKind: 'element', targetId: activeSingleArtboard.id })} hideHandles={innerElement.locked || innerElement.editingText}
                        />
                      <ScreenOverlay {...selectionOverlay} anchorStyle={{ left: innerElement.rect.left + innerElement.rect.width / 2, top: innerElement.rect.top, height: innerElement.rect.height }}>
                        <InnerElementFloatingBar
                            propertiesVisible={propertiesVisible}
                            element={innerElement}
                            artboards={linkTargets}
                            onUpdateStyle={updateElementStyle}
                            onUpdateAttr={(k, v) => liveActionsRef.current?.updateAttribute(k, v)}
                            onAddComment={() => {
                              setViewMode('canvas');
                              openCommentAt(
                                activeSingleArtboard.x + (innerElement.rect.left + innerElement.rect.width / 2) * singleLayout.natW / singleLayout.frameW,
                                activeSingleArtboard.y + (innerElement.rect.top + innerElement.rect.height / 2) * singleLayout.natW / singleLayout.frameW,
                                activeSingleArtboard.id,
                                innerElement,
                              );
                            }}
                            onProperties={() => { setInspectorOpen(true); setInspectorTab('properties'); }}
                        />
                      </ScreenOverlay>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* VIEW B: INFINITE MULTI-ARTBOARD WHITEBOARD */
            <div
              ref={viewportRef}
              tabIndex={-1}
              aria-label={t("Canvas")}
              onPointerDownCapture={e => { lastPastePoint.current = clientToCanvas(e.clientX, e.clientY); }}
              onPointerDown={handleCanvasPointerDown}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  targetKind: 'canvas',
                  targetId: null,
                });
              }}
              className={`canvas-viewport flex-1 relative overflow-hidden ${
                tool === 'hand' || isPanning
                  ? 'cursor-grab active:cursor-grabbing'
                  : tool === 'select'
                    ? 'cursor-default'
                    : 'cursor-crosshair'
              }`}
            >
              {/* Transformed World Plane */}
              <div
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
                className="absolute top-0 left-0 will-change-transform"
              >
                {/* Magnetic Blue Snap Alignment Guides */}
                {showLayoutGuides && snapGuides.x !== undefined && (
                  <div
                    style={{ left: snapGuides.x, top: -6000, height: 14000, width: 1.5 * invZoom }}
                    className="absolute bg-[#2563EB] pointer-events-none z-40"
                  />
                )}
                {showLayoutGuides && snapGuides.y !== undefined && (
                  <div
                    style={{ top: snapGuides.y, left: -6000, width: 14000, height: 1.5 * invZoom }}
                    className="absolute bg-[#2563EB] pointer-events-none z-40"
                  />
                )}

                <div className="absolute inset-0 isolate">
                {(headingDraft?.isNew ? [...project.headings, headingDraft.heading] : project.headings).map((h) => {
                  if (folded.has(h.id)) return null;
                  const isSel =
                    (selection?.kind === 'heading' && selection.id === h.id) ||
                    multiSelectedIds.includes(h.id);
                  const draft = headingDraft?.heading.id === h.id ? headingDraft : null;
                  const isEditing = Boolean(draft);
                  const fontSize = canvasTextSize(h);
                  const textStyle: React.CSSProperties = {
                    fontSize,
                    lineHeight: h.kind === 'text' ? (fontSize >= 40 ? 1.1 : 1.4) : 1.25,
                    fontWeight: (h.bold ?? h.kind !== 'text') ? 600 : 400,
                    fontStyle: h.italic ? 'italic' : undefined,
                    letterSpacing: h.kind === 'text' ? 'normal' : '-0.025em',
                    color: h.color || (h.kind === 'text' ? '#191919' : '#141413'),
                    textAlign: h.align || 'left',
                  };

                  return (
                    <div
                      key={h.id} data-canvas-object={h.id} data-canvas-heading={h.id}
                      data-delete-target={deleteTarget && !innerElement && isSel && !h.locked ? '' : undefined}
                      style={{
                        zIndex: layerIndex.get(h.id) ?? layers.length + 1,
                        left: h.x,
                        top: h.y,
                        width: 'max-content',
                        minWidth: 1,
                        outline: isEditing || (isSel && !showMultiSelection) ? `${(isEditing ? 1 : 1.5) * invZoom}px solid ${isEditing ? '#B8B8B8' : '#477ED5'}` : undefined,
                      }}
                      onPointerDown={(e) => {
                        if (tool === 'hand' || spaceDownRef.current || e.button === 1) return;
                        if (tool !== 'select' || isEditing || e.button !== 0) return;
                        e.stopPropagation();
                        if (e.shiftKey) {
                          toggleObjectSelection(h.id);
                          return;
                        }
                        const alreadyMulti = multiSelectedIds.includes(h.id) && multiSelectedIds.length > 1;
                        selectObject({ kind: 'heading', id: h.id }, alreadyMulti);
                        if (!h.locked) {
                          beginObjectDrag('heading', h.id, h.x, h.y, e);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (h.locked || isEditing || tool !== 'select' || spaceDownRef.current ||
                            !e.currentTarget.contains(e.target as Node)) return;
                        selectObject({ kind: 'heading', id: h.id });
                        updateHeadingDraft({ heading: h, text: h.text, isNew: false });
                      }}
                      onContextMenu={(e) => {
                        e.stopPropagation();
                        if (isEditing) return;
                        e.preventDefault();
                        selectObject({ kind: 'heading', id: h.id }, multiSelectedIds.includes(h.id));
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          targetKind: 'heading',
                          targetId: h.id,
                        });
                      }}
                      className="absolute"
                    >
                      {h.sectionMembers && !isEditing && <button
                        title={h.collapsed ? t('Expand section') : t('Collapse section')}
                        disabled={h.locked}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => {
                          selectObject({kind:'heading',id:h.id});
                          commitChange(prev => ({ ...prev, headings:prev.headings.map(item => item.id === h.id ? {...item,collapsed:!item.collapsed} : item) }));
                        }}
                        className="absolute right-full top-1/2 -translate-y-1/2 mr-2 inline-flex items-center gap-1 text-sm px-2 py-1 bg-white rounded-lg shadow-xs cursor-pointer">
                        <ChevronDown size={16} className={h.collapsed ? '-rotate-90' : ''}/>{h.sectionMembers.length}
                      </button>}
                      {isSel && !isEditing && multiSelectedIds.length < 2 && (
                        <ScreenOverlay {...selectionOverlay} anchorStyle={{ left: '50%', top: 0, height: '100%' }} gap={5}>
                          <HeadingFloatingBar
                            propertiesVisible={propertiesVisible && !innerElement && selection?.id === h.id}
                            heading={h}
                            onUpdate={(patch) =>
                              commitChange((prev) => ({
                                ...prev,
                                headings: prev.headings.map((x) =>
                                  x.id === h.id ? { ...x, ...patch } : x,
                                ),
                              }))
                            }
                            onAddComment={() => openCommentAt(h.x + 80, h.y + 40, undefined, undefined, h.id)}
                            onConvertToSticky={() => {
                              const note: StickyNoteItem = {
                                id: h.id, x: h.x, y: h.y, width: 240,
                                title: '', bullets: h.text.split('\n'), color: 'yellow', listStyle: 'none',
                                fontSize: 'small', customSize: 14, bold: false, locked: h.locked,
                              };
                              commitChange((prev) => ({
                                ...prev,
                                headings: prev.headings.filter((item) => item.id !== h.id),
                                stickyNotes: [...prev.stickyNotes, note],
                              }));
                              selectObject({ kind: 'sticky', id: note.id });
                            }}
                          />
                        </ScreenOverlay>
                      )}

                      {draft ? (
                        <AutoGrowInlineTextarea
                          autoFocus
                          fitContent
                          value={draft.text}
                          style={textStyle}
                          onChange={(text) => updateHeadingDraft({ ...draft, text })}
                          onCommit={finishHeadingEdit}
                        />
                      ) : (
                        <div
                          style={h.text ? textStyle : { ...textStyle, color: '#9A9890' }}
                          className={`whitespace-pre select-none ${h.locked ? 'cursor-default' : 'cursor-move'}`}
                        >
                          {h.text ? h.text + '\u200b' : t("Double-click to type")}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Drawn Shapes (Rectangle / Oval / Arrow / Line) + ShapeFloatingBar */}
                {visibleShapes.map((sh) => {
                  if (folded.has(sh.id)) return null;
                  const isSel =
                    (selection?.kind === 'shape' && selection.id === sh.id) ||
                    multiSelectedIds.includes(sh.id);
                  const ink = sh.kind === 'line' || sh.kind === 'arrow' ? lineInkGeometry(sh) : null;
                  const padX = ink?.padX ?? 0, padY = ink?.padY ?? 0;
                  const svgWidth = sh.width + 2 * padX, svgHeight = sh.height + 2 * padY;
                  const viewBox = ink ? `${-padX} ${-padY} ${svgWidth} ${svgHeight}` : undefined;
                  const flip = sh.flipX || sh.flipY ? `scale(${sh.flipX ? -1 : 1}, ${sh.flipY ? -1 : 1})` : undefined;
                  const dashArr = lineDashes(sh.borderStyle, sh.strokeWidth);
                  const inkPoints = sh.points?.map(p => `${p.x * sh.width},${p.y * sh.height}`).join(' ');

                  return (
                    <div
                      key={sh.id} data-canvas-object={sh.id} data-line-preview={draftLine?.id === sh.id ? '' : undefined}
                      data-delete-target={deleteTarget && !innerElement && isSel && !sh.locked ? '' : undefined}
                      style={{
                        zIndex: layerIndex.get(sh.id) ?? layers.length + 1,
                        left: sh.x - padX,
                        top: sh.y - padY,
                        width: svgWidth,
                        height: svgHeight,
                        opacity: ink ? undefined : sh.opacity ?? 1,
                        pointerEvents: ink || sh.kind === 'drawing' ? 'none' : undefined,
                        outline: isSel && !ink && !showMultiSelection ? `${1.5 * invZoom}px solid #2563EB` : undefined,
                      }}
                      onPointerDown={(e) => {
                        if (tool === 'hand' || spaceDownRef.current || e.button === 1) return;
                        if (tool !== 'select' || e.button !== 0) return;
                        e.stopPropagation();
                        if (e.shiftKey) { toggleObjectSelection(sh.id); return; }
                        selectObject({ kind: 'shape', id: sh.id }, multiSelectedIds.includes(sh.id));
                        if (!sh.locked) {
                          beginObjectDrag('shape', sh.id, sh.x, sh.y, e);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        selectObject({ kind: 'shape', id: sh.id }, multiSelectedIds.includes(sh.id));
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          targetKind: 'shape',
                          targetId: sh.id,
                        });
                      }}
                      className={`absolute ${sh.locked ? 'cursor-default' : 'cursor-move'}`}
                    >
                      {isSel && multiSelectedIds.length < 2 && (
                        <ScreenOverlay {...selectionOverlay} anchorStyle={{ left: svgWidth / 2, top: 0, height: '100%' }}>
                          <ShapeFloatingBar
                            propertiesVisible={propertiesVisible && !innerElement && selection?.id === sh.id}
                            shape={sh}
                            onUpdate={(patch) =>
                              commitChange((prev) => ({
                                ...prev,
                                shapes: (prev.shapes || []).map((x) =>
                                  x.id === sh.id ? { ...x, ...patch } : x,
                                ),
                              }))
                            }
                            onAddComment={() => openCommentAt(sh.x + sh.width / 2, sh.y + sh.height / 2, undefined, undefined, sh.id)}
                          />
                        </ScreenOverlay>
                      )}

                      <svg width={svgWidth} height={svgHeight} viewBox={viewBox} data-line-art={ink ? '' : undefined} className="overflow-visible"
                        style={{ transform: flip, opacity: ink ? sh.opacity : undefined }}>
                        {sh.kind === 'drawing' && inkPoints && <>
                          <InkPath points={inkPoints} stroke="transparent" width={Math.max(10 * invZoom, sh.strokeWidth)}
                            hit={tool === 'select'} />
                          <InkPath points={inkPoints} stroke={sh.stroke} width={sh.strokeWidth} dash={dashArr} />
                        </>}
                        {sh.kind === 'rectangle' && (
                          <rect
                            x={1}
                            y={1}
                            width={Math.max(2, sh.width - 2)}
                            height={Math.max(2, sh.height - 2)}
                            rx={sh.radius || 0}
                            fill={sh.fill}
                            stroke={sh.stroke}
                            strokeWidth={sh.strokeWidth}
                            strokeDasharray={dashArr}
                          />
                        )}
                        {sh.kind === 'ellipse' && (
                          <ellipse
                            cx={sh.width / 2}
                            cy={sh.height / 2}
                            rx={Math.max(2, sh.width / 2 - 1)}
                            ry={Math.max(2, sh.height / 2 - 1)}
                            fill={sh.fill}
                            stroke={sh.stroke}
                            strokeWidth={sh.strokeWidth}
                            strokeDasharray={dashArr}
                          />
                        )}
                        {ink && <LineStroke shape={sh} ink={ink} />}
                      </svg>
                      {ink && tool === 'select' && <svg aria-hidden="true" width={svgWidth} height={svgHeight} viewBox={viewBox}
                        className="absolute inset-0 overflow-visible" style={{ transform: flip, pointerEvents: 'none' }}>
                        <line data-line-hit="" x1={ink.start.x} y1={ink.start.y} x2={ink.end.x} y2={ink.end.y}
                          stroke="transparent" strokeWidth={Math.max(12 * invZoom, sh.strokeWidth)}
                          strokeLinecap="round" style={{ pointerEvents: 'stroke' }} />
                        {ink.heads.map((head, i) => <polygon key={i} points={head.points.map(p => p.x + ',' + p.y).join(' ')}
                          fill="transparent" style={{ pointerEvents: 'fill' }} />)}
                      </svg>}
                      {ink && isSel && multiSelectedIds.length < 2 && !sh.locked && tool === 'select' &&
                        (['start', 'end'] as const).map(endpoint => {
                          const p = ink[endpoint];
                          return <div key={endpoint} data-line-endpoint={endpoint}
                            style={{ left: padX + (sh.flipX ? sh.width - p.x : p.x), top: padY + (sh.flipY ? sh.height - p.y : p.y),
                              transform: `translate(-50%, -50%) scale(${invZoom})` }}
                            className="absolute z-30 w-[9px] h-[9px] border-[1.5px] border-[#3783BD] bg-white pointer-events-auto cursor-crosshair"
                            onPointerDown={e => {
                              if (e.button !== 0 || spaceDownRef.current) return;
                              e.stopPropagation();
                              beginLineEndpointDrag(sh, endpoint, e);
                            }} />;
                        })}
                      {!ink && isSel && multiSelectedIds.length < 2 && !sh.locked && (sh.kind !== 'drawing' || tool === 'select') && (
                        <ResizeHandles
                          mode={sh.kind === 'rectangle' ? 'all' : 'corners'}
                          invZoom={invZoom}
                          onStart={(dir, e) => {
                            e.stopPropagation();
                            startGesture({
                              type: 'resize',
                              pointerId: e.pointerId,
                              kind: 'shape',
                              id: sh.id,
                              dir,
                              startMouseX: e.clientX,
                              startMouseY: e.clientY,
                              started: false,
                              origX: sh.x,
                              origY: sh.y,
                              origW: sh.width,
                              origH: sh.height,
                            });
                          }}
                        />
                      )}
                    </div>
                  );
                })}

                {/* Live Artboard Cards */}
                {visibleBoards
                  .map((ab) => {
                    const isPlayingHere = inCanvasPlayId === ab.id;
                    const isInspectingHere = inspectingArtboardId === ab.id;
                    const selectInner = (info: SelectedElementInfo) => setInnerElement(
                      (ab.opacity ?? 1) < 1 && info.textContrast ? { ...info, textContrast: null } : info,
                    );
                    const isSel = !isInspectingHere && (
                      (selection?.kind === 'artboard' && selection.id === ab.id) ||
                      multiSelectedIds.includes(ab.id)
                    );
                    const headerScale = Math.min(3.4, invZoom);
                    const headerLogicalW = Math.max(220, ab.width / headerScale);
                    const shadowCss =
                      ARTBOARD_SHADOW_MAP[ab.shadow || 'card'] || ARTBOARD_SHADOW_MAP.card;

                    return (
                      <div
                        key={ab.id} data-canvas-object={ab.id}
                        data-delete-target={deleteTarget && !innerElement && isSel && !ab.locked ? '' : undefined}
                        data-dc-live-artboard={isPlayingHere ? 'true' : undefined}
                        style={{
                          zIndex: layerIndex.get(ab.id) ?? layers.length + 1,
                          left: ab.x,
                          top: ab.y,
                          width: ab.width,
                          height: ab.height,
                          opacity: ab.opacity ?? 1,
                        }}
                        onPointerDown={(e) => {
                          if (tool === 'hand' || spaceDownRef.current || e.button === 1) return;
                          if (tool !== 'select' || e.button !== 0) return;
                          e.stopPropagation();
                          if (isPlayingHere) return;
                          if (!ab.locked) return;
                          if (e.shiftKey) {
                            toggleObjectSelection(ab.id);
                            return;
                          }
                          const alreadyMulti = multiSelectedIds.includes(ab.id) && multiSelectedIds.length > 1;
                          selectObject({ kind: 'artboard', id: ab.id }, alreadyMulti);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setInspectingArtboardId(null);
                          setInnerElement(null);
                          selectObject({ kind: 'artboard', id: ab.id }, multiSelectedIds.includes(ab.id));
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetKind: 'artboard',
                            targetId: ab.id,
                          });
                        }}
                        className="absolute group"
                      >
                        {/* Screen-Pixel Constant Artboard Header */}
                        <div
                          style={{
                            width: `${headerLogicalW}px`,
                            transform: `scale(${headerScale})`,
                            transformOrigin: '0 100%',
                            bottom: `calc(100% + ${4 * headerScale}px)`,
                          }}
                          onPointerDown={(e) => {
                            if (tool === 'hand' || spaceDownRef.current || e.button === 1) return;
                            if (tool !== 'select' || e.button !== 0) return;
                            if (editingArtboardTitleId === ab.id) return;
                            e.stopPropagation();
                            setInspectingArtboardId(null);
                            setInnerElement(null);
                            if (e.shiftKey) { toggleObjectSelection(ab.id); return; }
                            const alreadyMulti = multiSelectedIds.includes(ab.id) && multiSelectedIds.length > 1;
                            selectObject({ kind: 'artboard', id: ab.id }, alreadyMulti);
                            if (!ab.locked) {
                              beginObjectDrag('artboard', ab.id, ab.x, ab.y, e);
                            }
                          }}
                          className="absolute left-0 z-30 flex items-center justify-between gap-2 pb-1 px-0.5 cursor-move"
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {editingArtboardTitleId === ab.id ? (
                              <RenameInput
                                label={t("Rename artboard")}
                                name={ab.title}
                                onFinish={next => {
                                  setEditingArtboardTitleId(null);
                                  if (next) commitChange(prev => ({
                                    ...prev,
                                    artboards: prev.artboards.map(x => x.id === ab.id ? { ...x, title: next } : x),
                                  }));
                                }}
                                className="bg-transparent border-b border-[#2563EB] text-[12.5px] font-medium text-[#141413] outline-none w-full max-w-[260px]"
                              />
                            ) : (
                              <button type="button" aria-pressed={isSel}
                                aria-label={ab.title}
                                onClick={e => { if (e.detail === 0) selectObject({ kind: 'artboard', id: ab.id }); }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setEditingArtboardTitleId(ab.id);
                                }}
                                title={t("Double-click to rename artboard")}
                                className={`text-[12.5px] font-medium truncate ${
                                  isSel ? 'text-[#2563EB]' : 'text-[#55544F]'
                                }`}
                              >
                                {ab.title}
                              </button>
                            )}
                            {ab.locked && <Lock className="w-3 h-3 text-[#8C8A82] shrink-0" />}
                            {ab.derivedFrom && <span className="truncate text-[10px] text-[#73716A]"
                              title={t('Derived from {0}',ab.derivedFrom.title)}>{t('Derived from {0}',ab.derivedFrom.title)}</span>}
                          </div>

                          <div
                            className="flex items-center gap-0.5 shrink-0 text-[#7A7871] relative"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            {(ab.tweakControls || []).length > 0 && <button
                              title={t("Tweaks · {0}", ab.title)}
                              aria-pressed={selection?.kind === 'artboard' && selection.id === ab.id && inspectorOpen && inspectorTab === 'tweaks'}
                              onClick={() => {
                                const showing = selection?.kind === 'artboard' && selection.id === ab.id && inspectorOpen && inspectorTab === 'tweaks';
                                selectObject({ kind: 'artboard', id: ab.id });
                                setInspectorTab('tweaks');
                                setInspectorOpen(!showing);
                              }}
                              className="w-6 h-6 rounded hover:bg-[#141413]/[0.08] flex items-center justify-center cursor-pointer"
                            ><SlidersHorizontal className="w-3.5 h-3.5" /></button>}
                            <div className="relative">
                              <button
                                onClick={() => { setPlayMenuArtboardId(null); setExportMenuArtboardId(exportMenuArtboardId === ab.id ? null : ab.id); }}
                                title={t("Export artboard · {0}", ab.title)}
                                aria-haspopup="menu"
                                aria-expanded={exportMenuArtboardId === ab.id}
                                className="w-6 h-6 rounded hover:bg-[#141413]/[0.08] aria-expanded:bg-[#141413]/[0.1] hover:text-[#141413] flex items-center justify-center cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" strokeWidth={1.7} />
                              </button>
                              {exportMenuArtboardId === ab.id && (
                                <ScreenOverlay anchorStyle={{ right: 0, top: '100%' }} placement="below" align="end" gap={4} onClose={() => setExportMenuArtboardId(null)}>
                                  <MenuSurface label={t("Export artboard")} onClose={() => setExportMenuArtboardId(null)} items={exportMenuItems(ab)} />
                                </ScreenOverlay>
                              )}
                            </div>

                            {/* Reset the running document, preserving the authored design. */}
                            <button
                              onClick={() => setArtboardReloadMap((m) => ({ ...m, [ab.id]: (m[ab.id] || 0) + 1 }))}
                              title={t("Reset prototype · {0}", ab.title)}
                              className="w-6 h-6 rounded hover:bg-[#141413]/[0.08] hover:text-[#141413] flex items-center justify-center cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.7} />
                            </button>

                            {/* ▷ PLAY Split Menu -> dark pill EDIT when playing on canvas (exact match to artboard_hdr_edit.png!) */}
                            <button
                              onClick={() => {
                                if (isPlayingHere) {
                                  returnToCanvas();
                                } else {
                                  setExportMenuArtboardId(null);
                                  setPlayMenuArtboardId(
                                    playMenuArtboardId === ab.id ? null : ab.id,
                                  );
                                }
                              }}
                              className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-semibold tracking-wide inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isPlayingHere
                                  ? 'bg-[#3D3D3A] text-white border-[#3D3D3A]'
                                  : 'bg-white/95 hover:bg-[#F3F3F1] text-[#4A4945] border-[#141413]/[0.16]'
                              }`}
                            >
                              {!isPlayingHere && <Play className="w-2.5 h-2.5 fill-current" />}
                              <span>{isPlayingHere ? t("EDIT") : t("PLAY")}</span>
                            </button>

                            {playMenuArtboardId === ab.id && (
                              <ScreenOverlay anchorStyle={{ right: 0, top: '100%' }} placement="below" align="end" gap={4} onClose={() => setPlayMenuArtboardId(null)}>
                                <MenuSurface label={t("Play artboard")} onClose={() => setPlayMenuArtboardId(null)} items={[
                                  { label: t("Play on canvas"), onSelect: () => playOnCanvas(ab.id) },
                                  { label: t("Play full screen"), onSelect: () => enterFullScreenPlay(ab.id) },
                                ]} />
                              </ScreenOverlay>
                            )}
                          </div>
                        </div>

                        {/* Artboard Visual Frame */}
                        <div
                          data-line-artboard={ab.locked ? undefined : ab.id}
                          onPointerDown={(e) => {
                            // The frame handles text insertion. Space-drag and middle drag still pan the canvas.
                            if (tool === 'text' && !ab.locked && !isPlayingHere && e.button === 0 && !spaceDownRef.current) e.stopPropagation();
                          }}
                          style={{
                            width: ab.width,
                            height: ab.height,
                            boxShadow: shadowCss,
                            border:
                              ab.borderWidth && ab.borderStyle && ab.borderStyle !== 'none'
                                ? `${ab.borderWidth}px ${ab.borderStyle} ${ab.borderColor || '#D4D4D0'}`
                                : undefined,
                            outline: isSel && !showMultiSelection
                              ? `${1.75 * invZoom}px solid #2563EB`
                              : `${1 * invZoom}px solid rgba(20, 20, 19, 0.11)`,
                            borderRadius: `${
                              ab.borderRadius !== undefined
                                ? ab.borderRadius
                                : Math.round(6 * Math.min(1.8, invZoom))
                            }px`,
                          }}
                          className="relative overflow-hidden bg-white"
                        >
                          <ArtboardThumb
                            html={ab.html}
                            onVisibleText={command === 'find' && !ab.locked ? runs =>
                              setTextContent(prev => ({ ...prev, [ab.id]: { html: ab.html, runs } })) : undefined}
                            historyVersion={historyVersion}
                            showLineHandles={!scalingElement}
                            selectInsertedLineId={insertedLine?.boardId === ab.id ? insertedLine.id : undefined}
                            width={ab.width}
                            height={ab.height}
                            mode={
                              isPlayingHere ? 'play' : ab.locked ? 'thumbnail' : tool === 'text' ? 'text' : 'inspect'
                            }
                            reloadNonce={artboardReloadMap[ab.id] || 0}
                            interactive={(isPlayingHere && tool !== 'shape') || ((tool === 'select' || tool === 'text') && !isPanning && !spacePan)}
                            selectionActive={isInspectingHere}
                            boardDragEnabled={!isPlayingHere && !ab.locked && tool === 'select' && !spacePan}
                            onBoardPress={(e, frame, tap) => beginObjectDrag('artboard', ab.id, ab.x, ab.y, e, frame, tap)}
                            onSelectInnerElement={(info) => {
                              if (info) {
                                if (tool === 'text' && info.editingText) setTool('select');
                                selectObject({ kind: 'artboard', id: ab.id });
                                setInspectingArtboardId(ab.id);
                                selectInner(info);
                              }
                              else if (isInspectingHere) setInnerElement(null);
                            }}
                            onElementContextMenu={(x, y, info) => {
                              selectObject({ kind: 'artboard', id: ab.id }); setInspectingArtboardId(ab.id); selectInner(info);
                              setContextMenu({ x, y, targetKind: 'element', targetId: ab.id });
                            }}
                            onTheme={(theme) => setBoardThemes(prev => ({ ...prev, [ab.id]: theme }))}
                            onDomTreeChange={(tree) =>
                              setDomTreeMap((m) => ({ ...m, [ab.id]: tree }))
                            }
                            onNavigateArtboard={handlePrototypeNavigate}
                            {...commentBindings(ab)}
                            onSelectBackground={() => { selectObject({ kind: 'artboard', id: ab.id }); setInspectingArtboardId(null); }}
                            onClipboardPaste={pasteSystemData}
                            actionsRef={isInspectingHere || selection?.id === ab.id ? liveActionsRef : multiActions.get(ab.id)}
                          />
                          {!isPlayingHere && <BoardGrid board={ab}/>}
                        </div>

                        {/* 8-Point Resize Handles */}
                        {isSel && !showMultiSelection && !isPlayingHere && !ab.locked && (
                          <ResizeHandles
                            invZoom={invZoom}
                            onStart={(dir, e) => {
                              e.stopPropagation();
                              startGesture({
                                type: 'resize',
                                pointerId: e.pointerId,
                                kind: 'artboard',
                                id: ab.id,
                                dir,
                                startMouseX: e.clientX,
                                startMouseY: e.clientY,
                                started: false,
                                origX: ab.x,
                                origY: ab.y,
                                origW: ab.width,
                                origH: ab.height,
                              });
                            }}
                          />
                        )}

                        {isInspectingHere && innerElement && (!innerElement.artboardLine || scalingElement) && tool === 'select' && (
                          scalingElement ? <ElementScaleControl rect={innerElement.rect} memberRects={innerElement.memberRects} zoom={zoom}
                              onElementMenu={(x, y) => setContextMenu({ x, y, targetKind: 'element', targetId: ab.id })}
                            onScale={(n, phase, offset) => liveActionsRef.current?.scaleSelected(n, phase, offset)} onClose={() => setScalingElement(false)} /> :
                          <>
                            <ElementSelectionBounds rect={innerElement.rect} memberRects={innerElement.memberRects} zoom={zoom}
                              onResize={innerElement.canResizeBox ? (resize, phase) => liveActionsRef.current?.resizeBox(resize, phase) : undefined}
                              onElementMenu={(x, y) => setContextMenu({ x, y, targetKind: 'element', targetId: ab.id })} hideHandles={innerElement.locked || innerElement.editingText}
                              />
                            <ScreenOverlay {...selectionOverlay} anchorStyle={{ left: innerElement.rect.left + innerElement.rect.width / 2, top: innerElement.rect.top, height: innerElement.rect.height }}>
                              <InnerElementFloatingBar
                                    propertiesVisible={propertiesVisible}
                                    element={innerElement}
                                    artboards={linkTargets}
                                    onUpdateStyle={updateElementStyle}
                                    onUpdateAttr={(k, v) =>
                                      liveActionsRef.current?.updateAttribute(k, v)
                                    }
                                    onAddComment={() =>
                                      openCommentAt(
                                        ab.x + innerElement.rect.left + innerElement.rect.width / 2,
                                        ab.y + innerElement.rect.top + innerElement.rect.height / 2,
                                        ab.id,
                                        innerElement,
                                      )
                                    }
                                    onProperties={() => { setInspectorOpen(true); setInspectorTab('properties'); }}
                              />
                            </ScreenOverlay>
                          </>
                        )}
                      </div>
                    );
                  })}

                {/* Sticky notes */}
                {project.stickyNotes.map((note) => {
                  if (folded.has(note.id)) return null;
                  const swatch = stickySwatch(note.color);
                  const isEditingThis = editingSticky?.id === note.id;
                  const isSel =
                    (selection?.kind === 'sticky' && selection.id === note.id) ||
                    multiSelectedIds.includes(note.id);
                  const listStyle = note.listStyle ?? 'bullet';

                  const titlePx = 22;
                  const bodyPx = stickyTextSize(note);
                  const updateField = (patch: Partial<StickyNoteItem>) => {
                    if (!isEditingThis) return;
                    commitChange(prev => ({
                      ...prev, stickyNotes: prev.stickyNotes.map(item => item.id === note.id ? { ...item, ...patch } : item),
                    }), editingSticky.group);
                  };

                  return (
                    <div
                      key={note.id} data-canvas-object={note.id}
                      data-delete-target={deleteTarget && !innerElement && isSel && !note.locked ? '' : undefined}
                      style={{
                        zIndex: layerIndex.get(note.id) ?? layers.length + 1,
                        left: note.x,
                        top: note.y,
                        width: note.width,
                        minHeight: note.height,
                        padding: '8px 12px',
                        backgroundColor: swatch.fill,
                        color: note.textColor || swatch.ink,
                        textAlign: note.align || 'left',
                        outline: isSel && !isEditingThis && !showMultiSelection ? `${1.75 * invZoom}px solid #2563EB` : undefined,
                      }}
                      onPointerDown={(e) => {
                        if (tool === 'hand' || spaceDownRef.current || e.button === 1) return;
                        if (tool !== 'select' || e.button !== 0) return;
                        e.stopPropagation();
                        if (isEditingThis) return;
                        if (e.shiftKey) {
                          toggleObjectSelection(note.id);
                          return;
                        }
                        const alreadyMulti = multiSelectedIds.includes(note.id) && multiSelectedIds.length > 1;
                        selectObject({ kind: 'sticky', id: note.id }, alreadyMulti);
                        if (!note.locked) {
                          beginObjectDrag('sticky', note.id, note.x, note.y, e);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (note.locked || tool !== 'select' || spaceDownRef.current || !e.currentTarget.contains(e.target as Node)) return;
                        const target = (e.target as Element).closest('[data-sticky-field]');
                        const field = target?.getAttribute('data-sticky-field') === 'title' ? 'title' : 'body';
                        if (isEditingThis && editingSticky.field === field) return;
                        e.preventDefault();
                        selectObject({ kind: 'sticky', id: note.id });
                        setEditingSticky({ id: note.id, field, group: ++nextEditGroup.current });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        selectObject({ kind: 'sticky', id: note.id }, multiSelectedIds.includes(note.id));
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          targetKind: 'sticky',
                          targetId: note.id,
                        });
                      }}
                      className={`absolute rounded-[6px] border border-black/10 shadow-[0_8px_24px_-10px_rgba(20,20,19,0.16)] ${
                        note.locked ? 'cursor-default' : isEditingThis ? 'cursor-text' : 'cursor-move'
                      }`}
                    >
                      {isSel && multiSelectedIds.length < 2 && (
                        <ScreenOverlay {...selectionOverlay} anchorStyle={{ left: note.width / 2, top: 0, height: '100%' }} gap={5}>
                          <StickyFloatingBar
                            propertiesVisible={propertiesVisible && !innerElement && selection?.id === note.id}
                            note={note}
                            onConvertToTitle={() => {
                              const heading: CanvasHeadingItem = {
                                id: note.id, kind: 'text', x: note.x, y: note.y,
                                text: [note.title, ...note.bullets].filter((line, i) => i > 0 || line).join('\n'),
                                size: 'md', bold: false, align: note.align,
                              };
                              commitChange(prev => ({
                                ...prev,
                                stickyNotes: prev.stickyNotes.filter(item => item.id !== note.id),
                                headings: [...prev.headings, heading],
                              }));
                              selectObject({ kind: 'heading', id: note.id });
                            }}
                            onUpdate={patch => {
                              if (patch.locked) setEditingSticky(null);
                              commitChange(prev => ({
                                ...prev, stickyNotes: prev.stickyNotes.map(s => s.id === note.id ? { ...s, ...patch } : s),
                              }));
                            }}
                            onAddComment={() =>
                              openCommentAt(note.x + note.width + 16, note.y + 24, undefined, undefined, note.id)
                            }
                          />
                        </ScreenOverlay>
                      )}

                      {(note.title || (isEditingThis && editingSticky.field === 'title')) && (
                        <StickyTextField field="title" lines={note.title.split('\n')}
                          editing={isEditingThis && editingSticky.field === 'title'} onFinish={() => setEditingSticky(null)}
                          onFormat={style => updateField({ [style]: !note[style] })}
                          onChange={lines => updateField({ title: lines.join('\n') })}
                          style={{ fontSize: titlePx, marginBottom: 10 }}
                          className={`font-semibold leading-snug ${note.italic ? 'italic' : ''}`} />
                      )}
                      <StickyTextField field="body" lines={note.bullets} listStyle={listStyle}
                        editing={isEditingThis && editingSticky.field === 'body'} onFinish={() => setEditingSticky(null)}
                        onFormat={style => updateField({ [style]: !note[style] })}
                        onChange={bullets => updateField({ bullets })}
                        style={{
                          fontSize: bodyPx,
                          paddingLeft: listStyle === 'none' ? 0 : listStyle === 'number' ? '1.25em' : '1.1em',
                        }}
                        className={`leading-[1.4] ${listStyle === 'number' ? 'list-decimal space-y-2' : listStyle === 'bullet' ? 'list-disc space-y-2' : ''} ${note.bold ? 'font-semibold' : ''} ${note.italic ? 'italic' : ''}`} />

                      {isSel && multiSelectedIds.length < 2 && !isEditingThis && !note.locked && (
                        <ResizeHandles
                          mode="horizontal" invZoom={invZoom}
                          onStart={(dir, e) => {
                            e.stopPropagation();
                            const el = e.currentTarget.parentElement;
                            const curH = note.height || (el ? el.offsetHeight : 180);
                            startGesture({
                              type: 'resize',
                              pointerId: e.pointerId,
                              kind: 'sticky',
                              id: note.id,
                              dir,
                              startMouseX: e.clientX,
                              startMouseY: e.clientY,
                              started: false,
                              origX: note.x,
                              origY: note.y,
                              origW: note.width,
                              origH: curH,
                            });
                          }}
                        />
                      )}
                    </div>
                  );
                })}

                {showMultiSelection && <CanvasMultiSelection layers={multiLayers} zoom={zoom} zIndex={layers.length + 1}
                  onContextMenu={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    const target = multiLayers.find(layer => layer.data.id === selection?.id) ?? multiLayers[0];
                    setContextMenu({ x: e.clientX, y: e.clientY, targetKind: target.kind, targetId: target.data.id });
                  }}>
                  {layout => <>
                    {tool === 'select' && !inCanvasPlayId && !exportFormat && !innerElement && !contextMenu && !openMenu &&
                      <SelectionArrangement layout={layout} rightInset={overlayInset}
                        apply={changes => commitChange(prev => patchLayers(prev, changes))} />}
                    <ResizeHandles mode="all" invZoom={invZoom} onStart={(corner, e) => {
                      if (spaceDownRef.current || tool !== 'select' || !layout.members.some(m => !m.layer.data.locked)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      startGesture({ type: 'resizeSelection', layout, corner, pointerId: e.pointerId,
                        startMouseX: e.clientX, startMouseY: e.clientY });
                    }} />
                  </>}
                </CanvasMultiSelection>}
                </div>

                {draftInk && (
                  <svg width={1} height={1} className="absolute top-0 left-0 overflow-visible pointer-events-none" style={{ zIndex: layers.length + 2 }}>
                    <InkPath points={draftInk.points.map(p => `${p.x},${p.y}`).join(' ')} stroke={draftInk.color}
                      width={inkWidth} dash={lineDashes(inkStyle, inkWidth)} />
                  </svg>
                )}

                {/* Marquee Box Selection Rectangle */}
                {marquee && (
                  <div
                    style={{
                      left: Math.min(marquee.x1, marquee.x2),
                      top: Math.min(marquee.y1, marquee.y2),
                      width: Math.abs(marquee.x2 - marquee.x1),
                      height: Math.abs(marquee.y2 - marquee.y1),
                      borderWidth: `${1.25 * invZoom}px`,
                    }}
                    className="absolute border-[#2563EB] bg-[#2563EB]/[0.08] pointer-events-none z-40"
                  />
                )}

                {/* Draft Box when dragging a new Frame or Shape */}
                {draftBox && (
                  <div
                    style={{
                      left: Math.min(draftBox.x1, draftBox.x2),
                      top: Math.min(draftBox.y1, draftBox.y2),
                      width: Math.abs(draftBox.x2 - draftBox.x1),
                      height: Math.abs(draftBox.y2 - draftBox.y1),
                      borderWidth: `${1.75 * invZoom}px`,
                    }}
                    className="absolute border-[#2563EB] bg-[#2563EB]/[0.06] rounded-[6px] pointer-events-none z-40"
                  >
                    <span
                      style={{
                        transform: `translateX(-50%) scale(${invZoom})`,
                        transformOrigin: '50% 0',
                        top: `calc(100% + ${6 * invZoom}px)`,
                      }}
                      className="absolute left-1/2 bg-[#2563EB] text-white text-[10.5px] font-mono-code px-1.5 py-0.5 rounded whitespace-nowrap"
                    >
                      {Math.round(Math.abs(draftBox.x2 - draftBox.x1))} ×{' '}
                      {Math.round(Math.abs(draftBox.y2 - draftBox.y1))}
                    </span>
                  </div>
                )}

                {/* Whiteboard Comment Pins (with inline edit, resolve, delete, and explicit AI send!) */}
                {openComments.map((cmt) => {
                  if (cmt.canvasX === undefined || cmt.canvasY === undefined) return null;
                  const target = commentTarget(activePage, cmt);
                  if (target && folded.has(target.id)) return null;
                  if (target && 'hidden' in target && target.hidden) return null;
                  const anchor = measuredPin(cmt)?.point ?? cmt.offset;
                  const x = target && anchor ? target.x + anchor.x : cmt.canvasX;
                  const y = target && anchor ? target.y + anchor.y : cmt.canvasY;
                  const location = `${Math.round(x)}:${Math.round(y)}`;
                  const index = pinCounts.get(location) ?? 0;
                  pinCounts.set(location, index + 1);
                  const isSel = activeCommentId === cmt.id;
                  const isEditingCmt = editingCommentId === cmt.id;
                  return (
                    <div
                      key={cmt.id}
                      data-comment-id={cmt.id}
                      style={{ left: x + index * 30 * invZoom, top: y, width: 0, height: 0 }}
                      className="absolute z-30"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => {
                          setDraftPin(null);
                          setEditingCommentId(null);
                          setActiveCommentId(isSel ? null : cmt.id);
                        }}
                        style={{ transform: `translateY(-100%) scale(${invZoom})`, transformOrigin: '0 100%' }}
                        className={`w-7 h-7 rounded-md rounded-bl-[4px] border-2 border-white shadow-md flex items-center justify-center text-[11px] font-semibold cursor-pointer ${
                          isSel ? 'bg-[#141413] text-white' : 'bg-[#2563EB] text-white'
                        }`}
                      >
                        {cmt.number}
                      </button>

                      {isSel && (
                        <ScreenOverlay anchorStyle={{ left: 12 * invZoom, top: 4 * invZoom }} placement="below" align="start" gap={0}>
                        <div className="w-[280px] max-h-[55vh] overflow-y-auto studio-scroll bg-white rounded-2xl border border-[#141413]/[0.12] shadow-xl p-3.5">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[12px] font-medium text-[#141413]">
                              {cmt.author === 'You' ? t('You') : cmt.author} · <span className="text-[#8C8A82]">
                                {['刚刚', 'Just now'].includes(cmt.createdAt) ? t('Just now') : cmt.createdAt}
                              </span>
                            </span>
                            <div className="flex items-center gap-0.5">
                              <button
                                onClick={() => {
                                  setEditingCommentId(cmt.id);
                                  setEditingCommentDraft(cmt.text);
                                }}
                                title={t("Edit comment")}
                                className="w-6 h-6 rounded hover:bg-[#141413]/[0.06] text-[#5E5D59] flex items-center justify-center cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => {
                                  commitChange((prev) => ({
                                    ...prev,
                                    comments: prev.comments.map((c) =>
                                      c.id === cmt.id ? { ...c, resolved: true, delivery: undefined } : c,
                                    ),
                                  }));
                                  setActiveCommentId(null);
                                }}
                                title={cmt.delivery === 'review' ? t("Confirm and resolve") : t("Mark as resolved")}
                                className="w-6 h-6 rounded hover:bg-[#2E8B57]/12 text-[#2E8B57] flex items-center justify-center cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  commitChange((prev) => ({
                                    ...prev,
                                    comments: prev.comments.filter((c) => c.id !== cmt.id),
                                  }));
                                  setActiveCommentId(null);
                                }}
                                title={t("Remove comment")}
                                className="w-6 h-6 rounded hover:bg-[#B84A39]/10 text-[#8C8A82] hover:text-[#B84A39] flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                              <button aria-label={t("Close comment")}
                                onClick={() => setActiveCommentId(null)}
                                className="w-6 h-6 rounded hover:bg-[#141413]/[0.06] text-[#8C8A82] flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mb-2 text-[11px] text-[#5E5D59]">
                            {commentStatus(cmt)}
                            {targetChanged(cmt) && <span className="block text-[#B84A39]">{t("Target changed")} · {t("Reattach in the comments list.")}</span>}
                          </div>
                          {isEditingCmt ? (
                            <div className="mb-3 space-y-1.5">
                              <textarea
                                autoFocus
                                rows={3}
                                value={editingCommentDraft}
                                onChange={(e) => setEditingCommentDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    saveCommentEdit(cmt.id);
                                  }
                                }}
                                className="w-full text-[12.5px] text-[#141413] bg-[#F6F6F4] border border-[#2563EB] rounded-lg p-2 outline-none resize-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  onClick={() => setEditingCommentId(null)}
                                  className="px-2 py-1 text-[11px] text-[#73716A] hover:text-[#141413] cursor-pointer"
                                >
                                  {t("Cancel")}
                                </button>
                                <button
                                  onClick={() => saveCommentEdit(cmt.id)}
                                  className="px-2.5 py-1 rounded-md bg-[#141413] text-white text-[11px] cursor-pointer"
                                >
                                  {t("Save")}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-[12.5px] text-[#2B2B28] leading-relaxed mb-3 whitespace-pre-wrap">
                              {cmt.text}
                            </p>
                          )}

                          {!isEditingCmt && <CommentThread item={{ comment: cmt, pageId: activePageId }} {...threadActions}/>}
                          {canSendMessage && !isEditingCmt && !targetChanged(cmt) && (!cmt.delivery || cmt.delivery === 'failed') && (
                            <button
                              onClick={() => {
                                onSendCommentToAgent(cmt);
                                setActiveCommentId(null);
                              }}
                              className="w-full h-8 rounded-lg bg-[#141413] hover:bg-[#2A2A28] text-white text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#D97757]" />
                              <span>{cmt.delivery === 'failed' ? t("Retry sending") : t("Ask AI to update the artboard")}</span>
                            </button>
                          )}
                        </div></ScreenOverlay>
                      )}
                    </div>
                  );
                })}

                {/* New Comment Composer Popover (exact match to t_01_15.jpg!) */}
                {draftPin && (
                  <ScreenOverlay anchorStyle={{ left: draftPin.x, top: draftPin.y }} placement="below" align="start" gap={0}>
                  <div className="w-[286px] bg-white rounded-2xl border border-[#141413]/[0.12] shadow-[0_16px_40px_-8px_rgba(20,20,19,0.22)] p-3">
                    <div className="flex items-start gap-2 mb-2">
                      <span className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                        {t("ME")}
                      </span>
                      <div className="flex-1">
                        <textarea
                          autoFocus
                          rows={2}
                          value={draftCommentText}
                          onChange={(e) => {
                            setDraftCommentText(e.target.value);
                            if (pinKey) draftText(commentDrafts.current, pinKey, e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              submitDraftComment();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setDraftPin(null);
                            }
                          }}
                          placeholder={t("Add a comment…")}
                          className="w-full text-[12.5px] text-[#141413] placeholder:text-[#9A9890] outline-none resize-none"
                        />
                      </div>
                      <button aria-label={t("Cancel comment")}
                        onClick={() => setDraftPin(null)}
                        className="text-[#8C8A82] hover:text-[#141413] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#67645e] break-words mb-2">
                      {project.canvasTitle} / {commentLocation(activePage, { ...draftPin, ...draftPin.element })}
                      {sendCommentImmediately && canSendMessage && <span className="block">{t('Recipient: AI in the current chat')}</span>}
                    </p>
                    <div className="pt-2 border-t border-[#141413]/[0.07] flex flex-wrap gap-2 items-center justify-between">
                      {canSendMessage ? (
                        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#4A4945] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={sendCommentImmediately}
                            onChange={(e) => setSendCommentImmediately(e.target.checked)}
                            className="accent-[#2563EB] rounded cursor-pointer"
                          />
                          <span>{t("Send to AI")}</span>
                        </label>
                      ) : (
                        <span />
                      )}
                      <button
                        disabled={!draftCommentText.trim()}
                        onClick={submitDraftComment}
                        title={t("Post comment (⌘Enter)")}
                        className="px-2 py-1.5 text-[11.5px] rounded-md bg-[#141413] hover:bg-[#2B2B28] disabled:opacity-35 text-white cursor-pointer"
                      >
                        {sendCommentImmediately && canSendMessage ? t('Post and send to AI') : t('Post comment only')}
                      </button>
                    </div>
                  </div></ScreenOverlay>
                )}
              </div>
            </div>
          )}

          {/* Subtle Tool Hint Pill */}
          {viewMode === 'canvas' && (tool !== 'select' || inCanvasPlayId) && (
            <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#141413]/90 text-[#FAF9F5] text-[11.5px] font-medium shadow-md pointer-events-none animate-fade-in max-w-[95%] w-max text-center">
              {inCanvasPlayId
                ? t("Playing the prototype. Click EDIT or press Esc to return.")
                : tool === 'hand'
                    ? t("Drag to pan or scroll with two fingers")
                    : tool === 'frame'
                      ? t("Drag to create a blank artboard")
                      : tool === 'shape'
                        ? ({ rectangle: t('Drag to draw a rectangle'), ellipse: t('Drag to draw an oval'),
                            line: t('Drag to draw a line'), arrow: t('Drag to draw an arrow') })[shapeKind]
                        : tool === 'sticky'
                          ? t("Click the canvas to place a note and type")
                          : tool === 'text'
                            ? t("Click the canvas to type")
                            : t("Drag to draw")}
            </div>
          )}
        </div>

        {/* 3. Docked (or Overlay on narrow side-pane) Right 3-Tab Inspector Sidebar */}
        {inspectorOpen && !externalPreview && (
          <CanvasInspector previewTools={previewTools}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            onClose={() => setInspectorOpen(false)}
            isOverlay={isNarrowPane}
            width={inspectorWidth}
            minWidth={minInspectorWidth}
            maxWidth={maxInspectorWidth}
            onResize={(width) => setPreferredInspectorWidth(Math.min(maxInspectorWidth, Math.max(minInspectorWidth, Math.round(width))))}
            headings={project.headings}
            artboards={project.artboards}
            linkTargets={linkTargets}
            project={project}
            commitProject={commitChange}
            stickyNotes={project.stickyNotes}
            shapes={shapes}
            domTreeMap={domTreeMap}
            selection={selection}
            onSelect={(sel) => {
              selectObject(sel);
              if (sel?.kind === 'artboard' && viewMode === 'single') {
                setSingleArtboardId(sel.id);
              }
            }}
            onSelectDomNode={(artboardId, selector, toggle) => {
              if (viewMode === 'single') {
                setSingleArtboardId(artboardId);
                setSingleInteractMode('inspect');
              } else if (inspectingArtboardId !== artboardId) {
                enterInspectArtboard(artboardId, true);
              }
              window.setTimeout(() => {
                liveActionsRef.current?.selectBySelector(selector, toggle);
              }, 20);
            }}
            innerElement={innerElement}
            onUpdateInnerStyle={updateElementStyle}
            onUpdateInnerText={(t) => liveActionsRef.current?.updateText(t)}
            onUpdateInnerAttr={(attr, val) => liveActionsRef.current?.updateAttribute(attr, val)}
            onReplaceInnerHtml={(snippet) => liveActionsRef.current?.replaceOuterHtml(snippet)}
            onSelectInnerParent={() => liveActionsRef.current?.selectParent()}
            onDuplicateInnerElement={() => liveActionsRef.current?.duplicateSelected()}
            onDeleteInnerElement={() => liveActionsRef.current?.deleteSelected()}
            onEnterInspectArtboard={(id) => enterInspectArtboard(id, true)}
            onDuplicateSelection={duplicateSelection}
            onAlignSelection={handleAlignSelection}
            onCopyCode={(code) => copyTextHonest(code, t("Copied code"))}
            onUpdateArtboardMeta={(id, patch) =>
              commitChange((prev) => ({
                ...prev,
                artboards: prev.artboards.map((a) => (a.id === id ? { ...a, ...patch } : a)),
              }))
            }
            onUpdateArtboardHtml={(id, nextHtml) =>
              commitChange((prev) => ({
                ...prev,
                artboards: prev.artboards.map((a) => (a.id === id ? { ...a, html: nextHtml } : a)),
              }))
            }
            onUpdateArtboardTweaks={(id, nextTweaks, linkKey) => {
              commitChange(prev => {
                const source = prev.artboards.find(a => a.id === id);
                const linked = source?.tweakControls?.find(c => c.key === linkKey)?.linkedBoardIds;
                return { ...prev, artboards: prev.artboards.map(a => {
                  let tweaks = nextTweaks;
                  if (a.id !== id) {
                    if (!linkKey || a.hidden || a.locked || !linked?.includes(id) || !linked.includes(a.id) ||
                        !a.tweakControls?.some(c => c.key === linkKey && c.linkedBoardIds?.includes(id))) return a;
                    tweaks = { ...a.tweaks, [linkKey]: nextTweaks[linkKey] };
                  }
                  return { ...a, tweaks, html: syncTweaksIntoHtml(a.html, a.tweakControls, tweaks) };
                }) };
              });
            }}
            onUpdateSticky={(id, patch) =>
              commitChange((prev) => ({
                ...prev,
                stickyNotes: prev.stickyNotes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
              }))
            }
            onUpdateHeading={(id, patch) =>
              commitChange((prev) => ({
                ...prev,
                headings: prev.headings.map((h) => (h.id === id ? { ...h, ...patch } : h)),
              }))
            }
            onUpdateShape={(id, patch) =>
              commitChange((prev) => ({
                ...prev,
                shapes: (prev.shapes || []).map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)),
              }))
            }
            onDeleteSelected={deleteSelection}
          />
        )}
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (() => {
        const { targetKind: kind, targetId: id } = contextMenu;
        const ab = project.artboards.find((a) => a.id === id);
        const hasCanvasCopy = Boolean(navigator.clipboard?.read || clipboard.current);
        const separator: MenuEntry = { separator: true };
        const action = (label: string, onSelect: () => void, shortcut?: string, disabled = false): MenuEntry => ({ label, onSelect, shortcut, disabled });
        let items: MenuEntry[];
        if (kind === 'canvas') items = [
          action(t("Copy local page edit link"), () => copyLocalEditLink(), '⌥⌘L'),
          action(t("Paste"), () => { void pasteFromClipboard(clientToCanvas(contextMenu.x, contextMenu.y)); }, '⌘V', !hasCanvasCopy),
          action(t("Paste as locked reference"), () => { void pasteFromClipboard(clientToCanvas(contextMenu.x, contextMenu.y), true); }, undefined, !hasCanvasCopy),
          action(t("Fit artboards"), fitArtboards, '⇧1'),
        ];
        else if (kind === 'element' && innerElement) {
          const el = innerElement;
          const copy = () => { void copySelectionToClipboard(); };
          items = [
            action(t("Cut"), () => { void copySelectionToClipboard(true); }, '⌘X', el.locked),
            action(t("Copy"), copy, '⌘C'),
            action(t("Paste"), () => { void pasteFromClipboard(); }, '⌘V', el.locked || !hasCanvasCopy),
            action(t("Duplicate"), () => liveActionsRef.current?.duplicateSelected(), '⌘D', el.locked),
            action(el.locked ? t("Unlock") : t("Lock"), () => liveActionsRef.current?.updateAttribute('data-dc-locked', el.locked ? null : 'true'), '⌘L'),
            separator,
            action(t("Copy as PNG"), () => { if (ab) void onCopyImage(ab, 'png', exportSelectionSelector(el.selectors)); }),
            action(t("Copy as SVG"), () => { if (ab) void copySvg([{kind:'artboard', data:ab}], el.selectors); }),
            action(t("Copy as HTML"), async () => {
              const fragments = await liveActionsRef.current?.copyElements(false);
              const html = fragments?.map(item => item.styledHtml).join('\n');
              if (html) await copyTextHonest(html, t("Copied HTML"), { html });
            }),
            action(t("Copy properties"), () => { setPropertyClipboard({ kind: 'element', styles: { ...el.styles } }); onShowToast?.(t("Copied element properties")); }, '⌥⌘C'),
            action(t("Paste properties"), () => liveActionsRef.current?.updateStyle(propertyClipboard?.styles as Record<string, string>), '⌥⌘V', propertyClipboard?.kind !== 'element' || el.locked),
            separator,
            action(t("Move to last"), () => liveActionsRef.current?.moveSelected('last'), undefined, el.locked || !el.canMoveLast),
            action(t("Move to first"), () => liveActionsRef.current?.moveSelected('first'), undefined, el.locked || !el.canMoveFirst),
            action(t("Group"), () => liveActionsRef.current?.wrapSelected('group'), '⌘G', el.locked || !el.canGroup),
            action(t("Ungroup"), () => liveActionsRef.current?.ungroupSelected(), '⇧⌘G', el.locked || !el.canUngroup),
            action(t("Scale…"), () => { scaleTargetRef.current = JSON.stringify(el.selectors); setScalingElement(true); }, undefined, el.locked),
            action(t("Flip horizontal"), () => liveActionsRef.current?.flipSelected('horizontal'), undefined, el.locked),
            action(t("Flip vertical"), () => liveActionsRef.current?.flipSelected('vertical'), undefined, el.locked),
            action(t("Swap fill and stroke"), () => liveActionsRef.current?.swapFillStroke(), undefined, el.locked),
            action(t("Detach instance"), () => {}, undefined, true),
            action(t("Wrap in flex"), () => liveActionsRef.current?.wrapSelected('flex'), undefined, el.locked),
            action(t("Wrap in grid"), () => liveActionsRef.current?.wrapSelected('grid'), undefined, el.locked),
            separator,
            { label: t("Delete"), shortcut: '⌫', danger: true, disabled: el.locked, onSelect: () => liveActionsRef.current?.deleteSelected() },
          ];
        } else {
          const selected = selectedObjects();
          const ids = new Set(selected.map(item => item.data.id));
          const allLocked = selected.every(item => item.data.locked);
          const anyLocked = selected.some(item => item.data.locked);
          const focus = layers.find(item => item.data.id === id);
          const canMove = (front: boolean) => !anyLocked && reorderLayers(layers, ids, front).some((layer, i) => layer !== layers[i]);
          items = [];
          if (kind !== 'artboard') items.push(action(t("Cut"), () => { void copySelectionToClipboard(true); }, '⌘X', anyLocked));
          items.push(action(t("Copy"), () => { void copySelectionToClipboard(); }, '⌘C'));
          if (selected.length && kind !== 'artboard') items.push(action(t("Copy as SVG"), () => { void copySvg(selected); }));
          if (ab && kind === 'artboard') items.push(
            action(t("Copy local artboard edit link"), () => copyLocalEditLink(ab.id), '⌥⌘L'),
            action(t("Copy as PNG"), () => { void onCopyImage(ab, 'png'); }),
            action(t("Copy as SVG"), () => { void copySvg(selected.length > 1 ? selected : [{kind:'artboard', data:ab}]); }),
            action(t("Copy as HTML"), () => { void copyTextHonest(ab.html, t("Copied HTML"), { html: ab.html }); }),
          );
          items.push(action(t("Paste"), () => { void pasteFromClipboard(); }, '⌘V', !hasCanvasCopy),
            action(t("Duplicate"), duplicateSelection, '⌘D'),
            action(allLocked ? t("Unlock") : t("Lock"), () => editLayers(selected, () => ({ locked: !allLocked })), '⌘L'),
            separator,
            action(t("Copy properties"), () => { if (focus) setPropertyClipboard({ kind: focus.kind, styles: layerProperties(focus) }); }, '⌥⌘C', selected.length !== 1),
            action(t("Paste properties"), () => { if (propertyClipboard) editLayers(selected.filter(item => item.kind === propertyClipboard.kind && !item.data.locked), () => propertyClipboard.styles); },
              '⌥⌘V', !selected.some(item => item.kind === propertyClipboard?.kind && !item.data.locked)),
            separator,
            action(t("Bring to front"), () => arrangeSelection(true), ']', !canMove(true)),
            action(t("Send to back"), () => arrangeSelection(false), '[', !canMove(false)));
          if (ab && kind === 'artboard') {
            items.push(separator, action(t("Rename"), () => setEditingArtboardTitleId(ab.id), 'F2'),
              action(t("Create variants"), () => openCommand('derive')),
              action(t("Set as thumbnail"), () => {
                commitChange(prev => ({ ...prev, pages: getProjectPages(prev).map(page => ({
                  ...page, thumbnailArtboardId: page.id === activePageId ? ab.id : undefined,
                })) }));
                onShowToast?.(t("Project thumbnail updated"));
              }, undefined, activePage.thumbnailArtboardId === ab.id),
              action(t("Play on canvas"), () => playOnCanvas(ab.id)),
              action(t("Play full screen"), () => enterFullScreenPlay(ab.id)),
            );
          }
          items.push(action(t("Move or copy to page"), () => openCommand('transfer')));
          if (kind !== 'artboard') items.push(separator,
            action(t("Group"), () => groupSelection(false), '⌘G', anyLocked || selected.some(item => item.kind === 'artboard') || new Set(selected.map(item => item.data.groupPath?.at(-1) ?? item.data.id)).size < 2),
            action(t("Ungroup"), () => groupSelection(true), '⇧⌘G', anyLocked || !selected.some(item => item.data.groupPath?.length)));
          if (kind === 'shape') {
            const shapes = selected.filter(item => item.kind === 'shape');
            const canEdit = shapes.length > 0 && shapes.length === selected.length && !anyLocked;
            const updateShapes = (patch: (shape: CanvasShapeItem) => Partial<CanvasShapeItem>) => {
              commitChange(page => patchLayers(page, new Map(shapes.map(({ data }) => [data.id, patch(data)]))));
            };
            items.push(separator,
              action(t("Flip horizontal"), () => updateShapes(shape => ({ flipX: !shape.flipX })), undefined, !canEdit),
              action(t("Flip vertical"), () => updateShapes(shape => ({ flipY: !shape.flipY })), undefined, !canEdit),
              action(t("Swap fill and stroke"), () => {
                updateShapes(shape => ({
                  fill: shape.strokeWidth > 0 ? shape.stroke : 'transparent',
                  stroke: shape.fill,
                  strokeWidth: shape.strokeWidth || 1,
                }));
                onShowToast?.(t("Fill and stroke swapped"));
              }, undefined, !canEdit || shapes.some(({ data }) => data.kind !== 'rectangle' && data.kind !== 'ellipse')));
          }
          items.push(separator, { label: t("Delete"), shortcut: '⌫', danger: true, disabled: allLocked, onSelect: deleteSelection });
        }
        return <CanvasContextMenu x={contextMenu.x} y={contextMenu.y} items={items} label={kind === 'shape' && shapes.find(shape => shape.id === id)?.kind === 'drawing' ? t("Drawing actions") : undefined} onClose={() => setContextMenu(null)} />;
      })()}
    </div></CanvasTheme.Provider>
  );
};

// --- Small UI Primitives ---

function InkPath({ points, stroke, width, dash, hit = false }: { points: string; stroke: string; width: number; dash?: string; hit?: boolean }) {
  // A round cap on a zero-length segment draws a single click as a dot.
  return <polyline points={points.includes(' ') ? points : `${points} ${points}`} fill="none" stroke={stroke} strokeWidth={width}
    strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} style={{ pointerEvents: hit ? 'stroke' : 'none' }} />;
}

const PillIconBtn: React.FC<{
  title: string;
  active: boolean;
  accentBlue?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, active, accentBlue, onClick, children }) => (
  <button
    title={title}
    aria-pressed={active}
    onClick={onClick}
    className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
      active
        ? accentBlue
          ? 'bg-[#2563EB]/[0.12] text-[#2563EB]'
          : 'bg-[#141413] text-white'
        : 'text-[#5E5D59] hover:bg-[#F3F2EC] hover:text-[#141413]'
    }`}
  >
    {children}
  </button>
);

const ResizeHandles: React.FC<{
  invZoom: number;
  mode?: 'all' | 'horizontal' | 'corners';
  onStart: (dir: ResizeDir, e: React.PointerEvent) => void;
}> = ({ invZoom, mode = 'corners', onStart }) => {
  const handles: { d: ResizeDir; style: React.CSSProperties; cursor: string }[] = [
    { d: 'e', style: { left: '100%', top: '50%' }, cursor: 'cursor-ew-resize' },
    { d: 'w', style: { left: 0, top: '50%' }, cursor: 'cursor-ew-resize' },
    { d: 'n', style: { left: '50%', top: 0 }, cursor: 'cursor-ns-resize' },
    { d: 's', style: { left: '50%', top: '100%' }, cursor: 'cursor-ns-resize' },
    { d: 'nw', style: { left: 0, top: 0 }, cursor: 'cursor-nwse-resize' },
    { d: 'ne', style: { left: '100%', top: 0 }, cursor: 'cursor-nesw-resize' },
    { d: 'se', style: { left: '100%', top: '100%' }, cursor: 'cursor-nwse-resize' },
    { d: 'sw', style: { left: 0, top: '100%' }, cursor: 'cursor-nesw-resize' },
  ];

  return (
    <>
      {handles.filter(({ d }) => mode === 'all' || (mode === 'horizontal' ? d === 'e' || d === 'w' : d.length === 2)).map((h) => (
        <div
          key={h.d}
          data-resize-handle={h.d}
          style={{
            ...h.style,
            transform: `translate(-50%, -50%) scale(${invZoom})`,
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            onStart(h.d, e);
          }}
          className={`absolute pointer-events-auto w-[9px] h-[9px] rounded-[2px] bg-white border-[1.5px] border-[#2563EB] shadow-xs z-30 ${h.cursor}`}
        />
      ))}
    </>
  );
};
