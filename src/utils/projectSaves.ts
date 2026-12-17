import type { DesignProject } from '../types/design';
import { mergeProject, sameContent } from './mergeProject';
import { projectCopy } from './projectCopy';

type Draft = {
  base: DesignProject;
  local: DesignProject;
  attempt?: DesignProject;
  copyId?: string;
};
type Pending = Draft & {
  timer?: number;
  running?: Promise<boolean>;
  recheck?: boolean;
  failures: number;
};
type Reply = { ok?: boolean; stale?: boolean; revision?: number };
type Callbacks = {
  read: (id: string) => Promise<DesignProject>;
  write: (project: DesignProject) => Promise<Reply>;
  display: (project: DesignProject, reset?: { undo?: DesignProject }) => void;
  copyTitle: (title: string) => string;
  onCopy: (copy: DesignProject) => void;
  onStatus: (status: SaveStatus) => void;
};

export type SaveStatus = { state: 'saving' | 'saved' } | { state: 'failed'; id: string; title: string; cached: boolean };

const storageKey = (id: string) => 'open-design.pending.' + id;

// The live queue works even when a sandbox denies storage. Only keep a session
// draft on failure or when leaving the page, never on every pointer move.
function cacheDraft({ base, local, attempt, copyId }: Draft) {
  try {
    // Source and baseline HTML recur across the page, active view and snapshots.
    // Store each long string only once, especially embedded image data.
    const strings = new Map<string, number>();
    const draft = JSON.stringify({ base, local, attempt, copyId }, (_, value) => {
      if (typeof value !== 'string' || value.length < 512) return value;
      if (!strings.has(value)) strings.set(value, strings.size);
      return { __draftString: strings.get(value) };
    });
    sessionStorage.setItem(storageKey(local.id), JSON.stringify([Array.from(strings.keys()), draft]));
    return true;
  } catch {
    // Never restore an obsolete session draft after a newer one exceeded quota.
    try { sessionStorage.removeItem(storageKey(local.id)); } catch { /* storage denied */ }
    return false;
  }
}

function readDraft(id: string): Draft | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey(id));
    if (!raw) return;
    const [strings, data] = JSON.parse(raw) as [string[], string];
    const draft = JSON.parse(data, (_, value) =>
      Number.isInteger(value?.__draftString) ? strings[value.__draftString] : value) as Draft;
    if (draft.base.id === id && draft.local.id === id && Array.isArray(draft.local.artboards)
      && (!draft.copyId || /^design-[0-9a-f-]{36}$/.test(draft.copyId))) {
      const { base, local, attempt, copyId } = draft;
      return { base, local, attempt, copyId };
    }
  } catch { /* A blocked or unreadable session must not block opening the project. */ }
}

// One writer per project. Only our own acknowledgement can advance the base
// of edits queued behind it. A poll never supplies a revision for a write.
export function createProjectSaves(callbacks: Callbacks) {
  const pending = new Map<string, Pending>();
  const failed = new Map<string, SaveStatus>();
  function report() {
    callbacks.onStatus(failed.values().next().value ?? { state: pending.size ? 'saving' : 'saved' });
  }
  function schedule(entry: Pending, delay: number) {
    window.clearTimeout(entry.timer);
    entry.timer = window.setTimeout(() => void flush(entry.base.id), delay);
  }
  function enqueue(base: DesignProject, local: DesignProject) {
    const entry = pending.get(base.id) ?? { base, local, failures: 0 };
    entry.local = local;
    pending.set(base.id, entry);
    if (!entry.running) schedule(entry, 320);
    if (!failed.size && entry.base === base) report();
  }
  function resume(id: string) {
    if (!pending.has(id)) {
      const draft = readDraft(id);
      if (draft) {
        const entry = { ...draft, failures: 0, recheck: true };
        pending.set(id, entry);
        report();
        schedule(entry, 0);
      }
    }
    return pending.get(id)?.local;
  }

  async function reconcile(entry: Pending): Promise<'done' | 'retry' | 'copy'> {
    const remote = await callbacks.read(entry.base.id);
    if (remote.id !== entry.base.id || (remote.revision ?? 0) < (entry.base.revision ?? 0)) throw Error('Stale read');
    entry.recheck = false;
    if (remote.revision === entry.base.revision) return 'retry';
    // We may have lost only the reply, while more edits accumulated.
    if (entry.attempt && sameContent(entry.attempt, remote)) {
      const done = sameContent(entry.local, remote);
      entry.base = remote;
      entry.local = done ? remote : { ...entry.local, revision: remote.revision };
      callbacks.display(entry.local);
      return done ? 'done' : 'retry';
    }
    const merged = mergeProject(entry.base, entry.local, remote);
    if (!merged) {
      // Save a separate, discoverable project before replacing the local view.
      // Keep its id on a lost acknowledgement so a retry cannot create a series of copies.
      entry.copyId ??= 'design-' + crypto.randomUUID();
      const snapshot = entry.local;
      const title = callbacks.copyTitle(snapshot.canvasTitle || snapshot.title);
      const copy = projectCopy(snapshot, entry.copyId, title, true);
      const reply = await callbacks.write(copy);
      if (!reply.ok && !(reply.stale && sameContent(copy, await callbacks.read(copy.id)))) {
        if (reply.stale) entry.copyId = undefined;
        throw Error('Could not save recovery copy');
      }
      callbacks.onCopy(copy);
      if (entry.local !== snapshot) {
        entry.copyId = undefined;
        entry.recheck = true;
        return 'retry';
      }
      callbacks.display(remote, {});
      return 'copy';
    }
    entry.base = remote;
    entry.local = merged;
    const done = sameContent(merged, remote);
    callbacks.display(merged, done ? {} : { undo: remote });
    return done ? 'done' : 'retry';
  }

  async function drain(entry: Pending) {
    let collisions = 0;
    while (true) {
      if (entry.recheck) {
        const outcome = await reconcile(entry);
        if (outcome !== 'retry') return outcome === 'done';
        if (entry.recheck) continue;
      }
      const local = entry.local;
      const attempt = { ...local, revision: entry.base.revision ?? 0 };
      entry.attempt = attempt;
      const reply = await callbacks.write(attempt);
      if (reply.stale && ++collisions <= 2) {
        entry.recheck = true;
        continue;
      }
      if (!reply.ok || typeof reply.revision !== 'number' || reply.revision <= attempt.revision) throw Error('Save not confirmed');
      entry.base = { ...attempt, revision: reply.revision };
      const done = entry.local === local;
      entry.local = done ? entry.base : { ...entry.local, revision: reply.revision };
      callbacks.display(entry.local);
      if (done) return true;
    }
  }

  function flush(id: string): Promise<boolean> {
    const entry = pending.get(id);
    if (!entry) return Promise.resolve(true);
    if (entry.running) return entry.running;
    window.clearTimeout(entry.timer);
    entry.running = drain(entry).then(saved => {
      pending.delete(id);
      failed.delete(id);
      try { sessionStorage.removeItem(storageKey(id)); } catch { /* optional */ }
      report();
      return saved;
    }).catch(() => {
      entry.running = undefined;
      entry.recheck = true;
      const cached = cacheDraft(entry);
      failed.set(id, { state: 'failed', id, title: entry.local.canvasTitle || entry.local.title, cached });
      schedule(entry, Math.min(30_000, 1000 * 2 ** entry.failures++));
      report();
      return false;
    });
    return entry.running;
  }
  return {
    enqueue, resume, flush,
    has: (id: string) => pending.has(id),
    flushAll: () => Promise.all(Array.from(pending.keys(), flush)),
    cacheAll: () => { for (const entry of pending.values()) cacheDraft(entry); },
  };
}
