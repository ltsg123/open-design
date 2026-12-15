import { serviceMessage } from './serviceMessage';
import { getLanguage, setHostLocale, subscribeLanguage, t } from './i18n';
import { LanguagePicker } from './components/LanguagePicker';
import { RELEASE_VERSION as releaseVersion } from './utils/releaseInfo';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  App as McpHostApp,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps/app-with-deps';
import { ArtboardItem, CanvasComment, DesignProject } from './types/design';
import { EMPTY_PROJECT } from './data/templates';
import { migrateFreehand } from './utils/freehand';
import { projectThumbnail, switchProjectPage, syncProjectPages } from './utils/pageHelpers';
import { CanvasViewReport, ExportArtboardFormat, InfiniteDesignCanvas } from './components/InfiniteDesignCanvas';

import { writeBrowserClipboard, type ClipboardFormats } from './utils/canvasClipboard';
import { buildSharePreview } from './utils/sharePreview';
import { previewLink, publishEndpoint } from './utils/publish';
import { projectArchive, renderBoardFiles, exportBaseName } from './utils/exportFiles';
import { downloadFile } from './utils/downloadFile';
import { FeedbackDialog } from './components/FeedbackDialog';
import { UpdateNotice } from './components/UpdateNotice';
import { feedbackDocument } from './utils/feedback';

declare global {
  interface Window {
    /** Injected by the MCP server when the canvas is served as a local browser page */
    __DC_BRIDGE__?: { token: string; localPreview?: boolean };
  }
}

interface ProjectSummary {
  id: string;
  title: string;
  canvasTitle: string;
  artboardCount: number;
}

interface AgentActivity {
  seq: number;
  projectId: string;
  focusArtboardId?: string;
}

interface ToastState {
  msg: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface CanvasOpenResult { projectId?: string; focusArtboardId?: string; openedAt?: string; browserUrl?: string }

type Connection = 'connecting' | 'host' | 'browser' | 'offline';
type ToolResult = { content?: { type: string; text?: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean } | null;

const POLL_MS = 1200;
const INLINE_HEIGHT = 680;
const UPDATE_INTERVAL_MS = 6 * 60 * 60_000;
const UPDATE_RETRY_MS = 5 * 60_000;

function pinBrowserProject(projectId: string) {
  if (!window.__DC_BRIDGE__) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get('project') === projectId) return;
  url.searchParams.set('project', projectId);
  url.searchParams.delete('page');
  url.searchParams.delete('artboard');
  window.history.replaceState(window.history.state, '', url);
}

export default function McpApp() {
  React.useSyncExternalStore(subscribeLanguage, getLanguage);
  const initialLinkRef = useRef<URLSearchParams | null>(window.__DC_BRIDGE__ ? new URLSearchParams(window.location.search) : null);
  // The open-project link is consumed after loading. Keep the panel's export mode across project changes.
  const codexBrowserPanel = useRef(initialLinkRef.current?.get('panel') === 'codex').current;
  const [project, renderProject] = useState<DesignProject>(EMPTY_PROJECT);
  const [hasBoards, setHasBoards] = useState<boolean | null>(null);
  const [browserUrl, setBrowserUrl] = useState<string>();
  const [projectList, setProjectList] = useState<ProjectSummary[]>([]);
  const [selectedArtboardId, setSelectedArtboardId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ artboardId: string; nonce: number } | null>(null);
  const [fitRequestNonce, setFitRequestNonce] = useState(0);
  const [historyResetKey, setHistoryResetKey] = useState(0);
  const [canSendMessage, setCanSendMessage] = useState(false);
  const [codexHost, setCodexHost] = useState(false);
  const [openedInline, setOpenedInline] = useState(false);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [displayMode, setDisplayMode] = useState<'inline' | 'fullscreen' | 'pip'>('inline');
  const [canFullscreen, setCanFullscreen] = useState<boolean>();
  const [toast, setToast] = useState<ToastState | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [updatePrepared, setUpdatePrepared] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [managedByCodex, setManagedByCodex] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);

  const appRef = useRef<McpHostApp | null>(null);
  const connRef = useRef<Connection>('connecting');
  const projectRef = useRef<DesignProject>(project);
  // Frame events can arrive between renders. Apply each edit and schedule its save once,
  // against the latest project, outside React's replayable state updater.
  const setProject = useCallback((update: React.SetStateAction<DesignProject>) => {
    const next = typeof update === 'function' ? update(projectRef.current) : update;
    projectRef.current = next;
    renderProject(next);
  }, []);
  const loadedProjectIdRef = useRef<string | null>(null);
  const requestedProjectIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  // Authoritative server revision per project, so consecutive saves chain and stale ones are refused
  const latestRevMapRef = useRef<Map<string, number>>(new Map());
  const authGenMapRef = useRef<Map<string, number>>(new Map());
  const pendingSavesRef = useRef<Map<string, { project: DesignProject; gen: number }>>(new Map());
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const savesInFlightRef = useRef(0);
  const lastActivitySeqRef = useRef<number | null>(null);
  const viewRef = useRef<CanvasViewReport | null>(null);
  const editsRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (msg: string, action?: { label: string; onClick: () => void }, durationMs = 2600) => {
      setToast({ msg, actionLabel: action?.label, onAction: action?.onClick });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
    },
    [],
  );

  /** One way to reach the server: through the AI host, or through the local browser bridge. */
  const callTool = useCallback(async (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
    if (connRef.current === 'host' && appRef.current) {
      return (await appRef.current.callServerTool({ name, arguments: args })) as ToolResult;
    }
    const bridge = window.__DC_BRIDGE__;
    if (connRef.current === 'browser' && bridge) {
      const res = await fetch('/__dc/tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-DC-Token': bridge.token },
        body: JSON.stringify({ name, arguments: args }),
      });
      if (!res.ok) throw new Error(res.status === 403 ? t("This link expired. Ask your assistant to reopen the canvas.") : t("Request failed ({0})", res.status));
      return (await res.json()) as ToolResult;
    }
    return null;
  }, []);

  const staleReloadRef = useRef<(pid: string) => void>(() => {});

  const flushProjectSave = useCallback(
    (projectId: string) => {
      const timer = saveTimersRef.current.get(projectId);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        saveTimersRef.current.delete(projectId);
      }
      const entry = pendingSavesRef.current.get(projectId);
      if (!entry) return saveChainRef.current;
      pendingSavesRef.current.delete(projectId);

      savesInFlightRef.current += 1;
      saveChainRef.current = saveChainRef.current
        .then(async () => {
          const curGen = authGenMapRef.current.get(projectId) || 0;
          if (entry.gen < curGen) return;
          const latestRev = latestRevMapRef.current.get(projectId) ?? entry.project.revision ?? 0;
          const toSend = syncProjectPages({ ...entry.project, revision: latestRev });
          const res = await callTool('app_save_board', { project: toSend as unknown as Record<string, unknown> });
          const sc = res?.structuredContent as { ok?: boolean; stale?: boolean; revision?: number } | undefined;
          if (sc?.ok && typeof sc.revision === 'number') {
            latestRevMapRef.current.set(projectId, sc.revision);
            setProject((cur) => (cur.id === projectId ? { ...cur, revision: sc.revision } : cur));
          } else if (sc?.stale) {
            showToast(t("Synced the latest changes from your assistant"));
            staleReloadRef.current(projectId);
          }
        })
        .catch(() => {
          showToast(t("Could not save. The canvas lost its connection to the local service."));
        })
        .finally(() => {
          savesInFlightRef.current -= 1;
        });
      return saveChainRef.current;
    },
    [callTool, showToast],
  );

  const flushAllPendingSaves = useCallback(() => {
    for (const id of Array.from(pendingSavesRef.current.keys())) flushProjectSave(id);
    return saveChainRef.current;
  }, [flushProjectSave]);

  const cancelPendingSave = useCallback((projectId?: string) => {
    if (!projectId) return;
    authGenMapRef.current.set(projectId, (authGenMapRef.current.get(projectId) || 0) + 1);
    const timer = saveTimersRef.current.get(projectId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      saveTimersRef.current.delete(projectId);
    }
    pendingSavesRef.current.delete(projectId);
  }, []);

  const scheduleProjectSave = useCallback(
    (nextProject: DesignProject) => {
      const pid = nextProject.id;
      if (pid === EMPTY_PROJECT.id) return;
      const gen = authGenMapRef.current.get(pid) || 0;
      pendingSavesRef.current.set(pid, { project: nextProject, gen });
      const prevTimer = saveTimersRef.current.get(pid);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(() => {
        saveTimersRef.current.delete(pid);
        flushProjectSave(pid);
      }, 320);
      saveTimersRef.current.set(pid, timer);
    },
    [flushProjectSave],
  );

  /**
   * Load a canvas. `fromAgent`: the server copy is newer because the agent wrote it, so local
   * pending edits and the undo history (which would revert the agent's work) are dropped.
   */
  const fetchBoardFromServer = useCallback(
    async (projectId?: string, forceFit = false, fromAgent = false) => {
      const mySeq = ++fetchSeqRef.current;
      requestedProjectIdRef.current = projectId || null;
      if (projectId !== loadedProjectIdRef.current) setHasBoards(null);
      if (fromAgent) cancelPendingSave(projectId || loadedProjectIdRef.current || undefined);
      else await flushAllPendingSaves();

      try {
        const res = await callTool('app_get_board', projectId ? { projectId } : {});
        if (mySeq !== fetchSeqRef.current) return;
        const sc = res?.structuredContent as
          | { project?: DesignProject | null; projects?: ProjectSummary[]; boardsDir?: string; activity?: AgentActivity | null }
          | undefined;
        if (!sc || res?.isError) throw new Error(t("Cannot read this canvas"));
        if (sc.projects) setProjectList(sc.projects);
        if (!sc.project || projectId !== sc.project.id) {
          setHasBoards(false);
          loadedProjectIdRef.current = null;
          setProject(EMPTY_PROJECT);
          return;
        }
        setHasBoards(true);
        const switched = loadedProjectIdRef.current !== sc.project.id;
        loadedProjectIdRef.current = sc.project.id;
        pinBrowserProject(sc.project.id);
        if (switched) {
          viewRef.current = null;
          editsRef.current = 0;
          setFocusRequest(null);
        }
        lastActivitySeqRef.current = sc.activity?.projectId === sc.project.id ? sc.activity.seq : 0;
        if (typeof sc.project.revision === 'number') latestRevMapRef.current.set(sc.project.id, sc.project.revision);
        const link = initialLinkRef.current;
        const linked = link && (!link.get('project') || link.get('project') === sc.project.id);
        const incoming = migrateFreehand(sc.project);
        const loaded = linked && link.get('page') ? switchProjectPage(incoming, link.get('page')!) : incoming;
        // A peer can draw the first board through app_save_board without an
        // agent focus request. Fit that transition once, not on every poll.
        const firstVisible = !projectRef.current.artboards.some(board => !board.hidden)
          && loaded.artboards.some(board => !board.hidden);
        setProject(loaded);
        if (linked) {
          initialLinkRef.current = null;
          const artboardId = link.get('artboard');
          if (artboardId && loaded.artboards.some((a) => a.id === artboardId)) {
            setSelectedArtboardId(artboardId);
            setFocusRequest({ artboardId, nonce: Date.now() });
          }
        }
        if (fromAgent && !switched) setHistoryResetKey((k) => k + 1);
        if ((switched || firstVisible) && !(linked && link.get('artboard'))) {
          setSelectedArtboardId(loaded.artboards.find(board => !board.hidden)?.id || null);
        }
        if (switched || firstVisible || forceFit) setFitRequestNonce((n) => n + 1);
      } catch (err) {
        if (mySeq !== fetchSeqRef.current) return;
        if (projectId !== loadedProjectIdRef.current) {
          loadedProjectIdRef.current = null;
          setProject(EMPTY_PROJECT);
          setHasBoards(false);
        }
        showToast(err instanceof Error ? err.message : t("Could not load the canvas"));
      }
    },
    [callTool, cancelPendingSave, flushAllPendingSaves, showToast],
  );

  staleReloadRef.current = (pid: string) => {
    if (pid === requestedProjectIdRef.current) void fetchBoardFromServer(pid, false, true);
  };

  const focusArtboard = useCallback((artboardId: string) => {
    setSelectedArtboardId(artboardId);
    setFocusRequest({ artboardId, nonce: Date.now() });
  }, []);

  // Connect: AI host (MCP App view) or the local browser page
  useEffect(() => {
    if (window.__DC_BRIDGE__) {
      connRef.current = 'browser';
      setConnection('browser');
      fetchBoardFromServer(initialLinkRef.current?.get('project') || undefined, true);
      return;
    }
    if (window.parent === window) {
      connRef.current = 'offline';
      setConnection('offline');
      setHasBoards(false);
      return;
    }

    const app = new McpHostApp(
      { name: 'Open Design', version: releaseVersion },
      { availableDisplayModes: ['inline', 'fullscreen'] },
      { autoResize: false },
    );
    appRef.current = app;
    let connected = false;
    let openResult: CanvasOpenResult | undefined;
    let requestedPanel = false;

    let isCodex = false;
    let liveResult = false;
    type HostContext = ReturnType<McpHostApp['getHostContext']>;
    const maybeExpand = (ctx: HostContext) => {
      if (!connected || !isCodex || !liveResult || requestedPanel || !ctx) return;
      // Restored views are already in the side panel; don't reopen them on collapse.
      if (ctx.displayMode === 'fullscreen') {
        requestedPanel = true;
      } else if (ctx.availableDisplayModes?.includes('fullscreen')) {
        requestedPanel = true;
        void app.requestDisplayMode({ mode: 'fullscreen' }).then(({ mode }) => {
          if (appRef.current === app) setDisplayMode(mode);
        }).catch(() => { /* A user-initiated request remains available. */ });
      }
    };
    const showRequestedCanvas = async (result: CanvasOpenResult) => {
      maybeExpand(app.getHostContext());
      await fetchBoardFromServer(result.projectId, !result.focusArtboardId);
      if (openResult === result && appRef.current === app && requestedProjectIdRef.current === result.projectId && result.focusArtboardId) {
        focusArtboard(result.focusArtboardId);
      }
    };
    app.ontoolresult = result => {
      const opened = result.structuredContent as CanvasOpenResult | undefined;
      if (appRef.current !== app || result.isError || !opened?.projectId) return;
      openResult = opened;
      const url = result._meta?.browserUrl ?? openResult.browserUrl;
      setBrowserUrl(typeof url === 'string' ? url : undefined);
      if (result._meta?.preferSidePanel === true) {
        isCodex = true;
        setCodexHost(true);
      }
      const age = Date.now() - Date.parse(openResult.openedAt || '');
      liveResult = age >= 0 && age < 60_000;
      if (connected) void showRequestedCanvas(openResult);
    };
    const applyHostContext = (ctx: HostContext) => {
      if (!ctx || appRef.current !== app) return;
      setHostLocale(ctx.locale);
      if (ctx.theme) applyDocumentTheme(ctx.theme);
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      if (ctx.displayMode) setDisplayMode(ctx.displayMode);
      if (ctx.availableDisplayModes) setCanFullscreen(ctx.availableDisplayModes.includes('fullscreen'));
      maybeExpand(ctx);
    };
    app.onhostcontextchanged = ctx => applyHostContext({ ...app.getHostContext(), ...ctx });

    (async () => {
      try {
        await app.connect();
        if (appRef.current !== app) return;
        connected = true;
        isCodex ||= /codex|chatgpt/i.test(app.getHostVersion()?.name || '');
        setCodexHost(isCodex);
        connRef.current = 'host';
        setConnection('host');
        applyHostContext(app.getHostContext());
        setCanSendMessage(Boolean(app.getHostCapabilities()?.message));
        if (openResult) await showRequestedCanvas(openResult);
      } catch {
        if (appRef.current !== app) return;
        connRef.current = 'offline';
        setConnection('offline');
        setHasBoards(false);
      }
    })();

    return () => {
      connected = false;
      appRef.current = null;
      void app.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.title = project.id === EMPTY_PROJECT.id ? 'Open Design' : `${project.title} · Open Design`;
  }, [project.id, project.title]);

  useEffect(() => {
    const onBeforeUnload = () => {
      flushAllPendingSaves();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushAllPendingSaves]);

  useEffect(() => {
    if (connection !== 'host' && connection !== 'browser') return;
    let stopped = false;
    let busy = false;
    let nextCheckAt = 0;
    let timer: number | undefined;
    async function check() {
      if (stopped || busy || document.hidden || Date.now() < nextCheckAt) return;
      busy = true;
      window.clearTimeout(timer);
      let delay = UPDATE_RETRY_MS;
      try {
        const result = await callTool('app_check_update', {});
        if (stopped || !result || result.isError) return;
        setManagedByCodex(result.structuredContent?.managedByCodex === true);
        const version = result.structuredContent?.latestVersion;
        if (version === null || typeof version === 'string') {
          setLatestVersion(version);
          setCanInstall(result.structuredContent?.canInstall === true);
          setUpdatePrepared(result.structuredContent?.prepared === true);
          const remaining = result.structuredContent?.recheckAfterMs;
          delay = typeof remaining === 'number' && Number.isFinite(remaining)
            ? Math.max(1000, Math.min(remaining, UPDATE_INTERVAL_MS)) : UPDATE_INTERVAL_MS;
        }
      } catch {
        // Checking for a release must not interrupt canvas edits.
      } finally {
        busy = false;
        if (!stopped) {
          nextCheckAt = Date.now() + UPDATE_RETRY_MS;
          timer = window.setTimeout(() => {
            nextCheckAt = 0;
            void check();
          }, delay);
        }
      }
    }
    void check();
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [connection, callTool]);

  const compactHost = codexHost && displayMode === 'inline' && !openedInline;

  useEffect(() => {
    const app = appRef.current;
    if (connection !== 'host' || displayMode !== 'inline' || !app) return;
    const maxH = (app.getHostContext()?.containerDimensions as { maxHeight?: number } | undefined)?.maxHeight;
    const height = compactHost || hasBoards === null ? 44 : INLINE_HEIGHT;
    void app.sendSizeChanged({ height: Math.min(maxH || height, height) }).catch(() => {});
  }, [connection, displayMode, compactHost, hasBoards]);

  // Live canvas: report the view and pick up whatever the agent (in any AI app) wrote
  useEffect(() => {
    if (compactHost || (connection !== 'host' && connection !== 'browser')) return;
    let stopped = false;
    let busy = false;
    let failures = 0;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const pid = loadedProjectIdRef.current;
        if (!pid || requestedProjectIdRef.current !== pid) return;
        const seq = fetchSeqRef.current;
        const res = await callTool('app_poll', {
          projectId: pid,
          view: viewRef.current ? { ...viewRef.current, edits: editsRef.current } : {},
        });
        const sc = res?.structuredContent as { revision?: number; activity?: AgentActivity | null } | undefined;
        if (!sc || stopped || fetchSeqRef.current !== seq) return;
        failures = 0;
        setDisconnected(false);
        const act = sc.activity;
        const known = latestRevMapRef.current.get(pid) ?? 0;
        if (act?.projectId === pid && lastActivitySeqRef.current !== null && act.seq > lastActivitySeqRef.current) {
          // Opening a second view records activity too. Only a newer document
          // can supersede our pending drag and invalidate the undo stack.
          if (typeof sc.revision === 'number' && sc.revision <= known) {
            lastActivitySeqRef.current = act.seq;
            if (act.focusArtboardId && !pendingSavesRef.current.has(pid) && !savesInFlightRef.current) {
              focusArtboard(act.focusArtboardId);
            }
            return;
          }
          // A poll can see our own write before its save reply updates the
          // known revision. Leave the activity unconsumed until the next poll.
          if (savesInFlightRef.current > 0) return;
          await fetchBoardFromServer(pid, false, true);
          if (requestedProjectIdRef.current === pid && act.focusArtboardId) focusArtboard(act.focusArtboardId);
          return;
        }
        if (typeof sc.revision === 'number' && sc.revision > known &&
            !pendingSavesRef.current.has(pid) && savesInFlightRef.current === 0) {
          await fetchBoardFromServer(pid, false, true);
        }
      } catch {
        // The AI app closed or restarted the server: say so instead of looking live
        failures += 1;
        if (failures >= 3) setDisconnected(true);
      } finally {
        busy = false;
      }
    };
    const id = window.setInterval(tick, POLL_MS);
    tick();
    return () => { stopped = true; window.clearInterval(id); };
  }, [connection, compactHost, callTool, fetchBoardFromServer, focusArtboard]);

  const updateProject = useCallback(
    (updater: (prev: DesignProject) => DesignProject) => {
      editsRef.current += 1;
      setProject((prev) => {
        const next = syncProjectPages(updater(prev));
        scheduleProjectSave(next);
        return next;
      });
    },
    [scheduleProjectSave],
  );

  const handleViewStateChange = useCallback((view: CanvasViewReport) => {
    viewRef.current = view;
  }, []);

  // Only when the person sends a comment with "发送给 AI" checked
  const sendMessageToHost = useCallback(
    async (text: string): Promise<boolean> => {
      const app = appRef.current;
      if (!canSendMessage || !app) {
        showToast(t("Comment saved. Ask your assistant to read the canvas comments in chat."));
        return false;
      }
      try {
        await flushAllPendingSaves();
        const res = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
        if (res?.isError) {
          showToast(t("The host declined the message"));
          return false;
        }
        showToast(t("Sent the comment to chat"));
        return true;
      } catch {
        showToast(t("Could not send the comment to chat"));
        return false;
      }
    },
    [canSendMessage, flushAllPendingSaves, showToast],
  );

  const handleToggleFullscreen = useCallback(async () => {
    const app = appRef.current;
    if (!app) return;
    try {
      const res = await app.requestDisplayMode({ mode: displayMode === 'fullscreen' ? 'inline' : 'fullscreen' });
      setDisplayMode(res.mode);
      if (compactHost && res.mode === 'inline') setCanFullscreen(false);
    } catch {
      if (compactHost) setCanFullscreen(false);
      else showToast(t("This app does not support full screen"));
    }
  }, [displayMode, compactHost, showToast]);

  const handleSelectProjectId = useCallback(
    (id: string) => {
      fetchBoardFromServer(id, true, false);
    },
    [fetchBoardFromServer],
  );

  const handleCreateProject = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    requestedProjectIdRef.current = null;
    await flushAllPendingSaves();
    try {
      const res = await callTool('app_create_project', { title: t("New canvas {0}", projectList.length + 1) });
      const sc = res?.structuredContent as { project?: DesignProject; projects?: ProjectSummary[]; boardsDir?: string } | undefined;
      if (seq !== fetchSeqRef.current) return;
      if (sc?.projects) setProjectList(sc.projects);
      if (!sc?.project) throw new Error(t("Cannot create a canvas"));
      setHasBoards(true);
      requestedProjectIdRef.current = sc.project.id;
      loadedProjectIdRef.current = sc.project.id;
      pinBrowserProject(sc.project.id);
      lastActivitySeqRef.current = 0;
      viewRef.current = null;
      editsRef.current = 0;
      setFocusRequest(null);
      latestRevMapRef.current.set(sc.project.id, sc.project.revision ?? 1);
      setProject(sc.project);
      setSelectedArtboardId(sc.project.artboards[0]?.id || null);
      setFitRequestNonce((n) => n + 1);
    } catch {
      if (seq !== fetchSeqRef.current) return;
      requestedProjectIdRef.current = loadedProjectIdRef.current;
      showToast(t("Could not create a canvas"));
    }
  }, [callTool, flushAllPendingSaves, projectList.length, showToast]);

  const handleRevealPath = useCallback(
    async (filePath: string) => {
      try {
        const res = await callTool('app_reveal_file', { filePath });
        const sc = res?.structuredContent as { ok?: boolean; error?: string } | undefined;
        if (!sc?.ok) showToast(serviceMessage(sc?.error) || t("Cannot reveal this file"));
      } catch {
        showToast(t("This app cannot reveal files"));
      }
    },
    [callTool, showToast],
  );

  const exportBoard = useCallback((board: ArtboardItem, format: ExportArtboardFormat | 'svg', scale: 1 | 2,
    destination: 'clipboard' | 'file', fileName = board.fileName, selector?: string) =>
    callTool('app_export_artboard', {
      format, fileName, html: board.html, width: board.width, height: board.height, scale, selector, destination,
    }), [callTool]);

  const renderBoardData = useCallback(async (board: ArtboardItem, format: ExportArtboardFormat | 'svg', scale: 1 | 2, selector?: string) => {
    const result = await exportBoard(board, format, scale, 'clipboard', board.fileName, selector);
    const output = result?.structuredContent as { ok?: boolean; data?: string; error?: string } | undefined;
    if (!output?.ok || !output.data) throw new Error(serviceMessage(output?.error) || t("Could not prepare the artboard file"));
    return output.data;
  }, [exportBoard]);
  const renderBoard = useCallback(async (board: ArtboardItem, format: ExportArtboardFormat | 'svg', scale: 1 | 2, selector?: string) =>
    Uint8Array.from(atob(await renderBoardData(board, format, scale, selector)), ch => ch.charCodeAt(0)), [renderBoardData]);

  const saveFile = useCallback(async (fileName: string, mime: string, makeBlob: () => Promise<Blob>, saveLocally: () => Promise<ToolResult>) => {
    try {
      const host = appRef.current;
      if (codexBrowserPanel || (host && !host.getHostCapabilities()?.downloadFile)) {
        showToast(t("Preparing file…"), undefined, 30000);
        const result = await saveLocally();
        const out = result?.structuredContent as { ok?: boolean; filePath?: string; error?: string } | undefined;
        if (!out?.ok || !out.filePath) throw new Error(serviceMessage(out?.error) || t("Could not save the export"));
        const filePath = out.filePath;
        showToast(t("Saved to ") + filePath, { label: t("Show file"), onClick: () => handleRevealPath(filePath) }, 10000);
        return true;
      }
      const saved = await downloadFile(fileName, mime, makeBlob, host);
      showToast(saved ? t("Exported {0}", fileName) : t("Export canceled"));
      return saved;
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("Export failed"));
      return false;
    }
  }, [codexBrowserPanel, handleRevealPath, showToast]);

  async function openLinkInHost(url: string) {
    const host = appRef.current;
    if (!host?.getHostCapabilities()?.openLinks) return false;
    try {
      return !(await host.openLink({ url })).isError;
    } catch {
      return false;
    }
  }

  function saveFeedback(details: string) {
    const language = getLanguage();
    const { name, markdown } = feedbackDocument(details, language);
    return saveFile(name, 'text/markdown', async () => new Blob([markdown], { type: 'text/markdown' }),
      () => callTool('app_save_feedback', { details, language }));
  }

  const exportProjectFile = useCallback(async (project: DesignProject, format: 'pdf' | 'png-zip' | 'project-zip',
    fileName: string, artboardIds?: string[], scale?: 1 | 2) => {
    await flushAllPendingSaves();
    return callTool('app_export_project', { projectId: project.id, pageId: project.activePageId, format, fileName, artboardIds, scale });
  }, [callTool, flushAllPendingSaves]);

  const handleExportArtboard = useCallback((board: ArtboardItem, format: ExportArtboardFormat, scale: 1 | 2 = 2) => {
    const mime = { png: 'image/png', pdf: 'application/pdf', 'html-zip': 'application/zip' }[format];
    const extension = format === 'html-zip' ? 'zip' : format;
    return saveFile(`${exportBaseName(board.fileName)}.${extension}`, mime, async () => {
      showToast(t("Preparing file…"), undefined, 30000);
      return new Blob([await renderBoard(board, format, scale)], { type: mime });
    }, () => exportBoard(board, format, scale, 'file'));
  }, [saveFile, renderBoard, exportBoard, showToast]);

  const handleCopyText = useCallback(
    async (text: string, formats?: ClipboardFormats): Promise<boolean> => {
      if (await writeBrowserClipboard(text, formats)) return true;
      try {
        const res = await callTool('app_copy_clipboard', { text, ...formats });
        return Boolean((res?.structuredContent as { ok?: boolean } | undefined)?.ok);
      } catch {
        return false;
      }
    },
    [callTool],
  );

  const handleCopyImage = useCallback(async (ab: ArtboardItem, format: 'png' | 'svg', selector?: string): Promise<boolean> => {
    showToast(t("Copying {0}…", format.toUpperCase()), undefined, 10000);
    try {
      if (format === 'png') {
        const image = renderBoardData(ab, 'png', 2, selector);
        let written = false;
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
          try {
            // Register during the menu click, before the asynchronous renderer returns.
            const blob = image.then(data => new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' }));
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            written = true;
          } catch { /* A sandboxed host may expose the API but block the actual write. */ }
        }
        if (!written) {
          const result = await callTool('app_copy_png', { png: await image });
          if (!result?.structuredContent?.ok) throw new Error(t("Cannot copy the image to the clipboard"));
        }
      } else {
        const bytes = await renderBoard(ab, format, 2, selector);
        const svg = new TextDecoder().decode(bytes);
        if (!await handleCopyText(svg, { svg })) throw new Error(t("Cannot write to the clipboard"));
      }
      showToast(format === 'svg' ? t("Copied SVG source") : t("Copied PNG image"));
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Copy failed"), undefined, 4000);
      return false;
    }
  }, [renderBoardData, renderBoard, callTool, handleCopyText, showToast]);

  const readProjectThumbnail = useCallback(async (id: string) => {
    const result = await callTool('app_get_board', { projectId: id });
    const board = result?.structuredContent?.project as DesignProject | undefined;
    return board ? projectThumbnail(board) : undefined;
  }, [callTool]);

  const handleExportShare = useCallback((format: 'html' | 'zip') => {
    const project = projectRef.current;
    const name = exportBaseName(project.canvasTitle || project.title);
    if (format === 'html') return saveFile(name + '.html', 'text/html',
      async () => new Blob([buildSharePreview(project)], { type: 'text/html' }),
      () => callTool('app_export_artboard', { format: 'html', fileName: name + '.html', html: buildSharePreview(project) }));
    return saveFile(name + '.zip', 'application/zip',
      async () => new Blob([Uint8Array.from(projectArchive(syncProjectPages(project)))], { type: 'application/zip' }),
      () => exportProjectFile(project, 'project-zip', name));
  }, [saveFile, callTool, exportProjectFile]);

  const handleExportBoards = useCallback((format: 'png' | 'pdf', boards: ArtboardItem[], scale: 1 | 2) => {
    const archive = format === 'png' && boards.length > 1;
    const ext = archive ? 'zip' : format;
    const mime = archive ? 'application/zip' : format === 'png' ? 'image/png' : 'application/pdf';
    const project = projectRef.current;
    const title = boards.length === 1 ? boards[0].title : project.canvasTitle || project.title;
    return saveFile(`${exportBaseName(title)}.${ext}`, mime, async () => {
      showToast(t("Preparing file…"), undefined, 30000);
      const bytes = await renderBoardFiles(boards, format, board => renderBoard(board, format, scale), archive);
      return new Blob([Uint8Array.from(bytes)], { type: mime });
    }, () => boards.length === 1
      ? exportBoard(boards[0], format, scale, 'file', title)
      : exportProjectFile(project, archive ? 'png-zip' : 'pdf', title, boards.map(b => b.id), scale));
  }, [saveFile, renderBoard, exportBoard, exportProjectFile, showToast]);

  const handleCopyPreviewLink = useCallback(async (address: string, token: string) => {
    const project = projectRef.current;
    try {
      const endpoint = publishEndpoint(address);
      if (!endpoint) throw new Error(t("Enter a publishing endpoint"));
      const local = window.__DC_BRIDGE__?.localPreview;
      const result = await callTool('app_publish_preview', {
        endpoint: endpoint.href,
        ...(!local && token ? { token } : {}),
        title: (project.canvasTitle || project.title).trim() || 'Open Design',
        html: buildSharePreview(project),
      });
      const url = result?.structuredContent?.url;
      if (result?.isError || typeof url !== 'string' || !(local
        ? url.startsWith(location.origin + '/preview/') && /^\/preview\/[a-f0-9]{32}$/.test(url.slice(location.origin.length))
        : previewLink(endpoint, { url }) === url)) {
        throw new Error(serviceMessage(result?.content?.find(item => item.type === 'text')?.text) || t("Could not publish the preview"));
      }
      const copied = await handleCopyText(url);
      showToast(copied ? (local ? t("Copied local link") : t("Copied public link")) : t("Preview ready. Copy the link from the panel."), {
        label: t("Open link"),
        onClick: () => {
          if (appRef.current?.getHostCapabilities()?.openLinks) {
            void openLinkInHost(url);
          } else {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
        },
      }, 6000);
      return { url, copied };
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("Could not publish the preview"));
      return null;
    }
  }, [callTool, handleCopyText, showToast]);

  const handleSendCommentToAgent = useCallback(
    async (cmt: CanvasComment) => {
      const curProj = projectRef.current;
      const ab = curProj.artboards.find((a) => a.id === cmt.artboardId);
      const where = [
        `projectId: ${curProj.id}`,
        ab ? `artboardId: ${ab.id}（「${ab.title}」）` : '',
        cmt.selector ? t("Element: {0} {1}{2}", cmt.tagName || '', cmt.selector, cmt.elementText ? `「${cmt.elementText.slice(0, 40)}」` : '') : '',
      ]
        .filter(Boolean)
        .join(getLanguage() === 'en' ? ', ' : '，');
      const ok = await sendMessageToHost(t("Please update the design using my Open Design comment ({0}).\n\n“{1}”", where, cmt.text));
      if (ok) {
        updateProject((prev) =>
          prev.id === curProj.id
            ? { ...prev, comments: prev.comments.map((c) => (c.id === cmt.id ? { ...c, resolved: true } : c)) }
            : prev,
        );
      }
    },
    [sendMessageToHost, updateProject],
  );

  const openInHost = window.parent !== window && !window.__DC_BRIDGE__ ? openLinkInHost : undefined;
  async function prepareUpdate(version: string) {
    const result = await callTool('app_install_update', { version });
    if (result?.isError || result?.structuredContent?.version !== version) {
      throw new Error(serviceMessage(result?.content?.find(item => item.type === 'text')?.text) || t("Could not connect to the canvas service. Try again."));
    }
  }
  const updateNotice = latestVersion && <UpdateNotice key={latestVersion} version={latestVersion}
    managedByCodex={managedByCodex} prepared={updatePrepared} install={canInstall ? prepareUpdate : undefined} openInHost={openInHost} />;

  if (compactHost || hasBoards === null) {
    return <div className="flex h-11 items-center gap-3 px-3 text-[13px] text-[#141413]">
      <span className="truncate">{hasBoards ? project.canvasTitle : 'Open Design'}</span>
      {compactHost && hasBoards !== null && <button type="button"
        className="shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 font-medium hover:bg-[#F3F2EC]"
        onClick={canFullscreen === false ? () => setOpenedInline(true) : handleToggleFullscreen}>
        {canFullscreen === false ? t("Open canvas") : t("Open canvas in side panel")}
      </button>}
    </div>;
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#ECECEB] text-[#141413] overflow-hidden relative">
      <InfiniteDesignCanvas
        key={project.id}
        project={project}
        browserUrl={browserUrl}
        projectList={projectList}
        readProjectThumbnail={readProjectThumbnail}
        onCopyPreviewLink={handleCopyPreviewLink}
        onSelectProjectId={handleSelectProjectId}
        onCreateProject={handleCreateProject}
        selectedArtboardId={selectedArtboardId}
        focusRequest={focusRequest}
        fitRequestNonce={fitRequestNonce}
        canSendMessage={canSendMessage}
        onSelectArtboard={setSelectedArtboardId}
        onReplaceProject={updateProject}
        onExportArtboard={handleExportArtboard}
        onExportBoards={handleExportBoards}
        onExportShare={handleExportShare}
        onOpenFeedback={() => setFeedbackOpen(true)}
        updateNotice={hasBoards !== false && updateNotice}
        onCopyImage={handleCopyImage}
        onCopyText={handleCopyText}
        onSendCommentToAgent={handleSendCommentToAgent}
        onShowToast={(msg, durationMs) => showToast(msg, undefined, durationMs)}
        historyResetKey={historyResetKey}
        onViewStateChange={handleViewStateChange}
        onToggleFullscreen={canFullscreen ? handleToggleFullscreen : undefined}
        isFullscreen={displayMode === 'fullscreen'}
      />

      {hasBoards === false && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#ECECEB]">
          <div className="max-w-[360px] px-6 text-center flex flex-col items-center gap-3">
            <h1 className="text-[18px] font-semibold">{t("No canvas yet")}</h1>
            <p className="text-[13px] leading-relaxed text-[#5E5D59]">
              {connection === 'offline'
                ? t("Ask your assistant to design a page in chat to open this canvas.")
                : t("Describe a design in chat to see it here, or start with a blank canvas.")}
            </p>
            {connection !== 'offline' && (
              <button
                type="button"
                onClick={handleCreateProject}
                className="mt-1 h-9 px-4 rounded-lg bg-[#141413] text-[#FAF9F5] text-[13px] font-medium cursor-pointer hover:bg-[#2A2A28]"
              >
                {t("New canvas")}
              </button>
            )}
            {projectList.length > 0 && <select value="" aria-label={t("Open existing canvas")}
              onChange={event => handleSelectProjectId(event.target.value)}
              className="max-w-full rounded-lg border bg-white px-2 py-1.5 text-[13px]">
              <option value="" disabled>{t("Open existing canvas")}</option>
              {projectList.map(board => <option key={board.id} value={board.id}>{board.canvasTitle || board.title}</option>)}
            </select>}
            <LanguagePicker />
            {updateNotice}
            <button type="button" data-action="feedback" aria-haspopup="dialog" onClick={() => setFeedbackOpen(true)} className="rounded px-2 py-1 text-xs text-[#5E5D59] hover:underline cursor-pointer">{t("Send feedback")}</button>
          </div>
        </div>
      )}

      {disconnected && (
        <div
          role="status"
          className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-full bg-[#B42318] text-white text-[12px] font-medium shadow-lg max-w-[90vw] text-center"
        >
          {t("Disconnected. Changes will not be saved. Ask your assistant to reopen the canvas.")}
        </div>
      )}

      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)}
        openInHost={openInHost} saveMarkdown={saveFeedback} />

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-full bg-[#141413] text-[#FAF9F5] text-[12px] font-medium shadow-lg animate-fade-in flex items-center gap-2.5 max-w-[90vw]">
          <span role="status" title={toast.msg} className="min-w-0 [overflow-wrap:anywhere]">{toast.msg}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
              className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium shrink-0 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
