import type { AgentStatus, Chip } from '@stencil-hq/tern';
import type { ToolStep, TranscriptEntry } from './model';
import { compactToolHeaderText } from './ui-format';

export interface SubagentCardInfo {
  readonly name: string;
  readonly agentType: string;
  readonly task: string;
  readonly status: AgentStatus;
  readonly model?: string;
  readonly badges: Chip[];
  readonly depth: number;
  readonly workspaceMode?: string;
}

const SUBAGENT_TOOL_NAMES = new Set([
  'invoke_subagent',
  'spawn_subagent',
  'define_subagent',
  'manage_subagents',
  'send_message',
  'subagent',
  'agent',
  'swarm',
  'run_workflow',
  'schedule',
]);

function matchesToolSuffix(text: string, toolName: string): boolean {
  return text === toolName || text.endsWith(`:${toolName}`) || text.endsWith(`.${toolName}`);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function firstText(record: Record<string, unknown> | undefined, keys: readonly string[]): string | undefined {
  if (!record) return undefined;
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return undefined;
}

function mapToolStatusToAgentStatus(status: ToolStep['call']['status']): AgentStatus {
  if (status === 'in_progress') return 'running';
  if (status === 'completed') return 'done';
  if (status === 'failed') return 'failed';
  return 'pending';
}

/** Detect whether an ACP tool step represents a subagent, workflow, schedule, or swarm invocation. */
export function parseSubagentToolStep(step: ToolStep): SubagentCardInfo | undefined {
  const rawName = (step.call.name ?? '').trim().toLowerCase();
  const titleLower = (step.call.title ?? '').trim().toLowerCase();
  const input = asRecord(step.call.rawInput);

  const matchedBase = [...SUBAGENT_TOOL_NAMES].find(tool => matchesToolSuffix(rawName, tool) || matchesToolSuffix(titleLower, tool));
  const isSubagentTool = Boolean(matchedBase) ||
    titleLower.startsWith('invoke subagent') ||
    titleLower.startsWith('subagent:');

  if (!isSubagentTool) return undefined;
  const toolKind = matchedBase ?? 'invoke_subagent';

  if (toolKind === 'swarm') {
    const action = firstText(input, ['action'])?.toLowerCase();
    if (action && action !== 'add') return undefined;
  }

  const role = firstText(input, ['Role', 'role', 'name', 'Name', 'worker', 'Recipient', 'recipient']);
  const typeName = firstText(input, ['TypeName', 'typeName', 'agent', 'Agent', 'type']) ?? (
    toolKind === 'swarm' ? 'swarm'
      : toolKind === 'run_workflow' ? 'workflow'
      : toolKind === 'schedule' ? 'schedule'
      : toolKind === 'define_subagent' ? 'define'
      : toolKind === 'manage_subagents' ? 'manage'
      : toolKind === 'send_message' ? 'message'
      : 'subagent'
  );
  const prompt = firstText(input, [
    'Prompt', 'prompt', 'brief', 'Brief', 'Description', 'description', 'task', 'Message', 'message', 'CronExpression',
  ]);
  const model = firstText(input, ['Model', 'model']);
  const workspaceMode = firstText(input, ['Workspace', 'workspace']);
  const displayName = compactToolHeaderText(role || step.call.title || typeName, 48);
  const taskText = compactToolHeaderText(prompt || step.call.title || 'Delegated task', 110);

  const badges: Chip[] = [];
  if (workspaceMode && workspaceMode !== 'inherit') {
    badges.push({ text: workspaceMode, tone: 'info' });
  }
  if (toolKind === 'swarm') badges.push({ text: 'swarm', tone: 'accent' });
  else if (toolKind === 'run_workflow') badges.push({ text: 'workflow', tone: 'accent' });
  else if (toolKind === 'schedule') badges.push({ text: 'schedule', tone: 'info' });
  else if (toolKind === 'define_subagent') badges.push({ text: 'define', tone: 'info' });
  else if (toolKind === 'manage_subagents') badges.push({ text: 'manage', tone: 'neutral' });
  else if (toolKind === 'send_message') badges.push({ text: 'message', tone: 'info' });

  return {
    name: displayName,
    agentType: typeName,
    task: taskText,
    status: mapToolStatusToAgentStatus(step.call.status),
    ...(model && model !== 'inherit' ? { model } : {}),
    badges,
    depth: 1,
    ...(workspaceMode ? { workspaceMode } : {}),
  };
}

/** Count currently running subagent/workflow steps in a transcript for the dock HUD. */
export function countActiveSubagents(entries: readonly TranscriptEntry[]): number {
  let count = 0;
  for (const entry of entries) {
    if (entry.type !== 'tool') continue;
    const status = entry.call.status;
    if (status !== 'in_progress' && status !== 'pending') continue;
    if (parseSubagentToolStep(entry)) count++;
  }
  return count;
}

export type TranscriptGroupItem =
  | { kind: 'single'; entry: TranscriptEntry; index: number }
  | { kind: 'subagent-group'; id: string; steps: readonly ToolStep[]; indices: readonly number[] };

/** Group consecutive subagent tool launches into compact multi-agent summary groups and hide redundant promoted update_steps noise. */
export function groupTranscriptEntries(entries: readonly TranscriptEntry[]): TranscriptGroupItem[] {
  const hasAnyPlan = entries.some(entry => entry.type === 'plan' && entry.entries.length > 0);
  const out: TranscriptGroupItem[] = [];
  let pendingSteps: ToolStep[] = [];
  let pendingIndices: number[] = [];

  const flushPending = (): void => {
    if (pendingSteps.length === 1) {
      out.push({ kind: 'single', entry: pendingSteps[0]!, index: pendingIndices[0]! });
    } else if (pendingSteps.length >= 2) {
      out.push({
        kind: 'subagent-group',
        id: `subgrp:${pendingSteps[0]!.id}`,
        steps: [...pendingSteps],
        indices: [...pendingIndices],
      });
    }
    pendingSteps = [];
    pendingIndices = [];
  };

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (entry.type === 'tool' && entry.promotedToPlan && hasAnyPlan) {
      continue;
    }
    if (entry.type === 'tool' && parseSubagentToolStep(entry)) {
      pendingSteps.push(entry);
      pendingIndices.push(i);
      continue;
    }
    flushPending();
    out.push({ kind: 'single', entry, index: i });
  }
  flushPending();
  return out;
}
