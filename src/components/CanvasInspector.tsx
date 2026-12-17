import { MissingImages } from './MissingImages';
import { shapeName, t } from '../i18n';
import { NoteTextStylePicker } from './NoteTextStylePicker';
import { stickyPalette, stickySwatch } from '../utils/stickyColors';
import { lineCaps, lineEndpoints } from '../utils/lineGeometry';
import { canvasTextSize } from '../utils/canvasText';
import { ColorPicker } from './ColorPicker';
import { StyleDetails } from './StyleDetails';
import { BoardLayout } from './BoardLayout';
import { StyleSources, TweakBuilder } from './StyleSources';
import { ProjectSources } from './ProjectSources';
import { RenameInput } from './InlineTextEditors';
import React, { useState, useEffect, useId, useRef } from 'react';
import {
  X,
  Hash,
  StickyNote,
  Type,
  Square,
  ChevronRight,
  ChevronDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Trash2,
  RotateCcw,
  Check,
  Copy,
  ArrowUpLeft,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Layers,
  Plus,
  Ban,
} from 'lucide-react';
import {
  ArtboardItem,
  CanvasHeadingItem,
  CanvasShapeItem,
  DesignProject,
  DOMTreeNode,
  InspectorTab,
  SelectedElementInfo,
  StickyNoteItem,
  TweakControl,
  TweakValue,
  TweakValues,
} from '../types/design';

export type CanvasSelection =
  | { kind: 'artboard'; id: string }
  | { kind: 'sticky'; id: string }
  | { kind: 'heading'; id: string }
  | { kind: 'shape'; id: string }
  | null;

import { CropExport } from './OutputPreview';
import type { PreviewTools } from '../utils/outputOptions';

interface CanvasInspectorProps {
  project: DesignProject;
  commitProject: (update: (project: DesignProject) => DesignProject) => void;
  previewTools: PreviewTools;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  onClose: () => void;
  isOverlay?: boolean;
  width: number;
  minWidth: number;
  maxWidth: number;
  onResize: (width: number) => void;
  headings: CanvasHeadingItem[];
  artboards: ArtboardItem[];
  linkTargets?: ArtboardItem[];
  stickyNotes: StickyNoteItem[];
  shapes: CanvasShapeItem[];
  domTreeMap?: Record<string, DOMTreeNode[]>;
  selection: CanvasSelection;
  onSelect: (sel: CanvasSelection) => void;
  onSelectDomNode?: (artboardId: string, selector: string, toggle: boolean) => void;
  innerElement: SelectedElementInfo | null;
  onUpdateInnerStyle?: (styles: Record<string, string>) => void;
  onUpdateInnerText?: (text: string) => void;
  onUpdateInnerAttr?: (attr: string, value: string | null) => void;
  onReplaceInnerHtml?: (snippet: string) => void;
  onSelectInnerParent?: () => void;
  onDuplicateInnerElement?: () => void;
  onDeleteInnerElement?: () => void;
  onEnterInspectArtboard?: (id: string) => void;
  onDuplicateSelection?: () => void;
  onAlignSelection?: (align: 'left' | 'center' | 'right') => void;
  onCopyCode?: (code: string) => Promise<boolean>;
  onUpdateArtboardMeta: (id: string, patch: Partial<ArtboardItem>) => void;
  onUpdateArtboardHtml: (id: string, nextHtml: string) => void;
  onUpdateArtboardTweaks: (id: string, nextTweaks: TweakValues, linkKey?: string) => void;
  onUpdateSticky: (id: string, patch: Partial<StickyNoteItem>) => void;
  onUpdateHeading: (id: string, patch: Partial<CanvasHeadingItem>) => void;
  onUpdateShape: (id: string, patch: Partial<CanvasShapeItem>) => void;
  onDeleteSelected: () => void;
}

const shadowPresets = (): { id: string; label: string; css: string }[] => [
  { id: 'none', label: t('None'), css: 'none' },
  { id: 'soft', label: t('Soft'), css: '0 4px 16px -4px rgba(15, 23, 42, 0.12)' },
  { id: 'card', label: t('Card'), css: '0 10px 28px -8px rgba(15, 23, 42, 0.18)' },
  { id: 'elevated', label: t('Float'), css: '0 20px 44px -12px rgba(15, 23, 42, 0.28)' },
];

type SizeMode = 'fixed' | 'hug' | 'fill';

function parsePx(val: string | undefined, fallback: number): number {
  const n = parseFloat(val || '');
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function parseOpacityPct(val: string | undefined, fallback = 100): number {
  if (val === undefined || val === '') return fallback;
  const n = parseFloat(val);
  return Number.isFinite(n) ? Math.round(Math.max(0, Math.min(1, n)) * 100) : fallback;
}

function normalizeCssLength(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^-?\d+(\.\d+)?$/.test(s)) return `${s}px`;
  return s;
}

function detectSizeMode(val: string | undefined): SizeMode {
  const s = (val || '').trim().toLowerCase();
  if (s === '100%') return 'fill';
  if (!s || s === 'auto' || s === 'fit-content' || s === 'max-content') return 'hug';
  return 'fixed';
}

export const CanvasInspector: React.FC<CanvasInspectorProps> = ({
  project,
  commitProject,
  activeTab,
  onChangeTab,
  onClose,
  isOverlay = false,
  width,
  minWidth,
  maxWidth,
  onResize,
  headings,
  artboards,
  linkTargets = artboards,
  stickyNotes,
  shapes,
  domTreeMap = {},
  selection,
  onSelect,
  onSelectDomNode,
  innerElement,
  onUpdateInnerStyle,
  onUpdateInnerText,
  onUpdateInnerAttr,
  onReplaceInnerHtml,
  onSelectInnerParent,
  onDuplicateInnerElement,
  onDeleteInnerElement,
  onEnterInspectArtboard,
  onDuplicateSelection,
  onAlignSelection,
  previewTools,
  onCopyCode,
  onUpdateArtboardMeta,
  onUpdateArtboardHtml,
  onUpdateArtboardTweaks,
  onUpdateSticky,
  onUpdateHeading,
  onUpdateShape,
  onDeleteSelected,
}) => {
  const selectedArtboard =
    selection?.kind === 'artboard'
      ? artboards.find((a) => a.id === selection.id) || null
      : artboards[0] || null;
  const exactArtboard =
    selection?.kind === 'artboard' ? artboards.find((a) => a.id === selection.id) || null : null;
  const exactSticky =
    selection?.kind === 'sticky' ? stickyNotes.find((s) => s.id === selection.id) || null : null;
  const exactHeading =
    selection?.kind === 'heading' ? headings.find((h) => h.id === selection.id) || null : null;
  const exactShape =
    selection?.kind === 'shape' ? shapes.find((sh) => sh.id === selection.id) || null : null;

  const parentPlacement = !!innerElement?.parentLayout?.match(/flex|grid/) &&
    (innerElement.isContainer || innerElement.styles.display === 'inline' || !innerElement.text.trim());
  const alignmentDisabled = innerElement ? innerElement.locked || parentPlacement
    : exactShape ? exactShape.locked || shapes.length < 2
    : exactArtboard ? exactArtboard.locked || exactArtboard.hidden || artboards.filter(ab => !ab.hidden).length < 2
    : exactSticky?.locked || exactHeading?.locked;
  const exactLine = exactShape?.kind === 'line' || exactShape?.kind === 'arrow' ? exactShape : null;

  const [expandedArtboards, setExpandedArtboards] = useState<Record<string, boolean>>({});
  const [expandedDomNodes, setExpandedDomNodes] = useState<Record<string, boolean>>({});
  const [layerSearch, setLayerSearch] = useState('');
  const [layerHeight, setLayerHeight] = useState(() => {
    try {
      const value = Number(localStorage.getItem('open-design.layer-tree-height'));
      if (value >= 72 && value <= 420) return value;
    } catch { /* Some hosts disallow storage. */ }
    return 168;
  });
  const treeRef = useRef<HTMLDivElement>(null);
  const search = layerSearch.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(search);
  const treeLabel = (node: DOMTreeNode) => node.label.replace(/^(Row|Column|Grid|Line|Arrow)\b/, name => t(name as 'Row' | 'Column' | 'Grid' | 'Line' | 'Arrow'));
  const filterTree = (nodes: DOMTreeNode[]): DOMTreeNode[] => nodes.flatMap(node => {
    if (matches(treeLabel(node) + ' ' + node.selector)) return [node];
    const children = filterTree(node.children);
    return children.length ? [{ ...node, children }] : [];
  });
  const target = innerElement?.selector;
  const tree = exactArtboard && domTreeMap[exactArtboard.id];
  const path = React.useMemo(() => {
    const find = (nodes: DOMTreeNode[]): DOMTreeNode[] | undefined => {
      for (const node of nodes) {
        if (node.selector === target) return [node];
        const rest = find(node.children);
        if (rest) return [node, ...rest];
      }
    };
    return target && tree ? find(tree) : undefined;
  }, [target, tree]);
  const pathKey = JSON.stringify(path?.map(node => node.selector));
  React.useLayoutEffect(() => {
    if (!path || !exactArtboard) return;
    const id = exactArtboard.id;
    setExpandedArtboards(m => ({ ...m, [id]: true }));
    setExpandedDomNodes(m => ({ ...m, ...Object.fromEntries(path.slice(0, -1).map(n => [id + '::' + n.selector, true])) }));
  }, [pathKey, exactArtboard?.id]);
  React.useLayoutEffect(() => {
    const area = treeRef.current;
    const row = area?.querySelector<HTMLElement>('[data-layer-focus][aria-selected="true"]');
    if (!area || !row) return;
    const box = row.getBoundingClientRect(), viewport = area.getBoundingClientRect();
    if (box.top < viewport.top || box.bottom > viewport.bottom) area.scrollTop += box.top - viewport.top - (viewport.height - box.height) / 2;
  }, [expandedArtboards, expandedDomNodes, selection?.id, target, activeTab, search, layerHeight]);
  const layerKey = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.click();
    }
  };

  const [codeScope, setCodeScope] = useState<'artboard' | 'element'>('artboard');
  const [codeDraft, setCodeDraft] = useState(selectedArtboard?.html || '');
  const [codeDirty, setCodeDirty] = useState(false);
  const codeDebounceRef = useRef<number | null>(null);
  const [elementCodeDraft, setElementCodeDraft] = useState(innerElement?.outerHtml || '');
  const [copiedCode, setCopiedCode] = useState(false);
  const [expandedPad, setExpandedPad] = useState(false);
  const [showEffects, setShowEffects] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customCssKey, setCustomCssKey] = useState('');
  const [customCssVal, setCustomCssVal] = useState('');

  // Controlled drafts keyed to active innerElement
  const innerKey = JSON.stringify([selectedArtboard?.id, innerElement?.selectors]);
  const multiElement = (innerElement?.selectors.length ?? 0) > 1;
  const selectionLabel = multiElement ? t("{0} elements", innerElement!.selectors.length) : '';
  const [widthDraft, setWidthDraft] = useState(innerElement?.styles.width || '');
  const [heightDraft, setHeightDraft] = useState(innerElement?.styles.height || '');
  const [minHeightDraft, setMinHeightDraft] = useState(innerElement?.styles.minHeight || '');
  const [gridColsDraft, setGridColsDraft] = useState(innerElement?.styles.gridTemplateColumns || '');
  const [gridRowsDraft, setGridRowsDraft] = useState(innerElement?.styles.gridTemplateRows || '');
  const [gapDraft, setGapDraft] = useState(innerElement?.styles.gap || '');
  const [classDraft, setClassDraft] = useState(innerElement?.className || '');
  const [linkUrlDraft, setLinkUrlDraft] = useState(innerElement?.href || '');

  useEffect(() => {
    setWidthDraft(innerElement?.styles.width || '');
    setHeightDraft(innerElement?.styles.height || '');
    setMinHeightDraft(innerElement?.styles.minHeight || '');
    setGridColsDraft(innerElement?.styles.gridTemplateColumns || '');
    setGridRowsDraft(innerElement?.styles.gridTemplateRows || '');
    setGapDraft(innerElement?.styles.gap || '');
    setClassDraft(innerElement?.className || '');
    setLinkUrlDraft(innerElement?.href || '');
    if (innerElement?.styles.boxShadow) setShowEffects(true);
  }, [
    innerKey,
    innerElement?.styles.width,
    innerElement?.styles.height,
    innerElement?.styles.minHeight,
    innerElement?.styles.gridTemplateColumns,
    innerElement?.styles.gridTemplateRows,
    innerElement?.styles.gap,
    innerElement?.styles.boxShadow,
    innerElement?.className,
    innerElement?.href,
  ]);

  useEffect(() => {
    setCodeDraft(selectedArtboard?.html || '');
    setCodeDirty(false);
  }, [selectedArtboard?.id, selectedArtboard?.html]);

  useEffect(() => {
    return () => {
      if (codeDebounceRef.current !== null) window.clearTimeout(codeDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (innerElement?.outerHtml) {
      setElementCodeDraft(innerElement.outerHtml);
    } else {
      setCodeScope('artboard');
    }
  }, [innerElement?.selector, innerElement?.outerHtml]);

  const flushCodeDraft = (abId: string, htmlStr: string) => {
    if (codeDebounceRef.current !== null) {
      window.clearTimeout(codeDebounceRef.current);
      codeDebounceRef.current = null;
    }
    setCodeDirty(false);
    onUpdateArtboardHtml(abId, htmlStr);
  };

  const handleCopyCode = async () => {
    const src = codeScope === 'element' && innerElement ? elementCodeDraft : codeDraft;
    if (onCopyCode) {
      const ok = await onCopyCode(src);
      if (ok) {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1200);
      }
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(src);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1200);
    } catch {
      // ignore denied clipboard
    }
  };

  const renderDomNodes = (artboardId: string, nodes: DOMTreeNode[], depth: number) =>
    nodes.map((node) => {
      const key = `${artboardId}::${node.selector}`;
      const hasChildren = node.children.length > 0;
      const isExp = Boolean(search || expandedDomNodes[key]);
      const isSelected =
        selection?.kind === 'artboard' &&
        selection.id === artboardId &&
        innerElement?.selectors.includes(node.selector);

      return (
        <div key={key}>
          <div
            role="treeitem" data-layer-focus="" aria-selected={!!isSelected} tabIndex={0} onKeyDown={layerKey}
            title={node.selector}
            style={{ paddingLeft: `${12 + Math.min(depth, 8) * 12}px` }}
            className={`pr-2 py-0.5 rounded-md flex items-center gap-1 text-[11px] cursor-pointer ${
              isSelected
                ? 'bg-[#2563EB]/12 text-[#2563EB] font-medium'
                : 'text-[#5E5D59] hover:bg-[#F5F4F0]'
            }`}
            onClick={(event) => onSelectDomNode?.(artboardId, node.selector, event.shiftKey)}
          >
            {hasChildren ? (
              <button aria-label={t("Toggle child layers · {0}", treeLabel(node))} aria-expanded={isExp}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedDomNodes((m) => ({ ...m, [key]: !m[key] }));
                }}
                className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-[#8C8A82] hover:text-[#141413] cursor-pointer"
              >
                {isExp ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
            ) : (
              <span className="w-3.5 shrink-0" />
            )}
            <span className="truncate font-mono-code text-[10.5px]">{treeLabel(node)}</span>
          </div>
          {node.limited && <p className="pl-6 text-[10.5px] text-[#77501A]">{node.tagName === 'svg'
            ? t("SVG is one layer. Inspect its paths in Code.") : t("Deeper layers are available in Code.")}</p>}
          {hasChildren && isExp && renderDomNodes(artboardId, node.children, depth + 1)}
        </div>
      );
    });

  const codeLineCount = (codeScope === 'element' && innerElement ? elementCodeDraft : codeDraft).split('\n').length;

  const inspectorId = useId();
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  return (
    <aside
      id={inspectorId}
      style={{ width }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${
        isOverlay
          ? 'absolute right-0 top-[44px] bottom-0 z-30 shadow-[-12px_0_32px_rgba(20,20,19,0.14)]'
          : 'relative shrink-0 h-full'
      } bg-[#FFFFFF] border-l border-[#141413]/[0.09] flex flex-col select-none text-[12px] overflow-hidden`}
    >
      <div
        role="separator"
        aria-label={t("Resize properties panel")}
        aria-orientation="vertical"
        aria-controls={inspectorId}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        aria-valuetext={`${width} px`}
        tabIndex={0}
        className="absolute inset-y-0 left-0 z-10 w-1.5 touch-none cursor-col-resize hover:bg-blue-500/35 focus-visible:bg-blue-500/60"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          dragStart.current = { x: e.clientX, width };
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.focus({ preventScroll: true });
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          if (!dragStart.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          onResize(dragStart.current.width + dragStart.current.x - e.clientX);
        }}
        onLostPointerCapture={() => { dragStart.current = null; }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 32 : 8;
          if (e.key === 'ArrowLeft') onResize(width + step);
          else if (e.key === 'ArrowRight') onResize(width - step);
          else if (e.key === 'Home') onResize(minWidth);
          else if (e.key === 'End') onResize(maxWidth);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {/* Top 3-Tab Switcher (Properties | Code | Tweaks) + Close */}
      <div className="h-[40px] shrink-0 px-2.5 border-b border-[#141413]/[0.08] flex items-center justify-between">
        <div role="tablist" aria-label={t("Inspector")} className="flex items-center gap-0.5" onKeyDown={(e) => {
          const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
          const current = tabs.indexOf(e.target as HTMLButtonElement);
          let next = current;
          if (e.key === 'ArrowRight') next = (current + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length;
          else if (e.key === 'Home') next = 0;
          else if (e.key === 'End') next = tabs.length - 1;
          else return;
          e.preventDefault();
          e.stopPropagation();
          tabs[next].focus();
          tabs[next].click();
        }}>
          {(
            [
              { id: 'properties', label: t("Properties") },
              { id: 'code', label: t("Code") },
              { id: 'tweaks', label: t("Tweaks") },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                id={`${inspectorId}-tab-${t.id}`}
                role="tab"
                aria-selected={active}
                aria-controls={active ? `${inspectorId}-panel` : undefined}
                tabIndex={active ? 0 : -1}
                onClick={() => onChangeTab(t.id)}
                className={`px-2 py-1.5 text-[12px] rounded-md transition-colors cursor-pointer relative ${
                  active ? 'text-[#141413] font-semibold' : 'text-[#8C8A82] hover:text-[#141413]'
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute left-2 right-2 -bottom-[5px] h-[2px] rounded-full bg-[#141413]" />
                )}
              </button>
            );
          })}
        </div>
        <button
          onClick={onClose}
          title={t("Collapse inspector")}
          className="w-6 h-6 rounded-md text-[#8C8A82] hover:text-[#141413] hover:bg-[#F3F2EC] flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Expandable Layer + Inner DOM Outline Tree */}
      {activeTab !== 'tweaks' && (
        <div className="shrink-0 border-b border-[#141413]/[0.08]">
          <div className="flex items-center gap-2 px-2 pt-1.5">
            <input type="search" value={layerSearch} aria-label={t("Search layers")} placeholder={t("Search layers")}
              onChange={e => setLayerSearch(e.target.value)} className="h-6 flex-1 min-w-0 rounded bg-[#F3F3F1] px-2 text-[11px]" />
            <input type="range" min={72} max={420} step={12} value={layerHeight} aria-label={t("Layer tree height")} title={t("Layer tree height")}
              onChange={e => {
                setLayerHeight(Number(e.target.value));
                try { localStorage.setItem('open-design.layer-tree-height', e.target.value); } catch { /* Use the in-memory setting. */ }
              }} className="w-14 h-3 accent-[#77746B]" />
          </div>
          <div role="tree" ref={treeRef} aria-label={t("Layers")} style={{ maxHeight: `min(${layerHeight}px, 35vh)` }} className="overflow-y-auto studio-scroll px-2 py-1.5 space-y-0.5">
            {headings.filter(h => matches(h.text)).map((h) => {
              const active = selection?.kind === 'heading' && selection.id === h.id;
              return (
                <button
                  key={h.id}
                  data-layer-focus="" role="treeitem" aria-selected={active}
                  onClick={() => onSelect({ kind: 'heading', id: h.id })}
                  className={`w-full px-2 py-1 rounded-md text-left flex items-center gap-1.5 text-[11.5px] truncate cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/10 text-[#2563EB] font-medium'
                      : 'text-[#5E5D59] hover:bg-[#F5F4F0]'
                  }`}
                >
                  <Type className="w-3 h-3 shrink-0 opacity-65" />
                  <span className="truncate">{t("Title “")}{h.text || t("Empty")}”</span>
                </button>
              );
            })}
            {artboards.map((ab) => {
              const active = selection?.kind === 'artboard' && selection.id === ab.id;
              const domNodes = filterTree(domTreeMap[ab.id] || []);
              if (!matches(ab.title) && !domNodes.length) return null;
              const isExp = Boolean((search && domNodes.length) || expandedArtboards[ab.id]);
              return (
                <div key={ab.id}>
                  <div
                    role="treeitem" data-layer-focus="" aria-selected={active && !innerElement} tabIndex={0} onKeyDown={layerKey}
                    onClick={() => onSelect({ kind: 'artboard', id: ab.id })}
                    className={`w-full px-1.5 py-1 rounded-md text-left flex items-center justify-between gap-1 text-[11.5px] cursor-pointer ${
                      active && !innerElement
                        ? 'bg-[#2563EB]/10 text-[#2563EB] font-medium'
                        : 'text-[#141413] hover:bg-[#F5F4F0]'
                    } ${ab.hidden ? 'opacity-45' : ''}`}
                  >
                    <span className="flex items-center gap-1 min-w-0">
                      <button
                        title={t("Expand layers")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedArtboards((m) => ({ ...m, [ab.id]: !m[ab.id] }));
                        }}
                        className="w-4 h-4 flex items-center justify-center text-[#8C8A82] hover:text-[#141413] shrink-0 cursor-pointer"
                      >
                        {isExp ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                      </button>
                      <Hash className="w-3 h-3 shrink-0 opacity-65" />
                      <span className="truncate">{ab.title}</span>
                    </span>
                    {ab.locked && <Lock className="w-2.5 h-2.5 shrink-0 opacity-50" />}
                  </div>
                  {isExp && domNodes.length > 0 && (
                    <div className="mt-0.5 space-y-0.5">{renderDomNodes(ab.id, domNodes, 1)}</div>
                  )}
                  {!isExp && active && innerElement && (
                    <div className="pl-6 pr-2 py-0.5 flex items-center gap-1 text-[11px] font-mono-code text-[#2563EB]">
                      <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                      <span className="truncate">
                        {selectionLabel || `<${innerElement.tagName}>${innerElement.className ? '.' + innerElement.className.split(' ')[0] : ''}`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
            {stickyNotes.filter(sn => matches([sn.title, ...sn.bullets].join(' '))).map((sn) => {
              const active = selection?.kind === 'sticky' && selection.id === sn.id;
              return (
                <button
                  key={sn.id}
                  data-layer-focus="" role="treeitem" aria-selected={active}
                  onClick={() => onSelect({ kind: 'sticky', id: sn.id })}
                  className={`w-full px-2 py-1 rounded-md text-left flex items-center gap-1.5 text-[11.5px] truncate cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/10 text-[#2563EB] font-medium'
                      : 'text-[#5E5D59] hover:bg-[#F5F4F0]'
                  }`}
                >
                  <StickyNote fill={stickySwatch(sn.color).fill} className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {t("Note “")}{sn.title || sn.bullets[0] || t("Sticky note")}”
                  </span>
                </button>
              );
            })}
            {shapes.filter(sh => matches(shapeName(sh.kind))).map((sh) => {
              const active = selection?.kind === 'shape' && selection.id === sh.id;
              return (
                <button
                  key={sh.id}
                  data-layer-focus="" role="treeitem" aria-selected={active}
                  onClick={() => onSelect({ kind: 'shape', id: sh.id })}
                  className={`w-full px-2 py-1 rounded-md text-left flex items-center gap-1.5 text-[11.5px] truncate cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/10 text-[#2563EB] font-medium'
                      : 'text-[#5E5D59] hover:bg-[#F5F4F0]'
                  }`}
                >
                  <Square className="w-3 h-3 shrink-0 opacity-65" />
                  <span className="truncate capitalize">
                    {shapeName(sh.kind)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Compact Quick Alignment & Action Strip */}
          {(exactArtboard || exactSticky || exactHeading || exactShape || innerElement) && !exactLine && (
            <div className="px-2.5 py-1.5 border-t border-[#141413]/[0.06] bg-[#FAF9F7] flex items-center justify-between text-[#5E5D59]">
              <div className="flex items-center gap-0.5">
                <IconMicroBtn
                  title={t("Align left")} disabled={alignmentDisabled}
                  onClick={() =>
                    innerElement && onUpdateInnerStyle
                      ? onUpdateInnerStyle({ textAlign: 'left' })
                      : onAlignSelection?.('left')
                  }
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </IconMicroBtn>
                <IconMicroBtn
                  title={t("Center horizontally")} disabled={alignmentDisabled}
                  onClick={() =>
                    innerElement && onUpdateInnerStyle
                      ? onUpdateInnerStyle({ textAlign: 'center' })
                      : onAlignSelection?.('center')
                  }
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </IconMicroBtn>
                <IconMicroBtn
                  title={t("Align right")} disabled={alignmentDisabled}
                  onClick={() =>
                    innerElement && onUpdateInnerStyle
                      ? onUpdateInnerStyle({ textAlign: 'right' })
                      : onAlignSelection?.('right')
                  }
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </IconMicroBtn>
              </div>
              <div className="flex items-center gap-0.5">
                <IconMicroBtn
                  title={t("Duplicate (⌘D)")}
                  onClick={() =>
                    innerElement && onDuplicateInnerElement
                      ? onDuplicateInnerElement()
                      : onDuplicateSelection?.()
                  }
                >
                  <Copy className="w-3.5 h-3.5" />
                </IconMicroBtn>
                {exactArtboard && !innerElement && (
                  <>
                    <IconMicroBtn
                      title={exactArtboard.hidden ? t("Show artboard") : t("Hide artboard")}
                      onClick={() =>
                        onUpdateArtboardMeta(exactArtboard.id, { hidden: !exactArtboard.hidden })
                      }
                    >
                      {exactArtboard.hidden ? (
                        <EyeOff className="w-3.5 h-3.5 text-[#D97757]" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </IconMicroBtn>
                    <IconMicroBtn
                      title={exactArtboard.locked ? t("Unlock position") : t("Lock position")}
                      onClick={() =>
                        onUpdateArtboardMeta(exactArtboard.id, { locked: !exactArtboard.locked })
                      }
                    >
                      {exactArtboard.locked ? (
                        <Lock className="w-3.5 h-3.5 text-[#2563EB]" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" />
                      )}
                    </IconMicroBtn>
                  </>
                )}
                <IconMicroBtn
                  title={t("Delete")}
                  danger
                  onClick={() =>
                    innerElement && onDeleteInnerElement ? onDeleteInnerElement() : onDeleteSelected()
                  }
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </IconMicroBtn>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: PROPERTIES */}
      {activeTab === 'properties' && (
        <div role="tabpanel" id={`${inspectorId}-panel`} aria-labelledby={`${inspectorId}-tab-${activeTab}`} className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#141413]/[0.07]">
          {exactArtboard?.html.includes('data-dc-missing-image') && (
            <MissingImages key={exactArtboard.id} board={exactArtboard}
              onUpdate={onUpdateArtboardHtml} />
          )}
          {/* Case A: Inner DOM Element Selected inside an Artboard */}
          {innerElement && onUpdateInnerStyle ? (
            <>
              <div className="px-3.5 py-2 flex items-center justify-between gap-2 bg-[#F8FAFF]">
                <span title={innerElement.breadcrumb.join(' › ')} className="font-mono-code text-[11px] font-semibold text-[#2563EB] truncate">
                  {selectionLabel || innerElement.breadcrumb.join(' › ')}
                </span>
                {!multiElement && onSelectInnerParent && (
                  <button
                    title={t("Select parent container")}
                    disabled={innerElement.breadcrumb.length < 2}
                    onClick={onSelectInnerParent}
                    className="text-[11px] text-[#5E5D59] hover:text-[#141413] bg-white border border-[#141413]/[0.09] px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                  >
                    <ArrowUpLeft className="w-3 h-3" />
                    {t("Parent")}
                  </button>
                )}
              </div>

              {parentPlacement && <p className="px-3.5 py-1.5 text-[11px] text-[#73501B]">
                {t("The parent {0} layout controls placement.", innerElement.parentLayout || '')}
              </p>}
              {innerElement.isTextEditable && onUpdateInnerText && (
                <PropSection title={t("Content")}>
                  <textarea
                    rows={3}
                    value={innerElement.text}
                    onChange={(e) => onUpdateInnerText(e.target.value)}
                    className="w-full rounded-md bg-[#F6F6F4] border border-[#141413]/[0.09] focus:border-[#2563EB] px-2 py-1.5 text-[11.5px] text-[#141413] outline-none resize-y"
                  />
                </PropSection>
              )}

              {/* Size Section with Hug / Fill / Fixed dropdowns */}
              <PropSection title={t("Size")}>
                <div className="space-y-1.5">
                  <PropRow label={t("Width")}>
                    <div className="flex items-center gap-1 w-full">
                      <input
                        type="text"
                        value={widthDraft}
                        onChange={(e) => setWidthDraft(e.target.value)}
                        onBlur={() => {
                          const norm = normalizeCssLength(widthDraft);
                          if (norm !== (innerElement.styles.width || '')) {
                            onUpdateInnerStyle({ width: norm });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                      />
                      <select
                        value={detectSizeMode(widthDraft)}
                        onChange={(e) => {
                          const m = e.target.value as SizeMode;
                          const next =
                            m === 'fill'
                              ? '100%'
                              : m === 'hug'
                                ? 'fit-content'
                                : `${Math.round(innerElement.rect.width) || 200}px`;
                          setWidthDraft(next);
                          onUpdateInnerStyle({ width: next });
                        }}
                        className="w-[58px] h-7 px-1 rounded-md bg-[#F3F3F1] text-[11px] text-[#4A4945] outline-none cursor-pointer shrink-0"
                      >
                        <option value="hug">{t("Hug")}</option>
                        <option value="fill">{t("Fill")}</option>
                        <option value="fixed">{t("Fixed")}</option>
                      </select>
                    </div>
                  </PropRow>
                  <PropRow label={t("Height")}>
                    <div className="flex items-center gap-1 w-full">
                      <input
                        type="text"
                        value={heightDraft}
                        onChange={(e) => setHeightDraft(e.target.value)}
                        onBlur={() => {
                          const norm = normalizeCssLength(heightDraft);
                          if (norm !== (innerElement.styles.height || '')) {
                            onUpdateInnerStyle({ height: norm });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                      />
                      <select
                        value={detectSizeMode(heightDraft)}
                        onChange={(e) => {
                          const m = e.target.value as SizeMode;
                          const next =
                            m === 'fill'
                              ? '100%'
                              : m === 'hug'
                                ? 'auto'
                                : `${Math.round(innerElement.rect.height) || 80}px`;
                          setHeightDraft(next);
                          onUpdateInnerStyle({ height: next });
                        }}
                        className="w-[58px] h-7 px-1 rounded-md bg-[#F3F3F1] text-[11px] text-[#4A4945] outline-none cursor-pointer shrink-0"
                      >
                        <option value="hug">{t("Hug")}</option>
                        <option value="fill">{t("Fill")}</option>
                        <option value="fixed">{t("Fixed")}</option>
                      </select>
                    </div>
                  </PropRow>
                  <PropRow label={t("Min height")}>
                    <input
                      type="text"
                      value={minHeightDraft}
                      onChange={(e) => setMinHeightDraft(e.target.value)}
                      onBlur={() => {
                        const norm = normalizeCssLength(minHeightDraft);
                        if (norm !== (innerElement.styles.minHeight || '')) {
                          onUpdateInnerStyle({ minHeight: norm });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      placeholder="0px"
                      className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                    />
                  </PropRow>
                  <PropRow label={t("Position")}>
                    <select
                      aria-label={t("Position")}
                      value={innerElement.styles.position || 'static'}
                      onChange={(e) => onUpdateInnerStyle({ position: e.target.value })}
                      className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none cursor-pointer"
                    >
                      <option value="static">{t("Inline")}</option>
                      <option value="relative">{t("Relative")}</option>
                      <option value="absolute">{t("Absolute")}</option>
                      <option value="fixed">{t("Fixed")}</option>
                      <option value="sticky">{t("Sticky")}</option>
                    </select>
                  </PropRow>
                  <PropRow label={t("Grow")}>
                    <CompactNumber
                      value={parseFloat(innerElement.styles.flexGrow || '0') || 0}
                      min={0}
                      max={12}
                      onChange={(v) => onUpdateInnerStyle({ flexGrow: String(v) })}
                    />
                  </PropRow>
                </div>
              </PropSection>

              {/* Layout Section */}
              <PropSection title={t("Layout")}>
                <div className="space-y-1.5">
                  <PropRow label={t("Layout")}>
                    <select
                      value={
                        innerElement.styles.display?.includes('grid')
                          ? 'grid'
                          : innerElement.styles.display?.includes('flex')
                            ? 'flex'
                            : 'block'
                      }
                      onChange={(e) => onUpdateInnerStyle({ display: e.target.value })}
                      className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none cursor-pointer"
                    >
                      <option value="block">{t("Block")}</option>
                      <option value="flex">{t("Flex")}</option>
                      <option value="grid">{t("Grid")}</option>
                    </select>
                  </PropRow>
                  {innerElement.styles.display?.includes('flex') && (
                    <PropRow label={t("Direction")}>
                      <div className="grid grid-cols-2 bg-[#F3F2EC] p-0.5 rounded-md h-7 w-full text-[11px]">
                        {(['row', 'column'] as const).map((dir) => (
                          <button
                            key={dir}
                            onClick={() => onUpdateInnerStyle({ flexDirection: dir })}
                            className={`rounded cursor-pointer capitalize ${
                              innerElement.styles.flexDirection === dir
                                ? 'bg-white text-[#141413] font-medium shadow-2xs'
                                : 'text-[#73716A]'
                            }`}
                          >
                            {dir}
                          </button>
                        ))}
                      </div>
                    </PropRow>
                  )}
                  {innerElement.styles.display?.includes('grid') && (
                    <>
                      <PropRow label={t("Columns")}>
                        <input
                          type="text"
                          value={gridColsDraft}
                          onChange={(e) => setGridColsDraft(e.target.value)}
                          onBlur={() => {
                            const val = gridColsDraft.trim();
                            if (val !== (innerElement.styles.gridTemplateColumns || '')) {
                              onUpdateInnerStyle({ gridTemplateColumns: val });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          placeholder="1fr 1fr"
                          className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                        />
                      </PropRow>
                      <PropRow label={t("Rows")}>
                        <input
                          type="text"
                          value={gridRowsDraft}
                          onChange={(e) => setGridRowsDraft(e.target.value)}
                          onBlur={() => {
                            const val = gridRowsDraft.trim();
                            if (val !== (innerElement.styles.gridTemplateRows || '')) {
                              onUpdateInnerStyle({ gridTemplateRows: val });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          placeholder="auto"
                          className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                        />
                      </PropRow>
                    </>
                  )}
                  <PropRow label={t("Gap")}>
                    <input
                      type="text"
                      value={gapDraft}
                      onChange={(e) => setGapDraft(e.target.value)}
                      onBlur={() => {
                        const norm = normalizeCssLength(gapDraft);
                        if (norm !== (innerElement.styles.gap || '')) {
                          onUpdateInnerStyle({ gap: norm });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      placeholder="12px"
                      className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                    />
                  </PropRow>
                  <PropRow label={t("Padding")}>
                    <div className="flex items-center gap-1 w-full">
                      <CompactNumber
                        value={parsePx(innerElement.styles.paddingTop, 0)}
                        mixed={innerElement.mixedStyles.some(key => key.startsWith('padding'))}
                        suffix="px"
                        onChange={(v) => onUpdateInnerStyle({ padding: `${v}px` })}
                      />
                      <button
                        onClick={() => setExpandedPad((v) => !v)}
                        title={t("Set padding for each side")}
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 cursor-pointer ${
                          expandedPad
                            ? 'bg-[#2563EB]/12 text-[#2563EB]'
                            : 'text-[#8C8A82] hover:bg-[#F3F2EC]'
                        }`}
                      >
                        <FourSideIcon />
                      </button>
                    </div>
                  </PropRow>
                  {expandedPad && (
                    <div className="grid grid-cols-4 gap-1 pt-0.5">
                      {(
                        [
                          { k: 'paddingTop', l: 'T' },
                          { k: 'paddingRight', l: 'R' },
                          { k: 'paddingBottom', l: 'B' },
                          { k: 'paddingLeft', l: 'L' },
                        ] as const
                      ).map((side) => (
                        <div key={side.k}>
                          <span className="block text-[9.5px] text-[#8C8A82] text-center mb-0.5">
                            {side.l}
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={innerElement.mixedStyles.includes(side.k) ? '' : parsePx(innerElement.styles[side.k], 0)}
                            placeholder={t('Mixed')}
                            onChange={(e) =>
                              onUpdateInnerStyle({ [side.k]: `${Math.max(0, Number(e.target.value))}px` })
                            }
                            className="w-full h-6 px-1 rounded bg-[#F3F3F1] font-mono-code text-[11px] text-center outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </PropSection>

              {/* Typography Section (shown for text elements) */}
              {!innerElement.isContainer && (
                <PropSection title={t("Typography")}>
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <span className="block text-[10.5px] text-[#8C8A82] mb-0.5">{t("Size")}</span>
                        <CompactNumber
                          value={parsePx(innerElement.styles.fontSize, 13)}
                          suffix="px"
                          min={8}
                          max={96}
                          onChange={(v) => onUpdateInnerStyle({ fontSize: `${v}px` })}
                        />
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#8C8A82] mb-0.5">{t("Weight")}</span>
                        <select
                          value={String(parseInt(innerElement.styles.fontWeight, 10) || 400)}
                          onChange={(e) => onUpdateInnerStyle({ fontWeight: e.target.value })}
                          className="w-full h-7 px-1.5 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none"
                        >
                          <option value="400">{t("Regular")}</option>
                          <option value="500">{t("Medium")}</option>
                          <option value="600">{t("Semibold")}</option>
                          <option value="700">{t("Bold")}</option>
                        </select>
                      </div>
                    </div>
                    <PropRow label={t("Color")}>
                      <ColorPicker showLabel
                        label={t("Text color")} category="text" mixed={innerElement.mixedStyles.includes('color')} value={innerElement.styles.color || '#141413'}
                        contrast={innerElement.textContrast}
                        onChange={(c) => onUpdateInnerStyle({ color: c })}
                      />
                    </PropRow>
                  </div>
                </PropSection>
              )}

              {/* Appearance Section (Fill / Opacity / Radius / 4-State Border) */}
              <PropSection title={t("Appearance")}>
                <div className="space-y-2">
                  <PropRow label={t("Fill")}>
                    <div className="flex items-center gap-1 w-full">
                      <ColorPicker showLabel
                        value={innerElement.styles.backgroundColor || ''}
                        mixed={innerElement.mixedStyles.includes('backgroundColor')}
                        label={t("Fill")}
                        onChange={(c) => onUpdateInnerStyle({ backgroundColor: c })}
                        fullWidth
                      />
                      {innerElement.styles.backgroundColor && (
                        <button
                          title={t("Clear fill")}
                          onClick={() => onUpdateInnerStyle({ backgroundColor: 'transparent' })}
                          className="w-6 h-6 rounded hover:bg-[#F3F2EC] text-[#8C8A82] flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </PropRow>
                  <PropRow label={t("Opacity")}>
                    <div className="flex items-center gap-2 w-full">
                      <span className="h-7 px-2 rounded-md bg-[#F3F3F1] font-mono-code text-[11px] text-[#141413] inline-flex items-center shrink-0">
                        {parseOpacityPct(innerElement.styles.opacity, 100)}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={parseOpacityPct(innerElement.styles.opacity, 100)}
                        onChange={(e) =>
                          onUpdateInnerStyle({ opacity: String(Number(e.target.value) / 100) })
                        }
                        className="studio-slider flex-1"
                      />
                    </div>
                  </PropRow>
                  <PropRow label={t("Radius")}>
                    <CompactNumber
                      value={parsePx(innerElement.styles.borderRadius, 0)}
                      mixed={innerElement.mixedStyles.some(key => key === 'borderRadius' || key.endsWith('-radius'))}
                      suffix="px"
                      min={0}
                      max={999}
                      onChange={(v) => onUpdateInnerStyle({ borderRadius: `${v}px` })}
                    />
                  </PropRow>
                  <PropRow label={t("Border")}>
                    <BorderStyleToggle
                      value={
                        parsePx(innerElement.styles.borderWidth, 0) === 0 ||
                        innerElement.styles.borderStyle === 'none'
                          ? 'none'
                          : ((innerElement.styles.borderStyle as 'solid' | 'dashed' | 'dotted') || 'solid')
                      }
                      onChange={(bs) => {
                        if (multiElement) {
                          onUpdateInnerStyle({ borderStyle: bs });
                        } else if (bs === 'none') {
                          onUpdateInnerStyle({ borderWidth: '0px', borderStyle: 'none' });
                        } else {
                          const curW = parsePx(innerElement.styles.borderWidth, 0);
                          onUpdateInnerStyle({
                            borderStyle: bs,
                            borderWidth: `${Math.max(1, curW)}px`,
                            borderColor: innerElement.styles.borderColor || '#D4D4D0',
                          });
                        }
                      }}
                    />
                  </PropRow>
                  {parsePx(innerElement.styles.borderWidth, 0) > 0 &&
                    innerElement.styles.borderStyle !== 'none' && (
                      <PropRow label="">
                        <div className="flex items-center gap-1 w-full">
                          <CompactNumber
                            label={t("Border width")}
                            value={parsePx(innerElement.styles.borderWidth, 1)}
                            mixed={innerElement.mixedStyles.some(key => key === 'borderWidth' || key.endsWith('-width'))}
                            suffix="px"
                            min={1}
                            max={12}
                            onChange={(w) => onUpdateInnerStyle({ borderWidth: `${w}px` })}
                          />
                          <ColorPicker showLabel
                            label={t("Stroke")} category="border" value={innerElement.styles.borderColor || '#D4D4D0'}
                            mixed={innerElement.mixedStyles.some(key => key === 'borderColor' || /^border-.+-color$/.test(key))}
                            onChange={(c) => onUpdateInnerStyle({ borderColor: c })}
                          />
                        </div>
                      </PropRow>
                    )}
                </div>
              </PropSection>

              <StyleDetails key={'details-' + innerKey} element={innerElement} update={onUpdateInnerStyle}/>
              {/* Effects Section (collapsible via + button) */}
              <div className="px-3.5 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[#141413]">{t("Effects")}</span>
                  <button aria-label={t("Toggle effects")} aria-expanded={showEffects}
                    onClick={() => setShowEffects((v) => !v)}
                    className="w-5 h-5 rounded hover:bg-[#F3F2EC] text-[#5E5D59] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                {showEffects && (
                  <div className="mt-2">
                    <PropRow label={t("Shadow")}>
                      <select
                        value={
                          shadowPresets().find((p) => p.css === innerElement.styles.boxShadow)?.id ||
                          (innerElement.styles.boxShadow ? 'card' : 'none')
                        }
                        onChange={(e) => {
                          const found = shadowPresets().find((p) => p.id === e.target.value);
                          if (found) onUpdateInnerStyle({ boxShadow: found.css });
                        }}
                        className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none"
                      >
                        {shadowPresets().map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </PropRow>
                  </div>
                )}
              </div>

              {selectedArtboard && innerElement && <CropExport key={innerKey} board={selectedArtboard} element={innerElement} crop={previewTools.crop}/>}
              {/* Link Section (URL input + Artboard destination) */}
              {!multiElement && onUpdateInnerAttr && (
                <PropSection title={t("Link")}>
                  <div className="space-y-1.5">
                    <PropRow label={t("Destination")}>
                      <input
                        type="text"
                        value={linkUrlDraft}
                        onChange={(e) => setLinkUrlDraft(e.target.value)}
                        onBlur={() => onUpdateInnerAttr('href', linkUrlDraft.trim() || null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        placeholder="https://..."
                        className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] text-[11px] outline-none"
                      />
                    </PropRow>
                    <PropRow label={t("Artboard")}>
                      <select
                        value={innerElement.linkTarget || ''}
                        onChange={(e) =>
                          onUpdateInnerAttr('data-dc-link', e.target.value || null)
                        }
                        className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none"
                      >
                        <option value="">{t("None")}</option>
                        {linkTargets.map((ab) => (
                          <option key={ab.id} value={ab.id}>
                            {ab.title}
                          </option>
                        ))}
                      </select>
                    </PropRow>
                  </div>
                </PropSection>
              )}

              {/* Advanced Section */}
              <div className="px-3.5 py-2.5">
                <button
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full flex items-center justify-between text-[11.5px] font-semibold text-[#141413] cursor-pointer"
                >
                  <span>{t("Advanced")}</span>
                  {showAdvanced ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#8C8A82]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#8C8A82]" />
                  )}
                </button>
                {showAdvanced && (
                  <div className="mt-2 space-y-2">
                    {!multiElement && onUpdateInnerAttr && (
                      <PropRow label={t("Class")}>
                        <input
                          type="text"
                          value={classDraft}
                          onChange={(e) => setClassDraft(e.target.value)}
                          onBlur={() => {
                            const trimmed = classDraft.trim();
                            if (trimmed !== (innerElement.className || '').trim()) {
                              onUpdateInnerAttr('class', trimmed || null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] font-mono-code text-[11px] outline-none"
                        />
                      </PropRow>
                    )}
                    <div className="flex items-center gap-1">
                      <input
                        placeholder="cssProp"
                        value={customCssKey}
                        onChange={(e) => setCustomCssKey(e.target.value)}
                        className="w-1/2 h-7 px-1.5 rounded-md bg-[#F3F3F1] font-mono-code text-[10.5px] outline-none"
                      />
                      <input
                        placeholder="value"
                        value={customCssVal}
                        onChange={(e) => setCustomCssVal(e.target.value)}
                        className="w-1/2 h-7 px-1.5 rounded-md bg-[#F3F3F1] font-mono-code text-[10.5px] outline-none"
                      />
                      <button
                        title={t("Apply style")}
                        onClick={() => {
                          if (!customCssKey.trim()) return;
                          onUpdateInnerStyle({ [customCssKey.trim()]: customCssVal.trim() });
                          setCustomCssKey('');
                          setCustomCssVal('');
                        }}
                        className="w-7 h-7 rounded-md bg-[#141413] text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : exactArtboard ? (
            /* Case B: Selected Artboard on Canvas (focused strictly on geometry & appearance; Tweaks live in Tweaks tab!) */
            <>
              <PropSection title={t("Artboard")}>
                <div className="space-y-2">
                  <RenameInput key={exactArtboard.id + ':' + exactArtboard.title}
                    autoFocus={false}
                    name={exactArtboard.title}
                    label={t("Rename artboard")}
                    onFinish={next => { if (next) onUpdateArtboardMeta(exactArtboard.id, { title: next }); }}
                    className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] border border-transparent focus:border-[#2563EB] text-[12px] text-[#141413] outline-none"
                  />
                  {onEnterInspectArtboard && (
                    <button
                      onClick={() => onEnterInspectArtboard(exactArtboard.id)}
                      className="w-full h-7 rounded-md bg-[#2563EB]/[0.09] hover:bg-[#2563EB]/[0.15] text-[#2563EB] font-medium text-[11.5px] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{t("Select an element on the artboard")}</span>
                    </button>
                  )}
                </div>
              </PropSection>

              <PropSection title={t("Size")}>
                <div className="space-y-1.5">
                  <PropRow label={t("Width")}>
                    <CompactNumber
                      value={Math.round(exactArtboard.width)}
                      suffix="px"
                      min={240}
                      max={2560}
                      onChange={(v) =>
                        onUpdateArtboardMeta(exactArtboard.id, { width: Math.max(240, v) })
                      }
                    />
                  </PropRow>
                  <PropRow label={t("Height")}>
                    <CompactNumber
                      value={Math.round(exactArtboard.height)}
                      suffix="px"
                      min={180}
                      max={Math.max(2400, exactArtboard.height)}
                      onChange={(v) =>
                        onUpdateArtboardMeta(exactArtboard.id, { height: Math.max(180, v) })
                      }
                    />
                  </PropRow>
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <div>
                      <span className="block text-[10px] text-[#8C8A82] mb-0.5">X</span>
                      <CompactNumber
                        value={Math.round(exactArtboard.x)}
                        suffix="px"
                        onChange={(v) => onUpdateArtboardMeta(exactArtboard.id, { x: v })}
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#8C8A82] mb-0.5">Y</span>
                      <CompactNumber
                        value={Math.round(exactArtboard.y)}
                        suffix="px"
                        onChange={(v) => onUpdateArtboardMeta(exactArtboard.id, { y: v })}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-1">
                    {[
                      { label: t("Desktop"), w: 1440, h: 1024 },
                      { label: t("Tablet"), w: 834, h: 1194 },
                      { label: t("Mobile"), w: 390, h: 844 },
                    ].map((p) => (
                      <button
                        key={p.label}
                        onClick={() =>
                          onUpdateArtboardMeta(exactArtboard.id, { width: p.w, height: p.h })
                        }
                        className="h-6 rounded bg-[#F3F3F1] hover:bg-[#ECEBE6] text-[10.5px] text-[#5E5D59] font-medium cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </PropSection>

              <BoardLayout key={exactArtboard.id} board={exactArtboard} boards={artboards} update={onUpdateArtboardMeta}/>
              <PropSection title={t("Appearance")}>
                <div className="space-y-2">
                  <PropRow label={t("Opacity")}>
                    <div className="flex items-center gap-2 w-full">
                      <span className="h-7 px-2 rounded-md bg-[#F3F3F1] font-mono-code text-[11px] text-[#141413] inline-flex items-center shrink-0">
                        {Math.round((exactArtboard.opacity ?? 1) * 100)}%
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round((exactArtboard.opacity ?? 1) * 100)}
                        onChange={(e) =>
                          onUpdateArtboardMeta(exactArtboard.id, {
                            opacity: Number(e.target.value) / 100,
                          })
                        }
                        className="studio-slider flex-1"
                      />
                    </div>
                  </PropRow>
                  <PropRow label={t("Radius")}>
                    <CompactNumber
                      value={exactArtboard.borderRadius ?? 6}
                      suffix="px"
                      min={0}
                      max={40}
                      onChange={(v) => onUpdateArtboardMeta(exactArtboard.id, { borderRadius: v })}
                    />
                  </PropRow>
                  <PropRow label={t("Border")}>
                    <BorderStyleToggle
                      value={exactArtboard.borderStyle || 'none'}
                      onChange={(bs) =>
                        onUpdateArtboardMeta(exactArtboard.id, {
                          borderStyle: bs,
                          borderWidth: bs === 'none' ? 0 : Math.max(1, exactArtboard.borderWidth || 1),
                          borderColor: exactArtboard.borderColor || '#D4D4D0',
                        })
                      }
                    />
                  </PropRow>
                  <PropRow label={t("Shadow")}>
                    <select
                      value={exactArtboard.shadow || 'card'}
                      onChange={(e) =>
                        onUpdateArtboardMeta(exactArtboard.id, {
                          shadow: e.target.value as ArtboardItem['shadow'],
                        })
                      }
                      className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[11.5px] outline-none"
                    >
                      <option value="none">{t("None")}</option>
                      <option value="soft">{t("Soft")}</option>
                      <option value="card">{t("Card")}</option>
                      <option value="elevated">{t("Elevated")}</option>
                    </select>
                  </PropRow>
                </div>
              </PropSection>

              <div className="px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#8C8A82]">
                  <span>{t("File")}</span>
                  <span className="font-mono-code text-[#5E5D59] truncate max-w-[165px]">
                    {exactArtboard.fileName}
                  </span>
                </div>
                <button
                  onClick={onDeleteSelected}
                  className="w-full h-7 rounded-lg border border-[#B84A39]/25 text-[#B84A39] hover:bg-[#B84A39]/[0.07] text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t("Delete artboard")}
                </button>
              </div>
            </>
          ) : exactSticky ? (
            /* Case C: Selected Sticky Note */
            <>
              <PropSection title={t("Sticky Note")}>
                <input
                  type="text"
                  value={exactSticky.title}
                  placeholder={t("Optional title")}
                  onChange={(e) => onUpdateSticky(exactSticky.id, { title: e.target.value })}
                  className="w-full h-7 px-2 rounded-md bg-[#F3F3F1] text-[12px] outline-none"
                />
              </PropSection>
              <PropSection title={t("Appearance")}>
                <div className="space-y-2">
                  <PropRow label={t("Color")}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {stickyPalette.map((swatch) => (
                        <button
                          key={swatch.id} title={t(swatch.label)} aria-label={t(swatch.label)}
                          aria-pressed={exactSticky.color === swatch.id}
                          onClick={() => onUpdateSticky(exactSticky.id, { color: swatch.id })}
                          style={{ backgroundColor: swatch.fill }}
                          className={`w-6 h-6 rounded-full border cursor-pointer ${
                            exactSticky.color === swatch.id
                              ? 'ring-2 ring-offset-1 ring-[#141413] border-black/20'
                              : 'border-black/15'
                          }`}
                        />
                      ))}
                    </div>
                  </PropRow>
                  <PropRow label={t("Width")}>
                    <CompactNumber
                      value={Math.round(exactSticky.width)}
                      suffix="px"
                      min={180}
                      max={900}
                      onChange={(v) => onUpdateSticky(exactSticky.id, { width: Math.max(180, v) })}
                    />
                  </PropRow>
                </div>
              </PropSection>
              <div className="px-3.5 py-2.5">
                <button
                  onClick={onDeleteSelected}
                  className="w-full h-7 rounded-lg border border-[#B84A39]/25 text-[#B84A39] hover:bg-[#B84A39]/[0.07] text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t("Delete note")}
                </button>
              </div>
            </>
          ) : exactHeading ? (
            /* Case D: Selected Heading */
            <>
              <PropSection title={t("Text")}>
                <textarea
                  rows={2}
                  value={exactHeading.text}
                  onChange={(e) => onUpdateHeading(exactHeading.id, { text: e.target.value })}
                  className="w-full px-2 py-1.5 rounded-md bg-[#F3F3F1] text-[12px] outline-none resize-none"
                />
              </PropSection>
              <PropSection title={t("Typography")}>
                <div className="space-y-2">
                  <PropRow label={t("Size")}>
                    <NoteTextStylePicker size={canvasTextSize(exactHeading)} variant="Title" disabled={exactHeading.locked}
                      onSize={(px, size) => onUpdateHeading(exactHeading.id, {
                        kind: 'text', size: size ?? 'md', customSize: size ? undefined : px,
                        bold: exactHeading.bold ?? exactHeading.kind !== 'text',
                      })} />
                  </PropRow>
                  <PropRow label={t("Color")}>
                    <ColorPicker showLabel
                      label={t("Text color")} category="text" value={exactHeading.color || (exactHeading.kind === 'text' ? '#191919' : '#141413')} contrast={null}
                      onChange={(c) => onUpdateHeading(exactHeading.id, { color: c })}
                    />
                  </PropRow>
                </div>
              </PropSection>
              <div className="px-3.5 py-2.5">
                <button
                  onClick={onDeleteSelected}
                  className="w-full h-7 rounded-lg border border-[#B84A39]/25 text-[#B84A39] hover:bg-[#B84A39]/[0.07] text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t("Delete text")}
                </button>
              </div>
            </>
          ) : exactShape ? (
            /* Case E: Selected Shape */
            <>
              {exactLine ? (
                <LineProperties shape={exactLine} onChange={patch => onUpdateShape(exactLine.id, patch)} />
              ) : (
                <PropSection title={t("Shape ({0})", shapeName(exactShape.kind))}>
                  <div className="space-y-1.5">
                    <PropRow label={t("Width")}>
                      <CompactNumber
                        value={Math.round(exactShape.width)}
                        suffix="px"
                        min={20}
                        onChange={(v) => onUpdateShape(exactShape.id, { width: Math.max(20, v) })}
                      />
                    </PropRow>
                    <PropRow label={t("Height")}>
                      <CompactNumber
                        value={Math.round(exactShape.height)}
                        suffix="px"
                        min={4}
                        onChange={(v) => onUpdateShape(exactShape.id, { height: Math.max(4, v) })}
                      />
                    </PropRow>
                    <PropRow label={t("Fill")}>
                      <ColorPicker showLabel
                        value={exactShape.fill}
                        onChange={(c) => onUpdateShape(exactShape.id, { fill: c })}
                      />
                    </PropRow>
                    <PropRow label={t("Stroke")}>
                      <ColorPicker showLabel
                        label={t("Stroke")} category="border" value={exactShape.stroke}
                        onChange={(c) => onUpdateShape(exactShape.id, { stroke: c })}
                      />
                    </PropRow>
                    <PropRow label={t("Border")}>
                      <BorderStyleToggle
                        value={exactShape.borderStyle || 'solid'}
                        onChange={(bs) =>
                          onUpdateShape(exactShape.id, {
                            borderStyle: bs === 'none' ? 'solid' : bs,
                            strokeWidth: bs === 'none' ? 0 : Math.max(2, exactShape.strokeWidth),
                          })
                        }
                      />
                    </PropRow>
                  </div>
                </PropSection>
              )}
              <div className="px-3.5 py-2.5">
                <button
                  onClick={onDeleteSelected}
                  className="w-full h-7 rounded-lg border border-[#B84A39]/25 text-[#B84A39] hover:bg-[#B84A39]/[0.07] text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t("Delete shape")}
                </button>
              </div>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center px-5 py-16 text-[#8C8A82]">
              <div className="font-medium text-[#5E5D59] mb-1">{t("Nothing selected")}</div>
              <p className="text-[11.5px] leading-relaxed">
                {t("Click any element in the design to edit it here.")}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CODE (with line numbers & debounced apply — ZERO Undo flood!) */}
      {activeTab === 'code' && (
        <div role="tabpanel" id={`${inspectorId}-panel`} aria-labelledby={`${inspectorId}-tab-${activeTab}`} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {selectedArtboard ? (
            <>
              <div className="px-2.5 py-2 bg-[#F8F7F4] border-b border-[#141413]/[0.07] flex items-center justify-between gap-2">
                {innerElement ? (
                  <div className="flex items-center bg-[#ECEBE6] p-0.5 rounded-md text-[10.5px]">
                    <button
                      onClick={() => setCodeScope('element')}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        codeScope === 'element'
                          ? 'bg-white text-[#141413] font-medium shadow-2xs'
                          : 'text-[#73716A]'
                      }`}
                    >
                      {selectionLabel || `<${innerElement.tagName}>`}
                    </button>
                    <button
                      onClick={() => setCodeScope('artboard')}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        codeScope === 'artboard'
                          ? 'bg-white text-[#141413] font-medium shadow-2xs'
                          : 'text-[#73716A]'
                      }`}
                    >
                      {t("Full page")}
                    </button>
                  </div>
                ) : (
                  <span className="font-mono-code text-[11px] text-[#5E5D59] truncate">
                    {selectedArtboard.fileName}
                    {codeDirty ? ' ·' : ''}
                  </span>
                )}
                <button
                  onClick={handleCopyCode}
                  className="text-[11px] text-[#5E5D59] hover:text-[#141413] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedCode ? (
                    <Check className="w-3 h-3 text-[#2E8B57]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedCode ? t("Copied") : t("Copy")}</span>
                </button>
              </div>
              {!multiElement && !codeDirty && <StyleSources key={'sources-' + innerKey} board={selectedArtboard}
                element={innerElement} parent={onSelectInnerParent} update={onUpdateInnerStyle} updateHtml={onUpdateArtboardHtml}/>}
              {codeScope === 'element' && innerElement && onReplaceInnerHtml ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 flex min-h-0 bg-[#1A1A18] overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="py-3 pl-2 pr-2 text-right font-mono-code text-[10.5px] leading-[1.6] text-[#66655F] select-none bg-[#161614] border-r border-white/[0.06] overflow-hidden shrink-0"
                    >
                      {Array.from({ length: Math.min(codeLineCount, 400) }, (_, i) => (
                        <div key={i}>{i + 1}</div>
                      ))}
                    </div>
                    <textarea
                      spellCheck={false}
                      value={elementCodeDraft}
                      readOnly={multiElement || innerElement.locked}
                      onChange={(e) => setElementCodeDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                          e.preventDefault();
                          if (!multiElement && !innerElement.locked) onReplaceInnerHtml(elementCodeDraft);
                        }
                      }}
                      className="flex-1 bg-transparent text-[#EAE8E1] font-mono-code text-[11px] leading-[1.6] p-3 outline-none resize-none studio-scroll whitespace-pre overflow-auto"
                    />
                  </div>
                  {!multiElement && !innerElement.locked && <div className="p-2 bg-[#232320] border-t border-white/10">
                    <button
                      onClick={() => onReplaceInnerHtml(elementCodeDraft)}
                      className="w-full h-7 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11.5px] font-medium cursor-pointer"
                    >
                      {t("Apply code changes (⌘S)")}
                    </button>
                  </div>}
                </div>
              ) : (
                <div className="flex-1 flex min-h-0 bg-[#1A1A18] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="py-3 pl-2 pr-2 text-right font-mono-code text-[10.5px] leading-[1.6] text-[#66655F] select-none bg-[#161614] border-r border-white/[0.06] overflow-hidden shrink-0"
                  >
                    {Array.from({ length: Math.min(codeLineCount, 500) }, (_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <textarea
                    spellCheck={false}
                    value={codeDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCodeDraft(val);
                      setCodeDirty(true);
                      if (codeDebounceRef.current !== null) {
                        window.clearTimeout(codeDebounceRef.current);
                      }
                      const targetId = selectedArtboard.id;
                      codeDebounceRef.current = window.setTimeout(() => {
                        flushCodeDraft(targetId, val);
                      }, 480);
                    }}
                    onBlur={() => {
                      if (codeDirty) flushCodeDraft(selectedArtboard.id, codeDraft);
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                        e.preventDefault();
                        flushCodeDraft(selectedArtboard.id, codeDraft);
                      }
                    }}
                    className="flex-1 bg-transparent text-[#EAE8E1] font-mono-code text-[11px] leading-[1.6] p-3 outline-none resize-none studio-scroll whitespace-pre overflow-auto"
                  />
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-5 text-[#8C8A82]">
              <div className="font-medium text-[#5E5D59] mb-1">{t("Nothing selected")}</div>
              <p className="text-[11.5px]">{t("Click any element in the design to edit its code here.")}</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TWEAKS (auto-saves locally — NEVER sends chat messages!) */}
      {activeTab === 'tweaks' && (
        <div role="tabpanel" id={`${inspectorId}-panel`} aria-labelledby={`${inspectorId}-tab-${activeTab}`} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <ProjectSources key={project.id + JSON.stringify(project.designSources)} project={project} commit={commitProject}/>
          {selectedArtboard ? (
            <>
              <div className="px-3.5 py-2 bg-[#F8F7F4] border-b border-[#141413]/[0.07] text-[11.5px]">
                <span className="block font-medium text-[#141413] truncate">{selectedArtboard.title}</span>
              </div>

              <div className="flex-1 overflow-y-auto studio-scroll px-3.5 py-3.5 space-y-4">
                <TweakBuilder key={selectedArtboard.id} board={selectedArtboard} boards={artboards} commit={commitProject}/>
                {(selectedArtboard.tweakControls || []).length === 0 ? (
                  <p className="text-[11.5px] leading-relaxed text-[#8C8A82]">
                    {t("Create a control from a color, spacing or font size, or ask your assistant to add one.")}
                  </p>
                ) : (
                  groupTweakControls(selectedArtboard.tweakControls || []).map(([section, controls]) => (
                    <div key={section || '_'} className="space-y-3.5">
                      {section && <div className="text-[11px] font-semibold text-[#8C8A82] uppercase tracking-wide">{section}</div>}
                      {controls.map((control) => (
                        <TweakField
                          key={control.key}
                          control={control}
                          value={selectedArtboard.tweaks[control.key] ?? control.default}
                          onChange={(v, reset) =>
                            onUpdateArtboardTweaks(selectedArtboard.id, { ...selectedArtboard.tweaks, [control.key]: v }, reset ? undefined : control.key)
                          }
                        />
                      ))}
                    </div>
                  ))
                )}
              </div>

            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-5 text-[#8C8A82]">
              <p className="text-[11.5px] leading-relaxed">
                {t("Select an artboard to adjust its controls.")}
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

// --- Helper Subcomponents ---

function groupTweakControls(controls: TweakControl[]): [string, TweakControl[]][] {
  const groups = new Map<string, TweakControl[]>();
  for (const c of controls) {
    const k = c.section || '';
    groups.set(k, [...(groups.get(k) || []), c]);
  }
  return Array.from(groups.entries());
}

/** One agent-declared lever, rendered by its editor type (color / range / enum / boolean / text). */
const TweakField: React.FC<{ control: TweakControl; value: TweakValue; onChange: (v: TweakValue, reset?: boolean) => void }> = ({
  control,
  value,
  onChange,
}) => {
  const isNumber = control.editor === 'range' || control.editor === 'int' || control.editor === 'float';
  const numeric = typeof value === 'number' ? value : Number(value);
  const step = control.step ?? (control.editor === 'int' ? 1 : control.editor === 'float' ? 0.05 : 1);
  const min = control.min ?? 0;
  const max = control.max ?? (control.editor === 'float' ? 2 : 100);
  const shown = isNumber
    ? `${Number.isFinite(numeric) ? +numeric.toFixed(3) : ''}${control.unit ?? ''}`
    : control.editor === 'boolean'
      ? value ? t("On") : t("Off")
      : String(value);
  return (
    <div className="group/tweak">
      {control.linkedBoardIds && <p className="mb-1 text-[10.5px] text-[#706E68]">{t('Edits affect linked artboards. Reset affects this one only.')}</p>}
      <div className="flex justify-between items-center mb-1.5 gap-2">
        <div className="flex min-h-5 min-w-0 items-center gap-1">
          <span className="font-medium text-[#141413] truncate">{control.label}</span>
          {value !== control.default && (
            <button
              type="button"
              title={t("Reset {0}", control.label)}
              aria-label={t("Reset {0}", control.label)}
              onClick={() => onChange(control.default, true)}
              className="inline-flex size-5 shrink-0 items-center justify-center rounded text-[#73716A] opacity-0 pointer-events-none group-hover/tweak:opacity-100 group-hover/tweak:pointer-events-auto group-focus-within/tweak:opacity-100 group-focus-within/tweak:pointer-events-auto hover:bg-[#F3F3F1] hover:text-[#141413] active:bg-[#E8E8E6] cursor-pointer"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
        {isNumber ? <label className="flex items-center gap-1 rounded-md bg-[#F3F3F1] px-2 h-7">
          <input type="number" aria-label={t("{0} value", control.label)} min={min} max={max} step={step} value={Number.isFinite(numeric) ? numeric : min} onChange={(e) => { if (e.target.value === '') return; const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, control.editor === 'int' ? Math.round(n) : n))); }} className="w-12 bg-transparent text-right outline-none font-mono-code text-[11px]" />
          <span>{control.unit}</span>
        </label> : control.editor !== 'color' && <span className="font-mono-code text-[10.5px] text-[#8C8A82] shrink-0">{shown}</span>}
      </div>
      {control.editor === 'color' && <ColorPicker value={String(value)} label={control.label} options={control.options} onChange={onChange} showLabel fullWidth />}
      {isNumber && (
        <input
          type="range"
          aria-label={control.label}
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(numeric) ? numeric : min}
          onChange={(e) => onChange(control.editor === 'int' ? Math.round(Number(e.target.value)) : Number(e.target.value))}
          className="w-full accent-[#141413] cursor-pointer"
        />
      )}
      {control.editor === 'enum' && (
        <div className="flex flex-wrap gap-1 p-0.5 rounded-lg bg-[#141413]/[0.05]">
          {(control.options || []).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(opt)}
              className={`flex-1 min-w-[56px] h-7 px-2 rounded-md text-[11.5px] font-medium cursor-pointer ${
                String(value) === opt ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#73716A]'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
      {control.editor === 'boolean' && (
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(value)}
          aria-label={control.label}
          onClick={() => onChange(!value)}
          className={`w-9 h-5 rounded-full relative transition-colors cursor-pointer ${value ? 'bg-[#141413]' : 'bg-[#141413]/20'}`}
        >
          <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${value ? 'left-[18px]' : 'left-0.5'}`} />
        </button>
      )}
      {control.editor === 'text' && (
        <input
          type="text"
          aria-label={control.label}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-8 px-2 rounded-md border border-[#141413]/15 bg-white text-[12px]"
        />
      )}
    </div>
  );
};

const PropSection: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="px-3.5 py-2.5">
    <div className="text-[11.5px] font-semibold text-[#141413] mb-2">{title}</div>
    {children}
  </div>
);

const PropRow: React.FC<{
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ label, action, children }) => (
  <div className="grid grid-cols-[68px_1fr] items-center gap-2">
    <div className="flex items-center justify-between gap-1 text-[11px] text-[#73716A]">
      <span className="truncate">{label}</span>
      {action}
    </div>
    <div className="min-w-0 flex items-center justify-end">{children}</div>
  </div>
);

const CompactNumber: React.FC<{
  label?: string;
  mixed?: boolean;
  prefix?: string;
  value: number;
  suffix?: string;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}> = ({ label, prefix, value, suffix, min, max, onChange, mixed }) => (
  <div className="w-full h-7 rounded-md bg-[#F3F3F1] border border-transparent focus-within:border-[#2563EB] flex items-center px-2">
    {prefix && <span className="text-[10.5px] text-[#8C8A82] shrink-0 mr-1">{prefix}</span>}
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      value={mixed ? '' : Number.isFinite(value) ? value : 0}
      placeholder={mixed ? t('Mixed') : undefined}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full bg-transparent text-[11.5px] font-mono-code text-[#141413] outline-none"
    />
    {suffix && <span className="text-[10.5px] text-[#8C8A82] shrink-0 ml-1">{suffix}</span>}
  </div>
);

function LineChoice<T extends 'solid' | 'dashed' | 'dotted' | 'none' | 'open' | 'filled'>({ label, choices, value, onChange }: {
  label: string;
  choices: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  const group = useId();
  return <PropRow label={label}>
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 w-full p-0.5 rounded-md bg-[#F3F3F1]">
      {choices.map(choice => <label key={choice} className="relative">
        <input type="radio" name={group} className="sr-only peer" checked={choice === value}
          onChange={() => onChange(choice)} />
        <span className="h-6 grid place-items-center rounded text-[11px] capitalize cursor-pointer hover:bg-white/60 peer-checked:bg-white peer-checked:shadow-2xs peer-focus-visible:outline-2 peer-focus-visible:outline-[#527FB0] peer-disabled:cursor-default">
          {t(choice)}
        </span>
      </label>)}
    </div>
  </PropRow>;
}

function LineProperties({ shape, onChange }: {
  shape: CanvasShapeItem;
  onChange: (patch: Partial<CanvasShapeItem>) => void;
}) {
  const caps = lineCaps(shape);
  const { start, end } = lineEndpoints(shape);
  const opacity = Math.round((shape.opacity ?? 1) * 100);
  return <fieldset disabled={shape.locked} className="min-w-0 divide-y divide-[#141413]/[0.08] disabled:opacity-60">
    <PropSection title={t("Stroke")}>
      <div className="space-y-1.5">
        <PropRow label={t("Color")}>
          <ColorPicker showLabel fullWidth label={t("Stroke color")} category="border" value={shape.stroke}
            disabled={shape.locked} onChange={stroke => onChange({ stroke })} />
        </PropRow>
        <PropRow label={t("Thickness")}>
          <CompactNumber label={t("Thickness")} value={shape.strokeWidth} min={0} suffix="px"
            onChange={value => onChange({ strokeWidth: Math.max(0, value) })} />
        </PropRow>
        <LineChoice label={t("Line style")} choices={['solid', 'dashed', 'dotted'] as const}
          value={shape.borderStyle ?? 'solid'} onChange={borderStyle => onChange({ borderStyle })} />
        <LineChoice label={t("Start")} choices={['none', 'open', 'filled'] as const}
          value={caps.startCap} onChange={startCap => onChange({ startCap })} />
        <LineChoice label={t("End")} choices={['none', 'open', 'filled'] as const}
          value={caps.endCap} onChange={endCap => onChange({ endCap })} />
      </div>
    </PropSection>
    <PropSection title={t("Size")}>
      <div className="space-y-1.5">
        <PropRow label={t("Position")}><span className="w-full h-7 px-2 flex items-center rounded-md bg-[#F3F3F1] text-[11px] text-[#73716A]">{t("Absolute")}</span></PropRow>
        <PropRow label={t("Offset")}>
          <div className="grid grid-cols-2 gap-1.5 w-full">
            {(['x', 'y'] as const).map(axis => {
              const offset = Math.min(start[axis], end[axis]);
              return <CompactNumber key={axis} label={t("Offset ") + axis.toUpperCase()} prefix={axis.toUpperCase()}
                value={Math.round(offset)} onChange={v => onChange({ [axis]: shape[axis] + v - offset })} />;
            })}
          </div>
        </PropRow>
      </div>
    </PropSection>
    <PropSection title={t("Appearance")}>
      <PropRow label={t("Opacity")}><div className="flex items-center gap-2 w-full">
        <span className="text-[11px] tabular-nums">{opacity}%</span>
        <input type="range" aria-label={t("Opacity")} min={0} max={100} value={opacity}
          onChange={e => onChange({ opacity: Number(e.target.value) / 100 })} className="studio-slider flex-1 min-w-0" />
      </div></PropRow>
    </PropSection>
  </fieldset>;
}

/** 4-state Border Style segmented toggle: None | Solid | Dashed | Dotted */
const BorderStyleToggle: React.FC<{
  value: 'none' | 'solid' | 'dashed' | 'dotted';
  onChange: (val: 'none' | 'solid' | 'dashed' | 'dotted') => void;
}> = ({ value, onChange }) => (
  <div className="grid grid-cols-4 bg-[#F3F3F1] p-0.5 rounded-md h-7 w-full">
    {(
      [
        { id: 'none', title: t("No border") },
        { id: 'solid', title: t("Solid") },
        { id: 'dashed', title: t("Dashed") },
        { id: 'dotted', title: t("Dotted") },
      ] as const
    ).map((opt) => (
      <button
        key={opt.id}
        title={opt.title}
        onClick={() => onChange(opt.id)}
        className={`rounded flex items-center justify-center cursor-pointer transition-colors ${
          value === opt.id ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#73716A] hover:text-[#141413]'
        }`}
      >
        {opt.id === 'none' ? (
          <Ban className="w-3 h-3" />
        ) : opt.id === 'solid' ? (
          <span className="w-3.5 h-[1.5px] bg-current rounded-full" />
        ) : opt.id === 'dashed' ? (
          <span className="w-3.5 border-t-[1.5px] border-dashed border-current" />
        ) : (
          <span className="w-3.5 border-t-[2px] border-dotted border-current" />
        )}
      </button>
    ))}
  </div>
);

const FourSideIcon = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <line x1="5" y1="2.5" x2="11" y2="2.5" />
    <line x1="5" y1="13.5" x2="11" y2="13.5" />
    <line x1="2.5" y1="5" x2="2.5" y2="11" />
    <line x1="13.5" y1="5" x2="13.5" y2="11" />
  </svg>
);

const IconMicroBtn: React.FC<{
  title: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, danger, disabled, onClick, children }) => (
  <button
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default disabled:opacity-40 ${
      danger
        ? 'hover:bg-[#B84A39]/10 hover:text-[#B84A39]'
        : 'hover:bg-[#ECEBE6] hover:text-[#141413]'
    }`}
  >
    {children}
  </button>
);
