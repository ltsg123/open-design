export type ToolMode = 'preview' | 'tweaks' | 'comment' | 'edit';
export type EditSubMode = 'simple' | 'pro' | 'code';
export type ViewportSize = 'desktop' | 'tablet' | 'mobile';
export type LineCapStyle = 'none' | 'open' | 'filled';
export type ShapeKind = 'rectangle' | 'ellipse' | 'arrow' | 'line';

export type CanvasTool =
  | 'select'
  | 'hand'
  | 'text'
  | 'frame'
  | 'sticky'
  | 'draw'
  | 'shape';

export type StickyColor = 'yellow' | 'gray' | 'red' | 'orange' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'sand';
export type StickyListStyle = 'none' | 'bullet' | 'number';

export type InspectorTab = 'properties' | 'code' | 'tweaks';

export interface DOMTreeNode {
  limited?: boolean;
  selector: string;
  tagName: string;
  label: string;
  className: string;
  children: DOMTreeNode[];
}

/**
 * Tweaks are design levers the agent declares per artboard (like Claude Design's Tweaks panel).
 * Each control drives one CSS custom property `--<key>` on the artboard root; enum and boolean
 * controls also set a `data-<key>` attribute so CSS can branch on them (`[data-theme="dark"] …`).
 */
export type TweakEditor = 'color' | 'range' | 'int' | 'float' | 'boolean' | 'enum' | 'text';
export type TweakValue = string | number | boolean;
export type TweakValues = Record<string, TweakValue>;

export interface TweakControl {
  linkedBoardIds?: string[];
  /** kebab-case, maps to `--<key>` and `data-<key>` */
  key: string;
  label: string;
  editor: TweakEditor;
  default: TweakValue;
  /** enum values, or 3–4 hex swatches for a color control */
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  /** appended to numeric values in CSS, e.g. "px" */
  unit?: string;
  section?: string;
}

export interface ElementRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type CommentReply = {
  id: string;
  by: 'person' | 'assistant';
  text: string;
  at: string;
  artboardId?: string;
  changed?: boolean;
  before?: number;
  after?: number;
};

export interface CanvasComment {
  replies?: CommentReply[];
  id: string;
  number: number;
  artboardId?: string;
  /** Native canvas object, for comments on a note, heading or shape. */
  layerId?: string;
  /** Position relative to the target. canvasX/Y remain the fallback for deleted targets. */
  offset?: { x: number; y: number };
  detached?: boolean;
  selector?: string;
  tagName?: string;
  elementText?: string;
  text: string;
  author: string;
  createdAt: string;
  resolved: boolean;
  /** Only the reviewer can resolve an item. No delivery record means it is still open. */
  delivery?: 'sent' | 'failed' | 'review';
  canvasX?: number;
  canvasY?: number;
}

export interface ThemeColors {
  text: string[];
  fill: string[];
  border: string[];
}

export interface ArtboardTheme {
  colors: ThemeColors;
  textStyles: ThemeTextStyle[];
}

export interface ThemeTextStyle {
  name: string;
  styles: Record<string, string>;
}

export interface ArtboardLineSelection {
  kind: 'line' | 'arrow';
  strokeWidth: number;
  startCap: LineCapStyle;
  endCap: LineCapStyle;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
  matrix: number[];
  start: { x: number; y: number };
  end: { x: number; y: number };
}

export interface TextContrast {
  backgrounds: string[]; // sRGB layers, nearest the text first
  large: boolean;
}

export interface SelectedElementInfo {
  parentLayout?: string;
  details?: Record<string, string>;
  overrides?: string[];
  variables?: Record<string, string>;
  textContrast?: TextContrast | null;
  artboardLine?: ArtboardLineSelection;
  canResizeBox?: boolean;
  memberRects?: ElementRect[];
  selectors: string[];
  mixedStyles: string[];
  isGroup: boolean;
  canMoveFirst: boolean;
  canMoveLast: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  selector: string;
  breadcrumb: string[];
  tagName: string;
  id?: string;
  className?: string;
  text: string;
  outerHtml?: string;
  isTextEditable: boolean;
  editingText?: boolean;
  isContainer?: boolean;
  hasRichChildren?: boolean;
  linkTarget?: string;
  href?: string;
  locked?: boolean;
  rect: ElementRect;
  styles: {
    width?: string;
    height?: string;
    minHeight?: string;
    position?: string;
    flexGrow?: string;
    display?: string;
    listStyleType?: string;
    flexDirection?: string;
    gridTemplateColumns?: string;
    gridTemplateRows?: string;
    gap?: string;
    fontFamily?: string;
    fontSize: string;
    fontWeight: string;
    fontStyle?: string;
    textDecoration?: string;
    lineHeight?: string;
    color: string;
    backgroundColor: string;
    paddingTop: string;
    paddingRight: string;
    paddingBottom: string;
    paddingLeft: string;
    borderRadius: string;
    borderWidth?: string;
    borderStyle?: string;
    borderColor?: string;
    boxShadow?: string;
    backdropFilter?: string;
    textAlign: string;
    opacity: string;
    letterSpacing: string;
  };
}

export interface ArtboardFrameStyle {
  opacity?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted';
  shadow?: 'none' | 'soft' | 'card' | 'elevated';
}

interface CanvasLayer {
  stackOrder?: number;
  groupPath?: string[];
}

export interface LayoutGrid {
  visible: boolean;
  type: 'columns' | 'rows' | 'grid';
  count: number;
  margin: number;
  gap: number;
}

export interface ArtboardItem extends CanvasLayer {
  layoutGrid?: LayoutGrid;
  id: string;
  title: string;
  fileName: string;
  sectionId: string;
  recommended?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  html: string;
  /** Explicit preview grouping. Omitted means infer it from authored interactions. */
  previewMode?: 'prototype' | 'static';
  prototypeStart?: boolean;
  derivedFrom?: { id: string; title: string; state: 'alternative' | 'empty' | 'loading' | 'error' };
  /** Fixed-size frame (device mockup, poster) or a fluid web page laid out at `width` */
  kind?: 'fixed' | 'page';
  /** Levers the agent declared for this artboard; empty → no Tweaks controls */
  tweakControls?: TweakControl[];
  tweaks: TweakValues;
  /** Bumped on every HTML change (agent or person); agent writes must name the version they read */
  htmlVersion?: number;
  /** htmlVersion right after the agent's last write; differs → the person edited by hand since */
  agentVersion?: number;
  /** Authored baseline stored with the artboard for compatibility with existing project files. */
  originalHtml?: string;
  originalTweaks?: TweakValues;
  originalFrameStyle?: ArtboardFrameStyle;
  lineCount: number;
  opacity?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted';
  shadow?: 'none' | 'soft' | 'card' | 'elevated';
  hidden?: boolean;
  locked?: boolean;
}

export interface StickyNoteItem extends CanvasLayer {
  id: string;
  title: string;
  bullets: string[];
  color: StickyColor;
  textColor?: string;
  listStyle?: StickyListStyle;
  x: number;
  y: number;
  width: number;
  height?: number;
  fontSize?: 'small' | 'medium' | 'large';
  customSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
}

export interface CanvasHeadingItem extends CanvasLayer {
  id: string;
  /** Section headers keep membership independent of normal selection groups. */
  sectionMembers?: string[];
  collapsed?: boolean;
  /** Text-tool items use the canvas text scale. Older items use the section heading scale. */
  kind?: 'text';
  text: string;
  x: number;
  y: number;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'huge';
  customSize?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
}

export interface CanvasShapeItem extends CanvasLayer {
  id: string;
  kind: ShapeKind | 'drawing';
  /** Freehand samples or a directed line's two endpoints, in the layer's local unit rectangle. */
  points?: { x: number; y: number }[];
  startCap?: LineCapStyle;
  endCap?: LineCapStyle;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
  radius?: number;
  opacity?: number;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
}

export interface DrawStroke {
  id: string;
  points: { x: number; y: number }[];
  color: string;
  strokeWidth?: number;
}

export interface CanvasPage {
  thumbnailArtboardId?: string;
  id: string;
  name: string;
  headings: CanvasHeadingItem[];
  artboards: ArtboardItem[];
  stickyNotes: StickyNoteItem[];
  shapes?: CanvasShapeItem[];
  strokes?: DrawStroke[];
  comments: CanvasComment[];
}

export interface DesignSources {
  version: string;
  rules: string;
  files: { kind: 'component' | 'style' | 'reference'; name: string; hash: string; missing?: boolean; tokens?: string[] }[];
}

export interface DesignProject {
  designSources?: DesignSources;
  aiGuard?: { artboardIds?: string[]; position: boolean; copy: boolean; colors: boolean };
  id: string;
  folder: string;
  title: string;
  canvasTitle: string;
  designSystem: string;
  /** Monotonic server revision for optimistic concurrency (prevents stale saves overwriting newer agent edits) */
  revision?: number;
  /** Primary page items (kept in sync with active page for backward compatibility with board.json & MCP tools) */
  headings: CanvasHeadingItem[];
  artboards: ArtboardItem[];
  stickyNotes: StickyNoteItem[];
  shapes?: CanvasShapeItem[];
  strokes?: DrawStroke[];
  /** Optional multi-page array (Page 1, Page 2, ...) */
  pages?: CanvasPage[];
  activePageId?: string;
  comments: CanvasComment[];
}
