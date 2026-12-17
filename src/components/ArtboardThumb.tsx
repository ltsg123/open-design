import { t } from '../i18n';
import { ArtboardLineHandles } from './ArtboardLineHandles';
import type { ExternalClipboardData } from '../utils/importClipboard';
import type { ArtboardTheme } from '../types/design';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DOMTreeNode, ElementRect, SelectedElementInfo } from '../types/design';
import {
  ArtboardMode,
  type BoxResize,
  type CommentTarget,
  type CommentPosition,
  type ResizePhase,
  CopiedElement,
  FRAME_SANDBOX,
  FrameCommand,
  ScaleOffset,
  FrameElementInfo,
  FromFrameMessage,
  ForwardedEvent,
  ToFrameMessage,
  buildArtboardSrcdoc,
  mergeEditedBody,
  neutralizeFragment,
  staticBodyChange,
  tweakDelta,
} from '../utils/artboardFrame';

export interface ArtboardLiveActions {
  resizeBox: (resize: BoxResize, phase: ResizePhase) => void;
  updateStyle: (styles: Record<string, string>, editGroup?: number | null) => void;
  afterEdits: (callback: () => void) => void;
  updateText: (text: string) => void;
  updateAttribute: (attr: string, value: string | null) => void;
  replaceOuterHtml: (snippet: string) => void;
  selectBySelector: (selector: string | string[], toggle?: boolean) => void;
  selectParent: () => void;
  selectSiblings: () => void;
  duplicateSelected: () => void;
  deleteSelected: () => void;
  copyElements: (cut: boolean) => Promise<CopiedElement[]>;
  renderSvg: (wholeBoard: boolean) => Promise<string | null>;
  pasteHtml: (html: string, selectors: string[]) => void;
  moveSelected: (position: 'first' | 'last') => void;
  nudgeSelected: (dx: number, dy: number, editGroup?: number) => void;
  wrapSelected: (layout: 'flex' | 'grid' | 'group') => void;
  ungroupSelected: () => void;
  flipSelected: (axis: 'horizontal' | 'vertical') => void;
  swapFillStroke: () => void;
  scaleSelected: (percent: number, phase: 'preview' | 'commit' | 'cancel', offset?: ScaleOffset) => void;
}

interface ArtboardThumbProps {
  html: string;
  width: number;
  height: number;
  /** Width the artboard document is laid out at; it is scaled to `width` on screen */
  virtualWidth?: number;
  /** 'thumbnail' = static picture; 'play' = the artboard's own scripts run; 'inspect' = select and edit its DOM */
  mode?: ArtboardMode;
  reloadNonce?: number;
  historyVersion?: number;
  selectionActive?: boolean;
  boardDragEnabled?: boolean;
  selectInsertedLineId?: string;
  showLineHandles?: boolean;
  onBoardPress?: (event: React.PointerEvent, source?: HTMLIFrameElement, tap?: () => void) => void;
  interactive?: boolean;
  onElementContextMenu?: (x: number, y: number, info: SelectedElementInfo) => void;
  onSelectInnerElement?: (info: SelectedElementInfo | null) => void;
  onTheme?: (theme: ArtboardTheme) => void;
  onDomTreeChange?: (tree: DOMTreeNode[]) => void;
  commentTargets?: CommentTarget[];
  onCommentPositions?: (positions: CommentPosition[]) => void;
  onHtmlEdited?: (nextHtml: string, editGroup: number | undefined, positions: CommentPosition[]) => void;
  onNavigateArtboard?: (artboardId: string) => void;
  onSelectBackground?: () => void;
  onClipboardPaste?: (data: ExternalClipboardData) => void;
  onVisibleText?: (runs: import('../utils/artboardFrame').VisibleText[]) => void;
  actionsRef?: React.MutableRefObject<ArtboardLiveActions | null>;
}

interface FrameLoad {
  id: string;
  play: boolean;
  /** The HTML the frame's DOM currently stands for (advances with edits and live tweaks) */
  html: string;
  mode: ArtboardMode;
  ready: boolean;
  pendingEdits: boolean;
  settleRequest: number;
  settleCallbacks: Array<() => void>;
  queue: (ToFrameMessage & { dc: string })[];
}

let loadCounter = 0;
const nextLoadId = () => `${Date.now().toString(36)}-${(loadCounter += 1)}-${Math.random().toString(36).slice(2, 8)}`;

function editsHtml(command: FrameCommand): boolean {
  switch (command.name) {
    case 'select':
    case 'selectParent':
    case 'selectSiblings': return false;
    case 'scale': return command.args[1] === 'commit';
    case 'resizeBox': return command.args[1] === 'commit';
    case 'reshapeLine': return command.args[2];
    case 'copyElements': return command.args[1]; // Cut removes the copied elements.
    default: return true;
  }
}

function selectionInView(info: FrameElementInfo, scale: number): SelectedElementInfo {
  const scaled = (rect: ElementRect) => ({
    top: rect.top * scale, left: rect.left * scale, width: rect.width * scale, height: rect.height * scale,
  });
  return { ...info, styles: info.styles as SelectedElementInfo['styles'], rect: scaled(info.rect), memberRects: info.memberRects?.map(scaled) };
}

/** Each artboard is a sandboxed srcdoc iframe at its real size; see utils/artboardFrame.ts for the protocol. */
export const ArtboardThumb: React.FC<ArtboardThumbProps> = ({
  html,
  width,
  height,
  virtualWidth,
  mode = 'thumbnail',
  reloadNonce = 0,
  historyVersion = 0,
  selectionActive = true,
  boardDragEnabled = false,
  selectInsertedLineId,
  showLineHandles = true,
  onBoardPress,
  interactive = true,
  onElementContextMenu,
  onClipboardPaste,
  onVisibleText,
  onSelectBackground,
  onSelectInnerElement,
  onDomTreeChange,
  commentTargets,
  onCommentPositions,
  onTheme,
  onHtmlEdited,
  onNavigateArtboard,
  actionsRef,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const cancelHostDrag = useRef<(() => void) | null>(null);
  const frameDragEvents = useRef<AbortController | null>(null);
  const [selectedLine, setSelectedLine] = useState<Pick<FrameElementInfo, 'artboardLine' | 'selector'> | null>(null);
  const loadRef = useRef<FrameLoad | null>(null);
  const boardDragEnabledRef = useRef(boardDragEnabled);
  boardDragEnabledRef.current = boardDragEnabled;
  const boardPress = useRef<{ id: number; x: number; y: number; screenX: number; screenY: number; clientX: number; clientY: number } | null>(null);
  const copySequence = useRef(0);
  const copies = useRef(new Map<number, (items: CopiedElement[]) => void>());
  const svgRequests = useRef(new Map<number, (svg: string | null) => void>());
  useEffect(() => () => {
    for (const finish of copies.current.values()) finish([]);
    copies.current.clear();
    for (const finish of svgRequests.current.values()) finish(null);
  }, [html, reloadNonce]);
  useEffect(() => () => cancelHostDrag.current?.(), [mode, interactive, html, reloadNonce]);
  const prevReloadRef = useRef(reloadNonce);
  const modeRef = useRef(mode);
  const selectedSelectorsRef = useRef<string[]>([]);

  const resolvedVirtualWidth = virtualWidth ?? width;
  const scale = width / resolvedVirtualWidth;
  const virtualHeight = Math.round(height / scale);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const reportPositions = useRef(onCommentPositions);
  const reportText = useRef(onVisibleText);
  reportText.current = onVisibleText;
  reportPositions.current = onCommentPositions;

  const callbacksRef = useRef({ onSelectInnerElement, onDomTreeChange, onTheme, onHtmlEdited, onNavigateArtboard, onElementContextMenu, onClipboardPaste, onSelectBackground });
  callbacksRef.current = { onSelectInnerElement, onDomTreeChange, onTheme, onHtmlEdited, onNavigateArtboard, onElementContextMenu, onClipboardPaste, onSelectBackground };

  const send = useCallback((msg: ToFrameMessage) => {
    const load = loadRef.current;
    const win = iframeRef.current?.contentWindow;
    if (!load) return;
    // A keyboard undo may reach the host before this frame reports its edit.
    if (msg.type === 'cmd' && editsHtml(msg)) load.pendingEdits = true;
    const full = { ...msg, dc: load.id };
    if (!load.ready || !win) load.queue.push(full);
    else win.postMessage(full, '*');
  }, []);

  useEffect(() => {
    if (selectedSelectorsRef.current.length) send({ type: 'measureSelection' });
  }, [scale, send]);

  const emitSelection = useCallback((info: FrameElementInfo | null) => {
    if (modeRef.current !== 'inspect' && modeRef.current !== 'text') return;
    setSelectedLine(info?.artboardLine && !info.locked ? { artboardLine: info.artboardLine, selector: info.selector } : null);
    const cb = callbacksRef.current.onSelectInnerElement;
    if (!info) {
      selectedSelectorsRef.current = [];
      cb?.(null);
      return;
    }
    selectedSelectorsRef.current = info.selectors;
    cb?.(selectionInView(info, scaleRef.current));
  }, []);

  /** Replay an event from inside the frame on the canvas page, in canvas coordinates. */
  const replay = useCallback(
    (d: ForwardedEvent) => {
      const iframe = iframeRef.current;
      const outer = outerRef.current;
      if (!iframe || !outer) return;
      if (d.kind === 'keydown' && document.activeElement !== iframe) return;
      const r = iframe.getBoundingClientRect();
      const k = iframe.offsetWidth > 0 ? r.width / iframe.offsetWidth : 1;
      let x = r.left + d.clientX * k, y = r.top + d.clientY * k;
      if (d.kind === 'pointerdown') {
        boardPress.current = boardDragEnabledRef.current && !d.shiftKey && d.button === 0
          ? { id: d.pointerId, x, y, screenX: d.screenX, screenY: d.screenY, clientX: d.clientX, clientY: d.clientY } : null;
      } else if (d.kind.startsWith('pointer') && boardPress.current?.id === d.pointerId) {
        // In Chromium an isolated frame reports screen = presented frame origin +
        // *unscaled* client coordinate. The current DOM rect may already be a render
        // ahead. Recover the presented origin delta and scale only the local delta.
        const origin = boardPress.current;
        x = origin.x + d.screenX - origin.screenX + (k - 1) * (d.clientX - origin.clientX);
        y = origin.y + d.screenY - origin.screenY + (k - 1) * (d.clientY - origin.clientY);
        if (d.kind !== 'pointermove') boardPress.current = null;
      }
      const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        button: d.button,
        buttons: d.buttons,
        shiftKey: d.shiftKey,
        metaKey: d.metaKey,
        ctrlKey: d.ctrlKey,
        altKey: d.altKey,
      };
      if (d.kind === 'pointerdown') {
        outer.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: d.pointerId, pointerType: d.pointerType, isPrimary: true }));
      } else if (d.kind === 'pointermove' || d.kind === 'pointerup' || d.kind === 'pointercancel') {
        window.dispatchEvent(new PointerEvent(d.kind, { ...base, pointerId: d.pointerId, pointerType: d.pointerType, isPrimary: true }));
      } else if (d.kind === 'contextmenu') {
        outer.dispatchEvent(new MouseEvent('contextmenu', base));
      } else if (d.kind === 'wheel') {
        const ev = new WheelEvent('wheel', { ...base, deltaX: d.deltaX, deltaY: d.deltaY, deltaMode: d.deltaMode });
        outer.dispatchEvent(ev);
        // Nothing on the canvas took it (e.g. the focused single-artboard view): scroll the artboard itself
        if (!ev.defaultPrevented && !d.ctrlKey && !d.metaKey) {
          send({ type: 'scrollBy', deltaX: d.deltaX, deltaY: d.deltaY, deltaMode: d.deltaMode });
        }
      } else {
        window.dispatchEvent(
          new KeyboardEvent(d.kind, {
            bubbles: true,
            cancelable: true,
            key: d.key,
            code: d.code,
            repeat: d.repeat,
            shiftKey: d.shiftKey,
            metaKey: d.metaKey,
            ctrlKey: d.ctrlKey,
            altKey: d.altKey,
          }),
        );
      }
    },
    [send],
  );

  // Messages from this artboard's frame (registered before the first load is started below)
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const iframe = iframeRef.current;
      const load = loadRef.current;
      if (!iframe || !load || e.source !== iframe.contentWindow) return;
      const d = e.data as (FromFrameMessage & { dc?: string }) | null;
      if (!d || typeof d !== 'object' || d.dc !== load.id) return;
      const cb = callbacksRef.current;
      switch (d.type) {
        case 'visibleText':
          if (load.mode === 'inspect') reportText.current?.(d.runs);
          return;
        case 'renderedSvg':
          if (!load.play) svgRequests.current.get(d.request)?.(d.svg);
          return;
        case 'commentPositions':
          if (!load.play) reportPositions.current?.(d.positions);
          return;
        case 'restored':
          if (!load.play) {
            cb.onDomTreeChange?.(d.tree as DOMTreeNode[]);
            cb.onTheme?.(d.theme);
          }
          return;
        case 'lineOrigin':
          if ([d.x, d.y].every(Number.isFinite)) {
            iframe.dataset.lineOriginX = String(d.x);
            iframe.dataset.lineOriginY = String(d.y);
          }
          return;
        case 'copiedElements':
          if (!load.play) copies.current.get(d.request)?.(d.items);
          copies.current.delete(d.request);
          return;
        case 'backgroundSelected':
          if (!load.play) cb.onSelectBackground?.();
          return;
        case 'pasteClipboard':
          if (!load.play && document.activeElement === iframe) cb.onClipboardPaste?.(d.data);
          return;
        case 'editsSettled': {
          if (d.request === load.settleRequest) {
            for (const callback of load.settleCallbacks.splice(0)) callback();
          }
          return;
        }
        case 'theme':
          if (!load.play && d.theme) cb.onTheme?.(d.theme);
          return;
        case 'ready': {
          if (!load.play && d.theme) cb.onTheme?.(d.theme);
          load.ready = true;
          const win = iframe.contentWindow;
          for (const queued of load.queue.splice(0)) win?.postMessage(queued, '*');
          cb.onDomTreeChange?.(d.tree as DOMTreeNode[]);
          if (load.mode === 'inspect' && selectedSelectorsRef.current.length) {
            send({ type: 'cmd', name: 'select', args: [selectedSelectorsRef.current, true] });
          }
          return;
        }
        case 'contextmenu': {
          if (load.play || !d.info) return;
          emitSelection(d.info);
          const r = iframe.getBoundingClientRect();
          const k = r.width / iframe.offsetWidth;
          cb.onElementContextMenu?.(r.left + d.clientX * k, r.top + d.clientY * k, selectionInView(d.info, scaleRef.current));
          return;
        }
        case 'event':
          replay(d);
          return;
        case 'elementDrag': {
          frameDragEvents.current?.abort();
          frameDragEvents.current = null;
          if (d.phase === 'end' || modeRef.current !== 'inspect' || !load.ready) {
            return;
          }
          // A release over the canvas UI or another iframe can reach the host
          // even when the artboard captured the original pointer.
          const events = new AbortController();
          frameDragEvents.current = events;
          const options = { capture: true, signal: events.signal };
          const relay = (phase: 'move' | 'commit' | 'cancel', event?: PointerEvent) => {
            if (event && (event.pointerId !== d.pointer || event.buttons === 0 && phase === 'move')) {
              return;
            }
            const rect = iframe.getBoundingClientRect();
            const zoom = rect.width / iframe.offsetWidth;
            send({ type: 'inspectDrag', phase, pointer: d.pointer,
              x: event ? (event.clientX - rect.left) / zoom : 0,
              y: event ? (event.clientY - rect.top) / zoom : 0 });
            if (phase !== 'move') {
              events.abort();
              frameDragEvents.current = null;
            }
          };
          window.addEventListener('pointermove', event => relay('move', event), options);
          window.addEventListener('pointerup', event => relay('commit', event), options);
          window.addEventListener('pointercancel', event => relay('cancel', event), options);
          window.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopImmediatePropagation();
              relay('cancel');
            }
          }, options);
          return;
        }
        case 'navigate':
          if (load.play && d.id) cb.onNavigateArtboard?.(d.id);
          return;
        case 'select':
          // A PLAY load runs the artboard's own scripts: it may only navigate and forward input
          if (!load.play) emitSelection(d.info);
          return;
        case 'edited': {
          if (load.play || typeof d.bodyHtml !== 'string') return;
          const next = mergeEditedBody(load.html, d.bodyHtml);
          load.html = next;
          cb.onDomTreeChange?.(d.tree as DOMTreeNode[]);
          emitSelection(d.info);
          cb.onHtmlEdited?.(next, d.editGroup, d.positions);
          return;
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      frameDragEvents.current?.abort();
    };
  }, [emitSelection, replay, send]);

  // Reconcile live tweaks, mode changes, and local edits with the saved HTML.
  // Paste and undo can finish between two renders, leaving the prop unchanged
  // while the live iframe still contains the pasted element.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const leftInspect = modeRef.current === 'inspect' && mode !== 'inspect';
    modeRef.current = mode;
    if (leftInspect) {
      frameDragEvents.current?.abort();
    }
    if (leftInspect && selectedSelectorsRef.current.length) {
      selectedSelectorsRef.current = [];
      callbacksRef.current.onSelectInnerElement?.(null);
    }

    const play = mode === 'play';
    const reloadChanged = prevReloadRef.current !== reloadNonce;
    prevReloadRef.current = reloadNonce;
    const cur = loadRef.current;
    let reload = !cur || reloadChanged || cur.play !== play;
    const delta = !reload && cur && cur.html !== html ? tweakDelta(cur.html, html) : null;
    if (!reload && cur && cur.html !== html && !delta) {
      const body = !play && cur.ready ? staticBodyChange(cur.html, html) : null;
      if (body === null) reload = true;
      else {
        frameDragEvents.current?.abort();
        cur.html = html;
        send({ type: 'restoreBody', html: body, selectors: selectedSelectorsRef.current });
      }
    }

    if (reload || !cur) {
      frameDragEvents.current?.abort();
      setSelectedLine(null);
      const id = nextLoadId();
      loadRef.current = { id, play, html, mode, ready: false, pendingEdits: false, settleRequest: 0, settleCallbacks: [], queue: [] };
      iframe.srcdoc = buildArtboardSrcdoc(html, id, mode);
      return;
    }
    if (delta) {
      cur.html = html;
      send({ type: 'tweaks', ...delta });
    }
    if (cur.mode !== mode) {
      cur.mode = mode;
      send({ type: 'mode', mode });
    }
  }, [html, mode, reloadNonce, historyVersion, send]);

  // No comment text or identifiers are sent to a playing document.
  const watchKey = JSON.stringify(commentTargets ?? []);
  const readText = !!onVisibleText;
  useEffect(() => {
    if (readText && mode === 'inspect') send({ type: 'readText' });
  }, [readText, html, mode, width, height, reloadNonce, send]);
  useEffect(() => {
    if (mode !== 'play' && commentTargets) send({ type: 'watchComments', targets: commentTargets });
  }, [html, mode, reloadNonce, watchKey, send]);

  // The insertion and artboard HTML arrive in the same render. A freshly loaded
  // iframe restores the requested selection when ready; a live frame can select now.
  useEffect(() => {
    if (!selectInsertedLineId) return;
    const selector = '#' + CSS.escape(selectInsertedLineId);
    selectedSelectorsRef.current = [selector];
    if (loadRef.current?.ready) send({ type: 'cmd', name: 'select', args: [selector, true] });
  }, [selectInsertedLineId, send]);

  useEffect(() => {
    send({ type: 'boardDrag', enabled: boardDragEnabled });
  }, [boardDragEnabled, mode, html, reloadNonce, send]);

  // Editing actions for the floating bar and the Inspector
  useEffect(() => {
    if (!actionsRef) return;
    const cmd = (c: FrameCommand) => send({ type: 'cmd', ...c });
    actionsRef.current = {
      resizeBox: (resize, phase) => cmd({ name: 'resizeBox', args: [resize, phase] }),
      updateStyle: (styles, editGroup) => cmd({ name: 'updateStyle', args: [styles, editGroup] }),
      afterEdits: (callback) => {
        const load = loadRef.current;
        if (!load || (!load.pendingEdits && !load.settleCallbacks.length)) { callback(); return; }
        load.settleCallbacks.push(callback);
        if (load.pendingEdits) {
          load.pendingEdits = false;
          send({ type: 'settleEdits', request: ++load.settleRequest });
        }
      },
      updateText: (text) => cmd({ name: 'updateText', args: [text] }),
      updateAttribute: (attr, value) => cmd({ name: 'updateAttribute', args: [attr, value] }),
      replaceOuterHtml: (snippet) => cmd({ name: 'replaceOuterHtml', args: [neutralizeFragment(snippet)] }),
      selectBySelector: (selector, toggle = false) => cmd({ name: 'select', args: [selector, false, toggle] }),
      selectParent: () => cmd({ name: 'selectParent', args: [] }),
      selectSiblings: () => cmd({ name: 'selectSiblings', args: [] }),
      duplicateSelected: () => cmd({ name: 'duplicate', args: [] }),
      deleteSelected: () => cmd({ name: 'delete', args: [] }),
      copyElements: cut => new Promise(resolve => {
        const request = ++copySequence.current;
        copies.current.set(request, resolve);
        cmd({ name: 'copyElements', args: [request, cut] });
      }),
      renderSvg: wholeBoard => new Promise(resolve => {
        const request = ++copySequence.current;
        const finish = (svg: string | null) => {
          clearTimeout(timer);
          svgRequests.current.delete(request);
          resolve(svg);
        };
        const timer = window.setTimeout(() => finish(null), 10000);
        svgRequests.current.set(request, finish);
        send({ type: 'renderSvg', request, wholeBoard });
      }),
      pasteHtml: (snippet, selectors) => cmd({ name: 'paste', args: [neutralizeFragment(snippet), selectors] }),
      moveSelected: (position) => cmd({ name: 'move', args: [position] }),
      nudgeSelected: (dx, dy, editGroup) => cmd({ name: 'nudge', args: [dx, dy, editGroup] }),
      wrapSelected: (layout) => cmd({ name: 'wrap', args: [layout] }),
      ungroupSelected: () => cmd({ name: 'ungroup', args: [] }),
      flipSelected: (axis) => cmd({ name: 'flip', args: [axis] }),
      swapFillStroke: () => cmd({ name: 'swapFillStroke', args: [] }),
      scaleSelected: (percent, phase, offset) => cmd({ name: 'scale', args: [percent, phase, offset] }),
    };
    return () => {
      actionsRef.current = null;
    };
  }, [actionsRef, send]);

  useEffect(() => {
    if (!selectionActive && selectedSelectorsRef.current.length) {
      selectedSelectorsRef.current = [];
      send({ type: 'cmd', name: 'select', args: ['', true] });
    }
  }, [selectionActive, send]);

  const useDirect1to1 = Math.abs(scale - 1) < 0.001;

  return (
    <div
      ref={outerRef}
      onContextMenu={event => {
        // As with first drag, Chrome may deliver the initial hit to the iframe tag.
        const frame = iframeRef.current;
        if (!frame || !interactive || mode !== 'inspect' || event.target !== frame || !event.nativeEvent.isTrusted) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = frame.getBoundingClientRect();
        send({ type:'inspectPoint', menu:true, x:(event.clientX-rect.x)*frame.offsetWidth/rect.width,
          y:(event.clientY-rect.y)*frame.offsetHeight/rect.height });
      }}
      onPointerDown={event => {
        const frame = iframeRef.current;
        if (!frame || event.button !== 0 || event.shiftKey) {
          return;
        }
        const hostHit = event.nativeEvent.isTrusted && event.target === frame;
        if (hostHit && mode === 'inspect' && interactive && event.isPrimary &&
            !event.ctrlKey && !event.metaKey && !event.altKey) {
          // Hit testing can return the iframe tag while Chrome presents its child surface.
          event.preventDefault();
          event.stopPropagation();
          const surface = event.currentTarget;
          const pointer = event.pointerId;
          const startX = event.clientX, startY = event.clientY;
          const rect = frame.getBoundingClientRect();
          const zoom = rect.width / frame.offsetWidth;
          const x = (startX - rect.left) / zoom, y = (startY - rect.top) / zoom;
          const events = new AbortController();
          const options = { signal: events.signal };
          let moved = false;
          const sendPoint = (phase: 'move' | 'commit' | 'cancel', e: PointerEvent) => {
            send({ type: 'inspectDrag', phase, pointer, x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom });
          };
          const cleanup = () => {
            events.abort();
            if (surface.hasPointerCapture(pointer)) {
              surface.releasePointerCapture(pointer);
            }
            cancelHostDrag.current = null;
          };
          const cancel = () => {
            send({ type: 'inspectDrag', phase: 'cancel', pointer, x, y });
            cleanup();
          };
          cancelHostDrag.current?.();
          cancelHostDrag.current = cancel;
          surface.setPointerCapture(pointer);
          send({ type: 'inspectDrag', phase: 'start', pointer, x, y });
          window.addEventListener('pointermove', e => {
            if (e.pointerId === pointer && (moved || Math.hypot(e.clientX - startX, e.clientY - startY) >= 3)) {
              moved = true;
              sendPoint('move', e);
            }
          }, options);
          window.addEventListener('pointerup', e => {
            if (e.pointerId !== pointer) {
              return;
            }
            sendPoint(moved ? 'commit' : 'cancel', e);
            cleanup();
            if (!moved) {
              frame.focus({ preventScroll: true });
              send({ type: 'inspectPoint', x, y });
            }
          }, options);
          surface.addEventListener('lostpointercapture', e => {
            if ((e as PointerEvent).pointerId === pointer) {
              cancel();
            }
          }, options);
          window.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopImmediatePropagation();
              cancel();
            }
          }, { ...options, capture: true });
          window.addEventListener('blur', cancel, options);
          return;
        }
        if (!boardDragEnabled || !onBoardPress) {
          return;
        }
        const fromFrame = !event.nativeEvent.isTrusted && event.target === outerRef.current;
        if (!hostHit && !fromFrame) return;
        event.stopPropagation();
        if (fromFrame) {
          onBoardPress(event, frame);
        } else {
          // While Chrome is presenting a newly focused subframe it can hit its host
          // tag directly. Preserve the same tap/drag result with that native stream.
          event.preventDefault();
          const rect = frame.getBoundingClientRect();
          const scale = rect.width / frame.offsetWidth;
          const x = (event.clientX - rect.left) / scale, y = (event.clientY - rect.top) / scale;
          onBoardPress(event, undefined, () => {
            frame.focus({ preventScroll: true });
            send({ type: 'inspectPoint', x, y });
          });
        }
      }}
      style={
        useDirect1to1
          ? { width: `${width}px`, height: `${height}px` }
          : {
              width: `${resolvedVirtualWidth}px`,
              height: `${virtualHeight}px`,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
            }
      }
      className="relative bg-white overflow-hidden"
    >
      <iframe
        ref={iframeRef}
        title={t("Artboard")}
        sandbox={FRAME_SANDBOX}
        className="block w-full h-full border-0"
        style={{ pointerEvents: mode === 'thumbnail' || !interactive ? 'none' : 'auto' }}
      />
      {showLineHandles && selectionActive && interactive && mode === 'inspect' && selectedLine?.artboardLine &&
        <ArtboardLineHandles key={selectedLine.selector} line={selectedLine.artboardLine}
          onEdit={(geometry, commit) => send({ type: 'cmd', name: 'reshapeLine', args: [selectedLine.selector, geometry, commit] })} />}
    </div>
  );
};
