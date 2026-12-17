import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';

/**
 * Small shared files in the data dir so every MCP server process (one per AI host) and every open
 * canvas view agree on "where the agent is working" and "what the person is looking at".
 */

export interface AgentActivity {
  seq: number;
  projectId: string;
  focusArtboardId?: string;
  at: string;
}

export interface CanvasViewState {
  /** 'host' = canvas inside an AI app; 'browser' = the local browser canvas */
  client: 'host' | 'browser';
  projectId: string;
  pageId?: string;
  pageName?: string;
  mode?: 'canvas' | 'focused' | 'play';
  selectedArtboardIds?: string[];
  visibleArtboardIds?: string[];
  selectedElement?: { artboardId: string; selector: string; tag: string; text?: string };
  /** count of the person's hand edits in this view session */
  edits?: number;
  at: string;
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function writeJsonAtomic(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf-8');
  fs.renameSync(tmp, file);
}

export function createCanvasState(dataDir: string) {
  const stateDir = path.join(dataDir, 'state');
  const hash = (key: string) => createHash('sha256').update(key).digest('hex');
  const projectFile = (projectId: string, file: string) => path.join(stateDir, 'projects', hash(projectId), file);
  const chatFile = (chat: string) => path.join(stateDir, 'conversations', hash(chat) + '.json');
  // A host can share one stdio connection across chats without telling us their identities.
  // Once it has opened multiple projects, only explicit project IDs are unambiguous.
  let anonymousProject: string | null | undefined;
  function readView(projectId: string, client: CanvasViewState['client']) {
    return readJson<CanvasViewState>(projectFile(projectId, client + '.json'));
  }

  return {
    // A single editor can switch projects. Anonymous clients have no stable chat key.
    widgetSessionId: (chat: string | undefined, projectId: string) =>
      chat ? 'open-design:chat:' + hash(chat).slice(0, 32) : 'open-design:project:' + projectId,
    initialProjectId: (chat?: string) => 'design-' + (chat ? hash(chat).slice(0, 32) : randomUUID()),
    boundProject(chat?: string): string | null {
      return chat ? readJson<string>(chatFile(chat)) : anonymousProject ?? null;
    },
    needsExplicitProject: () => anonymousProject === null,
    bindProject(chat: string | undefined, projectId: string): void {
      if (chat) writeJsonAtomic(chatFile(chat), projectId);
      else if (anonymousProject === undefined) anonymousProject = projectId;
      else if (anonymousProject !== projectId) anonymousProject = null;
    },
    readActivity: (projectId: string) => readJson<AgentActivity>(projectFile(projectId, 'activity.json')),
    recordActivity(projectId: string, focusArtboardId?: string): AgentActivity {
      const file = projectFile(projectId, 'activity.json');
      const prev = readJson<AgentActivity>(file);
      const next: AgentActivity = { seq: (prev?.seq ?? 0) + 1, projectId, focusArtboardId, at: new Date().toISOString() };
      writeJsonAtomic(file, next);
      return next;
    },
    readView(projectId: string): CanvasViewState | null {
      const host = readView(projectId, 'host');
      const browser = readView(projectId, 'browser');
      if (!browser) return host;
      return host && host.at > browser.at ? host : browser;
    },
    writeView(view: CanvasViewState): void {
      writeJsonAtomic(projectFile(view.projectId, view.client + '.json'), view);
    },
    viewSeenWithin(projectId: string, ms: number, client?: CanvasViewState['client']): boolean {
      const view = client ? readView(projectId, client) : this.readView(projectId);
      return !!view && Date.now() - Date.parse(view.at) < ms;
    },
  };
}

export type CanvasState = ReturnType<typeof createCanvasState>;
