import type { DesignProject } from './design';

export type CheckpointKind = 'manual' | 'edit' | 'assistant' | 'result' | 'restore';
export type Checkpoint = { revision: number; bytes: number; at: number; kind: CheckpointKind };
export type Handoff = { revision: number; markdown: string; artboardIds: string[] };
export type HistoryCommand =
  | { action: 'list' | 'save' }
  | { action: 'read'; revision: number }
  | { action: 'duplicate'; revision: number; includeComments: boolean }
  | { action: 'restore'; revision: number; artboardId: string; expectedRevision: number }
  | { action: 'handoff'; handoff: Handoff };
export type HistoryResponse = {
  entries?: Checkpoint[];
  handoff?: Handoff;
  snapshot?: DesignProject;
  copyId?: string;
  restored?: boolean;
};
export type HistoryService = (command: HistoryCommand) => Promise<HistoryResponse>;
