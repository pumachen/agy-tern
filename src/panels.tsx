/** @jsxImportSource @stencil-hq/tern */
import { basename, resolve } from 'node:path';
import type { DiffHunk, EditEvent, JSX, PickerGroup, PickerItem, PrefsRow } from '@stencil-hq/tern';
import type { AuthMethodTerminal, SessionConfigOption, SessionInfo } from '@agentclientprotocol/sdk';
import { terminalLoginProblem, type AgentAuthentication, type AgentMetadata, type AgentOptions, type AgentSession } from './contracts';
import type { ToolStep, TranscriptEntry } from './model';
import { editDraft, type Draft } from './draft';
import { configLabel, configValues, commandCategory, filterCommands, modelOption, type Command } from './commands';
import type { AgentEntry, McpServerEntry, PluginEntry, RemoteControlStatus } from './extensions';
import type { DraftContextBudget } from './context-budget';
import { formatCompactTokens } from './context-budget';
import type { OfficialReport } from './reports';
import { parseQuotaReport } from './reports';
import type { SessionPreview } from './history';
import type { QueuedPrompt } from './session-state';
import type { PromptTemplate } from './templates';
import { buildSessionResumeCommand, buildTurnOutline, filterTurnOutline } from './turn-outline';
import { formatAccountSnapshot } from './ui-session-helpers';
import type { WorkspaceProfile } from './workspace-profiles';
import { isAllowedWebPreviewUrl } from './output-parser';
import { isMarkdownFilePath, type DocReviewState } from './doc-review';
import type { GitWorktreeEntry } from './worktrees';
import type { CheckpointDiffSummary, TurnCheckpoint } from './checkpoints';
import { summarizeTurnTelemetry, type TurnTelemetrySample } from './turn-telemetry';
import { TernDoc, TernWeb } from './tern-elements';
import {
  DEFAULT_MODEL_ID,
  DEFAULT_PREFS,
  DEFAULT_THINKING_ID,
  type ComposerLines,
  type DiffMode,
  type MotionPref,
  type ToolDisplay,
  type TranscriptDensity,
  type UserPrefs,
} from './prefs';
import { imageMimeType, type GitStatusEntry, type WorkspaceEntry } from './files';
import {
  buildTaskDetailText,
  buildUnifiedDiffHunks,
  extractToolImagePaths,
  extractToolInlineImages,
  extractToolLiveOutput,
  formatContextUsage,
  formatPathLabel,
  formatQuotaResetCountdown,
  formatQuotaResetDisplay,
  parseAutoCompactOverride,
  searchTranscript,
  searchTranscriptCached,
  selectSoonestQuotaReset,
  summarizeQuotaRows,
  summarizeToolCall,
  thinkingOption,
  type QuotaSummary,
  type ResponsiveLayout,
  type SessionDiffItem,
} from './ui-format';
import {
  extractBackgroundTaskRef,
  matchLiveProcessToToolStep,
  matchToolStepToLiveProcess,
  type LiveProcessInfo,
} from './task-monitor';
import type { CommitEntry, CommitHeatmapGrid } from './git-history';
import type { UsageHeatmapData } from './usage-heatmap';
import {
  buildOrchestratorChoices,
  DEFAULT_ORCHESTRATOR_EXECUTOR,
  DEFAULT_ORCHESTRATOR_PLANNER,
  formatOrchestratorModelLabel,
  isOrchestratorModelId,
  parseModelLabelAndEffort,
  type AgyHookEntry,
  type AgySettingsSnapshot,
  type AgySkillEntry,
  type CodeSearchMatch,
  type OrchestratorSettings,
  type SessionArtifactEntry,
} from './agy-settings';
import {
  filterAgentsList,
  filterArtifactsList,
  filterCommandsForTab,
  filterFindMatches,
  filterHooksList,
  filterMcpServers,
  filterPluginsList,
  filterSessionRows,
  filterSkillsList,
  filterTemplatesList,
  groupSelectConfigOptions,
  normalizeWorkspacePath,
  sessionRowMatchesQuery,
} from './picker-nav';
import {
  cachedPathExists,
  ToolBody,
  type InspectTarget,
} from './transcript-view';
import {
  buildSettingsViewData,
  extractChangeBoolean,
  isPrefsPageId,
  patchForLocalPrefChange,
  patchForPrefRowReset,
  resolvePrefsFocusRow,
  stripConfigPrefix,
  type UpdateStatusState,
} from './settings-nav';
import type { FollowUpSessionState, QuestionAnswerValue } from './follow-up';

export type Panel =
  | { kind: 'commands' }
  | { kind: 'settings' }
  | { kind: 'config'; id: string }
  | { kind: 'orchestrator' }
  | { kind: 'report'; report: OfficialReport }
  | { kind: 'permissions' }
  | { kind: 'sessions' }
  | { kind: 'rename'; sessionId: string }
  | { kind: 'account' }
  | { kind: 'account-switch' }
  | { kind: 'changes' }
  | { kind: 'commits' }
  | { kind: 'find' }
  | { kind: 'codesearch' }
  | { kind: 'turns' }
  | { kind: 'queue' }
  | { kind: 'tasks' }
  | { kind: 'task-inspect'; toolCallId?: string; pid?: number }
  | { kind: 'mcp' }
  | { kind: 'plugins' }
  | { kind: 'skills' }
  | { kind: 'hooks' }
  | { kind: 'artifacts' }
  | { kind: 'agents' }
  | { kind: 'add-dir' }
  | { kind: 'btw'; question: string; answer: string; loading: boolean; error?: string }
  | { kind: 'templates' }
  | { kind: 'template-save' }
  | { kind: 'mcp-add' }
  | { kind: 'plugin-install' }
  | { kind: 'plugin-import' }
  | { kind: 'context' }
  | { kind: 'remote-control' }
  | { kind: 'profile' }
  | { kind: 'worktrees' }
  | { kind: 'worktree-new' }
  | { kind: 'rewind' }
  | { kind: 'confirm'; title: string; detail: string; code?: string; codeLang?: string; actionLabel: string; returnTo?: Panel; onConfirm(): void }
  | { kind: 'inspect'; title: string; subtitle?: string; item: InspectTarget }
  | { kind: 'doc-review' }
  | { kind: 'keys' }
  | { kind: 'followup'; source: 'elicitation' | 'prompt'; title: string; message: string; urlMode?: { elicitationId: string; url: string } };

export interface Choice {
  label: string;
  detail: string;
  value?: string;
  disabled?: boolean;
  choose(): void;
}

export interface PanelRenderContext {
  panel: Panel;
  options: AgentOptions;
  workspaceName: string;
  rLayout: ResponsiveLayout;
  agent: AgentSession | undefined;
  metadata: AgentMetadata;
  authentication: AgentAuthentication;
  authenticationKnown: boolean;
  disconnected: boolean;
  agentConnecting: boolean;
  authBusy: boolean;
  busy: boolean;
  cancelling: boolean;
  changingConfig: boolean;
  startupSyncingConfig?: boolean;
  hasPendingPermissions?: boolean;
  extLoading: boolean;
  reportLoading: boolean;
  reportText: string;
  sessionsLoading: boolean;
  allSessionsLoading?: boolean;
  sessionOperation: string | undefined;
  activeSessionId: string;
  previousSessionId: string | undefined;
  listedSessions: readonly SessionInfo[];
  allListedSessions?: readonly SessionInfo[];
  nextSessionsCursor: string | undefined;
  allNextSessionsCursor?: string;
  sessionInfo: ReadonlyMap<string, SessionInfo>;
  localNames: ReadonlyMap<string, string | undefined>;
  sessionPreviews: ReadonlyMap<string, SessionPreview | null>;
  sessionSearchTexts?: ReadonlyMap<string, string>;
  sessionIndexing?: { done: number; total: number };
  mcpServers: readonly McpServerEntry[];
  pluginsList: readonly PluginEntry[];
  agentsList: readonly AgentEntry[];
  templatesList: readonly PromptTemplate[];
  gitChanges: readonly GitStatusEntry[];
  gitDiffCache: ReadonlyMap<string, { status: 'loading' | 'ready'; hunks: DiffHunk[]; error?: string }>;
  entries: readonly TranscriptEntry[];
  entriesRevision?: number;
  draftText: string;
  panelDraft: Draft;
  panelSelection: number;
  pickerTab: string;
  pickerSelected: string;
  prefsPage: string;
  prefsFocus?: string;
  updateStatus?: UpdateStatusState;
  usageTab: string;
  panelError: string;
  userPrefs: UserPrefs;
  supportedKinds?: ReadonlySet<string>;
  commands: readonly Command[];
  sessionDiffs: readonly SessionDiffItem[];
  choices: readonly Choice[];
  loginMethod: AuthMethodTerminal | undefined;
  modeOption: SessionConfigOption | undefined;
  sessionTitle(id: string): string;
  pathExists?(targetPath: string): boolean;
  blobForImage(key: string, data: string, mimeType: string): string | undefined;
  onRender(): void;
  onFocus(target: string | null): void;
  onEditPanelDraft(event: EditEvent): void;
  onSetPickerTab(tab: string, clearSelected?: boolean): void;
  onSetPickerSelected(item: string): void;
  onSetPrefsPage(page: string): void;
  onSetPrefsFocus?(rowId: string): void;
  onSetUsageTab(tab: string): void;
  onOpenPanel(next: Panel): void;
  onClosePanel(): void;
  onUpdatePrefs(patch: Partial<UserPrefs>): void;
  onResetPrefs(): void;
  onCheckUpdates?(): void;
  onShowToast(text: string, sub?: string): void;
  onChangeConfig(option: SessionConfigOption, value: string | boolean): void;
  onChooseCommand(command: Command, args?: string, completeOnly?: boolean): void;
  onOpenConversation(id: string, mode?: 'load' | 'resume'): void;
  onNewConversation(): void;
  onLoadSessions(append?: boolean, allWorkspaces?: boolean): void;
  onCloseSavedSession(id: string): void;
  onRequestSessionPreview(id: string): void;
  onInspectConversationsStorage?(): void;
  onCompactConversations?(): void;
  onLoadExtensions(kind: 'mcp' | 'plugins' | 'agents'): void;
  onToggleMcp(name: string, enable: boolean): void;
  onRemoveMcp(name: string): void;
  onTogglePlugin(name: string, enable: boolean): void;
  onValidatePlugin(plugin: PluginEntry): void;
  onUninstallPlugin(name: string): void;
  onRemoveTemplate(name: string): void;
  onSetDraft(draft: Draft): void;
  onRefreshGitChanges(): void;
  onLoadGitDiffPreview(entry: GitStatusEntry): void;
  onInspectGitFile(filePath: string): void;
  onOpenInspect(title: string, target: InspectTarget, subtitle?: string): void;
  onOpenSplit(filePath: string, line?: number): void;
  onAttachFile(target: string | WorkspaceEntry): void;
  onInspectFindMatch(match: ReturnType<typeof searchTranscript>[number]): void;
  onJumpToEntry(entry: TranscriptEntry): void;
  onInspectDirPath(dirPath: string): void;
  onCopy(text: string): void;
  onStopTurn(): void;
  onLoadReport(report: OfficialReport): void;
  onOpenFollowUp?(title: string, message: string, fields: unknown): void;
  followUp?: FollowUpSessionState;
  onUpdateFollowUp?(updater: (state: FollowUpSessionState) => void): void;
  onSubmitFollowUp?(): void;
  onDeclineFollowUp?(): void;
  onCancelFollowUp?(): void;
  pinnedTurnIds?: ReadonlySet<string>;
  queuedPrompts?: readonly QueuedPrompt[];
  canSendQueueHead?: boolean;
  gitMutationBusy?: boolean;
  onJumpToTurn?(entryId: string, turnNumber: number): void;
  onTogglePinTurn?(entryId: string): void;
  onReusePrompt?(text: string): void;
  onForkFromTurn?(entryId: string, turnNumber: number): void;
  workspaceProfile?: WorkspaceProfile;
  onSaveWorkspaceProfile?(): void;
  onClearWorkspaceProfile?(): void;
  onMoveQueued?(fromIdx: number, toIdx: number): void;
  onPullQueued?(idx: number): void;
  onDropQueued?(idx: number): void;
  onSendQueuedHead?(): void;
  onStageGitPath?(filePath: string): void;
  onUnstageGitPath?(filePath: string): void;
  onDiscardGitPath?(filePath: string, status: string): void;
  liveProcesses?: readonly LiveProcessInfo[];
  taskLogs?: ReadonlyMap<string, string>;
  onRefreshLiveProcesses?(): void;
  onKillProcess?(proc: LiveProcessInfo, force?: boolean): void;
  onInspectLiveTask?(target: { toolCallId?: string; pid?: number }): void;
  commitHistory?: CommitHeatmapGrid;
  commitHistoryLoading?: boolean;
  gitBranch?: string;
  onRefreshCommits?(): void;
  onInspectCommit?(commit: CommitEntry): void;
  usageHeatmap?: UsageHeatmapData;
  usageHeatmapLoading?: boolean;
  onReloadMcpSession?(): void;
  onSignInPluginSplit?(pluginName: string): void;
  onHandoffOfficialAgy?(reason: string, returnPanel?: 'plugins' | 'mcp'): void;
  onTriggerCompact?(): void;
  draftBudget?: DraftContextBudget;
  attachedCounts?: { files: number; dirs: number; images: number };
  remoteControl?: RemoteControlStatus;
  remoteControlLoading?: boolean;
  onRefreshRemoteControl?(): void;
  onStartRemoteControl?(): void;
  onStopRemoteControl?(): void;
  onOpenExternalUrl?(url: string): void;
  docReview?: DocReviewState;
  onOpenDocReview?(title: string, text: string, sourcePath?: string): void;
  onApplyDocEvent?(raw: Readonly<Record<string, unknown>>): void;
  onSendDocReview?(mode: 'send' | 'draft'): void;
  worktrees?: readonly GitWorktreeEntry[];
  worktreesLoading?: boolean;
  onRefreshWorktrees?(): void;
  onCreateWorktree?(branch: string, launchMode: 'tab' | 'right'): void;
  onOpenWorktreePane?(worktreePath: string, mode: 'tab' | 'right'): void;
  onRemoveWorktree?(entry: GitWorktreeEntry): void;
  checkpoints?: readonly TurnCheckpoint[];
  checkpointDiffCache?: ReadonlyMap<string, { status: 'loading' | 'ready'; summary?: CheckpointDiffSummary; error?: string }>;
  onLoadCheckpointDiff?(checkpoint: TurnCheckpoint): void;
  onCaptureManualCheckpoint?(): void;
  onRestoreCheckpoint?(checkpoint: TurnCheckpoint): void;
  pinnedFiles?: readonly string[];
  onTogglePinFile?(path: string): void;
  turnTelemetry?: readonly TurnTelemetrySample[];
  agySettings?: AgySettingsSnapshot;
  onUpdateOrchestratorSettings?(next: OrchestratorSettings, activateOrchestrator?: boolean): void;
  skillsList?: readonly AgySkillEntry[];
  onRefreshSkills?(): void;
  hooksList?: readonly AgyHookEntry[];
  onRefreshHooks?(): void;
  artifactsList?: readonly SessionArtifactEntry[];
  onRefreshArtifacts?(): void;
  onOpenArtifact?(artifact: SessionArtifactEntry): void;
  onInspectExternalTextFile?(title: string, filePath: string): void;
  codeSearchMatches?: readonly CodeSearchMatch[];
  codeSearchLoading?: boolean;
  onRunCodeSearch?(query: string): void;
  onAddExtraDirectory?(dirPath: string): void;
  onStopBtw?(): void;
  onInsertBtwAnswer?(text: string): void;
  onLogoutAgent?(): void;
}

function renderPrefsPanel(ctx: PanelRenderContext): JSX.Element {
  const { metadata } = ctx;
  const activePage = isPrefsPageId(ctx.prefsPage) ? ctx.prefsPage : 'appearance';
  const viewData = buildSettingsViewData({
    userPrefs: ctx.userPrefs,
    metadata,
    modeOption: ctx.modeOption,
    options: ctx.options,
    workspaceName: ctx.workspaceName,
    agent: ctx.agent,
    disconnected: ctx.disconnected,
    agentConnecting: ctx.agentConnecting,
    busy: ctx.busy,
    changingConfig: ctx.changingConfig,
    startupSyncingConfig: ctx.startupSyncingConfig,
    authBusy: ctx.authBusy,
    hasPendingPermissions: ctx.hasPendingPermissions,
    sessionOperation: ctx.sessionOperation,
    updateStatus: ctx.updateStatus,
    agySettings: ctx.agySettings,
  });
  const focusedRow = resolvePrefsFocusRow(viewData.sections, activePage, ctx.prefsFocus, ctx.panelDraft.text);

  const handlePageEvent = (candidate: unknown): boolean => {
    if (typeof candidate === 'string' && isPrefsPageId(candidate)) {
      ctx.onSetPrefsPage(candidate);
      return true;
    }
    return false;
  };

  const handleRowReset = (rowId: unknown): void => {
    if (typeof rowId !== 'string') return;
    if (rowId === 'clearRememberedModel') {
      ctx.onUpdatePrefs({ lastModel: undefined, lastThinking: undefined });
      ctx.onShowToast('Remembered model cleared', `Default for new sessions: ${DEFAULT_MODEL_ID} (${DEFAULT_THINKING_ID})`);
      return;
    }
    const patch = patchForPrefRowReset(rowId);
    if (patch) {
      ctx.onUpdatePrefs(patch);
      ctx.onShowToast('Setting restored to default');
    }
  };

  return <prefs key="prefs" title="agy-tern settings" page={activePage}
    lead={viewData.leadByPage[activePage]} query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    focus={focusedRow}
    pages={viewData.pages}
    sections={viewData.sections}
    onSelect={event => {
      if (isPrefsPageId(event.item)) ctx.onSetPrefsPage(event.item);
    }}
    onAction={{
      close: ctx.onClosePanel,
      page: event => {
        if (!handlePageEvent(event.value)) handlePageEvent(event.item);
      },
      nav: event => {
        if (!handlePageEvent(event.value)) handlePageEvent(event.item);
      },
      tab: event => {
        if (!handlePageEvent(event.value)) handlePageEvent(event.item);
      },
      reset: event => handleRowReset(event.item ?? event.value),
      'reset-row': event => handleRowReset(event.item ?? event.value),
      'reset-all': ctx.onResetPrefs,
      'reset-prefs': ctx.onResetPrefs,
      'clear-remembered-model': () => handleRowReset('clearRememberedModel'),
      'check-updates': () => ctx.onCheckUpdates?.(),
      'open-permissions': () => ctx.onOpenPanel({ kind: 'permissions' }),
      'open-account': () => ctx.onOpenPanel({ kind: 'account' }),
      'open-orchestrator': () => ctx.onOpenPanel({ kind: 'orchestrator' }),
      ...Object.fromEntries(metadata.configOptions.map(opt => [
        `open-config:${opt.id}`,
        () => ctx.onOpenPanel({ kind: 'config', id: opt.id }),
      ])),
    }}
    onChange={event => {
      const key = event.item ?? event.name;
      if ((!key || key === 'page' || event.name === 'page') && handlePageEvent(event.value)) {
        return;
      }
      if (!key) return;
      ctx.onSetPrefsFocus?.(key);

      const localPatch = patchForLocalPrefChange(key, event);
      if (localPatch) {
        ctx.onUpdatePrefs(localPatch);
        return;
      }

      const configId = stripConfigPrefix(key);
      if (configId) {
        const option = metadata.configOptions.find(candidate => candidate.id === configId);
        if (!option) return;
        const val = typeof event.value === 'string' ? event.value : extractChangeBoolean(event);
        if (val !== undefined) ctx.onChangeConfig(option, val);
      }
    }} />;
}

function renderSelectConfigPicker(ctx: PanelRenderContext, option: Extract<SessionConfigOption, { type: 'select' }>): JSX.Element {
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const groups = groupSelectConfigOptions(option);
  const visibleGroups = groups
    .filter(group => ctx.pickerTab === 'all' || group.id === ctx.pickerTab)
    .map(group => ({
      ...group,
      options: group.options.filter(val =>
        `${val.name} ${val.value} ${val.description ?? ''}`.toLowerCase().includes(query)),
    }))
    .filter(group => group.options.length > 0);
  const flat = visibleGroups.flatMap(group => group.options.map(val => ({ group, val })));
  const selectedId = flat.some(entry => entry.val.value === ctx.pickerSelected)
    ? ctx.pickerSelected
    : flat[0]?.val.value ?? '';
  const highlighted = flat.find(entry => entry.val.value === selectedId);
  const order: Array<string | PickerGroup> = [];
  for (const group of visibleGroups) {
    if (visibleGroups.length > 1 || groups.length > 1) {
      order.push({ group: group.id, label: group.label, count: group.options.length });
    }
    for (const val of group.options) order.push(val.value);
  }
  const items: PickerItem[] = flat.map(({ val }) => ({
    id: val.value,
    label: val.name,
    detail: val.description ?? (val.value !== val.name ? val.value : undefined),
    badges: option.currentValue === val.value ? [{ text: 'Current', tone: 'success' }] : undefined,
    node: 'pv',
  }));
  const totalCount = groups.reduce((sum, group) => sum + group.options.length, 0);
  const tabs = groups.length > 1
    ? [
      { id: 'all', label: 'All', count: totalCount },
      ...groups.map(group => ({ id: group.id, label: group.label, count: group.options.length })),
    ]
    : undefined;

  const isModelPicker = option.category === 'model' || option.id === 'model';
  const hasOrchestratorOptions = isModelPicker && groups.some(group =>
    group.id === 'orchestrator' || group.options.some(entry => isOrchestratorModelId(entry.value) || isOrchestratorModelId(entry.name)));
  const isHighlightedOrchestrator = Boolean(highlighted && (isOrchestratorModelId(highlighted.val.value) || isOrchestratorModelId(highlighted.val.name)));
  const orchPlanner = ctx.agySettings?.orchestrator?.planner ?? DEFAULT_ORCHESTRATOR_PLANNER;
  const orchExecutor = ctx.agySettings?.orchestrator?.executor ?? DEFAULT_ORCHESTRATOR_EXECUTOR;

  return <picker key="picker" size={ctx.rLayout.panelSize} title={option.name} icon={isModelPicker ? 'model' : 'settings'}
    subtitle={option.description ?? 'Options supplied by the active agy ACP session'}
    placeholder={`Search ${option.name.toLowerCase()}...`}
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={tabs} tab={tabs ? ctx.pickerTab : undefined}
    order={order} items={items} selected={selectedId} current={[option.currentValue]}
    state={ctx.changingConfig ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.changingConfig ? `Applying ${option.name} through agy...` : ctx.panelError || (ctx.busy ? 'Wait for the active turn before changing this option.' : undefined)}
    empty="No matching options supplied by this agy session."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'close', label: 'Close', keys: ['esc'] },
      ...(hasOrchestratorOptions && ctx.onUpdateOrchestratorSettings ? [{ id: 'orchestrator-config', label: 'Orchestrator settings', keys: ['alt', 'o'] }] : []),
      { id: 'apply', label: `Use ${option.name.toLowerCase()}`, primary: true, keys: ['enter'],
        disabled: (!highlighted || ctx.busy || ctx.changingConfig || ctx.disconnected) ? true : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => ctx.onChangeConfig(option, event.item)}
    onAction={{
      close: ctx.onClosePanel,
      'orchestrator-config': () => ctx.onOpenPanel({ kind: 'orchestrator' }),
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, false);
      },
      apply: () => {
        if (highlighted) ctx.onChangeConfig(option, highlighted.val.value);
      },
    }}>
    {highlighted && <kv key="pv" items={[
      { k: 'Name', v: highlighted.val.name },
      { k: 'Option ID', v: highlighted.val.value },
      { k: 'Group', v: highlighted.group.label },
      ...(highlighted.val.description ? [{ k: 'Description', v: highlighted.val.description }] : []),
      ...(isHighlightedOrchestrator ? [
        { k: 'Planner model', v: orchPlanner },
        { k: 'Executor model', v: orchExecutor },
        { k: 'Configure', v: 'Press O or click Orchestrator settings' },
      ] : []),
      { k: 'Status', v: highlighted.val.value === option.currentValue ? 'Active in session' : 'Available via ACP metadata' },
    ]} />}
  </picker>;
}

function renderSessionsPicker(ctx: PanelRenderContext): JSX.Element {
  const workspaceMap = new Map(ctx.listedSessions.map(row => [row.sessionId, row]));
  const allMap = new Map((ctx.allListedSessions?.length ? ctx.allListedSessions : ctx.listedSessions).map(row => [row.sessionId, row]));
  if (ctx.activeSessionId) {
    const activeRow = ctx.sessionInfo.get(ctx.activeSessionId) ?? { sessionId: ctx.activeSessionId, cwd: ctx.options.cwd };
    workspaceMap.set(ctx.activeSessionId, activeRow);
    allMap.set(ctx.activeSessionId, activeRow);
  }
  const workspaceRows = [...workspaceMap.values()];
  const allRows = [...allMap.values()];
  const namedRows = allRows.filter(row => !!ctx.localNames.get(row.sessionId));
  const activeTab = ctx.pickerTab === 'all' || ctx.pickerTab === 'named' ? ctx.pickerTab : 'workspace';
  const sourceRows = activeTab === 'workspace' ? workspaceRows : allRows;
  const filterOpts = {
    currentCwd: ctx.options.cwd,
    previews: ctx.sessionPreviews,
    searchTexts: ctx.sessionSearchTexts,
  };
  const filtered = filterSessionRows(sourceRows, ctx.localNames, ctx.activeSessionId, ctx.sessionTitle, activeTab, ctx.panelDraft.text, filterOpts);
  const selectedId = filtered.some(row => row.sessionId === ctx.pickerSelected)
    ? ctx.pickerSelected
    : filtered[0]?.sessionId ?? '';
  const highlighted = filtered.find(row => row.sessionId === selectedId);
  const highlightedPreview = highlighted ? ctx.sessionPreviews.get(highlighted.sessionId) : undefined;
  if (highlighted && highlightedPreview === undefined) {
    const idToLoad = highlighted.sessionId;
    queueMicrotask(() => ctx.onRequestSessionPreview(idToLoad));
  }
  const needle = ctx.panelDraft.text.trim();
  const normalizedCwd = normalizeWorkspacePath(ctx.options.cwd);
  const workspaceCount = filterSessionRows(
    workspaceRows,
    ctx.localNames,
    ctx.activeSessionId,
    ctx.sessionTitle,
    'workspace',
    '',
    { currentCwd: ctx.options.cwd },
  ).length;
  const items: PickerItem[] = filtered.map(row => {
    const matchInfo = needle
      ? sessionRowMatchesQuery(row, ctx.localNames, ctx.sessionTitle, needle, filterOpts)
      : { matched: true, chatOnlyMatch: false };
    const rowCwd = typeof row.cwd === 'string' && row.cwd ? row.cwd : undefined;
    const isOtherWorkspace = Boolean(rowCwd && normalizeWorkspacePath(rowCwd) !== normalizedCwd);
    const folderLabel = rowCwd ? (basename(rowCwd) || rowCwd) : 'Unknown folder';
    const badges = [
      ...(row.sessionId === ctx.activeSessionId ? [{ text: 'Current', tone: 'success' as const }] : []),
      ...(ctx.previousSessionId && row.sessionId === ctx.previousSessionId ? [{ text: 'Previous', tone: 'info' as const }] : []),
      ...(ctx.localNames.get(row.sessionId) ? [{ text: 'Local name', tone: 'accent' as const }] : []),
      ...(matchInfo.chatOnlyMatch ? [{ text: 'Chat match', tone: 'info' as const }] : []),
    ];
    return {
      id: row.sessionId,
      label: ctx.sessionTitle(row.sessionId),
      detail: `${isOtherWorkspace ? `${folderLabel} · ` : ''}${row.updatedAt ?? 'No timestamp'} · ${row.sessionId.slice(0, 12)}`,
      badges: badges.length ? badges : undefined,
      disabled: row.sessionId !== ctx.activeSessionId && !ctx.agent?.capabilities.loadSession
        ? 'agy does not advertise loading previous sessions' : undefined,
      node: 'pv',
    };
  });
  const cannotSwitch = ctx.busy || ctx.changingConfig || !!ctx.sessionOperation || ctx.disconnected;
  const isAllTab = activeTab === 'all';
  const tabLoading = isAllTab ? Boolean(ctx.allSessionsLoading || ctx.sessionsLoading) : ctx.sessionsLoading;
  const activeCursor = isAllTab ? (ctx.allNextSessionsCursor ?? ctx.nextSessionsCursor) : ctx.nextSessionsCursor;
  const idxStatus = ctx.sessionIndexing && ctx.sessionIndexing.done < ctx.sessionIndexing.total
    ? `Indexing chat messages (${ctx.sessionIndexing.done}/${ctx.sessionIndexing.total})...`
    : undefined;
  const pv = highlightedPreview;
  const highlightedWorkspaceDiffers = Boolean(highlighted?.cwd && normalizeWorkspacePath(highlighted.cwd) !== normalizedCwd);
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Conversations" icon="history"
    subtitle={isAllTab
      ? `All workspaces (reported by agy)`
      : `${ctx.workspaceName} only (use All workspaces for other folders)`}
    placeholder="Search title, folder, ID, or chat..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'workspace', label: 'This folder', count: workspaceCount },
      { id: 'all', label: 'All workspaces', count: allRows.length },
      { id: 'named', label: 'Local named', count: namedRows.length },
    ]}
    tab={activeTab}
    order={filtered.map(row => row.sessionId)}
    items={items} selected={selectedId}
    current={ctx.activeSessionId ? [ctx.activeSessionId] : undefined}
    state={ctx.sessionOperation || tabLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.sessionOperation
      ?? (tabLoading
        ? (isAllTab ? `Syncing conversations across all workspaces from agy (${allRows.length} loaded)...` : `Syncing workspace conversations from agy (${workspaceRows.length} loaded)...`)
        : ctx.panelError || idxStatus || (!ctx.agent?.capabilities.listSessions ? 'agy does not advertise session listing.' : undefined))}
    empty="No saved conversations matched your filter."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'new', label: 'New', disabled: cannotSwitch ? (true as const) : undefined },
      { id: 'rename', label: 'Rename', disabled: (cannotSwitch || !ctx.activeSessionId) ? (true as const) : undefined },
      ...(ctx.agent?.capabilities.listSessions ? [{ id: 'refresh', label: 'Refresh', disabled: cannotSwitch ? (true as const) : undefined }] : []),
      ...(activeCursor ? [{ id: 'more', label: 'Load older', disabled: cannotSwitch ? (true as const) : undefined }] : []),
      ...(ctx.agent?.capabilities.resumeSession ? [{ id: 'resume', label: 'Fast resume',
        disabled: (cannotSwitch || !highlighted || highlighted.sessionId === ctx.activeSessionId) ? (true as const) : undefined }] : []),
      ...(ctx.agent?.capabilities.closeSession ? [{ id: 'closeSession', label: 'Close session',
        disabled: (cannotSwitch || !highlighted || highlighted.sessionId === ctx.activeSessionId) ? (true as const) : undefined }] : []),
      ...(ctx.onInspectConversationsStorage ? [{ id: 'storage', label: 'Storage', disabled: cannotSwitch ? (true as const) : undefined }] : []),
      ...(ctx.onCompactConversations ? [{ id: 'compact', label: 'Compact', disabled: cannotSwitch ? (true as const) : undefined }] : []),
      { id: 'copyLink', label: 'Copy resume cmd', disabled: !highlighted ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'open', label: 'Open', primary: true, keys: ['enter'],
        disabled: (cannotSwitch || !highlighted || (highlighted.sessionId !== ctx.activeSessionId && !ctx.agent?.capabilities.loadSession)) ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      if (!cannotSwitch) ctx.onOpenConversation(event.item);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, false);
      },
      new: ctx.onNewConversation,
      rename: () => ctx.onOpenPanel({ kind: 'rename', sessionId: ctx.activeSessionId }),
      refresh: () => ctx.onLoadSessions(false, isAllTab),
      more: () => ctx.onLoadSessions(true, isAllTab),
      resume: () => {
        if (highlighted && !cannotSwitch) ctx.onOpenConversation(highlighted.sessionId, 'resume');
      },
      closeSession: () => {
        if (highlighted && !cannotSwitch && highlighted.sessionId !== ctx.activeSessionId) ctx.onCloseSavedSession(highlighted.sessionId);
      },
      storage: () => {
        if (!cannotSwitch) ctx.onInspectConversationsStorage?.();
      },
      compact: () => {
        if (!cannotSwitch) ctx.onCompactConversations?.();
      },
      copyLink: () => {
        if (highlighted) ctx.onCopy(buildSessionResumeCommand(highlighted.sessionId, highlighted.cwd ?? ctx.options.cwd));
      },
      open: () => {
        if (highlighted && !cannotSwitch) ctx.onOpenConversation(highlighted.sessionId, 'load');
      },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Title', v: ctx.sessionTitle(highlighted.sessionId) },
        { k: 'Session ID', v: highlighted.sessionId },
        {
          k: 'Origin workspace',
          v: highlighted.cwd
            ? (highlightedWorkspaceDiffers ? `${highlighted.cwd} (loads into current workspace)` : highlighted.cwd)
            : 'Not reported by agy',
        },
        { k: 'Updated', v: highlighted.updatedAt ?? 'Not reported' },
        { k: 'Label source', v: ctx.localNames.get(highlighted.sessionId) ? 'Local agy-tern label' : 'Reported by agy' },
        ...(pv ? [
          { k: 'Local history', v: `${pv.messageCount} message(s), ${pv.toolCount} tool(s) (${pv.source === 'cache' ? 'snapshot' : 'brain log'})` },
          ...(pv.lastUser ? [{ k: 'Last user', v: pv.lastUser }] : []),
          ...(pv.lastAgent ? [{ k: 'Last reply', v: pv.lastAgent }] : []),
        ] : pv === null
          ? [{ k: 'Local history', v: 'No local snapshot or brain log found yet' }]
          : [{ k: 'Local history', v: 'Checking local log...' }]),
      ]} />
    </col>}
  </picker>;
}

function renderChangesPicker(ctx: PanelRenderContext): JSX.Element {
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const filteredEdits = ctx.sessionDiffs.filter(item => item.path.toLowerCase().includes(query));
  const allGit = ctx.gitChanges.filter(item => `${item.status} ${item.path}`.toLowerCase().includes(query));
  const modifiedGit = allGit.filter(item => item.status !== '?');
  const untrackedGit = allGit.filter(item => item.status === '?');
  const tab = ctx.pickerTab === 'git' || ctx.pickerTab === 'untracked' ? ctx.pickerTab : 'edits';
  const filteredGit = tab === 'untracked' ? untrackedGit : modifiedGit;
  const usingGit = tab !== 'edits';
  const order = usingGit ? filteredGit.map(item => `git:${item.path}`) : filteredEdits.map(item => item.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlightedEdit = usingGit ? undefined : filteredEdits.find(item => item.id === selectedId);
  const highlightedGit = usingGit ? filteredGit.find(item => `git:${item.path}` === selectedId) : undefined;
  const highlightedGitDiff = highlightedGit
    ? [...ctx.sessionDiffs].reverse().find(item => item.path === highlightedGit.path)
    : undefined;
  if (highlightedGit && !highlightedGitDiff) {
    const entryToLoad = highlightedGit;
    queueMicrotask(() => ctx.onLoadGitDiffPreview(entryToLoad));
  }
  const cachedGitDiff = highlightedGit ? ctx.gitDiffCache.get(highlightedGit.path) : undefined;
  const highlightedPath = highlightedEdit?.path ?? highlightedGit?.path;
  const activeDiffText = (() => {
    const targetEdit = highlightedEdit ?? highlightedGitDiff;
    if (targetEdit) {
      if (targetEdit.hunks.length) return targetEdit.hunks.flatMap(h => h.lines).join('\n');
      if (targetEdit.newFileText !== undefined) return targetEdit.newFileText;
    }
    if (cachedGitDiff?.hunks.length) return cachedGitDiff.hunks.flatMap(h => h.lines).join('\n');
    return undefined;
  })();

  const items: PickerItem[] = usingGit
    ? filteredGit.map(entry => ({
      id: `git:${entry.path}`,
      label: basename(entry.path),
      detail: entry.path,
      badges: [
        ...(entry.staged ? [{ text: 'Staged', tone: 'success' as const }] : []),
        {
          text: entry.status,
          tone: entry.status === 'D' ? 'error' as const : entry.status === '?' || entry.status === 'A' ? 'success' as const : 'accent' as const,
        },
      ],
      node: 'pv',
    }))
    : filteredEdits.map(item => ({
      id: item.id,
      label: basename(item.path),
      detail: item.path,
      badges: [
        ...(item.added ? [{ text: `+${item.added}`, tone: 'success' as const }] : []),
        ...(item.removed ? [{ text: `-${item.removed}`, tone: 'error' as const }] : []),
      ],
      node: 'pv',
    }));

  const canStage = !!highlightedGit && (!highlightedGit.staged || !!highlightedGit.unstaged || highlightedGit.status === '?') && !!ctx.onStageGitPath && !ctx.gitMutationBusy;
  const canUnstage = !!highlightedGit && !!highlightedGit.staged && !!ctx.onUnstageGitPath && !ctx.gitMutationBusy;
  const canDiscard = !!highlightedGit && !!ctx.onDiscardGitPath && !ctx.gitMutationBusy;

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Changes" icon="diff"
    subtitle="Session edits, modified tracked files, and untracked paths"
    placeholder="Filter modified paths..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'edits', label: 'Session edits', count: ctx.sessionDiffs.length },
      { id: 'git', label: 'Modified', count: ctx.gitChanges.filter(item => item.status !== '?').length },
      { id: 'untracked', label: 'Untracked', count: ctx.gitChanges.filter(item => item.status === '?').length },
    ]}
    tab={tab}
    order={order} items={items} selected={selectedId}
    state="ready"
    empty={tab === 'untracked'
      ? 'No untracked files matching filter.'
      : usingGit
        ? 'No tracked git changes matching filter.'
        : 'No file edits recorded in this conversation yet.'}
    preview={highlightedPath ? 'below' : 'none'}
    actions={[
      { id: 'refresh', label: 'Refresh' },
      { id: 'commits', label: 'Commit map' },
      ...(usingGit ? [
        ...(canUnstage ? [{ id: 'unstage', label: 'Unstage' }] : []),
        ...(canStage ? [{ id: 'stage', label: 'Stage' }] : []),
        { id: 'discard', label: 'Discard', disabled: !canDiscard ? (true as const) : undefined },
      ] : []),
      { id: 'copy-diff', label: activeDiffText ? 'Copy diff' : 'Copy path', disabled: !highlightedPath ? (true as const) : undefined },
      { id: 'inspect', label: 'Fullscreen', disabled: !highlightedPath ? (true as const) : undefined },
      { id: 'split', label: 'Tern split',
        disabled: !highlightedPath || !(ctx.pathExists ?? cachedPathExists)(resolve(ctx.options.cwd, highlightedPath)) ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'attach', label: 'Attach to draft', primary: true, keys: ['enter'],
        disabled: !highlightedPath ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const itemPath = event.item
        ? (usingGit
          ? filteredGit.find(entry => `git:${entry.path}` === event.item)?.path
          : filteredEdits.find(item => item.id === event.item)?.path)
        : undefined;
      const targetPath = itemPath ?? highlightedPath;
      if (targetPath) { ctx.onClosePanel(); ctx.onAttachFile(targetPath); }
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      refresh: ctx.onRefreshGitChanges,
      commits: () => ctx.onOpenPanel({ kind: 'commits' }),
      stage: () => {
        if (highlightedGit && ctx.onStageGitPath) ctx.onStageGitPath(highlightedGit.path);
      },
      unstage: () => {
        if (highlightedGit && ctx.onUnstageGitPath) ctx.onUnstageGitPath(highlightedGit.path);
      },
      discard: () => {
        if (!highlightedGit || !ctx.onDiscardGitPath) return;
        const target = highlightedGit;
        ctx.onOpenPanel({
          kind: 'confirm',
          title: target.status === '?' ? 'Delete untracked file?' : 'Discard git changes?',
          detail: target.status === '?'
            ? `Permanently deletes untracked path "${target.path}" from workspace.`
            : `Reverts working-tree modifications in "${target.path}" to HEAD.`,
          actionLabel: target.status === '?' ? 'Delete file' : 'Discard changes',
          returnTo: { kind: 'changes' },
          onConfirm: () => ctx.onDiscardGitPath?.(target.path, target.status),
        });
      },
      'copy-diff': () => {
        if (activeDiffText) ctx.onCopy(activeDiffText);
        else if (highlightedPath) ctx.onCopy(highlightedPath);
      },
      split: () => {
        const line = highlightedEdit?.hunks[0]?.newStart ?? cachedGitDiff?.hunks[0]?.newStart;
        if (highlightedPath) ctx.onOpenSplit(highlightedPath, line);
      },
      inspect: () => {
        const targetEdit = highlightedEdit ?? highlightedGitDiff;
        if (targetEdit) {
          if (targetEdit.newFileText !== undefined) {
            ctx.onOpenInspect(basename(targetEdit.path), { type: 'file', path: targetEdit.path, content: targetEdit.newFileText }, targetEdit.path);
          } else {
            ctx.onOpenInspect(basename(targetEdit.path), { type: 'diff', path: targetEdit.path, hunks: targetEdit.hunks }, targetEdit.path);
          }
        } else if (highlightedGit && cachedGitDiff?.hunks.length) {
          ctx.onOpenInspect(basename(highlightedGit.path), { type: 'diff', path: highlightedGit.path, hunks: cachedGitDiff.hunks }, highlightedGit.path);
        } else if (highlightedGit) {
          ctx.onInspectGitFile(highlightedGit.path);
        }
      },
      attach: () => {
        if (highlightedPath) { ctx.onClosePanel(); ctx.onAttachFile(highlightedPath); }
      },
    }}>
    {highlightedEdit && (highlightedEdit.newFileText !== undefined
      ? <code key="pv" numbers path={highlightedEdit.path}>{highlightedEdit.newFileText}</code>
      : highlightedEdit.hunks.length
        ? <diff key="pv" mode={ctx.userPrefs.diffMode} path={highlightedEdit.path} hunks={highlightedEdit.hunks} />
        : <kv key="pv" items={[{ k: 'File', v: highlightedEdit.path }, { k: 'Status', v: 'No line delta recorded' }]} />)}
    {!highlightedEdit && highlightedGit && (highlightedGitDiff
      ? (highlightedGitDiff.newFileText !== undefined
        ? <code key="pv" numbers path={highlightedGitDiff.path}>{highlightedGitDiff.newFileText}</code>
        : <diff key="pv" mode={ctx.userPrefs.diffMode} path={highlightedGitDiff.path} hunks={highlightedGitDiff.hunks} />)
      : cachedGitDiff?.status === 'loading'
        ? <spinner key="pv" label={`Reading git diff for ${highlightedGit.path}`} />
        : cachedGitDiff?.hunks.length
          ? <diff key="pv" mode={ctx.userPrefs.diffMode} path={highlightedGit.path} hunks={cachedGitDiff.hunks} />
          : <kv key="pv" items={[
            { k: 'Path', v: highlightedGit.path },
            { k: 'Git status', v: highlightedGit.status },
            { k: 'Diff', v: 'No text diff (untracked or binary)' },
          ]} />)}
  </picker>;
}

function renderFindPicker(ctx: PanelRenderContext): JSX.Element {
  const checkPathExists = ctx.pathExists ?? cachedPathExists;
  const matches = searchTranscriptCached(ctx.entries, ctx.entriesRevision ?? ctx.entries.length, ctx.options.cwd, ctx.panelDraft.text);
  const tabs = [
    { id: 'all', label: 'All', count: matches.length },
    { id: 'message', label: 'Messages', count: matches.filter(m => m.kind === 'message').length },
    { id: 'tool', label: 'Tools & Diffs', count: matches.filter(m => m.kind === 'tool').length },
    { id: 'thought', label: 'Thoughts', count: matches.filter(m => m.kind === 'thought').length },
  ];
  const filtered = filterFindMatches(matches, ctx.pickerTab);
  const order = filtered.map(m => m.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(m => m.id === selectedId);
  const items: PickerItem[] = filtered.map(m => ({
    id: m.id,
    label: m.label,
    detail: m.detail,
    badges: [{ text: m.kind.toUpperCase(), tone: m.kind === 'tool' ? 'info' as const : m.kind === 'plan' ? 'accent' as const : 'neutral' as const }],
    node: 'pv',
  }));
  const hlImgPath = highlighted?.entry.type === 'tool'
    ? extractToolImagePaths(highlighted.entry.call, ctx.options.cwd).find(checkPathExists)
    : undefined;

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Find" icon="slash"
    subtitle="Search transcript entries"
    placeholder="Type keywords to filter transcript..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={tabs}
    tab={ctx.pickerTab}
    order={order} items={items} selected={selectedId}
    state="ready"
    empty={ctx.entries.length ? 'No transcript entries match your search.' : 'Transcript is empty.'}
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'codesearch', label: 'Code search (/cs)' },
      { id: 'copy', label: 'Copy', disabled: !highlighted ? (true as const) : undefined },
      { id: 'jump', label: 'Jump to chat', disabled: !highlighted ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'inspect', label: 'Inspect', primary: true, keys: ['enter'],
        disabled: !highlighted ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? filtered.find(m => m.id === event.item) : undefined) ?? highlighted;
      if (target) ctx.onInspectFindMatch(target);
    }}
    onAction={{
      codesearch: () => ctx.onOpenPanel({ kind: 'codesearch' }),
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      copy: () => {
        if (highlighted) ctx.onCopy(highlighted.preview || highlighted.detail);
      },
      jump: () => {
        if (highlighted) ctx.onJumpToEntry(highlighted.entry);
      },
      inspect: () => { if (highlighted) ctx.onInspectFindMatch(highlighted); },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <text><span s="muted">{highlighted.detail}</span></text>
      {hlImgPath && <col align="center"><media path={hlImgPath} /></col>}
      <md>{(highlighted.preview || highlighted.detail).slice(0, 1200)}</md>
    </col>}
  </picker>;
}

function renderTurnsPicker(ctx: PanelRenderContext): JSX.Element {
  const allTurns = buildTurnOutline(ctx.entries, ctx.pinnedTurnIds);
  const tab = ctx.pickerTab === 'pinned' ? 'pinned' : 'all';
  const filtered = filterTurnOutline(allTurns, tab, ctx.panelDraft.text);
  const order = filtered.map(item => item.entryId);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(item => item.entryId === selectedId);
  const pinnedCount = allTurns.filter(item => item.pinned).length;

  const items: PickerItem[] = filtered.map(item => ({
    id: item.entryId,
    label: `#${item.turnNumber} ${item.promptPreview}`,
    detail: item.replyPreview ?? 'Awaiting or no text reply',
    badges: [
      ...(item.pinned ? [{ text: 'Pinned', tone: 'accent' as const }] : []),
      ...(item.toolCount ? [{ text: `${item.toolCount} tools`, tone: 'info' as const }] : []),
      ...(item.hasError ? [{ text: 'Error', tone: 'error' as const }] : []),
    ],
    node: 'pv',
  }));

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Turn outline" icon="history"
    subtitle="Jump to any prompt turn, filter pinned turns, or reuse a prompt"
    placeholder="Filter turns by #N, prompt, or reply..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All turns', count: allTurns.length },
      { id: 'pinned', label: 'Pinned', count: pinnedCount },
    ]}
    tab={tab}
    order={order} items={items} selected={selectedId}
    state="ready"
    empty={tab === 'pinned' ? 'No pinned turns yet.' : 'No prompt turns in this conversation yet.'}
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'pin', label: highlighted?.pinned ? 'Unpin' : 'Pin turn', disabled: !highlighted ? (true as const) : undefined },
      { id: 'reuse', label: 'Reuse prompt', disabled: !highlighted ? (true as const) : undefined },
      ...(ctx.onForkFromTurn ? [{ id: 'fork', label: 'Fork from turn', disabled: (!highlighted || ctx.busy || ctx.disconnected || !ctx.agent) ? (true as const) : undefined }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'jump', label: 'Jump to turn', primary: true, keys: ['enter'], disabled: !highlighted ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? filtered.find(item => item.entryId === event.item) : undefined) ?? highlighted;
      if (target) ctx.onJumpToTurn?.(target.entryId, target.turnNumber);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      pin: () => {
        if (highlighted) ctx.onTogglePinTurn?.(highlighted.entryId);
      },
      reuse: () => {
        if (highlighted) {
          ctx.onClosePanel();
          ctx.onReusePrompt?.(highlighted.promptText);
        }
      },
      fork: () => {
        if (highlighted && !ctx.busy && !ctx.disconnected && ctx.agent) {
          ctx.onForkFromTurn?.(highlighted.entryId, highlighted.turnNumber);
        }
      },
      jump: () => {
        if (highlighted) ctx.onJumpToTurn?.(highlighted.entryId, highlighted.turnNumber);
      },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Turn', v: `#${highlighted.turnNumber}${highlighted.pinned ? ' [Pinned]' : ''}${highlighted.time ? ` · ${highlighted.time}` : ''}` },
        { k: 'Activity', v: `${highlighted.toolCount} tool(s), ${highlighted.thoughtCount} thought(s)${highlighted.hasError ? ', error notice' : ''}` },
      ]} />
      <md>{highlighted.promptText.slice(0, 900)}</md>
      {highlighted.replyPreview && <text wrap="word"><span s="muted">Reply: {highlighted.replyPreview}</span></text>}
    </col>}
  </picker>;
}

function renderQueuePicker(ctx: PanelRenderContext): JSX.Element {
  const queue = ctx.queuedPrompts ?? [];
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const indexed = queue.map((item, idx) => ({ item, idx }));
  const filtered = query
    ? indexed.filter(({ item, idx }) => `#${idx + 1} ${item.text} ${item.files.join(' ')} ${item.dirs.join(' ')}`.toLowerCase().includes(query))
    : indexed;
  const order = filtered.map(({ item }) => item.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlightedEntry = filtered.find(({ item }) => item.id === selectedId);
  const highlightedIdx = highlightedEntry?.idx ?? -1;
  const highlighted = highlightedEntry?.item;

  const items: PickerItem[] = filtered.map(({ item, idx }) => {
    const snippet = item.text.trim().replace(/\s+/g, ' ').slice(0, 64) || '(attachments only)';
    return {
      id: item.id,
      label: `#${idx + 1} ${snippet}`,
      detail: `${item.files.length} file(s), ${item.dirs.length} dir(s), ${item.images.length} image(s)`,
      badges: idx === 0 ? [{ text: 'Next', tone: 'accent' as const }] : undefined,
      node: 'pv',
    };
  });

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Prompt queue" icon="edit"
    subtitle="Reorder, edit in draft, or remove queued follow-up prompts"
    placeholder="Filter queued prompts..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    order={order} items={items} selected={selectedId}
    state="ready"
    empty="No prompts queued. Press Enter while busy to queue a follow-up prompt."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      ...(ctx.canSendQueueHead && queue.length > 0 ? [{ id: 'send', label: 'Send #1' }] : []),
      { id: 'up', label: 'Move up', disabled: highlightedIdx <= 0 ? (true as const) : undefined },
      { id: 'down', label: 'Move down', disabled: highlightedIdx < 0 || highlightedIdx >= queue.length - 1 ? (true as const) : undefined },
      { id: 'drop', label: 'Drop', disabled: highlightedIdx < 0 ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'edit', label: 'Edit in draft', primary: true, keys: ['enter'], disabled: highlightedIdx < 0 ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? filtered.find(({ item }) => item.id === event.item) : undefined) ?? highlightedEntry;
      if (target && target.idx >= 0) ctx.onPullQueued?.(target.idx);
    }}
    onAction={{
      close: ctx.onClosePanel,
      send: () => ctx.onSendQueuedHead?.(),
      up: () => {
        if (highlightedIdx > 0 && highlighted) {
          ctx.onMoveQueued?.(highlightedIdx, highlightedIdx - 1);
          ctx.onSetPickerSelected(highlighted.id);
        }
      },
      down: () => {
        if (highlightedIdx >= 0 && highlightedIdx < queue.length - 1 && highlighted) {
          ctx.onMoveQueued?.(highlightedIdx, highlightedIdx + 1);
          ctx.onSetPickerSelected(highlighted.id);
        }
      },
      drop: () => {
        if (highlightedIdx >= 0) ctx.onDropQueued?.(highlightedIdx);
      },
      edit: () => {
        if (highlightedIdx >= 0) ctx.onPullQueued?.(highlightedIdx);
      },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Position', v: `#${highlightedIdx + 1} of ${queue.length}` },
        { k: 'Attachments', v: `${highlighted.files.length} file(s), ${highlighted.dirs.length} dir(s), ${highlighted.images.length} image(s)` },
      ]} />
      <md>{highlighted.text.slice(0, 900) || '(attachments only)'}</md>
    </col>}
  </picker>;
}

function dockOverlayProps(
  ctx: PanelRenderContext,
  modalSize: 'sm' | 'md' | 'lg' | 'full' | number,
): {
  anchor?: 'center';
  side?: 'right';
  variant?: 'inset';
  modal: boolean;
  size: 'sm' | 'md' | 'lg' | 'full' | number;
} {
  if (ctx.userPrefs.panelLayout === 'sheet') {
    return { side: 'right', variant: 'inset', modal: false, size: 0.46 };
  }
  return { anchor: 'center', modal: true, size: modalSize };
}

function renderDockToggleButton(ctx: PanelRenderContext): JSX.Element {
  const isSheet = ctx.userPrefs.panelLayout === 'sheet';
  return <button size="sm" variant="quiet" icon="split"
    onClick={() => ctx.onUpdatePrefs({ panelLayout: isSheet ? 'modal' : 'sheet' })}>
    {isSheet ? 'Center modal' : 'Dock right'}
  </button>;
}

function renderInspectOverlay(ctx: PanelRenderContext, p: Extract<Panel, { kind: 'inspect' }>): JSX.Element {
  const item = p.item;
  const isMedia = item.type === 'image-path' || item.type === 'image-blob';
  const isDir = item.type === 'dir';
  const isWeb = item.type === 'web';
  const overlaySize = isMedia ? ctx.rLayout.panelSize : ctx.rLayout.inspectSize;
  const bodyMaxH = ctx.rLayout.inspectBodyMaxH;
  const copyText = item.type === 'file' ? item.content
    : item.type === 'diff' ? item.hunks.flatMap(h => h.lines).join('\n')
    : isDir ? item.preview.entries.map(e => `${e.kind === 'dir' ? `${e.name}/` : e.name}${e.ignored ? ' [gitignored]' : ''}`).join('\n')
    : isWeb ? item.url
    : undefined;
  const attachablePath = item.type === 'image-path' || item.type === 'diff' || item.type === 'file'
    ? item.path
    : isDir ? item.preview.path : undefined;
  const cleanInspectDir = isDir ? item.preview.path.replace(/\/+$/, '') : '';
  const parentInspectDir = isDir && cleanInspectDir.includes('/')
    ? `${cleanInspectDir.slice(0, cleanInspectDir.lastIndexOf('/'))}/`
    : isDir && cleanInspectDir && cleanInspectDir !== '.'
      ? '.'
      : undefined;
  const canEmbedWeb = isWeb && isAllowedWebPreviewUrl(item.url) && (!ctx.supportedKinds || ctx.supportedKinds.size === 0 || ctx.supportedKinds.has('web'));
  const canReviewDoc = item.type === 'file' && isMarkdownFilePath(item.path) && !!ctx.onOpenDocReview;

  return <overlay key="panel" {...dockOverlayProps(ctx, overlaySize)}
    head={p.title}
    icon={isMedia ? 'file-image' : isDir ? 'folder' : isWeb ? 'link' : item.type === 'diff' ? 'diff' : 'file'}
    meta={p.subtitle}
    end={<row gap="xs">
      {renderDockToggleButton(ctx)}
      <button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>
    </row>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">{item.type === 'file' && item.truncated ? 'Preview truncated at 64 KB · '
        : isDir && item.preview.truncated ? `Showing ${item.preview.entries.length} of ${item.preview.totalCount} entries · `
        : isWeb ? 'Embedded web preview is passive until clicked · '
        : ''}Up/Down/PgUp/PgDn scroll · c copy · s split · a attach · Esc close</span></text>
      <row gap="xs">
        {parentInspectDir && <button size="sm" icon="back" onClick={() => ctx.onInspectDirPath(parentInspectDir)}>Up</button>}
        {canReviewDoc && <button size="sm" icon="file" onClick={() => ctx.onOpenDocReview?.(p.title, item.content, item.path)}>Review doc</button>}
        {isWeb && ctx.onOpenExternalUrl && <button size="sm" icon="link" onClick={() => ctx.onOpenExternalUrl?.(item.url)}>Open in browser</button>}
        {item.type === 'diff' && <button size="sm" onClick={() => {
          const next: DiffMode = ctx.userPrefs.diffMode === 'auto' ? 'unified' : ctx.userPrefs.diffMode === 'unified' ? 'split' : 'auto';
          ctx.onUpdatePrefs({ diffMode: next });
        }}>Layout: {ctx.userPrefs.diffMode}</button>}
        {copyText !== undefined && <button size="sm" icon="copy" onClick={() => ctx.onCopy(copyText)}>{isWeb ? 'Copy URL' : 'Copy'}</button>}
        {attachablePath && !isMedia && (ctx.pathExists ?? cachedPathExists)(resolve(ctx.options.cwd, attachablePath.replace(/\/+$/, ''))) && <>
          {!isDir && <button size="sm" icon="split" onClick={() => ctx.onOpenSplit(attachablePath)}>Tern split</button>}
          {!isDir && ctx.onTogglePinFile && <button size="sm" variant="quiet" icon="compass"
            onClick={() => ctx.onTogglePinFile?.(attachablePath)}>
            {ctx.pinnedFiles?.includes(attachablePath) ? 'Unpin' : 'Pin sticky'}
          </button>}
          <button size="sm" variant="primary" onClick={() => {
            ctx.onClosePanel();
            ctx.onAttachFile(attachablePath);
          }}>Attach</button>
        </>}
      </row>
    </row>}>
    {item.type === 'image-path' && <col align="center" justify="center" gap="sm">
      <media path={item.path} />
    </col>}
    {item.type === 'image-blob' && <col align="center" justify="center" gap="sm">
      <image blob={item.blob} alt={item.name ?? item.mimeType} />
    </col>}
    {isWeb && (canEmbedWeb
      ? <col gap="xs">
        <TernWeb url={item.url} title={p.title} h={bodyMaxH} />
      </col>
      : <col gap="sm">
        <text wrap="word">Embedded web preview is unavailable for this URL or Tern version. Open it in your system browser instead.</text>
        <code wrap>{item.url}</code>
      </col>)}
    {item.type === 'diff' && (item.hunks.length
      ? <scroll key="inspect-scroll" bar="always" max={{ h: bodyMaxH }}><diff mode={ctx.userPrefs.diffMode} path={item.path} hunks={item.hunks} /></scroll>
      : <text><span s="muted">No diff hunks recorded.</span></text>)}
    {item.type === 'file' && <scroll key="inspect-scroll" bar="always" max={{ h: bodyMaxH }}>
      <code numbers path={item.path}>{item.content}</code>
    </scroll>}
    {isDir && <scroll key="inspect-scroll" bar="always" max={{ h: bodyMaxH }}>
      <col gap="xs">
        <kv items={[
          { k: 'Directory', v: item.preview.path },
          { k: 'Items', v: String(item.preview.totalCount) },
        ]} />
        <list max={{ lines: ctx.rLayout.dirListMaxLines }} empty="Directory is empty.">
          {item.preview.entries.map(entry => <item key={entry.path}
            icon={entry.kind === 'dir' ? 'folder' : imageMimeType(entry.name) ? 'file-image' : 'file'}
            label={entry.kind === 'dir' ? `${entry.name}/` : entry.name}
            detail={entry.ignored ? `${entry.path} [gitignored]` : entry.path}
            value={entry.ignored ? 'gitignored' : entry.kind === 'dir' ? 'Dir' : 'File'}
            onClick={() => {
              if (entry.kind === 'dir') ctx.onInspectDirPath(entry.path);
              else {
                ctx.onClosePanel();
                ctx.onAttachFile(entry.path);
              }
            }} />)}
        </list>
      </col>
    </scroll>}
  </overlay>;
}

function renderCommandsPicker(ctx: PanelRenderContext): JSX.Element {
  const all = filterCommands(ctx.commands, ctx.panelDraft.text);
  const tabs = [
    { id: 'all', label: 'All', count: all.length },
    { id: 'frontend', label: 'Frontend', count: all.filter(c => commandCategory(c) === 'frontend').length },
    { id: 'workflow', label: 'Workflows', count: all.filter(c => commandCategory(c) === 'workflow').length },
    { id: 'skill', label: 'Skills', count: all.filter(c => commandCategory(c) === 'skill').length },
  ];
  const filtered = filterCommandsForTab(ctx.commands, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(c => c.name);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(c => c.name === selectedId);
  const items: PickerItem[] = filtered.map(cmd => {
    const cat = commandCategory(cmd);
    return {
      id: cmd.name,
      label: `/${cmd.name}`,
      detail: cmd.description,
      badges: [{
        text: cat === 'frontend' ? 'Frontend' : cat === 'workflow' ? 'Workflow' : 'Skill',
        tone: cat === 'frontend' ? 'accent' as const : cat === 'workflow' ? 'info' as const : 'neutral' as const,
      }],
      node: 'pv',
    };
  });
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Commands & skills" icon="slash"
    subtitle="Frontend, workflows, and skills"
    placeholder="Filter commands by name or description..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={tabs} tab={ctx.pickerTab} order={order} items={items} selected={selectedId}
    state="ready"
    empty="No commands match your filter."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'fill', label: 'Fill draft', disabled: !highlighted ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'run', label: highlighted?.local ? 'Open' : highlighted?.hint ? 'Prepare' : 'Send', primary: true, keys: ['enter'],
        disabled: !highlighted ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? filtered.find(cmd => cmd.name === event.item) : undefined) ?? highlighted;
      if (target) ctx.onChooseCommand(target);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      fill: () => { if (highlighted) ctx.onChooseCommand(highlighted, '', true); },
      run: () => { if (highlighted) ctx.onChooseCommand(highlighted); },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Command', v: `/${highlighted.name}${highlighted.hint ? ` <${highlighted.hint}>` : ''}` },
        { k: 'Owner', v: highlighted.local ? 'agy-tern native panel' : `Official agy (${commandCategory(highlighted)})` },
      ]} />
      <md>{highlighted.description}</md>
    </col>}
  </picker>;
}

function renderMcpPicker(ctx: PanelRenderContext): JSX.Element {
  const visible = filterMcpServers(ctx.mcpServers, 'all', ctx.panelDraft.text);
  const filtered = filterMcpServers(ctx.mcpServers, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(s => s.name);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(s => s.name === selectedId);
  const items: PickerItem[] = filtered.map(server => ({
    id: server.name,
    label: server.name,
    detail: server.target || server.type,
    badges: [
      { text: server.type, tone: 'neutral' as const },
      { text: server.status, tone: server.status === 'enabled' ? 'success' as const : 'muted' as const },
    ],
    node: 'pv',
  }));
  const canToggle = !!highlighted && !ctx.extLoading;
  const targetEnabled = highlighted?.status !== 'enabled';
  return <picker key="picker" size={ctx.rLayout.panelSize} title="MCP servers" icon="settings"
    subtitle="Configured via agy mcp CLI"
    placeholder="Filter MCP servers..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All', count: visible.length },
      { id: 'enabled', label: 'Enabled', count: visible.filter(s => s.status === 'enabled').length },
      { id: 'disabled', label: 'Disabled', count: visible.filter(s => s.status !== 'enabled').length },
    ]}
    tab={ctx.pickerTab} order={order} items={items} selected={selectedId}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.extLoading ? 'Querying official `agy mcp`...' : (ctx.panelError || undefined)}
    empty="No MCP servers configured."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'refresh', label: 'Refresh', disabled: ctx.extLoading ? (true as const) : undefined },
      ...(ctx.onReloadMcpSession ? [{ id: 'reload', label: 'Reload MCP', disabled: ctx.extLoading || ctx.busy ? (true as const) : undefined }] : []),
      { id: 'add', label: 'Add', disabled: ctx.extLoading ? (true as const) : undefined },
      { id: 'remove', label: 'Remove', disabled: !canToggle ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'toggle', label: highlighted ? (targetEnabled ? 'Enable' : 'Disable') : 'Toggle', primary: true, keys: ['enter'],
        disabled: !canToggle ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      if (ctx.extLoading) return;
      const target = (event.item ? filtered.find(server => server.name === event.item) : undefined) ?? highlighted;
      if (target) ctx.onToggleMcp(target.name, target.status !== 'enabled');
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      refresh: () => ctx.onLoadExtensions('mcp'),
      reload: () => ctx.onReloadMcpSession?.(),
      add: () => ctx.onOpenPanel({ kind: 'mcp-add' }),
      remove: () => {
        if (!canToggle || !highlighted) return;
        ctx.onOpenPanel({
          kind: 'confirm',
          title: `Remove MCP server "${highlighted.name}"?`,
          detail: `Runs \`agy mcp remove ${highlighted.name}\` via official CLI.`,
          actionLabel: 'Remove MCP server',
          returnTo: { kind: 'mcp' },
          onConfirm: () => ctx.onRemoveMcp(highlighted.name),
        });
      },
      toggle: () => { if (canToggle && highlighted) ctx.onToggleMcp(highlighted.name, targetEnabled); },
    }}>
    {highlighted && <kv key="pv" items={[
      { k: 'Server', v: highlighted.name },
      { k: 'Transport', v: highlighted.type },
      { k: 'Status', v: highlighted.status },
      { k: 'Command / URL', v: highlighted.target || 'Not reported' },
    ]} />}
  </picker>;
}

function renderPluginsPicker(ctx: PanelRenderContext): JSX.Element {
  const visible = filterPluginsList(ctx.pluginsList, 'all', ctx.panelDraft.text);
  const filtered = filterPluginsList(ctx.pluginsList, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(p => p.name);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(p => p.name === selectedId);
  const items: PickerItem[] = filtered.map(plugin => ({
    id: plugin.name,
    label: plugin.displayName ? `${plugin.displayName} (${plugin.name})` : plugin.name,
    detail: `${plugin.skills.length} skill${plugin.skills.length === 1 ? '' : 's'}${plugin.rules.length ? ` · ${plugin.rules.length} rule` : ''}${plugin.description ? ` · ${plugin.description}` : ''}`,
    badges: [
      ...(plugin.hasAuth ? [{ text: 'OAuth', tone: 'info' as const }] : []),
      ...(plugin.version ? [{ text: `v${plugin.version}`, tone: 'neutral' as const }] : []),
      { text: plugin.enabled ? 'enabled' : 'disabled', tone: plugin.enabled ? 'success' as const : 'muted' as const },
    ],
    node: 'pv',
  }));
  const canToggle = !!highlighted && !ctx.extLoading;
  const targetEnabled = !(highlighted?.enabled ?? false);
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Plugins & skills" icon="compass"
    subtitle="Installed Antigravity plugins via official `agy plugin list --json`"
    placeholder="Filter plugins or skill names..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All', count: visible.length },
      { id: 'enabled', label: 'Enabled', count: visible.filter(p => p.enabled).length },
      { id: 'disabled', label: 'Disabled', count: visible.filter(p => !p.enabled).length },
    ]}
    tab={ctx.pickerTab} order={order} items={items} selected={selectedId}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.extLoading ? 'Reading installed plugins...' : (ctx.panelError || undefined)}
    empty="No plugins match your filter."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'refresh', label: 'Refresh', disabled: ctx.extLoading ? (true as const) : undefined },
      ...(highlighted?.hasAuth && (ctx.onSignInPluginSplit || ctx.onHandoffOfficialAgy) ? [{ id: 'signin', label: 'Sign in / Add account', disabled: ctx.extLoading ? (true as const) : undefined }] : []),
      ...(ctx.onReloadMcpSession ? [{ id: 'reload', label: 'Reload session', disabled: ctx.extLoading || ctx.busy ? (true as const) : undefined }] : []),
      ...(highlighted?.enabled && highlighted.skills.length ? [{ id: 'useSkill', label: `Use /${highlighted.skills[0]}`, disabled: ctx.extLoading ? (true as const) : undefined }] : []),
      { id: 'validate', label: 'Validate', disabled: !highlighted?.path || ctx.extLoading ? (true as const) : undefined },
      { id: 'install', label: 'Install', disabled: ctx.extLoading ? (true as const) : undefined },
      { id: 'importPlugin', label: 'Import', disabled: ctx.extLoading ? (true as const) : undefined },
      { id: 'uninstall', label: 'Uninstall', disabled: !canToggle ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'toggle', label: highlighted ? (targetEnabled ? 'Enable' : 'Disable') : 'Toggle', primary: true, keys: ['enter'],
        disabled: !canToggle ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      if (ctx.extLoading) return;
      const target = (event.item ? filtered.find(plugin => plugin.name === event.item) : undefined) ?? highlighted;
      if (target) ctx.onTogglePlugin(target.name, !target.enabled);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true);
      },
      refresh: () => ctx.onLoadExtensions('plugins'),
      signin: () => {
        if (!highlighted) return;
        if (ctx.onSignInPluginSplit) ctx.onSignInPluginSplit(highlighted.name);
        else ctx.onHandoffOfficialAgy?.(`Sign in or manage accounts for "${highlighted.name}" in official /plugin`, 'plugins');
      },
      reload: () => ctx.onReloadMcpSession?.(),
      useSkill: () => {
        const skillName = highlighted?.skills[0];
        if (!skillName) return;
        ctx.onClosePanel();
        ctx.onSetDraft({ text: `/${skillName} `, cursor: skillName.length + 2 });
        ctx.onFocus('dock.draft');
      },
      validate: () => { if (highlighted && !ctx.extLoading) ctx.onValidatePlugin(highlighted); },
      install: () => ctx.onOpenPanel({ kind: 'plugin-install' }),
      importPlugin: () => ctx.onOpenPanel({ kind: 'plugin-import' }),
      uninstall: () => {
        if (!canToggle || !highlighted) return;
        ctx.onOpenPanel({
          kind: 'confirm',
          title: `Uninstall plugin "${highlighted.name}"?`,
          detail: `Runs \`agy plugin uninstall ${highlighted.name}\` via official CLI.`,
          actionLabel: 'Uninstall plugin',
          returnTo: { kind: 'plugins' },
          onConfirm: () => ctx.onUninstallPlugin(highlighted.name),
        });
      },
      toggle: () => { if (canToggle && highlighted) ctx.onTogglePlugin(highlighted.name, targetEnabled); },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Plugin', v: `${highlighted.displayName ? `${highlighted.displayName} (${highlighted.name})` : highlighted.name}${highlighted.version ? ` v${highlighted.version}` : ''}` },
        { k: 'Status', v: highlighted.enabled ? 'Enabled' : 'Disabled' },
        ...(highlighted.description ? [{ k: 'About', v: highlighted.description }] : []),
        ...(highlighted.hasAuth ? [{ k: 'Accounts', v: `OAuth2 (${highlighted.authProviders?.join(', ') ?? 'provider'})${highlighted.authClis?.length ? ` · CLI: ${highlighted.authClis.join(', ')}` : ''} · Multi-account: AGY_ACCOUNT=<email> · Click "Sign in / Add account", then "Reload session"` }] : []),
        ...(highlighted.source ? [{ k: 'Source', v: highlighted.source }] : []),
        { k: 'Path', v: highlighted.path || 'Not reported' },
        ...(highlighted.rules.length ? [{ k: 'Rules', v: highlighted.rules.join(', ') }] : []),
      ]} />
      {highlighted.skills.length > 0 && <text wrap="word">
        <span s="muted">Skills: </span>
        <span>{highlighted.skills.map(s => `/${s}`).join(', ')}</span>
      </text>}
      {highlighted.suggestedPrompts && highlighted.suggestedPrompts.length > 0 && <row gap="xs" wrap>
        {highlighted.suggestedPrompts.slice(0, 2).map((prompt, idx) => <button key={`sp-${idx}`} size="sm" variant="quiet"
          onClick={() => {
            ctx.onClosePanel();
            ctx.onSetDraft({ text: prompt, cursor: prompt.length });
            ctx.onFocus('dock.draft');
          }}>
          {`Try: ${prompt.length > 36 ? `${prompt.slice(0, 33)}...` : prompt}`}
        </button>)}
      </row>}
    </col>}
  </picker>;
}

function renderAgentsPicker(ctx: PanelRenderContext): JSX.Element {
  const extraDirs = ctx.options.additionalDirectories ?? [];
  const filtered = filterAgentsList(ctx.agentsList, ctx.panelDraft.text);
  const order = filtered.map(a => a.name);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(a => a.name === selectedId);
  const items: PickerItem[] = filtered.map(a => ({
    id: a.name,
    label: a.name,
    detail: a.detail || 'Custom agy agent',
    badges: ctx.options.agentName === a.name ? [{ text: 'Active', tone: 'success' as const }] : undefined,
    node: 'pv',
  }));
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Agents & workspace scope" icon="tern"
    subtitle={`Active profile: ${ctx.options.agentName ?? 'Default'} · Workspace roots: ${1 + extraDirs.length}`}
    placeholder="Filter agents..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[{ id: 'all', label: 'Configured agents', count: filtered.length }]}
    tab="all" order={order} items={items} selected={selectedId}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.extLoading ? 'Checking `agy agent`...' : (ctx.panelError || undefined)}
    empty="No custom agents reported by `agy agent`. Launch with `--agent <name>` or `--add-dir <dir>` to customize scope."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'refresh', label: 'Refresh', disabled: ctx.extLoading ? (true as const) : undefined },
      { id: 'close', label: 'Close', primary: true, keys: ['esc'] },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onAction={{
      close: ctx.onClosePanel,
      refresh: () => ctx.onLoadExtensions('agents'),
    }}>
    {highlighted && <kv key="pv" items={[
      { k: 'Agent', v: highlighted.name },
      { k: 'Details', v: highlighted.detail || 'Configured in official agy CLI' },
      { k: 'Launch flag', v: `agy-tern --agent ${highlighted.name}` },
      ...(extraDirs.length ? [{ k: 'Extra roots (--add-dir)', v: extraDirs.join(', ') }] : []),
    ]} />}
  </picker>;
}

function renderTemplatesPicker(ctx: PanelRenderContext): JSX.Element {
  const filtered = filterTemplatesList(ctx.templatesList, ctx.panelDraft.text);
  const order = filtered.map(tpl => tpl.name);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(tpl => tpl.name === selectedId);
  const items: PickerItem[] = filtered.map(tpl => ({
    id: tpl.name,
    label: tpl.name,
    detail: tpl.text.replace(/\s+/g, ' ').slice(0, 72),
    node: 'pv',
  }));
  const insertTemplate = (tpl: PromptTemplate): void => {
    ctx.onClosePanel();
    ctx.onSetDraft({ text: tpl.text, cursor: tpl.text.length });
    ctx.onFocus('dock.draft');
  };
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Workspace prompt templates" icon="edit"
    subtitle={`Saved locally per workspace (${ctx.workspaceName})`}
    placeholder="Filter templates..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[{ id: 'all', label: 'Templates', count: filtered.length }]}
    tab="all" order={order} items={items} selected={selectedId}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.panelError || undefined}
    empty="No workspace prompt templates saved yet. Draft a prompt first, then click Save draft."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'save', label: 'Save draft', disabled: !ctx.draftText.trim() || ctx.extLoading ? (true as const) : undefined },
      { id: 'delete', label: 'Delete', disabled: !highlighted || ctx.extLoading ? (true as const) : undefined },
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'insert', label: 'Insert into draft', primary: true, keys: ['enter'],
        disabled: !highlighted ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? filtered.find(tpl => tpl.name === event.item) : undefined) ?? highlighted;
      if (target) insertTemplate(target);
    }}
    onAction={{
      close: ctx.onClosePanel,
      save: () => ctx.onOpenPanel({ kind: 'template-save' }),
      delete: () => {
        if (!highlighted) return;
        ctx.onOpenPanel({
          kind: 'confirm',
          title: `Delete template "${highlighted.name}"?`,
          detail: 'Removes this saved prompt snippet from local workspace storage.',
          actionLabel: 'Delete template',
          returnTo: { kind: 'templates' },
          onConfirm: () => ctx.onRemoveTemplate(highlighted.name),
        });
      },
      insert: () => { if (highlighted) insertTemplate(highlighted); },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <text><span s="muted">Updated {highlighted.updatedAt.slice(0, 10)}</span></text>
      <code wrap>{highlighted.text}</code>
    </col>}
  </picker>;
}

function renderTasksPicker(ctx: PanelRenderContext): JSX.Element {
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const allLiveProcs = ctx.liveProcesses ?? [];
  const sessionProcs = allLiveProcs.filter(proc => proc.category !== 'mcp');
  const mcpProcs = allLiveProcs.filter(proc => proc.category === 'mcp');
  const allTools = ctx.entries
    .filter((entry): entry is ToolStep => entry.type === 'tool')
    .slice()
    .reverse();
  const runningTools = allTools.filter(step => step.call.status === 'in_progress' || step.call.status === 'pending');
  const finishedCount = allTools.length - runningTools.length;
  const tab = ctx.pickerTab === 'live' || ctx.pickerTab === 'done' || ctx.pickerTab === 'mcp'
    ? ctx.pickerTab
    : 'all';

  type TaskRow =
    | { id: string; kind: 'proc'; proc: LiveProcessInfo; matchedStep?: ToolStep }
    | { id: string; kind: 'tool'; step: ToolStep; summary: ReturnType<typeof summarizeToolCall>; matchedProc?: LiveProcessInfo; bgTaskId?: string; hasLogTail: boolean; isRunning: boolean };

  const filterProc = (proc: LiveProcessInfo): boolean =>
    !query || `pid ${proc.pid} ${proc.summary} ${proc.commandLine} ${proc.stat} ${proc.category}`.toLowerCase().includes(query);

  const sessionProcRows: TaskRow[] = sessionProcs
    .filter(filterProc)
    .map(proc => ({
      id: `proc:${proc.pid}`,
      kind: 'proc',
      proc,
      matchedStep: matchLiveProcessToToolStep(proc, allTools, ctx.options.cwd),
    }));

  const mcpProcRows: TaskRow[] = mcpProcs
    .filter(filterProc)
    .map(proc => ({
      id: `proc:${proc.pid}`,
      kind: 'proc',
      proc,
      matchedStep: undefined,
    }));

  const matchedProcToolIds = new Set(sessionProcRows.flatMap(row => (row.kind === 'proc' && row.matchedStep ? [row.matchedStep.id] : [])));
  const toolRows: TaskRow[] = allTools
    .filter(step => {
      const summary = summarizeToolCall(step.call, ctx.options.cwd);
      const isRunning = step.call.status === 'in_progress' || step.call.status === 'pending';
      if (tab === 'live' && (!isRunning || matchedProcToolIds.has(step.id))) return false;
      if (tab === 'done' && isRunning) return false;
      if (tab === 'mcp') return false;
      if (!query) return true;
      return `${summary.title} ${summary.target ?? ''} ${step.call.toolCallId}`.toLowerCase().includes(query);
    })
    .map(step => {
      const bgRef = extractBackgroundTaskRef(step, ctx.options.cwd);
      return {
        id: step.id,
        kind: 'tool',
        step,
        summary: summarizeToolCall(step.call, ctx.options.cwd),
        matchedProc: matchToolStepToLiveProcess(step, sessionProcs, ctx.options.cwd),
        bgTaskId: bgRef?.taskId,
        hasLogTail: Boolean(ctx.taskLogs?.get(step.call.toolCallId)?.trim()),
        isRunning: step.call.status === 'in_progress' || step.call.status === 'pending',
      };
    });

  const combinedRows: TaskRow[] = tab === 'mcp'
    ? mcpProcRows
    : tab === 'done'
      ? toolRows
      : [...sessionProcRows, ...toolRows];

  const order = combinedRows.map(row => row.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = combinedRows.find(row => row.id === selectedId);
  const now = Date.now();

  const openLiveOutput = (row: TaskRow | undefined): void => {
    if (!row) return;
    if (row.kind === 'proc') {
      const target = { pid: row.proc.pid, ...(row.matchedStep ? { toolCallId: row.matchedStep.call.toolCallId } : {}) };
      if (ctx.onInspectLiveTask) ctx.onInspectLiveTask(target);
      else ctx.onOpenPanel({ kind: 'task-inspect', ...target });
      return;
    }
    const target = { toolCallId: row.step.call.toolCallId, ...(row.matchedProc ? { pid: row.matchedProc.pid } : {}) };
    if (ctx.onInspectLiveTask) ctx.onInspectLiveTask(target);
    else ctx.onOpenPanel({ kind: 'task-inspect', ...target });
  };

  const selectedProc = highlighted
    ? (highlighted.kind === 'proc' ? highlighted.proc : highlighted.matchedProc)
    : undefined;

  const requestKillSelected = (proc: LiveProcessInfo | undefined): void => {
    if (!proc || !ctx.onKillProcess) return;
    ctx.onOpenPanel({
      kind: 'confirm',
      title: `Kill child process PID ${proc.pid}?`,
      detail: `Sends SIGTERM to "${proc.summary}" (elapsed ${proc.elapsed}).`,
      actionLabel: 'Kill process',
      returnTo: { kind: 'tasks' },
      onConfirm: () => ctx.onKillProcess?.(proc, false),
    });
  };

  const items: PickerItem[] = combinedRows.map(row => {
    if (row.kind === 'proc') {
      const isMcp = row.proc.category === 'mcp';
      const hasLinkedLog = row.matchedStep ? Boolean(ctx.taskLogs?.get(row.matchedStep.call.toolCallId)?.trim()) : false;
      return {
        id: row.id,
        label: row.proc.summary,
        detail: `PID ${row.proc.pid} · elapsed ${row.proc.elapsed} · stat ${row.proc.stat}`,
        badges: [
          isMcp
            ? { text: `MCP PID ${row.proc.pid}`, tone: 'neutral' as const }
            : { text: `LIVE PID ${row.proc.pid}`, tone: 'accent' as const },
          ...(row.matchedStep ? [{ text: hasLinkedLog ? 'Live log' : 'Output linked', tone: 'info' as const }] : []),
        ],
        node: 'pv',
      };
    }
    const elapsedMs = row.isRunning && row.step.startedAt !== undefined
      ? Math.max(0, now - row.step.startedAt)
      : row.step.startedAt !== undefined && row.step.endedAt !== undefined
        ? Math.max(0, row.step.endedAt - row.step.startedAt)
        : undefined;
    const elapsedLabel = elapsedMs !== undefined ? `${(elapsedMs / 1000).toFixed(1)}s` : '';
    return {
      id: row.id,
      label: row.summary.title,
      detail: [row.summary.target, elapsedLabel, row.matchedProc ? `PID ${row.matchedProc.pid}` : undefined].filter(Boolean).join(' · ') || row.step.call.toolCallId,
      badges: [
        {
          text: row.isRunning ? 'Running' : row.step.call.status === 'failed' ? 'Failed' : 'Done',
          tone: row.isRunning ? 'accent' as const : row.step.call.status === 'failed' ? 'error' as const : 'success' as const,
        },
        ...(row.matchedProc ? [{ text: `PID ${row.matchedProc.pid}`, tone: 'info' as const }] : []),
        ...(row.bgTaskId ? [{ text: `BG ${row.bgTaskId}`, tone: 'info' as const }] : []),
        ...(row.hasLogTail ? [{ text: 'Log', tone: 'neutral' as const }] : []),
        ...(row.summary.exit !== undefined ? [{ text: `exit ${row.summary.exit}`, tone: row.summary.exit === 0 ? ('neutral' as const) : ('error' as const) }] : []),
      ],
      node: 'pv',
    };
  });

  const liveTabCount = sessionProcRows.length + runningTools.filter(step => !matchedProcToolIds.has(step.id)).length;
  const pvStep = highlighted?.kind === 'tool' ? highlighted.step : highlighted?.matchedStep;
  const pvSummary = pvStep ? summarizeToolCall(pvStep.call, ctx.options.cwd) : undefined;
  const pvLogTail = pvStep ? ctx.taskLogs?.get(pvStep.call.toolCallId)?.trim() : undefined;
  const pvLogPreview = pvLogTail ? pvLogTail.split(/\r?\n/).slice(-10).join('\n') : undefined;

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Tasks & live processes" icon="timer"
    subtitle={sessionProcs.length || runningTools.length
      ? `${sessionProcs.length} session process(es) · ${runningTools.length} active tool(s)${mcpProcs.length ? ` · ${mcpProcs.length} MCP helper(s) in MCP tab` : ''} · Enter views live output`
      : `${allTools.length} tool call(s) in this session${mcpProcs.length ? ` · ${mcpProcs.length} MCP helper(s) in MCP tab` : ''}`}
    placeholder="Filter processes, commands, or tool steps..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'live', label: 'Session live', count: liveTabCount },
      { id: 'all', label: 'All session', count: sessionProcs.length + allTools.length },
      { id: 'done', label: 'Finished', count: finishedCount },
      { id: 'mcp', label: 'MCP helpers', count: mcpProcs.length },
    ]}
    tab={tab}
    order={order}
    items={items} selected={selectedId}
    state="ready"
    empty={tab === 'live'
      ? 'No live session commands or active tools running right now.'
      : tab === 'mcp'
        ? 'No MCP stdio helper daemons running under agy.'
        : tab === 'done'
          ? 'No finished tool calls recorded yet.'
          : 'No session tasks or tool activity recorded yet.'}
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'refresh', label: 'Refresh' },
      ...(ctx.onKillProcess ? [{ id: 'kill', label: selectedProc ? `Kill PID ${selectedProc.pid}` : 'Kill process', disabled: !selectedProc ? (true as const) : undefined }] : []),
      ...(ctx.busy ? [{ id: 'stopTurn', label: ctx.cancelling ? 'Stopping...' : 'Stop active turn', disabled: ctx.cancelling ? (true as const) : undefined }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      { id: 'inspect', label: 'Live output', primary: true, keys: ['enter'], disabled: !highlighted ? (true as const) : undefined },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = (event.item ? combinedRows.find(row => row.id === event.item) : undefined) ?? highlighted;
      openLiveOutput(target);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => {
        if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, false);
      },
      refresh: () => ctx.onRefreshLiveProcesses?.(),
      kill: () => requestKillSelected(selectedProc),
      stopTurn: ctx.onStopTurn,
      inspect: () => openLiveOutput(highlighted),
    }}>
    {highlighted && <col key="pv" gap="xs">
      {selectedProc && <kv items={[
        { k: 'Process', v: `PID ${selectedProc.pid} (PPID ${selectedProc.ppid}) · ${selectedProc.stat} · ${selectedProc.elapsed}` },
        { k: 'Kind', v: selectedProc.category === 'mcp' ? 'MCP stdio helper daemon' : 'Session command / subprocess' },
        { k: 'Command', v: selectedProc.commandLine },
      ]} />}
      {pvLogPreview && <code wrap>{pvLogPreview}</code>}
      {pvStep && pvSummary && <ToolBody call={pvStep.call} cwd={ctx.options.cwd} showRawInput={pvSummary.showRawInput}
        fullCommand={pvSummary.fullCommand} diffMode={ctx.userPrefs.diffMode}
        pathExists={ctx.pathExists} getBlob={ctx.blobForImage} onInspect={ctx.onOpenInspect} onOpenSplit={ctx.onOpenSplit}
        onCopy={ctx.onCopy} />}
    </col>}
  </picker>;
}

function renderTaskInspectOverlay(
  ctx: PanelRenderContext,
  p: Extract<Panel, { kind: 'task-inspect' }>,
): JSX.Element {
  const tools = ctx.entries.filter((entry): entry is ToolStep => entry.type === 'tool');
  const liveProcs = ctx.liveProcesses ?? [];
  const liveProcByPid = p.pid !== undefined ? liveProcs.find(item => item.pid === p.pid) : undefined;
  const step = p.toolCallId
    ? tools.find(entry => entry.call.toolCallId === p.toolCallId)
    : (liveProcByPid ? matchLiveProcessToToolStep(liveProcByPid, tools, ctx.options.cwd) : undefined);
  const liveProc = liveProcByPid ?? (step ? matchToolStepToLiveProcess(step, liveProcs, ctx.options.cwd) : undefined);

  const stepRunning = !!step && (step.call.status === 'in_progress' || step.call.status === 'pending');
  const isLive = !!liveProc || stepRunning;
  const isMcp = liveProc?.category === 'mcp';
  const summary = step ? summarizeToolCall(step.call, ctx.options.cwd, { includeDiffStats: false }) : undefined;
  const title = summary?.title ?? liveProc?.summary ?? 'Live task output';
  const bgRef = step ? extractBackgroundTaskRef(step, ctx.options.cwd) : undefined;
  const taskLogText = step ? ctx.taskLogs?.get(step.call.toolCallId) : undefined;
  const stepOutputText = step ? (extractToolLiveOutput(step) ?? '') : '';
  const liveOutputText = taskLogText?.trim() ? taskLogText : stepOutputText;
  const detailText = step
    ? buildTaskDetailText(step, ctx.options.cwd, liveProc)
    : liveProc
      ? `PID: ${liveProc.pid}\nPPID: ${liveProc.ppid}\nState: ${liveProc.stat}\nElapsed: ${liveProc.elapsed}\nKind: ${isMcp ? 'MCP stdio helper daemon' : 'Session subprocess'}\nCommand:\n${liveProc.commandLine}`
      : 'This task or process is no longer active.';

  return <overlay key="panel" head={title} {...dockOverlayProps(ctx, ctx.rLayout.inspectSize)}
    icon="timer"
    meta={liveProc
      ? `${isMcp ? 'MCP' : 'LIVE'} PID ${liveProc.pid} · ${liveProc.elapsed}`
      : stepRunning
        ? 'Running · Live output'
        : step?.call.status ?? 'Finished'}
    end={<row gap="xs">
      {renderDockToggleButton(ctx)}
      <button keys={['esc']} variant="quiet" onClick={() => ctx.onOpenPanel({ kind: 'tasks' })}>Back</button>
    </row>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Up/Down/PgUp/PgDn scroll · c copy · k kill process · Esc back to /tasks</span></text>
      <row gap="xs">
        {ctx.onRefreshLiveProcesses && <button size="sm" variant="quiet" onClick={ctx.onRefreshLiveProcesses}>Refresh</button>}
        <button size="sm" variant="quiet" icon="copy" onClick={() => ctx.onCopy(liveOutputText || detailText)}>Copy output</button>
        {liveProc && ctx.onKillProcess && <>
          <button size="sm" variant="danger" icon="stop" onClick={() => ctx.onOpenPanel({
            kind: 'confirm',
            title: `Kill child process PID ${liveProc.pid}?`,
            detail: `Sends SIGTERM to "${liveProc.summary}".`,
            actionLabel: 'Kill process',
            returnTo: p,
            onConfirm: () => ctx.onKillProcess?.(liveProc, false),
          })}>Kill PID {liveProc.pid}</button>
          <button size="sm" variant="danger" onClick={() => ctx.onKillProcess?.(liveProc, true)}>Force SIGKILL</button>
        </>}
        {!liveProc && ctx.busy && <button size="sm" variant="danger" icon="stop" disabled={ctx.cancelling && 'Stopping'} onClick={ctx.onStopTurn}>
          {ctx.cancelling ? 'Stopping...' : 'Stop turn'}
        </button>}
      </row>
    </row>}>
    <scroll key="inspect-scroll" bar="always" stick={isLive ? 'end' : undefined} max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="sm">
        <kv items={[
          ...(summary?.target ? [{ k: 'Command / Target', v: summary.fullCommand ?? summary.target }] : []),
          ...(liveProc ? [{ k: 'Live process', v: `PID ${liveProc.pid} (stat ${liveProc.stat}, elapsed ${liveProc.elapsed})` }] : []),
          ...(bgRef?.taskId ? [{ k: 'Background task', v: bgRef.taskId }] : []),
          ...(bgRef?.logPath ? [{ k: 'Task log', v: bgRef.logPath }] : []),
          ...(step ? [{ k: 'ACP status', v: step.call.status ?? 'unknown' }] : []),
        ]} />
        {isLive && <row gap="xs" align="center">
          <spinner style="starburst" />
          <text><span s={isMcp && !liveOutputText ? 'muted' : 'accent'}>
            {isMcp && !liveOutputText
              ? 'MCP stdio helper daemon (JSON-RPC stdio pipe; no terminal stdout log).'
              : liveOutputText
                ? 'Streaming live output...'
                : 'Process running; waiting for output chunks...'}
          </span></text>
        </row>}
        {liveOutputText
          ? <code wrap>{liveOutputText}</code>
          : <code wrap>{detailText}</code>}
      </col>
    </scroll>
  </overlay>;
}

function renderFollowUpOverlay(
  ctx: PanelRenderContext,
  p: Extract<Panel, { kind: 'followup' }>,
): JSX.Element {
  const closeAction = ctx.onCancelFollowUp ?? ctx.onClosePanel;
  if (p.urlMode) {
    return <overlay key="panel" anchor="center" modal size={ctx.rLayout.panelSize}
      head={p.title}
      icon="info"
      end={<button keys={['esc']} variant="quiet" onClick={closeAction}>Cancel</button>}
      foot={<row gap="xs" justify="between" align="center" wrap>
        <text><span s="muted">Open the link in your browser, then select Done.</span></text>
        <row gap="xs">
          <button size="sm" variant="quiet" icon="copy" onClick={() => ctx.onCopy(p.urlMode!.url)}>Copy URL</button>
          {ctx.onDeclineFollowUp && <button size="sm" variant="quiet" onClick={ctx.onDeclineFollowUp}>Decline</button>}
          <button size="sm" variant="primary" onClick={() => ctx.onSubmitFollowUp?.()}>Done</button>
        </row>
      </row>}>
      <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
        <col gap="sm">
          {p.message && <text wrap="word">{p.message}</text>}
          <kv items={[{ k: 'URL', v: p.urlMode.url }]} />
        </col>
      </scroll>
    </overlay>;
  }

  const st = ctx.followUp;
  const fields = st?.fields ?? [];
  const updateAnswer = (fieldName: string, value: QuestionAnswerValue, fieldIdx: number): void => {
    ctx.onUpdateFollowUp?.(draft => {
      draft.activeFieldIdx = fieldIdx;
      draft.focusedInput = undefined;
      draft.answers[fieldName] = value;
      draft.customDrafts[fieldName] = '';
      draft.error = undefined;
    });
    ctx.onFocus(null);
  };
  const toggleMultiOption = (fieldName: string, optionValue: string, fieldIdx: number): void => {
    ctx.onUpdateFollowUp?.(draft => {
      draft.activeFieldIdx = fieldIdx;
      draft.focusedInput = undefined;
      const prev = Array.isArray(draft.answers[fieldName]) ? [...(draft.answers[fieldName] as string[])] : [];
      const existingIdx = prev.indexOf(optionValue);
      if (existingIdx >= 0) prev.splice(existingIdx, 1);
      else prev.push(optionValue);
      draft.answers[fieldName] = prev;
      draft.error = undefined;
    });
    ctx.onFocus(null);
  };
  const applyInputEdit = (
    draft: FollowUpSessionState,
    cursorKey: string,
    prevText: string,
    event: EditEvent,
  ): string => {
    const cur = draft.draftCursors?.[cursorKey];
    const next = editDraft(
      { text: prevText, cursor: cur?.cursor ?? prevText.length, anchor: cur?.anchor },
      event,
    );
    draft.draftCursors = {
      ...(draft.draftCursors ?? {}),
      [cursorKey]: { cursor: next.cursor, ...(next.anchor !== undefined ? { anchor: next.anchor } : {}) },
    };
    return next.text;
  };

  return <overlay key="panel" anchor="center" modal size={ctx.rLayout.panelSize}
    head={st?.title || p.title}
    icon="help"
    meta={p.source === 'elicitation' ? 'Agent waiting for your response' : 'Reply via next prompt'}
    end={<button keys={['esc']} variant="quiet" onClick={closeAction}>Cancel</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Tab switch · Up/Down choose · Space toggle · Enter submit · Esc cancel</span></text>
      <row gap="xs">
        {p.source === 'elicitation' && ctx.onDeclineFollowUp && (
          <button size="sm" variant="quiet" onClick={ctx.onDeclineFollowUp}>Decline</button>
        )}
        <button size="sm" variant="quiet" onClick={closeAction}>Cancel</button>
        <button size="sm" variant="primary" icon="send" onClick={() => ctx.onSubmitFollowUp?.()}>
          {p.source === 'elicitation' ? 'Submit response' : 'Send answers'}
        </button>
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col key="form" gap="md">
        {(st?.message || p.message) && <text wrap="word">{st?.message || p.message}</text>}
        {fields.map((field, idx) => {
          const val = st?.answers[field.name];
          const isActive = st?.activeFieldIdx === idx;
          return <col key={`field-${field.name}`} gap="xs">
            <text wrap="word">
              <span s="strong">{`${fields.length > 1 ? `${idx + 1}. ` : ''}${field.label}`}</span>
              {field.required ? <span s="warning"> *</span> : ''}
              {isActive && fields.length > 1 ? <span s="muted"> (active)</span> : ''}
            </text>
            {field.description && <text wrap="word"><span s="muted">{field.description}</span></text>}
            {field.kind === 'single-select' && <col key="choices" gap="xs">
              {field.options.map((opt, optIdx) => {
                const chosen = val === opt.value;
                return <button key={`opt-${optIdx}`} size="sm" variant={chosen ? 'primary' : 'default'}
                  icon={chosen ? 'check' : undefined}
                  title={opt.description ?? opt.label}
                  onClick={() => updateAnswer(field.name, opt.value, idx)}>
                  {opt.description ? `${opt.label} - ${opt.description}` : opt.label}
                </button>;
              })}
              {field.allowCustom && <input key={`custom-${field.name}`}
                variant="field"
                aria={`Custom answer for ${field.label}`}
                text={st?.customDrafts[field.name] ?? ''}
                cursor={st?.draftCursors?.[`custom:${field.name}`]?.cursor ?? (st?.customDrafts[field.name] ?? '').length}
                anchor={st?.draftCursors?.[`custom:${field.name}`]?.anchor}
                placeholder="Or type a custom answer..."
                onFocus={event => {
                  ctx.onUpdateFollowUp?.(draft => {
                    draft.activeFieldIdx = idx;
                    draft.focusedInput = 'custom';
                  });
                  ctx.onFocus(event.id);
                }}
                onEdit={event => ctx.onUpdateFollowUp?.(draft => {
                  draft.activeFieldIdx = idx;
                  draft.focusedInput = 'custom';
                  draft.answers[field.name] = '';
                  draft.customDrafts[field.name] = applyInputEdit(
                    draft,
                    `custom:${field.name}`,
                    draft.customDrafts[field.name] ?? '',
                    event,
                  );
                  draft.error = undefined;
                })} />}
            </col>}
            {field.kind === 'multi-select' && <col gap="xs">
              {field.options.map((opt, optIdx) => {
                const checked = Array.isArray(val) && val.includes(opt.value);
                const optCursor = st?.optionCursors?.[field.name] ?? 0;
                const focusedOpt = isActive && optIdx === optCursor;
                return <button key={`mopt-${optIdx}`} size="sm"
                  variant={checked ? 'primary' : focusedOpt ? 'default' : 'quiet'}
                  icon={checked ? 'check' : undefined}
                  title={opt.description ?? opt.label}
                  onClick={() => toggleMultiOption(field.name, opt.value, idx)}>
                  {`${focusedOpt ? '> ' : ''}${checked ? '[x]' : '[ ]'} ${opt.label}${opt.description ? ` - ${opt.description}` : ''}`}
                </button>;
              })}
            </col>}
            {field.kind === 'boolean' && <row gap="xs">
              <button size="sm" variant={val === true ? 'primary' : 'default'} icon={val === true ? 'check' : undefined}
                onClick={() => updateAnswer(field.name, true, idx)}>Yes</button>
              <button size="sm" variant={val === false ? 'primary' : 'default'} icon={val === false ? 'check' : undefined}
                onClick={() => updateAnswer(field.name, false, idx)}>No</button>
            </row>}
            {(field.kind === 'text' || field.kind === 'number' || field.kind === 'integer') && (
              <input key={`input-${field.name}`}
                variant="field"
                aria={field.label}
                text={typeof val === 'string' ? val : ''}
                cursor={st?.draftCursors?.[`answer:${field.name}`]?.cursor ?? (typeof val === 'string' ? val.length : 0)}
                anchor={st?.draftCursors?.[`answer:${field.name}`]?.anchor}
                placeholder={field.kind === 'text' ? 'Type your answer...' : `Enter ${field.kind}...`}
                onFocus={event => {
                  ctx.onUpdateFollowUp?.(draft => {
                    draft.activeFieldIdx = idx;
                    draft.focusedInput = 'answer';
                  });
                  ctx.onFocus(event.id);
                }}
                onEdit={event => ctx.onUpdateFollowUp?.(draft => {
                  draft.activeFieldIdx = idx;
                  draft.focusedInput = 'answer';
                  const prevText = typeof draft.answers[field.name] === 'string' ? (draft.answers[field.name] as string) : '';
                  draft.answers[field.name] = applyInputEdit(draft, `answer:${field.name}`, prevText, event);
                  draft.error = undefined;
                })} />
            )}
          </col>;
        })}
        {p.source === 'prompt' && <col key="note-wrap" gap="xs">
          <text>
            <span s="muted">Additional note (optional)</span>
            {st?.focusedInput === 'note' && <span s="accent"> (active)</span>}
          </text>
          <input key="free-note"
            variant="field"
            aria="Additional note"
            text={st?.freeNote ?? ''}
            cursor={st?.draftCursors?.['free-note']?.cursor ?? (st?.freeNote ?? '').length}
            anchor={st?.draftCursors?.['free-note']?.anchor}
            placeholder="Add extra clarification if needed..."
            onFocus={event => {
              ctx.onUpdateFollowUp?.(draft => { draft.focusedInput = 'note'; });
              ctx.onFocus(event.id);
            }}
            onEdit={event => ctx.onUpdateFollowUp?.(draft => {
              draft.focusedInput = 'note';
              draft.freeNote = applyInputEdit(draft, 'free-note', draft.freeNote, event);
            })} />
        </col>}
        {st?.error && <text wrap="word"><span s="error">{st.error}</span></text>}
      </col>
    </scroll>
  </overlay>;
}

function formatConfigDetail(option: SessionConfigOption | undefined, fallback: string): string {
  if (!option) return fallback;
  const label = configLabel(option);
  const raw = String(option.currentValue);
  return raw && raw !== label ? `${label} (${raw})` : label;
}

function renderQuotaTable(quotaSummary: QuotaSummary, rowPrefix: string): JSX.Element {
  return <table cols={[
    { id: 'group', head: 'Model group', grow: 1, priority: 4 },
    { id: 'limit', head: 'Limit', priority: 2 },
    { id: 'meter', head: 'Quota bar', priority: 3 },
    { id: 'remaining', head: 'Left', align: 'end', mono: true, priority: 4 },
    { id: 'reset', head: 'Reset', mono: true, priority: 4 },
  ]} rows={quotaSummary.rows.map((row, index) => ({
    id: `${rowPrefix}-${index}`,
    cells: {
      group: row.group,
      limit: row.limit,
      meter: { meter: {
        value: row.fraction,
        tone: row.fraction <= 0.15 ? 'error' : row.fraction <= 0.35 ? 'warning' : 'success',
      } },
      remaining: row.remaining,
      reset: formatQuotaResetDisplay(row.reset),
    },
    title: `${row.group}: ${row.limit}, ${row.remaining} remaining, resets ${formatQuotaResetDisplay(row.reset)}`,
  }))} />;
}

/** Render the detailed account, active session, context window, and quota table view inside /usage. */
function renderUsageDetails(
  ctx: PanelRenderContext,
  quotaSummary: QuotaSummary | undefined,
  contextUsage: ReturnType<typeof formatContextUsage>,
): JSX.Element {
  const tier = ctx.metadata.tier;
  const tierLabel = tier
    ? (tier.id && tier.id !== tier.name ? `${tier.name} (${tier.id})` : tier.name)
    : 'Not reported by ACP';
  const connectionState = ctx.disconnected
    ? 'Disconnected'
    : ctx.agent
      ? 'Connected'
      : ctx.agentConnecting
        ? 'Connecting'
        : 'Idle';
  const method = ctx.loginMethod;
  const authMethodLabel = method
    ? `${method.name} (${method.id})`
    : ctx.authenticationKnown
      ? 'Terminal sign-in not advertised'
      : 'Waiting for ACP auth metadata';
  const capabilityList = ctx.agent ? [
    ...(ctx.agent.promptCapabilities?.image ? ['image'] : []),
    ...(ctx.agent.promptCapabilities?.embeddedContext ? ['embeddedContext'] : []),
    ...(ctx.agent.capabilities.listSessions ? ['sessions'] : []),
    ...(ctx.agent.capabilities.loadSession ? ['load'] : []),
    ...(ctx.agent.capabilities.resumeSession ? ['resume'] : []),
    ...(ctx.agent.capabilities.closeSession ? ['close'] : []),
    ...(ctx.agent.capabilities.additionalDirectories ? ['add-dir'] : []),
    ...(ctx.agent.capabilities.appendSystemPrompt ? ['systemPrompt'] : []),
  ] : [];
  const modelOpt = modelOption(ctx.metadata.configOptions);
  const thinkingOpt = thinkingOption(ctx.metadata.configOptions);
  const usage = ctx.metadata.usage;
  const remainingTokens = usage ? Math.max(0, usage.size - usage.used) : undefined;

  return <col gap="md">
    <section head="Account & connection">
      <kv items={[
        { k: 'Subscription tier', v: tierLabel },
        ...(tier?.upgradeUri ? [{ k: 'Upgrade URL', v: tier.upgradeUri }] : []),
        { k: 'Account identity', v: 'Official agy shared auth (email not exposed by ACP)' },
        { k: 'Sign-in method', v: authMethodLabel },
        { k: 'ACP runtime', v: `${ctx.options.executable ?? 'agy'} acp --sandbox (${connectionState})` },
      ]} />
    </section>
    <section head="Active session & runtime">
      <kv items={[
        { k: 'Conversation', v: ctx.activeSessionId ? `${ctx.sessionTitle(ctx.activeSessionId)} (${ctx.activeSessionId})` : 'No active session' },
        { k: 'Model', v: formatConfigDetail(modelOpt, 'Not reported') },
        { k: 'Thinking effort', v: formatConfigDetail(thinkingOpt, 'Default') },
        { k: 'Session mode', v: formatConfigDetail(ctx.modeOption, 'Default') },
        {
          k: 'Workspace',
          v: ctx.options.additionalDirectories?.length
            ? `${ctx.options.cwd} (+${ctx.options.additionalDirectories.length} --add-dir)`
            : ctx.options.cwd,
        },
        { k: 'Capabilities', v: capabilityList.join(', ') || (ctx.agent ? 'Minimal ACP profile' : 'Unavailable') },
      ]} />
    </section>
    <section head="Context & quota breakdown">
      <col gap="sm">
        {usage && contextUsage ? <>
          <meter style="bar" size="sm"
            value={contextUsage.percent / 100}
            thresholds={{ warn: 0.75, bad: 0.9 }}
            label={`Session context: ${contextUsage.summary}`} />
          <kv items={[
            { k: 'Used tokens', v: usage.used.toLocaleString() },
            { k: 'Remaining tokens', v: (remainingTokens ?? 0).toLocaleString() },
            { k: 'Context window', v: usage.size.toLocaleString() },
            ...(usage.cost ? [{ k: 'Session cost', v: `${usage.cost.amount} ${usage.cost.currency}` }] : []),
          ]} />
        </> : <text><span s="muted">No session-context token usage has been reported by ACP yet.</span></text>}
        {quotaSummary ? renderQuotaTable(quotaSummary, 'detail') : ctx.reportText && <md>{ctx.reportText}</md>}
      </col>
    </section>
  </col>;
}

function renderKeysOverlay(ctx: PanelRenderContext): JSX.Element {
  return <overlay key="panel" head="Keyboard shortcuts" icon="key" modal size={ctx.rLayout.panelSize}
    meta="All composer, modal, and transcript controls"
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <section head="Composer & Attachments">
          <kv items={[
            { k: 'Enter', v: 'Send message or queue while busy (Shift+Enter inserts newline)' },
            { k: '/', v: 'Open slash command autocomplete; Tab completes command' },
            { k: '@', v: 'Attach files/dirs (Tab opens folders, Enter attaches, @"..." for spaces, fuzzy/middle match)' },
            { k: 'Ctrl+V / Alt+V', v: 'Paste clipboard image or text inline + chip preview (Ctrl+Shift+V for terminal paste)' },
            { k: 'Ctrl+Z / Ctrl+Y', v: 'Undo / redo draft edits' },
            { k: 'Up / Down', v: 'Step sent prompt history on first/last row (or navigate popups)' },
          ]} />
        </section>
        <section head="Navigation & Quick Panels">
          <kv items={[
            { k: 'Ctrl+K', v: 'Open Commands & Quick Switcher palette' },
            { k: 'Shift+Tab', v: 'Cycle execution mode (default -> accept-edits -> plan)' },
            { k: 'Ctrl+O', v: 'Expand or collapse all reasoning thoughts & tool cards' },
            { k: 'Alt+P', v: 'Expand or collapse pinned plan progress in dock' },
            { k: 'Ctrl+R', v: 'Open conversation Artifact Review panel (/artifact)' },
            { k: 'Ctrl+Tab / Alt+1..6', v: 'Cycle or jump between open session tabs' },
            { k: 'Ctrl+Up / Ctrl+Down', v: 'Jump to previous / next user turn in transcript' },
            { k: 'Ctrl+Shift+Z / Alt+Up', v: 'Jump to the start of the latest assistant reply' },
            { k: 'Ctrl+Home / Ctrl+End', v: 'Scroll to top or bottom of conversation' },
            { k: 'Esc x2 (idle empty)', v: 'Open Turn Outline Navigator (/turns) to jump or reuse prompts' },
            { k: '/fork · /btw · /skills', v: 'Fork session via ACP, ask side question, or browse skills' },
            { k: '/turns · /queue · /cs', v: 'Open Turn Outline, Prompt Queue, or Code Search' },
            { k: 'PageUp / PageDown', v: 'Scroll conversation or active modal overlay' },
            { k: 'Meta+A (or Ctrl+A)', v: 'Select all composer text (toggle Ctrl+A behavior in /settings)' },
            { k: 'Esc', v: 'Step back from sub-panel, dismiss popup, or cancel active turn' },
            { k: 'Ctrl+C / Ctrl+Q / Ctrl+D', v: 'Quit agy-tern safely (Ctrl+D quits on empty composer)' },
          ]} />
        </section>
        <section head="Approvals & Follow-up Modals">
          <kv items={[
            { k: 'Tab / Shift+Tab', v: 'Cycle approval choices or follow-up form fields' },
            { k: 'Ctrl+Y / Ctrl+N', v: 'Allow once / Deny once on active permission request' },
            { k: 'Up / Down & Space', v: 'Navigate options and toggle multi-select items' },
            { k: 'Enter (in modal)', v: 'Submit follow-up response or apply selected choice' },
          ]} />
        </section>
      </col>
    </scroll>
  </overlay>;
}

function renderCommitsOverlay(ctx: PanelRenderContext): JSX.Element {
  const grid = ctx.commitHistory;
  const branchText = ctx.gitBranch ? `Branch ${ctx.gitBranch}` : ctx.workspaceName;
  const recentCommits = grid?.commits.slice(0, 30) ?? [];

  return <overlay key="panel" head="Commit history & activity" icon="branch" modal size={ctx.rLayout.panelSize}
    meta={grid ? `${branchText} · Last ${grid.weeks} weeks` : branchText}
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Up/Down/PgUp/PgDn scroll · r refresh · Click commit to inspect diff</span></text>
      <row gap="xs">
        <button size="sm" variant="quiet" onClick={() => ctx.onOpenPanel({ kind: 'changes' })}>Working tree (/changes)</button>
        {ctx.onRefreshCommits && <button size="sm" variant="primary" disabled={ctx.commitHistoryLoading && 'Loading'}
          onClick={ctx.onRefreshCommits}>Refresh</button>}
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        {ctx.commitHistoryLoading && <spinner label="Reading git commit history" />}
        {grid && <>
          <stats items={[
            {
              label: `Commits (${grid.weeks}w)`,
              value: String(grid.totalCommits),
              sub: `${grid.activeDays} active day(s)`,
              tone: grid.totalCommits > 0 ? 'success' : 'muted',
            },
            {
              label: 'Current streak',
              value: `${grid.currentStreak}d`,
              sub: `Longest: ${grid.longestStreak}d`,
              tone: grid.currentStreak > 0 ? 'accent' : 'neutral',
            },
            {
              label: 'Peak day',
              value: grid.busiestDate ? `${grid.busiestDate.count}` : '0',
              sub: grid.busiestDate ? grid.busiestDate.date : 'No commits in range',
              tone: grid.busiestDate ? 'info' : 'muted',
            },
          ]} />
          <section head="Contribution heatmap">
            <col gap="xs">
              <chart kind="heatmap" size="md" token="success"
                rows={grid.rows}
                cols={grid.cols}
                cells={grid.cells}
                tips={grid.tips}
                summary={`${grid.totalCommits} commits across ${grid.weeks} weeks (${grid.activeDays} active days)`} />
              <text><span s="muted">Squares darken with commit count per day (0 to {grid.maxDailyCommits || 1}); hover any day for date count.</span></text>
            </col>
          </section>
          <section head="Recent commits">
            {recentCommits.length > 0 ? <list max={{ lines: Math.max(5, ctx.rLayout.modalListMaxLines) }}>
              {recentCommits.map(commit => <item key={commit.hash}
                icon="commit"
                label={commit.subject}
                detail={`${commit.shortHash} · ${commit.date} (${commit.relativeTime}) · ${commit.author}`}
                value="Inspect"
                onClick={() => ctx.onInspectCommit?.(commit)} />)}
            </list> : <text><span s="muted">No commits found in this workspace or git repository is uninitialized.</span></text>}
          </section>
        </>}
      </col>
    </scroll>
  </overlay>;
}

function renderContextOverlay(ctx: PanelRenderContext): JSX.Element {
  const usage = ctx.metadata.usage;
  const contextUsage = formatContextUsage(usage);
  const autoCompact = parseAutoCompactOverride(process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE, usage?.size);
  const model = modelOption(ctx.metadata.configOptions);
  const thinking = thinkingOption(ctx.metadata.configOptions);
  const mode = ctx.modeOption;
  const userCount = ctx.entries.filter(e => e.type === 'message' && e.role === 'user').length;
  const agentCount = ctx.entries.filter(e => e.type === 'message' && e.role === 'agent').length;
  const thoughtCount = ctx.entries.filter(e => e.type === 'thought').length;
  const toolCount = ctx.entries.filter(e => e.type === 'tool').length;
  const attached = ctx.attachedCounts ?? { files: 0, dirs: 0, images: 0 };
  const remaining = usage && usage.size > 0 ? Math.max(0, usage.size - usage.used) : undefined;

  return <overlay key="panel" head="Context window & session breakdown" icon="context" {...dockOverlayProps(ctx, ctx.rLayout.panelSize)}
    meta={contextUsage ? contextUsage.summary : 'Waiting for first ACP usage update'}
    end={<row gap="xs">
      {renderDockToggleButton(ctx)}
      <button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>
    </row>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Set AGY_CLI_AUTO_COMPACT_OVERRIDE (e.g. 800K, 0.5M, 80%) before launch to adjust auto-compaction</span></text>
      <row gap="xs">
        <button size="sm" variant="quiet" onClick={() => ctx.onOpenPanel({ kind: 'report', report: 'usage' })}>Usage & Quota</button>
        {ctx.onTriggerCompact && <button size="sm" variant="primary" disabled={ctx.busy || !ctx.agent || ctx.disconnected}
          onClick={ctx.onTriggerCompact}>
          Compact (/compact)
        </button>}
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <section head="Capacity">
          <col gap="sm">
            {contextUsage && usage ? <>
              <meter style="bar" size="md" value={contextUsage.percent / 100}
                thresholds={{ warn: 0.75, bad: 0.9 }}
                label={`${usage.used.toLocaleString()} / ${usage.size.toLocaleString()} tokens (${contextUsage.percent}%)`} />
              {contextUsage.percent >= 75 && <text wrap="word">
                <span s={contextUsage.percent >= 90 ? 'error' : 'warning'}>
                  {contextUsage.percent >= 90
                    ? 'Context window is nearly full (>= 90%). Run Compact (/compact) to free space before the next large turn.'
                    : 'Context window usage is above 75%. Consider running Compact (/compact) soon to keep responses fast.'}
                </span>
              </text>}
              <kv items={[
                { k: 'Used', v: `${usage.used.toLocaleString()} tokens (${contextUsage.percent}%)` },
                { k: 'Window', v: `${usage.size.toLocaleString()} tokens` },
                ...(remaining !== undefined ? [{ k: 'Remaining', v: `${remaining.toLocaleString()} tokens` }] : []),
                { k: 'Auto-compaction threshold', v: autoCompact ? `${autoCompact.label} (AGY_CLI_AUTO_COMPACT_OVERRIDE=${autoCompact.raw})` : 'Model default (override via AGY_CLI_AUTO_COMPACT_OVERRIDE)' },
                ...(usage.cost ? [{ k: 'Session cost', v: `${usage.cost.amount} ${usage.cost.currency}` }] : []),
              ]} />
            </> : <kv items={[
              { k: 'Usage', v: 'Not reported yet by agy ACP (updates after the first turn).' },
              { k: 'Auto-compaction threshold', v: autoCompact ? `${autoCompact.label} (AGY_CLI_AUTO_COMPACT_OVERRIDE=${autoCompact.raw})` : 'Model default' },
            ]} />}
          </col>
        </section>
        <section head="Active Session & Draft">
          <kv items={[
            { k: 'Session', v: `${ctx.sessionTitle(ctx.activeSessionId)} (${ctx.activeSessionId ? ctx.activeSessionId.slice(0, 8) : 'starting'})` },
            { k: 'Workspace', v: ctx.options.cwd },
            ...(model ? [{ k: 'Model', v: configLabel(model) }] : []),
            ...(thinking ? [{ k: 'Thinking effort', v: configLabel(thinking) }] : []),
            ...(mode ? [{ k: 'Mode', v: configLabel(mode) }] : []),
            { k: 'Transcript items', v: `${userCount} prompt(s) · ${agentCount} reply(ies) · ${toolCount} tool(s) · ${thoughtCount} thought(s)` },
            { k: 'Draft attachments', v: `${attached.files} file(s) · ${attached.dirs} dir(s) · ${attached.images} image(s)` },
            ...(ctx.draftBudget && ctx.draftBudget.totalEstimatedTokens > 0
              ? [{ k: 'Estimated next prompt', v: `~${formatCompactTokens(ctx.draftBudget.totalEstimatedTokens)} tokens` }]
              : []),
          ]} />
        </section>
        {ctx.draftBudget && ctx.draftBudget.entries.length > 0 && <section head="Draft Attachment Token Breakdown">
          <kv items={[...ctx.draftBudget.entries]
            .sort((a, b) => b.estimatedTokens - a.estimatedTokens)
            .slice(0, 12)
            .map(entry => ({
              k: `${entry.kind}: ${entry.path.length > 36 ? `...${entry.path.slice(-33)}` : entry.path}`,
              v: `~${formatCompactTokens(entry.estimatedTokens)} tokens${entry.capped ? ' (capped)' : ''}`,
            }))} />
        </section>}
        {ctx.pinnedFiles && ctx.pinnedFiles.length > 0 && <section head={`Sticky Pinned Files (${ctx.pinnedFiles.length})`}>
          <col gap="xs">
            <text><span s="muted">Pinned files stay attached automatically on every turn until unpinned (`/pin-file`).</span></text>
            <row gap="xs" wrap>
              {ctx.pinnedFiles.map(file => <attachment key={`ctx-pin:${file}`} variant="chip"
                name={basename(file)} path={file} meta="Pinned sticky" removable
                onAction={{ remove: () => ctx.onTogglePinFile?.(file) }} />)}
            </row>
          </col>
        </section>}
        {(() => {
          const telemetry = summarizeTurnTelemetry(ctx.turnTelemetry ?? []);
          if (!telemetry) return null;
          return <section head="Turn Latency & Context Telemetry">
            <col gap="sm">
              <stats items={[
                { label: 'Recorded turns', value: String(telemetry.count), tone: 'info' },
                { label: 'Avg turn latency', value: `${telemetry.avgDurationSec}s`, sub: `Peak ${telemetry.maxDurationSec}s`, tone: 'accent' },
                ...(telemetry.avgCharsPerSec !== undefined ? [{ label: 'Avg throughput', value: `${telemetry.avgCharsPerSec} ch/s`, tone: 'success' as const }] : []),
                ...(telemetry.avgFirstTokenSec !== undefined ? [{ label: 'Avg TTFT', value: `${telemetry.avgFirstTokenSec}s`, tone: 'muted' as const }] : []),
              ]} />
              <chart key="turn-latency-chart" kind="bars" size="sm" token="accent" unit="s"
                series={telemetry.durationSeries}
                labels={telemetry.labels}
                summary={`Turn duration across ${telemetry.count} turn(s) (avg ${telemetry.avgDurationSec}s)`} />
              {telemetry.contextSeries.length >= 2 && <chart key="context-growth-chart" kind="line" size="sm" token="info" unit="%"
                min={0} max={100}
                series={telemetry.contextSeries}
                labels={telemetry.labels.slice(-telemetry.contextSeries.length)}
                summary={`Context window utilization (${telemetry.contextSeries[0]}% to ${telemetry.contextSeries[telemetry.contextSeries.length - 1]}%)`} />}
            </col>
          </section>;
        })()}
      </col>
    </scroll>
  </overlay>;
}

function renderRemoteControlOverlay(ctx: PanelRenderContext): JSX.Element {
  const rc = ctx.remoteControl;
  const busyAction = Boolean(ctx.remoteControlLoading || ctx.extLoading);
  return <overlay key="panel" head="Remote Control daemon" icon="link" modal size={ctx.rLayout.panelSize}
    meta={rc ? (rc.active ? `Active${rc.instanceName ? ` · ${rc.instanceName}` : ''}` : rc.statusText) : 'Checking official agy remote-control...'}
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Managed through official `agy remote-control status|start|stop`</span></text>
      <row gap="xs">
        {ctx.onRefreshRemoteControl && <button size="sm" variant="quiet" disabled={busyAction} onClick={ctx.onRefreshRemoteControl}>Refresh</button>}
        {rc?.active
          ? (ctx.onStopRemoteControl && <button size="sm" variant="danger" disabled={busyAction} onClick={ctx.onStopRemoteControl}>Stop daemon</button>)
          : (ctx.onStartRemoteControl && <button size="sm" variant="primary" disabled={busyAction} onClick={ctx.onStartRemoteControl}>Start daemon</button>)}
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        {busyAction && <spinner label="Querying official `agy remote-control`..." />}
        {ctx.panelError && <text wrap="word"><span s="error">{ctx.panelError}</span></text>}
        {rc && <>
          <kv items={[
            { k: 'Daemon status', v: rc.statusText },
            { k: 'Instance name', v: rc.instanceName ?? 'Not assigned yet' },
          ]} />
          <code wrap>{rc.raw}</code>
        </>}
      </col>
    </scroll>
  </overlay>;
}

function renderProfileOverlay(ctx: PanelRenderContext): JSX.Element {
  const saved = ctx.workspaceProfile;
  const liveModel = modelOption(ctx.metadata.configOptions);
  const liveThinking = thinkingOption(ctx.metadata.configOptions);
  const liveMode = ctx.modeOption;
  return <overlay key="panel" head="Workspace profile preset" icon="sliders" modal size={ctx.rLayout.panelSize}
    {...({ lightDismiss: true } as Record<string, unknown>)}
    meta={saved ? `Saved preset (${ctx.workspaceName})` : `No saved preset for ${ctx.workspaceName}`}
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Stored locally in profiles.json (0600, zero credentials). Tip: /profile account email@domain.com</span></text>
      <row gap="xs">
        {saved && ctx.onClearWorkspaceProfile && <button size="sm" variant="danger" onClick={ctx.onClearWorkspaceProfile}>
          Clear profile
        </button>}
        {ctx.onSaveWorkspaceProfile && <button size="sm" variant="primary" onClick={ctx.onSaveWorkspaceProfile}>
          Save current setup
        </button>}
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <section head="Saved Workspace Defaults (Applied on Startup)">
          {saved ? <kv items={[
            { k: 'Workspace', v: ctx.options.cwd },
            ...(saved.model ? [{ k: 'Model', v: saved.model }] : []),
            ...(saved.thinking ? [{ k: 'Thinking effort', v: saved.thinking }] : []),
            ...(saved.mode ? [{ k: 'Mode', v: saved.mode }] : []),
            ...(saved.agentName ? [{ k: 'Agent profile', v: saved.agentName }] : []),
            ...(saved.additionalDirectories?.length ? [{ k: 'Extra dirs (--add-dir)', v: saved.additionalDirectories.join(', ') }] : []),
            ...(saved.accountHint ? [{ k: 'Plugin account hint (AGY_ACCOUNT)', v: saved.accountHint }] : []),
            { k: 'Updated', v: saved.updatedAt },
          ]} /> : <text wrap="word"><span s="muted">
            No preset saved for this folder yet. Click Save current setup (or run /profile save) to remember the active model, effort, mode, and --add-dir roots for this workspace. Explicit CLI flags always override saved presets.
          </span></text>}
        </section>
        <section head="Current Live Session">
          <kv items={[
            { k: 'Model', v: liveModel ? `${configLabel(liveModel)} (${liveModel.currentValue})` : 'Not reported' },
            { k: 'Thinking effort', v: liveThinking ? `${configLabel(liveThinking)} (${liveThinking.currentValue})` : 'Not reported' },
            { k: 'Mode', v: liveMode ? `${configLabel(liveMode)} (${liveMode.currentValue})` : 'Not reported' },
            { k: 'Agent profile', v: ctx.options.agentName ?? 'Default' },
            { k: 'Extra dirs', v: ctx.options.additionalDirectories?.length ? ctx.options.additionalDirectories.join(', ') : 'None' },
          ]} />
        </section>
      </col>
    </scroll>
  </overlay>;
}

function renderDocReviewOverlay(ctx: PanelRenderContext): JSX.Element {
  const doc = ctx.docReview;
  if (!doc) {
    return <overlay key="panel" head="Document review" {...dockOverlayProps(ctx, ctx.rLayout.inspectSize)}
      icon="file"
      end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}>
      <text><span s="muted">No document loaded for review.</span></text>
    </overlay>;
  }
  const canUseNativeDoc = !ctx.supportedKinds || ctx.supportedKinds.size === 0 || ctx.supportedKinds.has('doc');
  const edited = doc.text !== doc.originalText;
  const commentCount = doc.comments.length;
  const metaParts = [
    ...(doc.sourcePath ? [doc.sourcePath] : []),
    ...(commentCount ? [`${commentCount} comment${commentCount === 1 ? '' : 's'}`] : ['Select text to add margin comments']),
    ...(edited ? ['Edited'] : []),
  ];
  const hasFeedback = commentCount > 0 || edited;

  return <overlay key="panel" head={doc.title} {...dockOverlayProps(ctx, ctx.rLayout.inspectSize)}
    icon="file"
    meta={metaParts.join(' · ')}
    end={<row gap="xs">
      {renderDockToggleButton(ctx)}
      <button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>
    </row>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">
        {canUseNativeDoc
          ? 'Select prose to add margin comments, or toggle edit mode inside the document · Esc closes'
          : 'This Tern version does not advertise native doc editing; viewing read-only Markdown'}
      </span></text>
      <row gap="xs">
        <button size="sm" variant="quiet" icon="copy" onClick={() => ctx.onCopy(doc.text)}>Copy Markdown</button>
        {ctx.onSendDocReview && <button size="sm" variant="default"
          onClick={() => ctx.onSendDocReview?.('draft')}>
          Load into draft
        </button>}
        {ctx.onSendDocReview && <button size="sm" variant="primary"
          disabled={(!hasFeedback || ctx.busy || !ctx.agent || ctx.disconnected) && (ctx.busy ? 'Wait for active turn' : !hasFeedback ? 'Add a comment or edit first' : 'Connect to Antigravity first')}
          onClick={() => ctx.onSendDocReview?.('send')}>
          {commentCount ? `Send ${commentCount} comment${commentCount === 1 ? '' : 's'} to Antigravity` : 'Send revisions'}
        </button>}
      </row>
    </row>}>
    <scroll key="doc-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      {canUseNativeDoc
        ? <TernDoc key="doc-view"
          text={doc.text}
          edit
          comment
          comments={doc.comments}
          label={doc.title}
          onChange={event => ctx.onApplyDocEvent?.(event.raw)} />
        : <md>{doc.text}</md>}
    </scroll>
  </overlay>;
}

function renderWorktreesPicker(ctx: PanelRenderContext): JSX.Element {
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const list = ctx.worktrees ?? [];
  const filtered = list.filter(item => !query || `${item.branch ?? ''} ${item.path} ${item.head}`.toLowerCase().includes(query));
  const order = filtered.map(item => item.path);
  const selectedPath = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(item => item.path === selectedPath);
  const currentRoot = resolve(ctx.options.cwd);

  const items: PickerItem[] = filtered.map(entry => {
    const isActive = entry.path === currentRoot || currentRoot.startsWith(`${entry.path}/`);
    return {
      id: entry.path,
      label: entry.branch ?? (entry.detached ? `detached@${entry.head.slice(0, 7)}` : basename(entry.path)),
      detail: entry.path,
      badges: [
        ...(isActive ? [{ text: 'Active', tone: 'success' as const }] : []),
        ...(entry.isMain ? [{ text: 'Main', tone: 'info' as const }] : []),
        ...(entry.locked ? [{ text: 'Locked', tone: 'warning' as const }] : []),
        ...(entry.prunable ? [{ text: 'Prunable', tone: 'error' as const }] : []),
      ],
      node: 'pv',
    };
  });

  const canRemove = Boolean(highlighted && !highlighted.isMain && highlighted.path !== currentRoot && ctx.onRemoveWorktree);
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Git worktrees (parallel sessions)" icon="branch"
    subtitle="Launch isolated parallel agy-tern agents per branch without workspace file conflicts"
    placeholder="Filter worktrees by branch or path..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    order={order} items={items} selected={selectedPath}
    state={ctx.worktreesLoading ? 'loading' : 'ready'}
    empty="No git worktrees found (are you inside a git repository?)."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'new', label: 'New worktree' },
      ...(highlighted && ctx.onOpenWorktreePane ? [
        { id: 'split', label: 'Open in split' },
        { id: 'tab', label: 'Open in tab', primary: true, keys: ['enter'] },
      ] : []),
      ...(canRemove ? [{ id: 'remove', label: 'Remove' }] : []),
      { id: 'refresh', label: 'Refresh' },
      { id: 'close', label: 'Close', keys: ['esc'] },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = filtered.find(item => item.path === event.item) ?? highlighted;
      if (target) ctx.onOpenWorktreePane?.(target.path, 'tab');
    }}
    onAction={{
      new: () => ctx.onOpenPanel({ kind: 'worktree-new' }),
      tab: () => { if (highlighted) ctx.onOpenWorktreePane?.(highlighted.path, 'tab'); },
      split: () => { if (highlighted) ctx.onOpenWorktreePane?.(highlighted.path, 'right'); },
      remove: () => { if (highlighted && canRemove) ctx.onRemoveWorktree?.(highlighted); },
      refresh: () => ctx.onRefreshWorktrees?.(),
      close: ctx.onClosePanel,
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Branch', v: highlighted.branch ?? (highlighted.detached ? 'Detached HEAD' : '(bare)') },
        { k: 'Path', v: highlighted.path },
        { k: 'Commit', v: highlighted.head.slice(0, 12) || 'unknown' },
        { k: 'Role', v: highlighted.isMain ? 'Main repository checkout' : 'Linked worktree' },
      ]} />
    </col>}
  </picker>;
}

function renderRewindPicker(ctx: PanelRenderContext): JSX.Element {
  const query = ctx.panelDraft.text.trim().toLowerCase();
  const ordered = [...(ctx.checkpoints ?? [])].reverse();
  const filtered = ordered.filter(item =>
    !query || `#${item.turnNumber} ${item.promptPreview} ${item.branch ?? ''} ${item.treeHash}`.toLowerCase().includes(query));
  const order = filtered.map(item => item.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(item => item.id === selectedId);
  if (highlighted && ctx.onLoadCheckpointDiff) {
    const cached = ctx.checkpointDiffCache?.get(highlighted.id);
    if (!cached) {
      const target = highlighted;
      queueMicrotask(() => ctx.onLoadCheckpointDiff?.(target));
    }
  }
  const activeDiff = highlighted ? ctx.checkpointDiffCache?.get(highlighted.id) : undefined;
  const changedCount = activeDiff?.summary?.changedFiles.length ?? 0;

  const items: PickerItem[] = filtered.map(ckpt => {
    const timeStr = new Date(ckpt.createdAt).toTimeString().slice(0, 8);
    return {
      id: ckpt.id,
      label: `Turn #${ckpt.turnNumber}: ${ckpt.promptPreview}`,
      detail: `${timeStr} · ${ckpt.branch ?? 'detached'} @ ${ckpt.headShort} · tree ${ckpt.treeHash.slice(0, 8)}`,
      badges: [{ text: `#${ckpt.turnNumber}`, tone: 'info' as const }],
      node: 'pv',
    };
  });

  return <picker key="picker" size={ctx.rLayout.panelSize} title="Turn checkpoints (/rewind)" icon="history"
    subtitle="Lightweight git write-tree snapshots captured before each turn (never touches git stash or index)"
    placeholder="Filter checkpoints by turn #, prompt, or branch..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    order={order} items={items} selected={selectedId}
    state="ready"
    empty="No git checkpoints captured yet. Submit a turn inside a git repo or click Capture now."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      ...(ctx.onCaptureManualCheckpoint ? [{ id: 'capture', label: 'Capture now' }] : []),
      ...(highlighted && activeDiff?.summary?.diffText ? [{ id: 'inspect', label: 'Inspect diff' }] : []),
      ...(highlighted && ctx.onRestoreCheckpoint ? [{
        id: 'restore',
        label: changedCount > 0 ? `Restore (${changedCount} files)` : 'Restore',
        primary: true,
        keys: ['enter'],
        disabled: (ctx.busy || changedCount === 0) ? (true as const) : undefined,
      }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = filtered.find(item => item.id === event.item) ?? highlighted;
      if (target && !ctx.busy) ctx.onRestoreCheckpoint?.(target);
    }}
    onAction={{
      capture: () => ctx.onCaptureManualCheckpoint?.(),
      inspect: () => {
        if (highlighted && activeDiff?.summary?.diffText) {
          ctx.onOpenInspect(
            `Checkpoint #${highlighted.turnNumber} diff`,
            { type: 'file', path: `checkpoint-${highlighted.turnNumber}.diff`, content: activeDiff.summary.diffText },
            `${changedCount} changed file(s) since Turn #${highlighted.turnNumber}`,
          );
        }
      },
      restore: () => { if (highlighted && !ctx.busy) ctx.onRestoreCheckpoint?.(highlighted); },
      close: ctx.onClosePanel,
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Checkpoint', v: `Turn #${highlighted.turnNumber} (${highlighted.treeHash.slice(0, 12)})` },
        { k: 'Prompt', v: highlighted.promptPreview },
        {
          k: 'Files changed since checkpoint',
          v: !activeDiff || activeDiff.status === 'loading'
            ? 'Computing git diff...'
            : activeDiff.error
              ? `Error: ${activeDiff.error}`
              : changedCount === 0
                ? 'Working tree matches this checkpoint (0 tracked changes)'
                : `${changedCount} file(s): ${activeDiff.summary!.changedFiles.slice(0, 6).join(', ')}${changedCount > 6 ? `, +${changedCount - 6} more` : ''}`,
        },
      ]} />
    </col>}
  </picker>;
}

function renderOrchestratorOverlay(ctx: PanelRenderContext): JSX.Element {
  const choices = buildOrchestratorChoices(ctx.metadata.availableModels);
  const currentPlanner = parseModelLabelAndEffort(ctx.agySettings?.orchestrator?.planner ?? DEFAULT_ORCHESTRATOR_PLANNER);
  const currentExecutor = parseModelLabelAndEffort(ctx.agySettings?.orchestrator?.executor ?? DEFAULT_ORCHESTRATOR_EXECUTOR);
  const plannerFamily = choices.planners.find(f => f.base === currentPlanner.base) ?? choices.planners[0]!;
  const executorFamily = choices.executors.find(f => f.base === currentExecutor.base) ?? choices.executors[0]!;
  const plannerEffort = plannerFamily.efforts.find(e => e.toLowerCase() === (currentPlanner.effort ?? '').toLowerCase()) ?? plannerFamily.defaultEffort;
  const executorEffort = executorFamily.efforts.find(e => e.toLowerCase() === (currentExecutor.effort ?? '').toLowerCase()) ?? executorFamily.defaultEffort;
  const fullPlanner = formatOrchestratorModelLabel(plannerFamily.base, plannerEffort);
  const fullExecutor = formatOrchestratorModelLabel(executorFamily.base, executorEffort);
  const focusedRow = ctx.panelSelection % 4;

  const applyPatch = (nextPlanner = fullPlanner, nextExecutor = fullExecutor, activate = false): void => {
    ctx.onUpdateOrchestratorSettings?.({ planner: nextPlanner, executor: nextExecutor }, activate);
  };

  return <overlay key="panel" head="Orchestrator Planner & Executor" icon="model" modal size={ctx.rLayout.panelSize}
    meta="Saved under orchestrator in ~/.gemini/antigravity-cli/settings.json"
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Back</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Up/Down focuses row · Left/Right changes choice · Enter switches to Orchestrator</span></text>
      <row gap="xs">
        <button size="sm" variant="quiet" onClick={() => applyPatch(DEFAULT_ORCHESTRATOR_PLANNER, DEFAULT_ORCHESTRATOR_EXECUTOR)}>
          Reset defaults
        </button>
        <button size="sm" variant="primary" disabled={ctx.busy || ctx.changingConfig || ctx.disconnected}
          onClick={() => applyPatch(fullPlanner, fullExecutor, true)}>
          Use Orchestrator in session
        </button>
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <section head={`Planner model${focusedRow === 0 ? ' (focused)' : ''}`}>
          <row gap="xs" wrap>
            {choices.planners.map(fam => {
              const active = fam.base === plannerFamily.base;
              const nextEffort = fam.efforts.includes(plannerEffort) ? plannerEffort : fam.defaultEffort;
              return <button key={`pl-${fam.base}`} size="sm" variant={active ? 'primary' : 'default'}
                on={active}
                onClick={() => applyPatch(formatOrchestratorModelLabel(fam.base, nextEffort), fullExecutor)}>
                {fam.base}
              </button>;
            })}
          </row>
        </section>
        <section head={`Planner effort${focusedRow === 1 ? ' (focused)' : ''}`}>
          <row gap="xs" wrap>
            {plannerFamily.efforts.map(eff => {
              const active = eff === plannerEffort;
              return <button key={`pe-${eff}`} size="sm" variant={active ? 'primary' : 'default'}
                on={active}
                onClick={() => applyPatch(formatOrchestratorModelLabel(plannerFamily.base, eff), fullExecutor)}>
                {eff}
              </button>;
            })}
          </row>
        </section>
        <section head={`Executor model${focusedRow === 2 ? ' (focused)' : ''}`}>
          <row gap="xs" wrap>
            {choices.executors.map(fam => {
              const active = fam.base === executorFamily.base;
              const nextEffort = fam.efforts.includes(executorEffort) ? executorEffort : fam.defaultEffort;
              return <button key={`ex-${fam.base}`} size="sm" variant={active ? 'primary' : 'default'}
                on={active}
                onClick={() => applyPatch(fullPlanner, formatOrchestratorModelLabel(fam.base, nextEffort))}>
                {fam.base}
              </button>;
            })}
          </row>
        </section>
        <section head={`Executor effort${focusedRow === 3 ? ' (focused)' : ''}`}>
          <row gap="xs" wrap>
            {executorFamily.efforts.map(eff => {
              const active = eff === executorEffort;
              return <button key={`ee-${eff}`} size="sm" variant={active ? 'primary' : 'default'}
                on={active}
                onClick={() => applyPatch(fullPlanner, formatOrchestratorModelLabel(executorFamily.base, eff))}>
                {eff}
              </button>;
            })}
          </row>
        </section>
        <kv items={[
          { k: 'settings.json planner', v: fullPlanner },
          { k: 'settings.json executor', v: fullExecutor },
        ]} />
      </col>
    </scroll>
  </overlay>;
}

function renderSkillsPicker(ctx: PanelRenderContext): JSX.Element {
  const skills = ctx.skillsList ?? [];
  const allVisible = filterSkillsList(skills, 'all', ctx.panelDraft.text);
  const filtered = filterSkillsList(skills, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(s => s.name);
  const selectedName = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(s => s.name === selectedName);
  const items: PickerItem[] = filtered.map(skill => ({
    id: skill.name,
    label: `/${skill.name}`,
    detail: skill.description || skill.filePath,
    badges: [
      { text: skill.scope, tone: skill.scope === 'workspace' ? 'accent' as const : skill.scope === 'plugin' ? 'info' as const : 'neutral' as const },
      ...(skill.pluginName ? [{ text: skill.pluginName, tone: 'muted' as const }] : []),
    ],
    node: 'pv',
  }));
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Agent Skills (/skills)" icon="compass"
    subtitle="Loaded progressive-disclosure skills across workspace, global, plugin, and built-in scopes"
    placeholder="Search skills by name or description..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All', count: allVisible.length },
      { id: 'workspace', label: 'Workspace', count: allVisible.filter(s => s.scope === 'workspace').length },
      { id: 'global', label: 'Global', count: allVisible.filter(s => s.scope === 'global').length },
      { id: 'plugin', label: 'Plugins', count: allVisible.filter(s => s.scope === 'plugin').length },
      { id: 'builtin', label: 'Built-in', count: allVisible.filter(s => s.scope === 'builtin').length },
    ]}
    tab={ctx.pickerTab} order={order} items={items} selected={selectedName}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    message={ctx.extLoading ? 'Scanning installed skills...' : (ctx.panelError || undefined)}
    empty="No skills found matching your filter."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      ...(ctx.onRefreshSkills ? [{ id: 'refresh', label: 'Reload' }] : []),
      ...(highlighted ? [{ id: 'inspect', label: 'Inspect SKILL.md' }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      ...(highlighted ? [{ id: 'insert', label: `Use /${highlighted.name}`, primary: true, keys: ['enter'] }] : []),
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = filtered.find(s => s.name === event.item) ?? highlighted;
      if (!target) return;
      ctx.onClosePanel();
      ctx.onSetDraft({ text: `/${target.name} `, cursor: target.name.length + 2 });
      ctx.onFocus('dock.draft');
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => { if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true); },
      refresh: () => ctx.onRefreshSkills?.(),
      inspect: () => {
        if (!highlighted) return;
        if (ctx.onInspectExternalTextFile) ctx.onInspectExternalTextFile(`Skill: /${highlighted.name}`, highlighted.filePath);
        else ctx.onInspectGitFile(highlighted.filePath);
      },
      insert: () => {
        if (!highlighted) return;
        ctx.onClosePanel();
        ctx.onSetDraft({ text: `/${highlighted.name} `, cursor: highlighted.name.length + 2 });
        ctx.onFocus('dock.draft');
      },
    }}>
    {highlighted && <kv key="pv" items={[
      { k: 'Skill', v: `/${highlighted.name}` },
      { k: 'Scope', v: highlighted.pluginName ? `${highlighted.scope} (${highlighted.pluginName})` : highlighted.scope },
      { k: 'Path', v: formatPathLabel(highlighted.filePath, ctx.options.cwd) },
      ...(highlighted.description ? [{ k: 'Description', v: highlighted.description }] : []),
    ]} />}
  </picker>;
}

function renderHooksPicker(ctx: PanelRenderContext): JSX.Element {
  const hooks = ctx.hooksList ?? [];
  const allVisible = filterHooksList(hooks, 'all', ctx.panelDraft.text);
  const filtered = filterHooksList(hooks, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(h => h.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(h => h.id === selectedId);
  const items: PickerItem[] = filtered.map(hook => ({
    id: hook.id,
    label: `${hook.event} (${hook.matcher})`,
    detail: hook.command,
    badges: [
      { text: hook.scope, tone: hook.scope === 'workspace' ? 'accent' as const : hook.scope === 'plugin' ? 'info' as const : 'neutral' as const },
      ...(hook.pluginName ? [{ text: hook.pluginName, tone: 'muted' as const }] : []),
    ],
    node: 'pv',
  }));
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Lifecycle hooks (/hooks)" icon="settings"
    subtitle="Configured PreToolUse, PostToolUse, SessionStart, and Stop script hooks from hooks.json"
    placeholder="Search hooks by event, matcher, or command..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All', count: allVisible.length },
      { id: 'workspace', label: 'Workspace', count: allVisible.filter(h => h.scope === 'workspace').length },
      { id: 'global', label: 'Global', count: allVisible.filter(h => h.scope === 'global').length },
      { id: 'plugin', label: 'Plugins', count: allVisible.filter(h => h.scope === 'plugin').length },
    ]}
    tab={ctx.pickerTab} order={order} items={items} selected={selectedId}
    state={ctx.extLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    empty="No hooks configured in workspace, ~/.gemini/config/hooks.json, or plugins."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      ...(ctx.onRefreshHooks ? [{ id: 'refresh', label: 'Refresh' }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      ...(highlighted ? [{ id: 'inspect', label: 'Inspect hooks.json', primary: true, keys: ['enter'] }] : []),
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = filtered.find(h => h.id === event.item) ?? highlighted;
      if (!target) return;
      if (ctx.onInspectExternalTextFile) ctx.onInspectExternalTextFile(`Hooks: ${target.event}`, target.sourcePath);
      else ctx.onInspectGitFile(target.sourcePath);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => { if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true); },
      refresh: () => ctx.onRefreshHooks?.(),
      inspect: () => {
        if (!highlighted) return;
        if (ctx.onInspectExternalTextFile) ctx.onInspectExternalTextFile(`Hooks: ${highlighted.event}`, highlighted.sourcePath);
        else ctx.onInspectGitFile(highlighted.sourcePath);
      },
    }}>
    {highlighted && <kv key="pv" items={[
      { k: 'Event', v: highlighted.event },
      { k: 'Matcher', v: highlighted.matcher },
      { k: 'Command', v: highlighted.command },
      { k: 'Scope', v: highlighted.pluginName ? `${highlighted.scope} (${highlighted.pluginName})` : highlighted.scope },
      ...(highlighted.timeout !== undefined ? [{ k: 'Timeout', v: `${highlighted.timeout}s` }] : []),
      { k: 'Source', v: formatPathLabel(highlighted.sourcePath, ctx.options.cwd) },
    ]} />}
  </picker>;
}

function renderArtifactsPicker(ctx: PanelRenderContext): JSX.Element {
  const artifacts = ctx.artifactsList ?? [];
  const allVisible = filterArtifactsList(artifacts, 'all', ctx.panelDraft.text);
  const filtered = filterArtifactsList(artifacts, ctx.pickerTab, ctx.panelDraft.text);
  const order = filtered.map(a => a.path);
  const selectedPath = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = filtered.find(a => a.path === selectedPath);
  const items: PickerItem[] = filtered.map(art => ({
    id: art.path,
    label: art.name,
    detail: `${art.kind} · ${Math.max(1, Math.round(art.sizeBytes / 1024))} KB`,
    badges: [{ text: art.kind, tone: art.kind === 'markdown' ? 'accent' as const : art.kind === 'image' ? 'info' as const : 'neutral' as const }],
    node: 'pv',
  }));
  const openSelected = (target: SessionArtifactEntry | undefined): void => {
    if (!target) return;
    if (ctx.onOpenArtifact) {
      ctx.onOpenArtifact(target);
      return;
    }
    if (ctx.onInspectExternalTextFile) {
      ctx.onInspectExternalTextFile(target.name, target.path);
    } else {
      ctx.onInspectGitFile(target.path);
    }
  };
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Artifacts (/artifact)" icon="file"
    subtitle={`Conversation artifacts for session ${ctx.activeSessionId ? ctx.activeSessionId.slice(0, 8) : 'active'}`}
    placeholder="Filter artifacts by name..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    tabs={[
      { id: 'all', label: 'All', count: allVisible.length },
      { id: 'docs', label: 'Docs', count: allVisible.filter(a => a.kind !== 'image').length },
      { id: 'images', label: 'Images', count: allVisible.filter(a => a.kind === 'image').length },
    ]}
    tab={ctx.pickerTab} order={order} items={items} selected={selectedPath}
    state={ctx.extLoading ? 'loading' : 'ready'}
    empty="No conversation artifacts saved yet for this session."
    preview={highlighted ? 'below' : 'none'}
    actions={[
      ...(ctx.onRefreshArtifacts ? [{ id: 'refresh', label: 'Refresh' }] : []),
      ...(highlighted ? [{ id: 'copy', label: 'Copy path' }] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      ...(highlighted ? [{
        id: 'open',
        label: highlighted.kind === 'markdown' ? 'Review in /doc' : 'Inspect',
        primary: true,
        keys: ['enter'],
      }] : []),
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = filtered.find(a => a.path === event.item) ?? highlighted;
      openSelected(target);
    }}
    onAction={{
      close: ctx.onClosePanel,
      tab: event => { if (typeof event.value === 'string') ctx.onSetPickerTab(event.value, true); },
      refresh: () => ctx.onRefreshArtifacts?.(),
      copy: () => { if (highlighted) ctx.onCopy(highlighted.path); },
      open: () => openSelected(highlighted),
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'Artifact', v: highlighted.name },
        { k: 'Kind', v: highlighted.kind },
        { k: 'Size', v: `${highlighted.sizeBytes.toLocaleString()} bytes` },
        { k: 'Modified', v: new Date(highlighted.updatedAtMs).toISOString().slice(0, 19).replace('T', ' ') },
        { k: 'Path', v: formatPathLabel(highlighted.path, ctx.options.cwd) },
      ]} />
      {highlighted.kind === 'image' && <col align="center"><media path={highlighted.path} /></col>}
    </col>}
  </picker>;
}

function renderCodeSearchPicker(ctx: PanelRenderContext): JSX.Element {
  const matches = ctx.codeSearchMatches ?? [];
  const order = matches.map(m => m.id);
  const selectedId = order.includes(ctx.pickerSelected) ? ctx.pickerSelected : (order[0] ?? '');
  const highlighted = matches.find(m => m.id === selectedId);
  const items: PickerItem[] = matches.map(match => ({
    id: match.id,
    label: `${match.path}:${match.line}`,
    detail: match.preview,
    node: 'pv',
  }));
  return <picker key="picker" size={ctx.rLayout.panelSize} title="Code search (/codesearch)" icon="file"
    subtitle="Search workspace source files (type at least 2 characters)"
    placeholder="Search code across workspace..."
    query={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} onEdit={ctx.onEditPanelDraft}
    order={order} items={items} selected={selectedId}
    state={ctx.codeSearchLoading ? 'loading' : ctx.panelError ? 'error' : 'ready'}
    empty={ctx.panelDraft.text.trim().length < 2 ? 'Type at least 2 characters to search code.' : 'No matching lines found.'}
    preview={highlighted ? 'below' : 'none'}
    actions={[
      { id: 'find', label: 'Transcript search (/find)' },
      ...(highlighted ? [
        { id: 'attach', label: 'Attach' },
        { id: 'split', label: 'Open in split' },
      ] : []),
      { id: 'close', label: 'Close', keys: ['esc'] },
      ...(highlighted ? [{ id: 'inspect', label: 'Inspect file', primary: true, keys: ['enter'] }] : []),
    ]}
    onSelect={event => ctx.onSetPickerSelected(event.item)}
    onActivate={event => {
      const target = matches.find(m => m.id === event.item) ?? highlighted;
      if (target) ctx.onInspectGitFile(target.path);
    }}
    onAction={{
      find: () => ctx.onOpenPanel({ kind: 'find' }),
      close: ctx.onClosePanel,
      attach: () => { if (highlighted) { ctx.onClosePanel(); ctx.onAttachFile(highlighted.path); } },
      split: () => { if (highlighted) ctx.onOpenSplit(highlighted.path, highlighted.line); },
      inspect: () => { if (highlighted) ctx.onInspectGitFile(highlighted.path); },
    }}>
    {highlighted && <col key="pv" gap="xs">
      <kv items={[
        { k: 'File', v: highlighted.path },
        { k: 'Location', v: `Line ${highlighted.line}, Column ${highlighted.col}` },
      ]} />
      <code wrap>{highlighted.preview}</code>
    </col>}
  </picker>;
}

function renderBtwOverlay(ctx: PanelRenderContext, state: { question: string; answer: string; loading: boolean; error?: string }): JSX.Element {
  return <overlay key="panel" head="Side question (/btw)" icon="chat" modal size={ctx.rLayout.panelSize}
    meta={state.loading ? 'Asking Antigravity in the background...' : state.error ? 'Side request failed' : 'Complete (does not interrupt main session)'}
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Copy anytime with /copy btw · Main session untouched</span></text>
      <row gap="xs">
        {state.loading && ctx.onStopBtw && <button size="sm" variant="danger" onClick={ctx.onStopBtw}>Stop</button>}
        {!state.loading && state.answer && <>
          <button size="sm" variant="quiet" icon="copy" onClick={() => ctx.onCopy(state.answer)}>Copy answer</button>
          {ctx.onInsertBtwAnswer && <button size="sm" variant="default" onClick={() => ctx.onInsertBtwAnswer?.(state.answer)}>
            Insert in draft
          </button>}
        </>}
      </row>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <card head="Question" icon="chat">
          <text wrap="word">{state.question}</text>
        </card>
        {state.loading && <spinner label="Running side query (`agy -p`)..." />}
        {state.error && <text wrap="word"><span s="error">{state.error}</span></text>}
        {state.answer && <md>{state.answer}</md>}
      </col>
    </scroll>
  </overlay>;
}

function renderAddDirOverlay(ctx: PanelRenderContext): JSX.Element {
  const extraDirs = ctx.options.additionalDirectories ?? [];
  return <overlay key="panel" head="Workspace directories (--add-dir)" icon="folder" modal size={ctx.rLayout.panelSize}
    meta={`${1 + extraDirs.length} active root(s)`}
    end={<button keys={['esc']} variant="quiet" onClick={ctx.onClosePanel}>Close</button>}
    foot={<row gap="xs" justify="between" align="center" wrap>
      <text><span s="muted">Adding a directory reconnects ACP while keeping the active conversation</span></text>
      <button size="sm" variant="primary" keys={['enter']}
        disabled={!ctx.panelDraft.text.trim() || ctx.busy || !ctx.onAddExtraDirectory}
        onClick={() => ctx.onAddExtraDirectory?.(ctx.panelDraft.text.trim())}>
        Add directory
      </button>
    </row>}>
    <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
      <col gap="md">
        <input key="query" aria="Directory path to add" text={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor}
          anchor={ctx.panelDraft.anchor}
          placeholder="e.g. ../shared-lib or /abs/path/to/repo"
          onFocus={() => ctx.onFocus('layer.panel.query')}
          onEdit={ctx.onEditPanelDraft} />
        {ctx.panelError && <text wrap="word"><span s="error">{ctx.panelError}</span></text>}
        <section head="Active Roots">
          <kv items={[
            { k: 'Primary cwd', v: ctx.options.cwd },
            ...extraDirs.map((dir, i) => ({ k: `Extra #${i + 1}`, v: dir })),
          ]} />
        </section>
      </col>
    </scroll>
  </overlay>;
}

/** Render the active modal picker, prefs window, report overlay, or inspector dialog. */
export function renderActivePanel(ctx: PanelRenderContext): JSX.Element {
  const currentPanel = ctx.panel;
  if (currentPanel.kind === 'settings') return renderPrefsPanel(ctx);
  if (currentPanel.kind === 'orchestrator') return renderOrchestratorOverlay(ctx);
  if (currentPanel.kind === 'doc-review') return renderDocReviewOverlay(ctx);
  if (currentPanel.kind === 'worktrees') return renderWorktreesPicker(ctx);
  if (currentPanel.kind === 'rewind') return renderRewindPicker(ctx);
  if (currentPanel.kind === 'followup') return renderFollowUpOverlay(ctx, currentPanel);
  if (currentPanel.kind === 'keys') return renderKeysOverlay(ctx);
  if (currentPanel.kind === 'commits') return renderCommitsOverlay(ctx);
  if (currentPanel.kind === 'context') return renderContextOverlay(ctx);
  if (currentPanel.kind === 'remote-control') return renderRemoteControlOverlay(ctx);
  if (currentPanel.kind === 'profile') return renderProfileOverlay(ctx);
  if (currentPanel.kind === 'skills') return renderSkillsPicker(ctx);
  if (currentPanel.kind === 'hooks') return renderHooksPicker(ctx);
  if (currentPanel.kind === 'artifacts') return renderArtifactsPicker(ctx);
  if (currentPanel.kind === 'codesearch') return renderCodeSearchPicker(ctx);
  if (currentPanel.kind === 'btw') return renderBtwOverlay(ctx, currentPanel);
  if (currentPanel.kind === 'add-dir') return renderAddDirOverlay(ctx);
  const config = currentPanel.kind === 'config' ? ctx.metadata.configOptions.find(option => option.id === currentPanel.id) : undefined;
  if (currentPanel.kind === 'config' && config?.type === 'select') return renderSelectConfigPicker(ctx, config);
  if (currentPanel.kind === 'commands') return renderCommandsPicker(ctx);
  if (currentPanel.kind === 'mcp') return renderMcpPicker(ctx);
  if (currentPanel.kind === 'plugins') return renderPluginsPicker(ctx);
  if (currentPanel.kind === 'agents') return renderAgentsPicker(ctx);
  if (currentPanel.kind === 'templates') return renderTemplatesPicker(ctx);
  if (currentPanel.kind === 'sessions') return renderSessionsPicker(ctx);
  if (currentPanel.kind === 'changes') return renderChangesPicker(ctx);
  if (currentPanel.kind === 'find') return renderFindPicker(ctx);
  if (currentPanel.kind === 'turns') return renderTurnsPicker(ctx);
  if (currentPanel.kind === 'queue') return renderQueuePicker(ctx);
  if (currentPanel.kind === 'tasks') return renderTasksPicker(ctx);
  if (currentPanel.kind === 'task-inspect') return renderTaskInspectOverlay(ctx, currentPanel);
  if (currentPanel.kind === 'inspect') return renderInspectOverlay(ctx, currentPanel);

  const mode = ctx.modeOption;
  const title = currentPanel.kind === 'report' ? (currentPanel.report === 'usage' ? 'Usage & Quota' : `Official agy /${currentPanel.report}`)
    : currentPanel.kind === 'permissions' ? 'Permissions & sandbox'
    : currentPanel.kind === 'rename' ? 'Local conversation name'
    : currentPanel.kind === 'template-save' ? 'Save prompt template'
    : currentPanel.kind === 'mcp-add' ? 'Add MCP server'
    : currentPanel.kind === 'plugin-install' ? 'Install Antigravity plugin'
    : currentPanel.kind === 'plugin-import' ? 'Import plugins'
    : currentPanel.kind === 'worktree-new' ? 'Create git worktree & launch agy-tern'
    : currentPanel.kind === 'confirm' ? currentPanel.title
    : currentPanel.kind === 'account' ? 'Account & sign-in'
    : currentPanel.kind === 'account-switch' ? 'Change shared account?'
    : config?.name ?? 'Session option';
  const selected = Math.min(ctx.panelSelection, Math.max(0, ctx.choices.length - 1));
  const quotas = currentPanel.kind === 'report' && currentPanel.report === 'usage' ? parseQuotaReport(ctx.reportText) : undefined;
  const quotaSummary = summarizeQuotaRows(quotas);
  const contextUsage = formatContextUsage(ctx.metadata.usage);
  const method = ctx.loginMethod;
  const loginProblem = method ? terminalLoginProblem(method) : undefined;

  const lightDismissProps = (currentPanel.kind === 'report' || currentPanel.kind === 'permissions' || currentPanel.kind === 'account')
    ? ({ lightDismiss: true } as Record<string, unknown>)
    : {};
  return <overlay key="panel" head={title} modal size={ctx.rLayout.panelSize} {...lightDismissProps}
    icon={currentPanel.kind === 'report' ? 'context' : currentPanel.kind === 'permissions' ? 'shield' :
      currentPanel.kind === 'account' || currentPanel.kind === 'account-switch' ? 'user' : 'slash'}
    end={<button keys={['esc']} variant="quiet" disabled={ctx.authBusy} onClick={ctx.onClosePanel}>Close</button>}>
    {currentPanel.kind === 'report' ? <>
      <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
        {currentPanel.report === 'usage' ? <col gap="md">
          <tabs variant="segmented" active={ctx.usageTab}
            items={[
              { id: 'overview', label: 'Overview' },
              { id: 'details', label: 'Details' },
              { id: 'raw', label: 'Raw report' },
            ]}
            onSelect={event => ctx.onSetUsageTab(String(event.item || 'overview'))}
            onActivate={event => ctx.onSetUsageTab(String(event.item || 'overview'))}
            onChange={event => ctx.onSetUsageTab(String(event.value ?? event.item ?? 'overview'))} />
          {ctx.reportLoading && <spinner label="Reading official /usage report" />}
          {ctx.usageTab === 'overview' && <>
            {(contextUsage || quotaSummary) && <row gap="lg" align="center" wrap>
              {contextUsage && <meter style="ring" size="md"
                value={contextUsage.percent / 100}
                thresholds={{ warn: 0.75, bad: 0.9 }}
                label={`${contextUsage.percent}%`}
                total="Context" />}
              {quotaSummary && <meter style="ring" size="md"
                value={quotaSummary.tightest.fraction}
                label={quotaSummary.tightest.remaining}
                total={quotaSummary.tightest.group} />}
            </row>}
            {(() => {
              const soonestReset = quotaSummary ? selectSoonestQuotaReset(quotaSummary) : undefined;
              const tightestReset = quotaSummary ? formatQuotaResetCountdown(quotaSummary.tightest.reset) : undefined;
              return <stats items={[
                {
                  label: 'Tightest quota',
                  value: quotaSummary ? quotaSummary.tightest.remaining : (ctx.reportLoading ? 'Loading' : 'Unavailable'),
                  sub: quotaSummary
                    ? `${quotaSummary.tightest.group} · resets ${tightestReset ?? quotaSummary.tightest.reset}${ctx.metadata.tier ? ` · ${ctx.metadata.tier.name}` : ''}`
                    : (ctx.metadata.tier ? `${ctx.metadata.tier.name} · Official CLI /usage` : 'From official CLI /usage'),
                  tone: quotaSummary
                    ? (quotaSummary.tightest.fraction <= 0.15 ? 'error' : quotaSummary.tightest.fraction <= 0.35 ? 'warning' : 'success')
                    : 'muted',
                },
                {
                  label: 'Next reset',
                  value: soonestReset
                    ? (soonestReset.countdown ?? soonestReset.row.reset)
                    : (ctx.reportLoading ? 'Loading' : 'Unavailable'),
                  sub: soonestReset
                    ? `${soonestReset.row.reset} · ${soonestReset.row.group}`
                    : 'Parsed from /usage',
                  tone: soonestReset ? 'info' : 'muted',
                },
                {
                  label: 'Session context',
                  value: contextUsage ? `${contextUsage.percent}%` : 'Not reported',
                  sub: contextUsage ? `${contextUsage.usedLabel} / ${contextUsage.sizeLabel} tokens` : 'Waiting for ACP usage_update',
                  tone: contextUsage ? 'info' : 'muted',
                },
              ]} />;
            })()}
            {quotaSummary ? renderQuotaTable(quotaSummary, 'quota') : ctx.reportText && <md>{ctx.reportText}</md>}
            {(ctx.usageHeatmapLoading || ctx.usageHeatmap) && <section head="Antigravity usage activity">
              {ctx.usageHeatmapLoading && !ctx.usageHeatmap && <spinner label="Scanning Antigravity session activity" />}
              {ctx.usageHeatmap && <col gap="xs">
                <chart kind="heatmap" size="md" token="accent"
                  rows={ctx.usageHeatmap.rows}
                  cols={ctx.usageHeatmap.cols}
                  cells={ctx.usageHeatmap.cells}
                  tips={ctx.usageHeatmap.tips}
                  summary={`${ctx.usageHeatmap.totalTurns} prompts across ${ctx.usageHeatmap.totalSessions} sessions in ${ctx.usageHeatmap.weeks} weeks`} />
                <text><span s="muted">
                  {`${ctx.usageHeatmap.totalTurns} prompt(s) · ${ctx.usageHeatmap.totalSessions} session(s) · ${ctx.usageHeatmap.activeDays} active day(s) · Streak ${ctx.usageHeatmap.currentStreak}d (best ${ctx.usageHeatmap.longestStreak}d)`}
                </span></text>
              </col>}
            </section>}
          </>}
          {ctx.usageTab === 'details' && renderUsageDetails(ctx, quotaSummary, contextUsage)}
          {ctx.usageTab === 'raw' && (ctx.reportText
            ? <code wrap>{ctx.reportText}</code>
            : <text><span s="muted">No raw report output captured yet.</span></text>)}
        </col> : <col gap="xs">
          {ctx.reportLoading && <spinner label={`Reading official /${currentPanel.report} report`} />}
          {ctx.reportText && <md>{ctx.reportText}</md>}
        </col>}
      </scroll>
      {ctx.panelError && <text wrap="word"><span s="error">{ctx.panelError}</span></text>}
      <button keys={['enter']} on={ctx.panelSelection % 2 === 0} disabled={ctx.reportLoading && 'Report is loading'}
        onClick={() => ctx.onLoadReport(currentPanel.report)}>Refresh report</button>
      <text wrap="word">Up/Down/PgUp/PgDn scroll. Tab selects Refresh or Close. Enter activates; Esc returns to the conversation.</text>
    </> : <>
      {currentPanel.kind === 'account' && <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
        <col gap="xs">
          {(() => {
            const snapshot = formatAccountSnapshot(ctx.metadata, ctx.reportText);
            return <kv items={[
              { k: 'ACP connection', v: ctx.disconnected ? 'Disconnected' : ctx.agent ? 'Connected; model access not guaranteed' : 'Connecting' },
              { k: 'Subscription tier', v: ctx.metadata.tier ? ctx.metadata.tier.name : 'Not reported by ACP' },
              ...(snapshot ? [{ k: 'Cached snapshot', v: snapshot }] : []),
              { k: 'Account identity', v: 'Not exposed by this ACP connection' },
              { k: 'Credential owner', v: 'Official agy shared authentication' },
            ]} />;
          })()}
          <text wrap="word">Sign in through agy’s interactive flow. This frontend stores no accounts or tokens. Switching requires signing in again, not selecting a saved-account pool. Login reconnects a fresh session and keeps your unsent draft.</text>
          {!ctx.authenticationKnown && <text wrap="word">{ctx.disconnected ? 'No login descriptor received. Use the official CLI terminal login from your shell.' : 'Waiting for agy to advertise sign-in options.'}</text>}
          {ctx.authenticationKnown && !method && <text>agy did not advertise terminal sign-in support.</text>}
          {loginProblem && <text wrap="word"><span s="error">{loginProblem}</span></text>}
          {method && !loginProblem && <code wrap>{JSON.stringify([ctx.options.executable ?? 'agy', 'acp', '--sandbox', ...(method.args ?? [])])}</code>}
          {(ctx.busy || ctx.changingConfig || ctx.sessionOperation) && <text>Wait for the active operation before signing in or changing accounts.</text>}
        </col>
      </scroll>}
      {currentPanel.kind === 'account-switch' && <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
        <col gap="xs">
          <text wrap="word">This signs out first. Antigravity shares credentials across CLI, App and IDE extensions, so they may also lose their login. If login is cancelled, the old credentials are not restored.</text>
          <text wrap="word">Choose your other account in the official login flow. Afterwards this frontend starts a fresh session and keeps only your unsent draft. It does not replay the failed prompt or automatically transfer the old conversation.</text>
          {method && <code wrap>{JSON.stringify([ctx.options.executable ?? 'agy', 'acp', '--sandbox', ...(method.args ?? [])])}</code>}
        </col>
      </scroll>}
      {currentPanel.kind === 'permissions' && <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
        <col gap="xs">
          <kv items={[
            { k: 'Session mode', v: mode ? configLabel(mode) : 'Not reported by agy' },
            { k: 'Agent profile', v: ctx.options.agentName ?? 'Default' },
            { k: 'Workspace roots', v: ctx.options.additionalDirectories?.length ? `${ctx.options.cwd} (+${ctx.options.additionalDirectories.length} --add-dir)` : ctx.options.cwd },
            { k: 'Sandbox flag', v: '--sandbox requested' },
            { k: 'OS containment', v: 'Not reported through ACP; not verified' },
            { k: 'ACP capabilities', v: [
              ...(ctx.agent?.promptCapabilities?.image ? ['image'] : []),
              ...(ctx.agent?.promptCapabilities?.embeddedContext ? ['embeddedContext'] : []),
              ...(ctx.agent?.capabilities.loadSession ? ['load'] : []),
              ...(ctx.agent?.capabilities.resumeSession ? ['resume'] : []),
              ...(ctx.agent?.capabilities.closeSession ? ['close'] : []),
              ...(ctx.agent?.capabilities.additionalDirectories ? ['add-dir'] : []),
            ].join(', ') || 'Connecting...' },
            { k: 'Effective allow/deny rules', v: 'Owned by agy; not reported through ACP' },
            { k: 'Frontend approvals', v: 'One-time allow or deny only; never automatic' },
          ]} />
          <text wrap="word">Existing agy rules can run tools without another prompt. Plan mode does not prove read-only access.</text>
          <text wrap="word">No permission bypass flag is enabled. This frontend does not provide filesystem or terminal RPC.</text>
        </col>
      </scroll>}
      {currentPanel.kind === 'rename' && <text wrap="word">Local to agy-tern; does not rename the conversation in Antigravity. Up to 160 characters. Leave empty to use agy’s title.</text>}
      {currentPanel.kind === 'template-save' && <text wrap="word">Enter a short template name (e.g. review-diff). Saved locally per workspace in your XDG state directory.</text>}
      {currentPanel.kind === 'mcp-add' && <text wrap="word">Syntax: [--type stdio|http] [--env KEY=VAL] [--header "K: V"] &lt;name&gt; &lt;commandOrUrl&gt; [args...]. Executed via `agy mcp add`.</text>}
      {currentPanel.kind === 'plugin-install' && <text wrap="word">Enter a local plugin directory path or `plugin@marketplace` identifier. Executed via `agy plugin install`.</text>}
      {currentPanel.kind === 'plugin-import' && <text wrap="word">Enter `claude`, `gemini`, or a local plugin directory to import. Executed via `agy plugin import`.</text>}
      {currentPanel.kind === 'worktree-new' && <text wrap="word">Enter a branch name (e.g. feat/parallel-tests). Creates a sibling checkout beside this repository and launches a parallel agy-tern session in Tern.</text>}
      {currentPanel.kind === 'confirm' && <col gap="xs">
        <text wrap="word">{currentPanel.detail}</text>
        {currentPanel.code && <scroll key="overlay-scroll" bar="always" max={{ h: ctx.rLayout.inspectBodyMaxH }}>
          <code lang={currentPanel.codeLang} wrap>{currentPanel.code}</code>
        </scroll>}
      </col>}
      {currentPanel.kind !== 'permissions' && currentPanel.kind !== 'account' && currentPanel.kind !== 'account-switch' && currentPanel.kind !== 'confirm' && <input key="query"
        aria={currentPanel.kind === 'rename' ? 'Local conversation name' : currentPanel.kind === 'template-save' ? 'Template name'
          : currentPanel.kind === 'mcp-add' ? 'MCP server command'
          : currentPanel.kind === 'plugin-install' ? 'Plugin target'
          : currentPanel.kind === 'plugin-import' ? 'Plugin import source'
          : currentPanel.kind === 'worktree-new' ? 'Git branch name'
          : `Filter ${title.toLowerCase()}`}
        text={ctx.panelDraft.text} cursor={ctx.panelDraft.cursor} anchor={ctx.panelDraft.anchor}
        placeholder={currentPanel.kind === 'rename' ? 'Conversation name (local)'
          : currentPanel.kind === 'template-save' ? 'e.g. audit-security'
          : currentPanel.kind === 'mcp-add' ? 'e.g. --env GITHUB_TOKEN=xxx gh npx -y @modelcontextprotocol/server-github'
          : currentPanel.kind === 'plugin-install' ? 'e.g. /path/to/plugin or gdrive@antigravity-plugins-official'
          : currentPanel.kind === 'plugin-import' ? 'e.g. claude or gemini'
          : currentPanel.kind === 'worktree-new' ? 'e.g. feat/refactor-api'
          : `Filter ${title.toLowerCase()}`}
        onFocus={() => ctx.onFocus('layer.panel.query')}
        onEdit={ctx.onEditPanelDraft} />}
      {ctx.panelError && <text wrap="word"><span s="error">{ctx.panelError}</span></text>}
      <list key="choices" selected={`layer.panel.choices.row-${selected}`} max={{ lines: ctx.rLayout.modalListMaxLines }}
        empty="No matching choices.">
        {ctx.choices.map((choice, index) => <item key={`row-${index}`} label={choice.label} detail={choice.detail}
          value={choice.value} title={`${choice.label}: ${choice.detail}`}
          disabled={choice.disabled || ctx.authBusy || ctx.changingConfig || !!ctx.sessionOperation || (currentPanel.kind === 'config' && ctx.busy) ||
            (currentPanel.kind === 'rename' && ctx.busy)}
          onClick={choice.choose} />)}
      </list>
      {ctx.extLoading && <spinner label="Running official agy CLI command" />}
      {ctx.changingConfig && <spinner label="Applying the session option through agy" />}
      {ctx.sessionOperation && <spinner label={ctx.sessionOperation} />}
      {ctx.authBusy && <spinner label="Preparing official login; signing out if confirmed" />}
      {currentPanel.kind === 'config' && ctx.busy && <text>Wait for the active turn before changing this option.</text>}
      {currentPanel.kind === 'rename' && ctx.busy && <text>Wait for the active turn before changing conversation names.</text>}
      <text wrap="word">Up/Down or Tab selects; Enter chooses; Esc closes. Hover a row for its full description.</text>
    </>}
  </overlay>;
}
