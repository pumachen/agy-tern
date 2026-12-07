/** @jsxImportSource @stencil-hq/tern */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { connect, type DiffHunk, type EditEvent, type JSX, type Renderable, type SendEvent, type Session, type Surface, type Tone } from '@stencil-hq/tern';
import type { AuthMethodTerminal, SessionConfigOption, SessionInfo } from '@agentclientprotocol/sdk';
import { connectAgent } from './agent';
import {
  buildOrchestratorChoices,
  discoverAgyHooks,
  discoverAgySkills,
  formatOrchestratorModelLabel,
  formatOrchestratorSummary,
  isBlockedSecretFilename,
  isOrchestratorModelId,
  listSessionArtifacts,
  parseModelLabelAndEffort,
  readAgySettings,
  resolveSafeArtifactPath,
  searchWorkspaceCode,
  updateAgySettings,
  type AgyHookEntry,
  type AgySettingsSnapshot,
  type AgySkillEntry,
  type CodeSearchMatch,
  type OrchestratorSettings,
  type SessionArtifactEntry,
} from './agy-settings';
import { terminalLoginProblem, type AgentAuthentication, type AgentMetadata, type AgentOptions, type AgentSession, type ConnectionStage, type ElicitationPrompt, type PermissionPrompt, type ResourceAttachment } from './contracts';
import {
  createFollowUpSessionState,
  extractMarkdownFollowUpQuestions,
  extractToolFollowUpQuestions,
  followUpFocusTarget,
  formatFollowUpAnswerItems,
  formatFollowUpPromptReply,
  parseElicitationRequest,
  stepFollowUpKey,
  validateElicitationAnswers,
  type FollowUpSessionState,
  type QuestionField,
} from './follow-up';
import { draftKey, editDraft, shouldStepPromptHistory, type Draft } from './draft';
import { Conversation, type ToolStep, type TranscriptEntry } from './model';
import { commandCatalog, commandQuery, configLabel, configValues, filterCommands, modelOption, resolveCommand, type Command } from './commands';
import {
  addMcpServer,
  compactConversations,
  getRemoteControlStatus,
  importPlugins,
  installPlugin,
  listAgents,
  listConversationsStorage,
  listMcpServers,
  listPlugins,
  parseMcpAddCommand,
  removeMcpServer,
  setMcpServerEnabled,
  setPluginEnabled,
  startRemoteControl,
  stopRemoteControl,
  uninstallPlugin,
  validatePlugin,
  type AgentEntry,
  type McpServerEntry,
  type PluginEntry,
  type PluginValidationReport,
  type RemoteControlStatus,
} from './extensions';
import { readOfficialReport, type OfficialReport } from './reports';
import {
  buildSessionPreviewFromEntries,
  listAvailableBrainSessionIds,
  PromptHistoryStore,
  readOfficialBrainTranscript,
  readSessionPreview,
  selectRicherTranscript,
  TranscriptStore,
  type SessionPreview,
} from './history';
import { deriveAutoSessionTitle, SessionNames } from './session-names';
import { PromptTemplatesStore, type PromptTemplate } from './templates';
import {
  applyDocWireEvent,
  buildDocReviewPrompt,
  createDocReviewState,
  type DocReviewState,
} from './doc-review';
import { emitPaneTitle, emitProgramStatus, openAgyTernInTernPane, openExternalUrl, openInTernSplit, openOfficialAgyInTernSplit, runCommandInTernSplit, sendDesktopNotification, sendTerminalAttention, startAgyMicServe, type ManagedMicServe, type ProgramStatusState } from './tern-window';
import { createGitWorktree, listGitWorktrees, removeGitWorktree, type GitWorktreeEntry } from './worktrees';
import {
  captureGitCheckpoint,
  diffCheckpointAgainstWorkingTree,
  MAX_CHECKPOINTS_PER_SESSION,
  restoreGitCheckpoint,
  type CheckpointDiffSummary,
  type TurnCheckpoint,
} from './checkpoints';
import {
  appendTurnTelemetry,
  mergePinnedAndAttachedFiles,
} from './turn-telemetry';
import {
  DEFAULT_MODE_ID,
  DEFAULT_MODEL_ID,
  DEFAULT_PREFS,
  DEFAULT_THINKING_ID,
  PrefsStore,
  type DiffMode,
  type MotionPref,
  type SurfaceModePref,
  type UserPrefs,
} from './prefs';
import {
  atMentionQuery,
  detectGitStatus,
  discardGitPath,
  drillDownAtMention,
  extractInlineReferenceDecor,
  filterWorkspaceEntries,
  formatPromptWithAttachments,
  imageMimeType,
  inlineAttachmentToken,
  insertInlineTokenAtCursor,
  listDirectoryEntriesPreview,
  listWorkspaceEntries,
  loadDirectorySummaryResources,
  loadEmbeddedResourceAttachments,
  readClipboardImage,
  readClipboardText,
  readImageAttachment,
  readGitFileDiff,
  readWorkspaceTextPreview,
  removeInlineToken,
  replaceAtMentionWithInlineToken,
  resolvePastedImagePath,
  searchWorkspacePrefix,
  stageGitPath,
  unstageGitPath,
  writeTranscriptExport,
  type GitStatusEntry,
  type LoadedImageAttachment,
  type WorkspaceEntry,
} from './files';
import { AttachmentSizeCache, computeDraftContextBudget, formatCompactTokens } from './context-budget';
import { readCommitHistory, readCommitPatch, type CommitEntry, type CommitHeatmapGrid } from './git-history';
import { readAgyUsageActivity, type UsageHeatmapData } from './usage-heatmap';
import {
  extractBackgroundTaskRef,
  killLiveChildProcess,
  listLiveChildProcesses,
  matchLiveProcessToToolStep,
  matchToolStepToLiveProcess,
  readTaskLogTail,
  type LiveProcessInfo,
} from './task-monitor';
import { buildTurnForkPrompt, buildTurnOutline, filterTurnOutline } from './turn-outline';
import { cycleOpenSessionTab, recordOpenSessionTab, removeOpenSessionTab } from './ui-session-helpers';
import {
  buildTaskDetailText,
  buildUnifiedDiffHunks,
  collectSessionDiffs,
  compactToolHeaderText,
  computeResponsiveLayout,
  countSessionDiffs,
  detectGitBranch,
  extractToolImagePaths,
  extractToolInlineImages,
  extractToolLiveOutput,
  formatCompactWorkspacePath,
  formatContextUsage,
  formatPathLabel,
  formatPlanSummary,
  formatTranscriptJson,
  formatTranscriptMarkdown,
  parseUnifiedGitDiff,
  searchTranscript,
  searchTranscriptCached,
  summarizeThoughtTopic,
  summarizeToolCall,
  thinkingOption,
  type ResponsiveLayout,
  type SessionDiffItem,
} from './ui-format';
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
  stepPickerKey,
} from './picker-nav';
import {
  buildSettingsViewData,
  getConfigLockReason,
  isPrefsPageId,
  stepSettingsKey,
  type UpdateStatusState,
} from './settings-nav';
import {
  clockTime,
  copyToClipboard,
  Entry,
  hoverKv,
  SubagentGroupCard,
  ToolBody,
  type EntryCallbacks,
  type InspectTarget,
} from './transcript-view';
import {
  hasRichConversationHistory,
  HistoryReplayCoordinator,
  SessionStateManager,
  type ReplaySettledInfo,
} from './session-state';
import {
  AsyncPathPresenceCache,
  isEntrySettled,
  TernRenderController,
  type RenderedEntryRecord,
} from './tern-render';
import {
  renderActivePanel,
  type Choice,
  type Panel,
} from './panels';
import { AGY_MOTION_CSS, COMPOSER_LAYOUT_CSS } from './surface-styles';
import {
  ApprovalToolCard,
  PinnedPlanDock,
  QueuedPromptsList,
  SessionTabsBar,
  WelcomeEmptyState,
  WorkingHudRow,
} from './ui-dock';
import { countActiveSubagents, groupTranscriptEntries } from './subagents';
import { buildSpawnSpec, registerHangupHandler, shouldDropToShellOnQuit, unregisterHangupHandler } from './platform';
import { WorkspaceProfilesStore, type WorkspaceProfile } from './workspace-profiles';

export interface ChatLaunchState {
  draft?: Draft;
  notice?: { text: string; error: boolean };
  openAccount?: boolean;
  openPanel?: 'plugins' | 'mcp';
  previousSessionId?: string;
  continueLast?: boolean;
  conversationId?: string;
  initialPrompt?: string;
  maxFps?: number;
  motion?: MotionPref;
  surfaceMode?: SurfaceModePref;
}

export type NativeChatResult =
  | { kind: 'unavailable' }
  | { kind: 'quit'; returnToShell?: boolean }
  | { kind: 'login'; method: AuthMethodTerminal; draft: Draft; previousSessionId?: string }
  | { kind: 'handoff'; reason: string; draft: Draft; previousSessionId?: string; returnPanel?: 'plugins' | 'mcp' };

const DOCK_DRAFT_ID = 'dock.shell.composer.line.draft';
const CLIPBOARD_UNAVAILABLE_HINT = process.platform === 'win32'
  ? 'Ensure powershell.exe or clip.exe is available'
  : process.platform === 'darwin'
    ? 'Ensure pbcopy is available'
    : 'Install wl-copy or xclip to copy';

function thinkingToEffort(value: string | undefined): 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'off' || normalized === 'none' || normalized === '0') return 'off';
  if (normalized === 'minimal' || normalized === 'min') return 'minimal';
  if (normalized === 'low') return 'low';
  if (normalized === 'xhigh' || normalized === 'very_high') return 'xhigh';
  if (normalized === 'max') return 'max';
  if (normalized === 'medium' || normalized === 'med') return 'medium';
  return 'high';
}

export async function runNativeChat(options: AgentOptions, launch?: ChatLaunchState): Promise<NativeChatResult> {
  const stopped = Promise.withResolvers<null>();
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  let outcome: NativeChatResult = { kind: 'quit', returnToShell: false };
  let authentication: AgentAuthentication = { terminalMethods: [], logout: false };
  let authenticationKnown = false;
  let authBusy = false;
  let authTask: Promise<void> | undefined;
  const names = new SessionNames(options.cwd);
  const profileStore = new WorkspaceProfilesStore();
  let workspaceProfile: WorkspaceProfile | undefined = profileStore.getSync(options.cwd);
  let micServe: ManagedMicServe | undefined;
  const transcriptStore = new TranscriptStore(options.cwd);
  const promptHistoryStore = new PromptHistoryStore(options.cwd);
  const localNames = new Map<string, string | undefined>();
  const sessionInfo = new Map<string, SessionInfo>();
  const sessionPreviewCache = new Map<string, SessionPreview | null>();
  const sessionPreviewInFlight = new Set<string>();
  const stateManager = new SessionStateManager({
    maxInMemory: 3,
    initialDraft: launch?.draft,
    onEvictConversation: (evictedId, evictedConv) => {
      if (!quitting && evictedConv.entries.some(entry => entry.type === 'message')) {
        sessionPreviewCache.delete(evictedId);
        void transcriptStore.save(evictedId, evictedConv.entries).catch(() => {});
      }
    },
  });
  if (launch?.notice && !launch.openAccount) {
    stateManager.getConversation().notice(launch.notice.text, launch.notice.error);
  }
  const replayCoordinator = new HistoryReplayCoordinator();
  const pathPresenceCache = new AsyncPathPresenceCache();
  let lastProgramStatus: ProgramStatusState | undefined;
  function syncProgramStatus(): void {
    const next: ProgramStatusState = permissions.length > 0 || (panel?.kind === 'followup' && panel.source === 'elicitation')
      ? 'blocked'
      : (busy || agentConnecting || Boolean(sessionOperation))
        ? 'working'
        : 'idle';
    if (next !== lastProgramStatus) {
      lastProgramStatus = next;
      emitProgramStatus(next);
    }
  }

  const followedSplitKeys = new Set<string>();
  function followToolInSplit(call: import('@agentclientprotocol/sdk').ToolCallUpdate): void {
    if (!userPrefs.followEditsInSplit || call.status !== 'completed') return;
    let targetPath: string | undefined;
    let targetLine: number | undefined;
    for (const item of call.content ?? []) {
      if (item.type === 'diff' && item.path) {
        const abs = resolve(options.cwd, item.path);
        if (pathExists(abs)) {
          targetPath = abs;
          if (item.oldText != null) {
            const diff = buildUnifiedDiffHunks(item.oldText, item.newText);
            targetLine = diff.hunks[0]?.newStart;
          }
          break;
        }
      }
    }
    if (!targetPath) {
      const img = extractToolImagePaths(call, options.cwd).find(p => pathExists(p));
      if (img) targetPath = img;
    }
    if (!targetPath) return;
    const dedupeKey = `${call.toolCallId}:${targetPath}`;
    if (followedSplitKeys.has(dedupeKey)) return;
    if (followedSplitKeys.size >= 128) followedSplitKeys.clear();
    followedSplitKeys.add(dedupeKey);
    void openInTernSplit(options.cwd, targetPath, { mode: 'preview', ...(targetLine ? { line: targetLine } : {}), extraDirs: activeAdditionalDirs }).catch(() => {});
  }

  let listedSessions: SessionInfo[] = [];
  let allListedSessions: SessionInfo[] = [];
  let nextSessionsCursor: string | undefined;
  let allNextSessionsCursor: string | undefined;
  let sessionsLoading = false;
  let allSessionsLoading = false;
  let sessionsLoadedAt = 0;
  let allSessionsLoadedAt = 0;
  let sessionsPrefetchInFlight: Promise<void> | undefined;
  let allSessionsPrefetchInFlight: Promise<void> | undefined;
  let sessionIndexing: { done: number; total: number } | undefined;
  let sessionSearchToken = 0;
  let connectionStage: ConnectionStage | undefined;
  let connectStartedAt: number | undefined;
  let startupSyncingConfig = false;
  const composerDockedSessions = new Set<string>();
  const externalTranscriptStores = new Map<string, TranscriptStore>();
  let lastWorkspaceIndexAt = 0;
  let sessionOperation: string | undefined;
  let sessionTask: Promise<void> | undefined;
  const permissions: PermissionPrompt[] = [];
  const elicitations: ElicitationPrompt[] = [];
  let elicitationAnsweredInTurn = false;
  let followUpState: FollowUpSessionState | undefined;
  let session: Session | null = null;
  let surface: Surface | undefined;
  let renderController: TernRenderController | undefined;
  let agent: AgentSession | undefined;
  let startup: Promise<void> | undefined;
  let connectRunner: ((resumeId?: string) => Promise<void>) | undefined;
  function reconnectAgent(): void {
    if (quitting || !disconnected || agentConnecting || authBusy || busy || permissions.length || !connectRunner) return;
    startup = connectRunner(stateManager.activeSessionId || undefined);
  }
  let turn: Promise<void> | undefined;
  let phase = 'Connecting to Antigravity';
  let approvalChoice = 0;
  let busy = false;
  let cancelling = false;
  let disconnected = false;
  let agentConnecting = false;
  let quitting = false;
  let metadata: AgentMetadata = { configOptions: [], availableCommands: [] };
  let panel: Panel | undefined;
  let docReview: DocReviewState | undefined;
  let panelDraft: Draft = { text: '', cursor: 0 };
  let panelSelection = 0;
  let commandSelection = 0;
  let autocompleteDismissed = false;
  let changingConfig = false;
  let panelError = '';
  let reportText = '';
  let reportLoading = false;
  let reportAbort: AbortController | undefined;
  let reportTask: Promise<void> | undefined;
  let configTask: Promise<void> | undefined;
  let configSyncPromise: Promise<void> = Promise.resolve();
  let configSyncToken = 0;
  let workspaceEntriesVersion = 0;
  let cachedCmdKey = '';
  let cachedCmdResult: Command[] = [];
  let cachedAtKey = '';
  let cachedAtResult: WorkspaceEntry[] = [];
  const prefixSearchCache = new Map<string, WorkspaceEntry[]>();
  const prefixSearchInFlight = new Set<string>();
  const promptHistory: string[] = [];
  let gitBranch: string | undefined;
  const workspaceName = basename(options.cwd) || options.cwd;
  const prefsStore = new PrefsStore();
  const templatesStore = new PromptTemplatesStore(options.cwd);
  let templatesList: PromptTemplate[] = [];
  let worktreesList: GitWorktreeEntry[] = [];
  let worktreesLoading = false;
  const checkpointDiffCache = new Map<string, { status: 'loading' | 'ready'; summary?: CheckpointDiffSummary; error?: string }>();
  const inlineQuestionAnswers = new Map<string, Record<string, string | readonly string[]>>();
  const loadedPrefs = prefsStore.loadSync();
  let agySettings: AgySettingsSnapshot = readAgySettings();
  let userPrefs: UserPrefs = {
    ...loadedPrefs,
    ...(launch?.maxFps !== undefined ? { maxFps: launch.maxFps } : {}),
    ...(launch?.motion !== undefined ? { motion: launch.motion } : {}),
  };
  let prefsPage = 'appearance';
  let prefsFocus: string | undefined;
  let updateStatus: UpdateStatusState | undefined;
  let settingsChildPanel = false;
  let orchestratorFromSettings = false;
  let pickerTab = 'all';
  let pickerSelected = '';
  let usageTab = 'overview';
  let workspaceEntries: WorkspaceEntry[] = [];
  let ignoredPathsSet = new Set<string>();
  let gitChanges: GitStatusEntry[] = [];
  let gitMutationBusy = false;
  let commitHistory: CommitHeatmapGrid | undefined;
  let commitHistoryLoading = false;
  let usageHeatmap: UsageHeatmapData | undefined;
  let usageHeatmapLoading = false;
  let liveProcesses: LiveProcessInfo[] = [];
  let liveProcessesInFlight = false;
  const taskLogCache = new Map<string, string>();
  let taskPollTimer: NodeJS.Timeout | undefined;
  let openSessionTabs: string[] = [];
  const attachmentSizes = new AttachmentSizeCache(() => { if (!quitting) render(); });
  const gitDiffCache = new Map<string, { status: 'loading' | 'ready'; hunks: DiffHunk[]; error?: string }>();
  let mcpServers: McpServerEntry[] = [];
  let pluginsList: PluginEntry[] = [];
  let agentsList: AgentEntry[] = [];
  let skillsList: AgySkillEntry[] = [];
  let hooksList: AgyHookEntry[] = [];
  let artifactsList: SessionArtifactEntry[] = [];
  let codeSearchMatches: CodeSearchMatch[] = [];
  let codeSearchLoading = false;
  let codeSearchAbort: AbortController | undefined;
  let codeSearchTimer: NodeJS.Timeout | undefined;
  let activeAdditionalDirs: string[] = [...(options.additionalDirectories ?? [])];
  let lastBtwAnswer = '';
  let btwAbort: AbortController | undefined;
  let oneShotRestoreModel: { configId: string; previousValue: string } | undefined;
  let remoteControlStatus: RemoteControlStatus | undefined;
  let remoteControlLoading = false;
  let extLoading = false;
  let extAbort: AbortController | undefined;
  let fileSelection = 0;
  let toastMessage: { text: string; sub?: string } | undefined;
  let toastTimer: NodeJS.Timeout | undefined;
  let replayPlaceholderId: string | undefined;
  let cachedDiffCountConversation: Conversation | undefined;
  let cachedDiffCountRev = -1;
  let cachedDiffCount = 0;
  let cachedActiveToolsConversation: Conversation | undefined;
  let cachedActiveToolsRev = -1;
  let cachedActiveTools: ToolStep[] = [];
  const hoverKvCache = new Map<string, { sig: string; node: ReturnType<typeof hoverKv> }>();

  function cachedHoverKv(slot: string, sig: string, rows: () => ReadonlyArray<{ k: string; v: string }>): ReturnType<typeof hoverKv> {
    const existing = hoverKvCache.get(slot);
    if (existing && existing.sig === sig) return existing.node;
    const node = hoverKv([...rows()]);
    hoverKvCache.set(slot, { sig, node });
    return node;
  }
  let cachedDiffsConversation: Conversation | undefined;
  let cachedDiffsRev = -1;
  let cachedSessionDiffs: SessionDiffItem[] = [];
  let turnStreamChars = 0;
  let turnFirstChunkAt: number | undefined;
  let lastPaneTitle = '';

  function pushPaneTitle(title: string): void {
    if (quitting || title === lastPaneTitle) return;
    lastPaneTitle = title;
    emitPaneTitle(title);
  }

  function notifyAttention(title: string, body: string): void {
    sendTerminalAttention(title, body);
    if (renderController && !renderController.visible) {
      void sendDesktopNotification(title, body);
    }
  }

  function getSessionDiffs(): SessionDiffItem[] {
    const activeConv = stateManager.getConversation();
    if (cachedDiffsConversation !== activeConv || cachedDiffsRev !== activeConv.revision) {
      cachedDiffsConversation = activeConv;
      cachedDiffsRev = activeConv.revision;
      cachedSessionDiffs = collectSessionDiffs(activeConv.entries, options.cwd);
    }
    return cachedSessionDiffs;
  }
  let turnStartedAt: number | undefined;
  const blobCache = new Map<string, string>();
  let antigravityLogoBlob: string | undefined;
  const previousSessionId = launch?.previousSessionId;
  let inspectReturnPanel: Panel | undefined;
  const viewportCols = (): number => renderController?.cols ?? (process.stdout.columns || 120);
  const viewportRows = (): number => renderController?.rows ?? (process.stdout.rows || 40);
  const pathExists = (targetPath: string): boolean => pathPresenceCache.peek(targetPath, scheduleRender);
  const onStdoutResize = (): void => {
    const nextCols = process.stdout.columns || viewportCols();
    const nextRows = process.stdout.rows || viewportRows();
    if (renderController) renderController.scheduleResize(nextCols, nextRows, render);
  };

  function editorWrapWidth(): number {
    return Math.max(24, viewportCols() - 14);
  }

  function currentResponsiveLayout(extra?: {
    hasPermission?: boolean;
    hasSuggestionsOrAt?: boolean;
    hasAttachments?: boolean;
    hasHud?: boolean;
    hasPinnedPlan?: boolean;
    pinnedPlanExpanded?: boolean;
  }): ResponsiveLayout {
    const st = stateManager.getActive();
    return computeResponsiveLayout(viewportCols(), viewportRows(), {
      userComposerLines: userPrefs.composerLines,
      userShowKeyLegend: userPrefs.showKeyLegend,
      hasPermission: extra?.hasPermission ?? permissions.length > 0,
      hasSuggestionsOrAt: extra?.hasSuggestionsOrAt ?? false,
      queuedCount: st.queuedPrompts.length,
      hasAttachments: extra?.hasAttachments ?? (st.attachedFiles.length > 0 || st.attachedDirs.length > 0 || st.attachedImages.length > 0),
      hasImageAttachments: st.attachedImages.length > 0,
      hasHud: extra?.hasHud ?? false,
      hasPinnedPlan: extra?.hasPinnedPlan ?? false,
      pinnedPlanExpanded: extra?.pinnedPlanExpanded ?? false,
    });
  }

  function recordUndo(prev: Draft, next: Draft): void {
    stateManager.recordUndo(prev, next);
  }

  function applyUndo(): void {
    if (!stateManager.applyUndo()) return;
    autocompleteDismissed = false;
    render();
  }

  function stepPromptHistory(direction: -1 | 1, now = Date.now()): boolean {
    return stateManager.stepPromptHistory(promptHistory, direction, now);
  }

  function exportCurrentTranscript(requestedName?: string): void {
    const sid = stateManager.activeSessionId;
    const conv = stateManager.getConversation();
    const meta = {
      title: sid ? sessionTitle(sid) : undefined,
      sessionId: sid || undefined,
    };
    const isJson = requestedName?.trim().toLowerCase().endsWith('.json') ?? false;
    const payload = isJson
      ? formatTranscriptJson(conv.entries, options.cwd, meta)
      : formatTranscriptMarkdown(conv.entries, options.cwd, meta);
    void writeTranscriptExport(options.cwd, payload, requestedName).then(rel => {
      if (!quitting) showToast('Exported transcript', rel);
    }).catch(error => {
      if (!quitting) {
        stateManager.getConversation().notice(error instanceof Error ? error.message : String(error), true);
        render();
      }
    });
  }

  function showToast(text: string, sub?: string): void {
    clearTimeout(toastTimer);
    toastMessage = { text, sub };
    render();
    toastTimer = setTimeout(() => {
      toastMessage = undefined;
      render();
    }, 2_600);
  }

  let motionSheetApplied: boolean | undefined;

  function syncMotionStylesheet(): void {
    if (!session?.caps.features.includes('styles') || !surface || surface.closed) return;
    const reduceMotion = renderController?.effectiveReduceMotion() ?? (userPrefs.motion === 'reduced');
    const wantActive = !reduceMotion;
    if (motionSheetApplied === wantActive) return;
    motionSheetApplied = wantActive;
    surface.stylesheet('agy-motion', wantActive ? AGY_MOTION_CSS : null);
  }

  function updatePrefs(patch: Partial<UserPrefs>): void {
    userPrefs = { ...userPrefs, ...patch };
    renderController?.updatePreferences({ maxFps: userPrefs.maxFps, motion: userPrefs.motion });
    syncMotionStylesheet();
    render();
    void prefsStore.update(patch).catch(error => {
      if (!quitting) showToast('Could not save preferences', error instanceof Error ? error.message : String(error));
    });
  }

  function resetPrefs(): void {
    userPrefs = { ...DEFAULT_PREFS };
    renderController?.updatePreferences({ maxFps: userPrefs.maxFps, motion: userPrefs.motion });
    syncMotionStylesheet();
    render();
    void prefsStore.reset().then(() => {
      if (!quitting) showToast('Local UI preferences reset');
    }).catch(error => {
      if (!quitting) showToast('Could not reset preferences', error instanceof Error ? error.message : String(error));
    });
  }

  function checkUpdatesManually(promptInstall = false): void {
    if (quitting || updateStatus?.checking) return;
    updateStatus = { checking: true };
    if (promptInstall) closePanel();
    render();
    void import('./updater')
      .then(async m => {
        const latestTag = await m.resolveLatestTag({ signal: AbortSignal.timeout(5_000) });
        const updateAvailable = m.compareSemver(latestTag, m.CURRENT_VERSION) > 0;
        if (quitting) return;
        updateStatus = { checking: false, latestTag, updateAvailable };
        if (promptInstall && updateAvailable) {
          const loc = m.detectInstallLocation();
          if (loc.kind === 'release') {
            openPanel({
              kind: 'confirm',
              title: `Update agy-tern to ${latestTag}?`,
              detail: `Downloads SHA-256 verified release archive into ${loc.dataDir}. Restart agy-tern after updating.`,
              actionLabel: `Install ${latestTag}`,
              onConfirm: () => {
                if (extLoading || quitting) return;
                extLoading = true;
                panelError = '';
                render();
                void m.runSelfUpdate({ targetVersion: latestTag, force: true, log: () => {} })
                  .then(() => {
                    if (quitting) return;
                    closePanel();
                    showToast(`Updated to ${latestTag}`, 'Restart agy-tern to run the new version');
                  })
                  .catch(err => {
                    if (!quitting) {
                      panelError = err instanceof Error ? err.message : String(err);
                      render();
                    }
                  })
                  .finally(() => {
                    extLoading = false;
                    if (!quitting) render();
                  });
              },
            });
            return;
          }
          showToast(`Update available: ${latestTag}`, `Git checkout at ${loc.rootDir}; run agy-tern update`);
          render();
          return;
        }
        showToast(
          updateAvailable ? `Update available: ${latestTag}` : `Up to date (v${m.CURRENT_VERSION})`,
          updateAvailable ? 'Run /update or `agy-tern update` to upgrade' : undefined,
        );
        render();
      })
      .catch(error => {
        if (quitting) return;
        const message = error instanceof Error ? error.message : String(error);
        updateStatus = { checking: false, error: message };
        showToast('Update check failed', message);
        render();
      });
  }

  function clearPermissions(): void {
    for (const permission of permissions.splice(0)) permission.answer(null);
    approvalChoice = 0;
  }

  function clearElicitations(): void {
    for (const req of elicitations.splice(0)) req.answer(null);
    if (panel?.kind === 'followup' && panel.source === 'elicitation') {
      panel = undefined;
      followUpState = undefined;
    }
  }

  function openUsageModal(): void {
    if (permissionOrAuthBlocked()) return;
    openPanel({ kind: 'report', report: 'usage' });
  }

  function permissionOrAuthBlocked(): boolean {
    return quitting || authBusy || permissions.length > 0;
  }

  function activateNextElicitation(): void {
    const next = elicitations[0];
    if (!next) {
      if (panel?.kind === 'followup' && panel.source === 'elicitation') {
        followUpState = undefined;
        closePanel();
      }
      return;
    }
    const parsed = parseElicitationRequest(next.request);
    if (parsed.mode === 'url') {
      followUpState = undefined;
      openPanel({
        kind: 'followup',
        source: 'elicitation',
        title: parsed.title,
        message: parsed.message,
        urlMode: { elicitationId: parsed.elicitationId, url: parsed.url },
      });
      return;
    }
    if (parsed.mode === 'unsupported') {
      elicitations.shift();
      next.answer({ action: 'decline' });
      activateNextElicitation();
      return;
    }
    followUpState = createFollowUpSessionState(parsed.title, parsed.message, parsed.fields);
    openPanel({
      kind: 'followup',
      source: 'elicitation',
      title: parsed.title,
      message: parsed.message,
    });
  }

  function openFollowUpModal(title: string, message: string, fields: readonly QuestionField[]): void {
    if (permissionOrAuthBlocked() || elicitations.length > 0) return;
    followUpState = createFollowUpSessionState(title, message, fields);
    openPanel({ kind: 'followup', source: 'prompt', title, message });
  }

  function submitFollowUp(): void {
    if (panel?.kind !== 'followup') return;
    if (panel.source === 'elicitation') {
      const active = elicitations[0];
      if (!active) { closePanel(); return; }
      if (panel.urlMode) {
        elicitations.shift();
        active.answer({ action: 'accept' });
        activateNextElicitation();
        render();
        return;
      }
      if (!followUpState) return;
      const checked = validateElicitationAnswers(followUpState.fields, followUpState);
      if (!checked.ok) {
        followUpState.error = checked.error;
        followUpState.activeFieldIdx = checked.fieldIndex;
        render();
        surface?.focus(followUpFocusTarget(followUpState));
        return;
      }
      const answeredItems = formatFollowUpAnswerItems(followUpState);
      const answeredText = formatFollowUpPromptReply(followUpState);
      const answeredTitle = followUpState.title || panel.title || 'Your response';
      elicitations.shift();
      elicitationAnsweredInTurn = true;
      followUpState = undefined;
      if (answeredItems.length > 0) {
        stateManager.getConversation().recordFollowUpResponse(answeredTitle, answeredItems, answeredText);
      }
      active.answer({ action: 'accept', content: checked.content });
      activateNextElicitation();
      render();
      surface?.scroll('main.conversation', 'end');
      return;
    }
    if (!followUpState) { closePanel(); return; }
    const reply = formatFollowUpPromptReply(followUpState);
    if (!reply) {
      followUpState.error = 'Select an option or enter an answer before sending.';
      render();
      return;
    }
    followUpState = undefined;
    closePanel();
    if (!busy && agent && !disconnected) {
      submitPrompt(reply);
    } else if (busy) {
      stateManager.enqueuePrompt({ text: reply, files: [], dirs: [], images: [] });
      showToast('Queued follow-up reply');
      render();
    } else {
      stateManager.getActive().draft = { text: reply, cursor: reply.length };
      render();
    }
  }

  function declineFollowUp(): void {
    if (panel?.kind !== 'followup' || panel.source !== 'elicitation') {
      cancelFollowUp();
      return;
    }
    const active = elicitations.shift();
    followUpState = undefined;
    active?.answer({ action: 'decline' });
    activateNextElicitation();
    render();
  }

  function cancelFollowUp(): void {
    if (panel?.kind !== 'followup') return;
    if (panel.source === 'elicitation') {
      const active = elicitations.shift();
      followUpState = undefined;
      active?.answer({ action: 'cancel' });
      activateNextElicitation();
      render();
      return;
    }
    followUpState = undefined;
    closePanel();
  }

  function quit(returnToShell = true): void {
    if (quitting) return;
    quitting = true;
    outcome = { kind: 'quit', returnToShell };
    clearTimeout(toastTimer);
    toastTimer = undefined;
    clearInterval(taskPollTimer);
    taskPollTimer = undefined;
    replayCoordinator.dispose();
    renderController?.dispose();
    pathPresenceCache.clear();
    reportAbort?.abort();
    extAbort?.abort();
    codeSearchAbort?.abort();
    btwAbort?.abort();
    clearTimeout(codeSearchTimer);
    codeSearchTimer = undefined;
    clearPermissions();
    clearElicitations();
    controller.abort();
    stopped.resolve(null);
  }

  function clearReplayState(): void {
    replayCoordinator.disarmLateReplay();
    replayPlaceholderId = undefined;
  }

  function storeForSessionCwd(rowCwd?: string): TranscriptStore {
    if (!rowCwd || rowCwd === options.cwd) return transcriptStore;
    let store = externalTranscriptStores.get(rowCwd);
    if (!store) {
      store = new TranscriptStore(rowCwd);
      externalTranscriptStores.set(rowCwd, store);
    }
    return store;
  }

  function warmSessionSearchIndex(rows: readonly SessionInfo[]): void {
    const missing = rows.filter(row => row.sessionId && !sessionPreviewCache.has(row.sessionId));
    if (!missing.length || quitting) {
      sessionIndexing = undefined;
      return;
    }
    const token = ++sessionSearchToken;
    const total = missing.length;
    let done = 0;
    sessionIndexing = { done, total };
    void (async () => {
      const [knownBrainIds, knownCacheFiles] = await Promise.all([
        listAvailableBrainSessionIds(),
        transcriptStore.listCachedFiles(),
      ]);
      if (quitting || token !== sessionSearchToken) return;
      const activeSid = stateManager.activeSessionId;
      if (activeSid) {
        const activeConv = stateManager.getConversation();
        if (activeConv.entries.length && !sessionPreviewCache.has(activeSid)) {
          sessionPreviewCache.set(activeSid, buildSessionPreviewFromEntries(activeConv.entries, 'cache', false));
        }
      }
      let cursor = 0;
      const workerCount = Math.min(6, missing.length);
      const runWorker = async (): Promise<void> => {
        while (cursor < missing.length && !quitting && token === sessionSearchToken) {
          const row = missing[cursor++]!;
          const sid = row.sessionId;
          if (!sessionPreviewCache.has(sid)) {
            const store = storeForSessionCwd(row.cwd);
            const isLocalStore = store === transcriptStore;
            const preview = await readSessionPreview(sid, store, {
              maxReadBytes: 96_000,
              maxEntries: 30,
              ...(isLocalStore ? { knownCacheFiles } : {}),
              knownBrainIds,
            }).catch(() => undefined);
            sessionPreviewCache.set(sid, preview ?? null);
          }
          done++;
          sessionIndexing = { done, total };
          if (done % 12 === 0 && !quitting && panel?.kind === 'sessions') scheduleRender();
        }
      };
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    })().catch(() => {}).finally(() => {
      if (token !== sessionSearchToken) return;
      sessionIndexing = undefined;
      if (!quitting && panel?.kind === 'sessions') scheduleRender();
    });
  }

  function requestSessionPreview(id: string): void {
    if (!id || sessionPreviewCache.has(id) || sessionPreviewInFlight.has(id) || quitting) return;
    if (id === stateManager.activeSessionId) {
      const activeConv = stateManager.getConversation();
      if (activeConv.entries.length) {
        sessionPreviewCache.set(id, buildSessionPreviewFromEntries(activeConv.entries, 'cache', false));
        if (!quitting && panel?.kind === 'sessions') scheduleRender();
        return;
      }
    }
    sessionPreviewInFlight.add(id);
    const store = storeForSessionCwd(sessionInfo.get(id)?.cwd);
    void readSessionPreview(id, store).then(preview => {
      sessionPreviewInFlight.delete(id);
      sessionPreviewCache.set(id, preview ?? null);
      if (!quitting && panel?.kind === 'sessions') scheduleRender();
    }).catch(() => {
      sessionPreviewInFlight.delete(id);
      sessionPreviewCache.set(id, null);
    });
  }

  let lastIdleEscapeAt = 0;

  function jumpLatestReply(): void {
    if (!surface) return;
    const conv = stateManager.getConversation();
    const st = stateManager.getActive();
    let target: TranscriptEntry | undefined;
    for (let i = conv.entries.length - 1; i >= 0; i--) {
      const candidate = conv.entries[i]!;
      if (candidate.type === 'message' && candidate.role === 'agent') {
        target = candidate;
        break;
      }
    }
    if (!target) {
      showToast('No assistant reply to jump to');
      return;
    }
    const globalIdx = conv.entries.indexOf(target);
    if (globalIdx >= 0) {
      const needed = conv.entries.length - globalIdx;
      if (needed > st.historyVisibleCount) {
        st.historyVisibleCount = needed + 20;
        render();
      }
    }
    surface.reveal(`main.conversation.${target.id}`, 'start');
    showToast('Jumped to start of latest reply');
  }

  function jumpUserTurn(direction: -1 | 1): void {
    const st = stateManager.getActive();
    const conv = stateManager.getConversation();
    const userEntries = conv.entries.filter(
      (entry): entry is Extract<TranscriptEntry, { type: 'message' }> => entry.type === 'message' && entry.role === 'user',
    );
    if (!userEntries.length || !surface) return;
    let nextIdx: number;
    if (st.focusedTurnIndex === undefined) {
      nextIdx = direction === -1 ? userEntries.length - 1 : userEntries.length;
    } else {
      nextIdx = st.focusedTurnIndex + direction;
    }
    if (nextIdx >= userEntries.length) {
      st.focusedTurnIndex = undefined;
      surface.scroll('main.conversation', 'end');
      showToast('Jumped to latest');
      return;
    }
    nextIdx = Math.max(0, nextIdx);
    st.focusedTurnIndex = nextIdx;
    const target = userEntries[nextIdx]!;
    const globalIdx = conv.entries.indexOf(target);
    if (globalIdx >= 0) {
      const needed = conv.entries.length - globalIdx;
      if (needed > st.historyVisibleCount) {
        st.historyVisibleCount = needed + 20;
        render();
      }
    }
    surface.reveal(`main.conversation.${target.id}`, 'start');
    showToast(`Turn ${nextIdx + 1}/${userEntries.length}`);
  }

  async function loadDeeperBrainHistory(): Promise<void> {
    const targetId = stateManager.activeSessionId;
    if (!targetId || quitting || busy) return;
    const brain = await readOfficialBrainTranscript(targetId, { maxEntries: 400, maxReadBytes: 8_000_000 });
    if (quitting || stateManager.activeSessionId !== targetId) return;
    if (!brain || !brain.entries.length) {
      showToast('No older brain log entries found');
      return;
    }
    const conv = stateManager.getConversation();
    conv.restoreEntries([
      ...brain.entries,
      {
        type: 'notice',
        id: `history-restored-${Date.now()}`,
        text: brain.truncated
          ? `Showing latest ${brain.entries.length} entries from official session log.`
          : `Loaded full ${brain.entries.length} entries from official session log.`,
        error: false,
      },
    ]);
    const st = stateManager.getActive();
    st.historyVisibleCount = Math.max(st.historyVisibleCount, brain.entries.length + 10);
    render();
    showToast(`Loaded ${brain.entries.length} history entries`);
  }

  function persistActiveTranscript(): Promise<void> {
    const sid = stateManager.activeSessionId;
    const conv = stateManager.getConversation();
    if (!sid || !conv.entries.some(entry => entry.type === 'message')) {
      return Promise.resolve();
    }
    sessionPreviewCache.delete(sid);
    return transcriptStore.save(sid, conv.entries).catch(() => {});
  }

  async function hydrateSessionHistoryFallback(
    token: number,
    targetSessionId: string,
    fallback: Conversation | undefined,
    mode: 'load' | 'resume',
    preloadedDisk?: { entries: TranscriptEntry[]; truncated: boolean },
  ): Promise<void> {
    const currentConv = stateManager.getConversation();
    if (quitting || stateManager.activeSessionId !== targetSessionId || hasRichConversationHistory(currentConv)) return;
    if (fallback && hasRichConversationHistory(fallback)) {
      stateManager.replaceActiveConversation(fallback);
      render();
      return;
    }
    const disk = preloadedDisk ?? selectRicherTranscript(
      ...(await Promise.all([
        transcriptStore.load(targetSessionId),
        readOfficialBrainTranscript(targetSessionId),
      ])),
    );
    if (quitting || stateManager.activeSessionId !== targetSessionId || replayCoordinator.currentToken !== token) return;
    const liveConv = stateManager.getConversation();
    if (hasRichConversationHistory(liveConv)) return;
    const preNoticeEntryCount = liveConv.entries.filter(entry => entry.type !== 'notice').length;
    const hadDiskEntries = Boolean(disk && disk.entries.length > preNoticeEntryCount);
    if (hadDiskEntries && disk) {
      liveConv.restoreEntries([
        ...disk.entries,
        {
          type: 'notice',
          id: `history-restored-${Date.now()}`,
          text: disk.truncated
            ? `Showing latest ${disk.entries.length} entries from local session history.`
            : 'Restored conversation history from local session log.',
          error: false,
          ...(disk.truncated ? { action: 'load_deeper_history' as const } : {}),
        },
      ]);
    } else if (!preNoticeEntryCount) {
      liveConv.notice(mode === 'resume'
        ? 'Resumed active ACP session context without replaying earlier history. Send a message to continue.'
        : 'Antigravity loaded this session context without replaying earlier history. Send a message to continue.');
    } else {
      liveConv.notice('Antigravity replayed partial user history; backend session context is active.');
    }
    replayCoordinator.enterFallbackWatching(token, {
      hadDiskEntries,
      preNoticeEntryCount,
      onLateRichReplay: entries => {
        if (quitting || stateManager.activeSessionId !== targetSessionId) return;
        stateManager.getConversation().restoreEntries(entries);
        render();
        if (!panel) surface?.scroll('main.conversation', 'end');
      },
    });
  }

  function settleHistoryReplay(
    token: number,
    targetSessionId: string,
    fallback: Conversation | undefined,
    mode: 'load' | 'resume',
    preloadedDisk?: { entries: TranscriptEntry[]; truncated: boolean },
  ): void {
    replayCoordinator.markRpcResolved(token, (info: ReplaySettledInfo) => {
      void (async () => {
        if (quitting || stateManager.activeSessionId !== targetSessionId) return;
        const placeholderId = replayPlaceholderId;
        replayPlaceholderId = undefined;
        if (placeholderId) stateManager.getConversation().removeNotice(placeholderId);
        await hydrateSessionHistoryFallback(info.token, info.sessionId, fallback, mode, preloadedDisk);
        if (quitting || stateManager.activeSessionId !== targetSessionId) return;
        if (!busy && !sessionOperation && !disconnected && !agentConnecting) phase = 'Ready';
        render();
        if (!panel) surface?.scroll('main.conversation', 'end');
      })();
    });
  }

  function beginHistoryReplay(targetSessionId: string, mode: 'load' | 'resume'): number {
    replayPlaceholderId = undefined;
    return replayCoordinator.begin(targetSessionId, mode);
  }

  function scheduleRender(): void {
    if (quitting || !renderController) return;
    renderController.scheduleRender(busy, render);
  }

  function terminateExternal(): void {
    quit(false);
  }

  function terminate(): void {
    process.exitCode = 143;
    quit(false);
  }

  function interrupt(): void {
    process.exitCode = 130;
    quit(true);
  }

  function inputError(): void {
    process.exitCode = 1;
    quit(false);
  }

  function answer(permission: PermissionPrompt, optionId: string | null): void {
    // Ignore a click on a frame whose approval has already been resolved.
    if (quitting || permissions[0]?.id !== permission.id) return;
    const option = permission.request.options.find(option => option.optionId === optionId);
    if (optionId !== null && option?.kind !== 'allow_once' && option?.kind !== 'reject_once') return;
    permissions.shift();
    approvalChoice = 0;
    const step = stateManager.getConversation().getTool(permission.request.toolCall.toolCallId);
    if (step) step.approved = option?.kind === 'allow_once' ? 'once' : 'denied';
    permission.answer(optionId);
    render();
  }

  function stop(): void {
    if (!agent || !busy || cancelling) return;
    cancelling = true;
    phase = 'Cancelling';
    clearPermissions();
    clearElicitations();
    render();
    void agent.cancel().catch(error => {
      if (quitting) return;
      cancelling = false;
      phase = 'Cancellation failed';
      stateManager.getConversation().notice(error instanceof Error ? error.message : String(error), true);
      render();
    });
  }

  function blobForImage(cacheKey: string, base64: string, mimeType: string): string | undefined {
    const existing = blobCache.get(cacheKey);
    if (existing) return existing;
    if (!session || session.closed) return undefined;
    try {
      const id = session.blob(Buffer.from(base64, 'base64'), mimeType);
      if (blobCache.size >= 32) {
        const oldest = blobCache.keys().next().value;
        if (oldest !== undefined) blobCache.delete(oldest);
      }
      blobCache.set(cacheKey, id);
      return id;
    } catch {
      return undefined;
    }
  }

  function loadAntigravityLogoBlob(): string | undefined {
    if (!session || session.closed) return undefined;
    const assetPath = resolve(import.meta.dir, '..', 'assets', 'antigravity-logo.png');
    try {
      if (!existsSync(assetPath)) return undefined;
      const bytes = readFileSync(assetPath);
      return bytes.byteLength > 0 ? session.blob(bytes, 'image/png') : undefined;
    } catch {
      return undefined;
    }
  }

  function openInspect(title: string, item: InspectTarget, subtitle?: string): void {
    if (permissions.length || quitting) return;
    if (panel && panel.kind !== 'inspect') inspectReturnPanel = panel;
    else if (!panel) inspectReturnPanel = undefined;
    openPanel({ kind: 'inspect', title, subtitle, item });
  }

  function openDocReview(title: string, text: string, sourcePath?: string): void {
    if (permissions.length || quitting) return;
    docReview = createDocReviewState(title, text, sourcePath);
    openPanel({ kind: 'doc-review' });
  }

  function applyDocEvent(raw: Readonly<Record<string, unknown>>): void {
    if (!docReview) return;
    const updated = applyDocWireEvent(docReview, raw);
    if (!updated || updated === docReview) return;
    docReview = updated;
    render();
  }

  function sendDocReview(mode: 'send' | 'draft'): void {
    if (!docReview) return;
    const prompt = buildDocReviewPrompt(docReview);
    closePanel();
    if (mode === 'send' && !busy && agent && !disconnected) {
      submitPrompt(prompt);
    } else {
      stateManager.getActive().draft = { text: prompt, cursor: prompt.length };
      render();
      surface?.focus(DOCK_DRAFT_ID);
      showToast('Review feedback loaded into composer');
    }
  }

  function openInspectFile(rawPath: string, line?: number): void {
    if (permissions.length || quitting || !rawPath) return;
    const abs = resolve(options.cwd, rawPath);
    const label = formatPathLabel(abs, options.cwd);
    const subtitle = line ? `${label}:${line}` : label;
    try {
      const info = statSync(abs);
      if (info.isDirectory()) {
        void listDirectoryEntriesPreview(options.cwd, abs, 120, activeAdditionalDirs).then(pv => {
          if (!quitting) openInspect(pv.path, { type: 'dir', preview: pv }, pv.path);
        }).catch(err => {
          if (!quitting) showToast('Cannot inspect directory', err instanceof Error ? err.message : label);
        });
        return;
      }
    } catch {
      // Fall through to readWorkspaceTextPreview so any clean error surface shows via toast.
    }
    if (imageMimeType(abs)) {
      openInspect(basename(label), { type: 'image-path', path: abs }, subtitle);
      return;
    }
    void readWorkspaceTextPreview(options.cwd, abs, 64 * 1024, activeAdditionalDirs).then(pv => {
      if (!quitting) openInspect(basename(label), { type: 'file', path: pv.path, content: pv.text, truncated: pv.truncated }, subtitle);
    }).catch(err => {
      if (!quitting) showToast('Cannot open file', err instanceof Error ? err.message : label);
    });
  }

  function parentPanel(current: Panel): Panel | undefined {
    if (current.kind === 'inspect') return inspectReturnPanel;
    if (current.kind === 'task-inspect') return { kind: 'tasks' };
    if (current.kind === 'confirm') return current.returnTo;
    if (current.kind === 'template-save') return { kind: 'templates' };
    if (current.kind === 'mcp-add') return { kind: 'mcp' };
    if (current.kind === 'plugin-install' || current.kind === 'plugin-import') return { kind: 'plugins' };
    if (current.kind === 'worktree-new') return { kind: 'worktrees' };
    if (current.kind === 'account-switch') return { kind: 'account' };
    if (current.kind === 'orchestrator') {
      if (orchestratorFromSettings) return { kind: 'settings' };
      const mOpt = modelOption(metadata.configOptions);
      return mOpt ? { kind: 'config', id: mOpt.id } : { kind: 'settings' };
    }
    if ((current.kind === 'permissions' || current.kind === 'account' || current.kind === 'config') && settingsChildPanel) {
      return { kind: 'settings' };
    }
    return undefined;
  }

  function closePanel(): void {
    if (authBusy) return;
    reportAbort?.abort();
    extAbort?.abort();
    codeSearchAbort?.abort();
    btwAbort?.abort();
    clearTimeout(codeSearchTimer);
    codeSearchTimer = undefined;
    if (panel?.kind === 'inspect' && inspectReturnPanel) {
      const back = inspectReturnPanel;
      inspectReturnPanel = undefined;
      openPanel(back);
      return;
    }
    inspectReturnPanel = undefined;
    settingsChildPanel = false;
    prefsFocus = undefined;
    panel = undefined;
    panelError = '';
    syncTaskPolling(undefined);
    sessionSearchToken++;
    sessionIndexing = undefined;
    gitDiffCache.clear();
    cachedDiffsConversation = undefined;
    cachedSessionDiffs = [];
    autocompleteDismissed = true;
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function stepBackPanel(): void {
    if (authBusy || !panel) return;
    if (panel.kind === 'followup') {
      cancelFollowUp();
      return;
    }
    const back = parentPanel(panel);
    if (back) {
      inspectReturnPanel = undefined;
      openPanel(back);
      return;
    }
    closePanel();
  }

  function loadReport(command: OfficialReport): void {
    reportAbort?.abort();
    const request = new AbortController();
    reportAbort = request;
    reportLoading = true;
    reportText = '';
    panelError = '';
    if (command === 'usage') {
      usageHeatmapLoading = true;
      const weeks = viewportCols() < 84 ? 12 : 16;
      const sessionsSource = allListedSessions.length ? allListedSessions : listedSessions;
      void readAgyUsageActivity({
        listedSessions: sessionsSource,
        activeEntries: stateManager.getConversation().entries,
        activeSessionId: stateManager.activeSessionId,
        weeks,
      }).then(grid => {
        if (!quitting && reportAbort === request) usageHeatmap = grid;
      }).finally(() => {
        if (!quitting && reportAbort === request) {
          usageHeatmapLoading = false;
          render();
        }
      });
    }
    render();
    reportTask = readOfficialReport({ ...options, signal }, command, request.signal).then(text => {
      if (!request.signal.aborted) reportText = text;
    }).catch(error => {
      if (!request.signal.aborted) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      if (reportAbort !== request) return;
      reportLoading = false;
      render();
    });
  }

  function sessionTitle(id: string): string {
    return localNames.get(id) || sessionInfo.get(id)?.title || `Conversation ${id.slice(0, 8)}`;
  }

  function modeOption(): SessionConfigOption | undefined {
    return metadata.configOptions.find(option => option.id === 'mode' || option.category === 'mode');
  }

  function availableCommands(): Command[] {
    const commands = commandCatalog(metadata.availableCommands);
    return agent && !disconnected ? commands : commands.filter(command =>
      command.local === 'account' || command.local === 'login' || command.local === 'help' ||
      command.local === 'keys' || command.local === 'update' || command.local === 'exit');
  }

  function loginMethod(): AuthMethodTerminal | undefined {
    return authentication.terminalMethods.find(method => !terminalLoginProblem(method)) ?? authentication.terminalMethods[0];
  }

  function requestLogin(changeAccount: boolean): void {
    if (busy || changingConfig || sessionOperation || permissions.length || authBusy || quitting) return;
    const method = loginMethod();
    const problem = method ? terminalLoginProblem(method) : 'agy did not advertise a supported terminal login method.';
    if (!method || problem) { panelError = problem ?? 'No terminal login method.'; render(); return; }
    const connected = agent;
    if (changeAccount && (!connected || disconnected || !authentication.logout)) {
      panelError = 'A connected agy session with logout support is required to change accounts.';
      render();
      return;
    }
    authBusy = true;
    panelError = '';
    reportAbort?.abort();
    render();
    authTask = (async () => {
      await reportTask;
      if (quitting) return;
      const handoffSessionId = stateManager.activeSessionId || undefined;
      if (changeAccount) await connected?.logout();
      if (quitting) return;
      quit(false);
      outcome = { kind: 'login', method, draft: stateManager.getActive().draft, ...(handoffSessionId ? { previousSessionId: handoffSessionId } : {}) };
    })().catch(error => {
      if (!quitting) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      authBusy = false;
      render();
    });
  }

  function configLockReason(): string | undefined {
    return getConfigLockReason({
      agent,
      disconnected,
      agentConnecting,
      busy,
      changingConfig,
      startupSyncingConfig,
      sessionOperation,
      authBusy,
      hasPendingPermissions: permissions.length > 0,
    });
  }

  function runSessionAction(label: string, action: (connected: AgentSession) => Promise<void>): void {
    if (quitting) return;
    const lock = getConfigLockReason({
      agent,
      disconnected,
      agentConnecting,
      busy,
      changingConfig,
      sessionOperation,
      authBusy,
      hasPendingPermissions: permissions.length > 0,
    });
    if (lock || !agent) {
      showToast(`Cannot ${label.toLowerCase()}`, lock ?? 'Antigravity session is not ready yet');
      return;
    }
    configSyncToken++;
    sessionOperation = label;
    panelError = '';
    render();
    const active = agent;
    sessionTask = (async () => {
      await configSyncPromise.catch(() => {});
      if (quitting) return;
      await action(active);
    })().catch(error => {
      if (quitting) return;
      const message = error instanceof Error ? error.message : String(error);
      if (panel?.kind === 'sessions' || panel?.kind === 'rename') panelError = message;
      else stateManager.getConversation().notice(message, true);
      phase = 'Session action failed';
    }).finally(() => {
      sessionOperation = undefined;
      render();
    });
  }

  function loadSessions(append = false, silent = false, allWorkspaces = false): void {
    const active = agent;
    if (!active?.capabilities.listSessions || disconnected || quitting) return;
    const inFlight = allWorkspaces ? allSessionsPrefetchInFlight : sessionsPrefetchInFlight;
    if (inFlight && !append) {
      if (!silent) {
        if (allWorkspaces) allSessionsLoading = true;
        else sessionsLoading = true;
        panelError = '';
        render();
      }
      return;
    }
    if (allWorkspaces) allSessionsLoading = true;
    else sessionsLoading = true;
    if (!silent) { panelError = ''; render(); }
    const task = (async () => {
      let cursor = append ? (allWorkspaces ? allNextSessionsCursor : nextSessionsCursor) : undefined;
      const rows = new Map((append ? (allWorkspaces ? allListedSessions : listedSessions) : []).map(row => [row.sessionId, row]));
      const maxPages = append ? 1 : 2;
      for (let page = 0; page < maxPages; page++) {
        const response = await active.listSessions(cursor, allWorkspaces ? { allWorkspaces: true } : undefined);
        if (quitting) return;
        for (const row of response.sessions) {
          rows.set(row.sessionId, row);
          sessionInfo.set(row.sessionId, row);
        }
        const merged = [...rows.values()];
        cursor = response.nextCursor ?? undefined;
        if (allWorkspaces) {
          allListedSessions = merged;
          allNextSessionsCursor = cursor;
          allSessionsLoadedAt = Date.now();
        } else {
          listedSessions = merged;
          nextSessionsCursor = cursor;
          sessionsLoadedAt = Date.now();
        }
        if (page === 0 && !append) panelSelection = 0;
        if (!quitting && panel?.kind === 'sessions') render();
        const missingNameIds = response.sessions
          .map(row => row.sessionId)
          .filter(id => !localNames.has(id));
        if (missingNameIds.length) {
          const foundNames = await names.getMany(missingNameIds);
          let changed = false;
          for (const [sid, found] of foundNames) {
            if (found) changed = true;
            localNames.set(sid, found);
          }
          if (changed && !quitting && panel?.kind === 'sessions') scheduleRender();
        }
        if (!cursor) break;
      }
      if (!quitting && panel?.kind === 'sessions') {
        warmSessionSearchIndex(allWorkspaces ? allListedSessions : listedSessions);
      }
    })().catch(error => {
      if (!quitting && !silent) {
        panelError = error instanceof Error ? error.message : String(error);
      }
    }).finally(() => {
      if (allWorkspaces) {
        if (allSessionsPrefetchInFlight === task) allSessionsPrefetchInFlight = undefined;
        allSessionsLoading = false;
      } else {
        if (sessionsPrefetchInFlight === task) sessionsPrefetchInFlight = undefined;
        sessionsLoading = false;
      }
      if (!quitting) render();
    });
    if (!append) {
      if (allWorkspaces) allSessionsPrefetchInFlight = task;
      else sessionsPrefetchInFlight = task;
    }
  }

  function loadExtensions(kind: 'mcp' | 'plugins' | 'agents'): void {
    extAbort?.abort();
    const request = new AbortController();
    extAbort = request;
    extLoading = true;
    panelError = '';
    render();
    const task = kind === 'mcp'
      ? listMcpServers({ ...options, signal }, request.signal).then(rows => { mcpServers = rows; })
      : kind === 'plugins'
        ? listPlugins({ ...options, signal }, request.signal).then(rows => { pluginsList = rows; })
        : listAgents({ ...options, signal }, request.signal).then(rows => { agentsList = rows; });
    void task.catch(error => {
      if (!request.signal.aborted && !quitting) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      if (extAbort !== request || quitting) return;
      extLoading = false;
      render();
    });
  }

  function runExtAction(action: (reqSignal: AbortSignal) => Promise<void>): void {
    if (extLoading) return;
    extAbort?.abort();
    const request = new AbortController();
    extAbort = request;
    extLoading = true;
    panelError = '';
    render();
    void action(request.signal).catch(error => {
      if (!request.signal.aborted && !quitting) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      if (extAbort !== request || quitting) return;
      extLoading = false;
      render();
    });
  }

  function toggleMcp(name: string, enable: boolean): void {
    runExtAction(async reqSignal => {
      await setMcpServerEnabled({ ...options, signal }, name, enable, reqSignal);
      mcpServers = await listMcpServers({ ...options, signal }, reqSignal);
      if (!quitting) showToast(`${name} ${enable ? 'enabled' : 'disabled'}`, 'Applies to new agy sessions');
    });
  }

  function runAddMcp(raw: string): void {
    let spec;
    try {
      spec = parseMcpAddCommand(raw);
    } catch (error) {
      panelError = error instanceof Error ? error.message : String(error);
      render();
      return;
    }
    runExtAction(async reqSignal => {
      await addMcpServer({ ...options, signal }, spec, reqSignal);
      mcpServers = await listMcpServers({ ...options, signal }, reqSignal);
      if (!quitting) {
        pickerSelected = spec.name;
        openPanel({ kind: 'mcp' });
        showToast(`Added MCP server ${spec.name}`, 'Applies to new agy sessions');
      }
    });
  }

  function runRemoveMcp(name: string): void {
    runExtAction(async reqSignal => {
      await removeMcpServer({ ...options, signal }, name, reqSignal);
      mcpServers = await listMcpServers({ ...options, signal }, reqSignal);
      if (!quitting) {
        pickerSelected = mcpServers[0]?.name ?? '';
        openPanel({ kind: 'mcp' });
        showToast(`Removed MCP server ${name}`);
      }
    });
  }

  function togglePlugin(name: string, enable: boolean): void {
    runExtAction(async reqSignal => {
      await setPluginEnabled({ ...options, signal }, name, enable, reqSignal);
      pluginsList = await listPlugins({ ...options, signal }, reqSignal);
      if (!quitting) showToast(`${name} ${enable ? 'enabled' : 'disabled'}`, 'Applies to new agy sessions');
    });
  }

  function formatValidationReport(plugin: PluginEntry, report: PluginValidationReport): string {
    const hasErrors = report.findings.some(f => f.severity.toLowerCase() === 'error');
    const componentSummary = Object.entries(report.components).map(([k, v]) => `${k}=${v}`).join(', ');
    const lines = [
      `# Plugin validation: ${report.name || plugin.name}`,
      '',
      `- Directory: \`${report.dir || plugin.path}\``,
      `- Valid: ${hasErrors ? 'no' : 'yes'}`,
      `- Manifest: \`${report.manifest || 'unknown'}\``,
      ...(componentSummary ? [`- Components: ${componentSummary}`] : []),
      `- Findings: ${report.findings.length}`,
    ];
    if (report.findings.length) {
      lines.push('', '## Findings', '');
      for (const finding of report.findings) {
        const location = finding.file ? `\`${finding.file}\`: ` : '';
        lines.push(`- **${finding.severity.toUpperCase()}**: ${location}${finding.message}`);
      }
    }
    return lines.join('\n');
  }

  function runValidatePlugin(plugin: PluginEntry): void {
    if (!plugin.path) {
      panelError = 'Plugin path was not reported by agy.';
      render();
      return;
    }
    runExtAction(async reqSignal => {
      const report = await validatePlugin({ ...options, signal }, plugin.path, false, reqSignal);
      if (!quitting) {
        const text = formatValidationReport(plugin, report);
        const hasErrors = report.findings.some(f => f.severity.toLowerCase() === 'error');
        openInspect(`Validate: ${plugin.name}`, { type: 'file', path: plugin.path, content: text },
          !report.findings.length ? 'Validation passed' : `${report.findings.length} finding(s)${hasErrors ? ' (errors)' : ''}`);
      }
    });
  }

  function runInstallPlugin(target: string): void {
    runExtAction(async reqSignal => {
      await installPlugin({ ...options, signal }, target, reqSignal);
      pluginsList = await listPlugins({ ...options, signal }, reqSignal);
      if (!quitting) {
        openPanel({ kind: 'plugins' });
        showToast('Installed plugin', target.trim());
      }
    });
  }

  function runUninstallPlugin(name: string): void {
    runExtAction(async reqSignal => {
      await uninstallPlugin({ ...options, signal }, name, reqSignal);
      pluginsList = await listPlugins({ ...options, signal }, reqSignal);
      if (!quitting) {
        pickerSelected = pluginsList[0]?.name ?? '';
        openPanel({ kind: 'plugins' });
        showToast(`Uninstalled plugin ${name}`);
      }
    });
  }

  function runImportPlugins(source: string): void {
    runExtAction(async reqSignal => {
      const out = await importPlugins({ ...options, signal }, source, reqSignal);
      pluginsList = await listPlugins({ ...options, signal }, reqSignal);
      if (!quitting) {
        openPanel({ kind: 'plugins' });
        showToast('Imported plugins', out.split(/\r?\n/)[0] || source.trim());
      }
    });
  }

  function loadRemoteControlStatus(): void {
    if (quitting || remoteControlLoading) return;
    remoteControlLoading = true;
    panelError = '';
    render();
    void getRemoteControlStatus({ ...options, signal }).then(status => {
      if (!quitting) remoteControlStatus = status;
    }).catch(error => {
      if (!quitting) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      remoteControlLoading = false;
      if (!quitting) render();
    });
  }

  function runRemoteControlToggle(action: 'start' | 'stop'): void {
    if (quitting || remoteControlLoading) return;
    remoteControlLoading = true;
    panelError = '';
    render();
    const task = action === 'start'
      ? startRemoteControl({ ...options, signal })
      : stopRemoteControl({ ...options, signal });
    void task.then(async out => {
      if (quitting) return;
      remoteControlStatus = await getRemoteControlStatus({ ...options, signal }).catch(() => remoteControlStatus);
      showToast(action === 'start' ? 'Remote Control started' : 'Remote Control stopped', out.split(/\r?\n/)[0] || undefined);
    }).catch(error => {
      if (!quitting) panelError = error instanceof Error ? error.message : String(error);
    }).finally(() => {
      remoteControlLoading = false;
      if (!quitting) render();
    });
  }

  function reloadMcpSession(): void {
    if (quitting || agentConnecting || authBusy || busy || permissions.length || !connectRunner) {
      showToast('Cannot reload MCP right now', busy ? 'Wait for the current turn to finish' : 'Session busy');
      return;
    }
    const resumeId = stateManager.activeSessionId || undefined;
    const oldAgent = agent;
    agent = undefined;
    disconnected = true;
    closePanel();
    showToast('Reloading agy ACP session', 'Applying MCP and plugin changes...');
    void (oldAgent ? oldAgent.close().catch(() => {}) : Promise.resolve()).then(() => {
      if (!quitting && connectRunner) startup = connectRunner(resumeId);
    });
  }

  function saveCurrentWorkspaceProfile(accountHintOverride?: string): void {
    const curModel = modelOption(metadata.configOptions);
    const curThinking = thinkingOption(metadata.configOptions);
    const curMode = modeOption();
    const nextHint = accountHintOverride !== undefined ? accountHintOverride : workspaceProfile?.accountHint;
    void profileStore.save(options.cwd, {
      ...(curModel ? { model: String(curModel.currentValue) } : {}),
      ...(curThinking ? { thinking: String(curThinking.currentValue) } : {}),
      ...(curMode ? { mode: String(curMode.currentValue) } : {}),
      ...(options.agentName ? { agentName: options.agentName } : {}),
      ...(activeAdditionalDirs.length ? { additionalDirectories: [...activeAdditionalDirs] } : {}),
      ...(nextHint ? { accountHint: nextHint } : {}),
    }).then(saved => {
      if (quitting) return;
      workspaceProfile = saved;
      showToast('Workspace profile saved', options.cwd);
      render();
    }).catch(error => {
      if (!quitting) showToast('Could not save profile', error instanceof Error ? error.message : String(error));
    });
  }

  function clearCurrentWorkspaceProfile(): void {
    void profileStore.remove(options.cwd).then(() => {
      if (quitting) return;
      workspaceProfile = undefined;
      showToast('Workspace profile cleared');
      render();
    }).catch(() => {});
  }

  function toggleMicServe(arg?: string): void {
    const cmd = (arg ?? '').trim().toLowerCase();
    if (cmd === 'status') {
      showToast(
        micServe?.running ? `Mic daemon active (${micServe.addr})` : 'Mic daemon stopped',
        micServe?.running ? `PID ${micServe.pid ?? '?'}` : 'Run /mic start to launch agy mic-serve on 127.0.0.1:4713',
      );
      return;
    }
    const shouldStart = cmd === 'start' || cmd === 'on' ? true : (cmd === 'stop' || cmd === 'off' ? false : !micServe?.running);
    if (!shouldStart) {
      micServe?.stop();
      micServe = undefined;
      showToast('Mic daemon stopped');
      render();
      return;
    }
    if (micServe?.running) {
      showToast('Mic daemon already active', micServe.addr);
      return;
    }
    try {
      micServe = startAgyMicServe(options.executable ?? 'agy', options.cwd, '127.0.0.1:4713', () => {
        micServe = undefined;
        if (!quitting) render();
      });
      showToast('Mic daemon started', `agy mic-serve on ${micServe.addr}`);
      render();
    } catch (error) {
      showToast('Could not start mic daemon', error instanceof Error ? error.message : String(error));
    }
  }

  function inspectExternalAgyFile(title: string, rawPath: string): void {
    if (permissions.length || quitting || !rawPath) return;
    const abs = normalizeWorkspacePath(resolve(options.cwd, rawPath));
    if (isBlockedSecretFilename(abs)) {
      showToast('Access blocked', 'Refusing to read potential secret/credential files');
      return;
    }
    const home = homedir();
    const allowedRoots = [
      options.cwd,
      ...activeAdditionalDirs,
      join(home, '.gemini', 'antigravity-cli'),
      join(home, '.gemini', 'config'),
      join(home, '.skills-library'),
    ].map(normalizeWorkspacePath);
    const allowed = allowedRoots.some(root => {
      if (process.platform === 'win32') {
        const a = abs.toLowerCase();
        const r = root.toLowerCase();
        return a === r || a.startsWith(`${r}${sep}`);
      }
      return abs === root || abs.startsWith(`${root}${sep}`);
    });
    if (!allowed) {
      openInspectFile(rawPath);
      return;
    }
    try {
      const st = statSync(abs);
      if (!st.isFile()) {
        showToast('Cannot inspect file', `Not a file: ${rawPath}`);
        return;
      }
      if (st.size > 2 * 1024 * 1024) {
        showToast('File too large', 'External file preview is capped at 2 MB');
        return;
      }
    } catch (err) {
      showToast('Cannot inspect file', err instanceof Error ? err.message : rawPath);
      return;
    }
    void readFile(abs, 'utf8').then(content => {
      if (quitting) return;
      const truncated = content.length > 64 * 1024;
      openInspect(title, {
        type: 'file',
        path: formatPathLabel(abs, options.cwd),
        content: truncated ? content.slice(0, 64 * 1024) : content,
        ...(truncated ? { truncated: true } : {}),
      }, formatPathLabel(abs, options.cwd));
    }).catch(err => {
      if (!quitting) showToast('Cannot inspect file', err instanceof Error ? err.message : rawPath);
    });
  }

  function openArtifactItem(artifact: SessionArtifactEntry): void {
    if (permissions.length || quitting) return;
    const safePath = resolveSafeArtifactPath(stateManager.activeSessionId, artifact.path);
    if (!safePath) {
      showToast('Access blocked', 'Artifact path must stay inside the active session brain directory');
      return;
    }
    if (artifact.kind === 'image') {
      openInspect(artifact.name, { type: 'image-path', path: safePath }, formatPathLabel(safePath, options.cwd));
      return;
    }
    if (artifact.kind === 'markdown') {
      try {
        const st = statSync(safePath);
        if (st.size > 512 * 1024) {
          showToast('Artifact too large', 'Markdown artifact review is capped at 512 KB');
          return;
        }
      } catch (err) {
        showToast('Cannot open artifact', err instanceof Error ? err.message : artifact.name);
        return;
      }
      void readFile(safePath, 'utf8').then(text => {
        if (!quitting) openDocReview(artifact.name, text.slice(0, 128 * 1024), safePath);
      }).catch(err => {
        if (!quitting) showToast('Cannot open artifact', err instanceof Error ? err.message : artifact.name);
      });
      return;
    }
    inspectExternalAgyFile(artifact.name, safePath);
  }

  function refreshSkills(): void {
    if (quitting) return;
    extLoading = true;
    panelError = '';
    render();
    void discoverAgySkills(options.cwd, activeAdditionalDirs).then(rows => {
      if (!quitting) skillsList = rows;
    }).catch(err => {
      if (!quitting) panelError = err instanceof Error ? err.message : String(err);
    }).finally(() => {
      if (!quitting) { extLoading = false; render(); }
    });
  }

  function refreshHooks(): void {
    if (quitting) return;
    extLoading = true;
    panelError = '';
    render();
    void discoverAgyHooks(options.cwd, activeAdditionalDirs).then(rows => {
      if (!quitting) hooksList = rows;
    }).catch(err => {
      if (!quitting) panelError = err instanceof Error ? err.message : String(err);
    }).finally(() => {
      if (!quitting) { extLoading = false; render(); }
    });
  }

  function refreshArtifacts(): void {
    if (quitting) return;
    extLoading = true;
    panelError = '';
    render();
    void listSessionArtifacts(stateManager.activeSessionId).then(rows => {
      if (!quitting) artifactsList = rows;
    }).catch(err => {
      if (!quitting) panelError = err instanceof Error ? err.message : String(err);
    }).finally(() => {
      if (!quitting) { extLoading = false; render(); }
    });
  }

  function runCodeSearchNow(query: string): void {
    codeSearchAbort?.abort();
    clearTimeout(codeSearchTimer);
    codeSearchTimer = undefined;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      codeSearchMatches = [];
      codeSearchLoading = false;
      panelError = '';
      render();
      return;
    }
    const req = new AbortController();
    codeSearchAbort = req;
    codeSearchLoading = true;
    panelError = '';
    render();
    const combinedSignal = signal ? AbortSignal.any([signal, req.signal]) : req.signal;
    void searchWorkspaceCode(options.cwd, trimmed, combinedSignal, activeAdditionalDirs).then(rows => {
      if (!quitting && codeSearchAbort === req) codeSearchMatches = rows;
    }).catch(err => {
      if (!req.signal.aborted && !quitting && codeSearchAbort === req) {
        panelError = err instanceof Error ? err.message : String(err);
      }
    }).finally(() => {
      if (!quitting && codeSearchAbort === req) {
        codeSearchLoading = false;
        render();
      }
    });
  }

  function scheduleCodeSearch(query: string): void {
    clearTimeout(codeSearchTimer);
    if (query.trim().length < 2) {
      runCodeSearchNow(query);
      return;
    }
    codeSearchTimer = setTimeout(() => {
      codeSearchTimer = undefined;
      if (!quitting && panel?.kind === 'codesearch') runCodeSearchNow(query);
    }, 180);
  }

  function updateOrchestratorSettings(next: OrchestratorSettings, activateOrchestrator = false): void {
    try {
      agySettings = updateAgySettings({ orchestrator: next });
      showToast('Orchestrator settings saved', formatOrchestratorSummary(agySettings.orchestrator));
    } catch (err) {
      showToast('Could not save settings.json', err instanceof Error ? err.message : String(err));
      return;
    }
    if (activateOrchestrator) {
      const mOpt = modelOption(metadata.configOptions);
      if (mOpt?.type === 'select') {
        const vals = configValues(mOpt);
        const target =
          vals.find(v => v.value === 'gemini-pro-orchestrator-neon') ??
          vals.find(v => isOrchestratorModelId(v.value) || isOrchestratorModelId(v.name));
        if (target) {
          closePanel();
          if (mOpt.currentValue !== target.value) changeConfig(mOpt, target.value);
          return;
        }
      }
    }
    render();
  }

  function forkActiveSession(optionalName?: string): void {
    if (!agent?.capabilities.forkSession || !agent.forkSession) {
      showToast('Fork unavailable', 'Active agy ACP server did not advertise session/fork');
      return;
    }
    const sourceEntries = [...stateManager.getConversation().entries];
    runSessionAction('Forking conversation', async connected => {
      await persistActiveTranscript();
      const forkedId = await connected.forkSession!();
      if (quitting) return;
      const forkedConv = stateManager.getConversation();
      if (sourceEntries.length > 0 && forkedConv.entries.length === 0) {
        forkedConv.restoreEntries(sourceEntries);
      }
      forkedConv.notice(`Forked conversation (${forkedId.slice(0, 8)}).`);
      if (optionalName?.trim()) {
        const cleanName = optionalName.trim().slice(0, 160);
        await names.set(forkedId, cleanName);
        localNames.set(forkedId, cleanName);
      }
      await persistActiveTranscript();
      void startConfigSync(connected, false, true);
      closePanel();
      phase = 'Ready';
      showToast(`Forked session ${forkedId.slice(0, 8)}`, optionalName?.trim() || 'Parallel ACP thread ready');
      render();
      surface?.scroll('main.conversation', 'end');
    });
  }

  function stopBtwQuestion(): void {
    btwAbort?.abort();
    btwAbort = undefined;
    if (panel?.kind === 'btw' && panel.loading) {
      panel = { ...panel, loading: false, error: panel.error || 'Cancelled.' };
      render();
    }
  }

  function runBtwQuestion(rawQuestion: string): void {
    const question = rawQuestion.trim();
    if (!question) {
      showToast('Usage: /btw <question>', 'Ask a quick side question without interrupting the main session');
      return;
    }
    btwAbort?.abort();
    const req = new AbortController();
    btwAbort = req;
    openPanel({ kind: 'btw', question, answer: '', loading: true });
    const bin = options.executable ?? 'agy';
    let spec: ReturnType<typeof buildSpawnSpec>;
    try {
      spec = buildSpawnSpec(bin, [
        '--print',
        question,
        '--output-format',
        'text',
        '--disable-slash-commands',
        '--sandbox',
        '--print-timeout',
        '90s',
      ]);
    } catch (err) {
      if (btwAbort === req) btwAbort = undefined;
      if (panel?.kind === 'btw') {
        panel = { ...panel, loading: false, error: err instanceof Error ? err.message : String(err) };
        render();
      }
      return;
    }
    const child = spawn(spec.command, spec.args, {
      cwd: options.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
    });
    const maxBtwBytes = 512 * 1024;
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutTruncated = false;
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      if (stdoutBytes >= maxBtwBytes) {
        stdoutTruncated = true;
        return;
      }
      const chunkBytes = Buffer.byteLength(chunk, 'utf8');
      if (stdoutBytes + chunkBytes <= maxBtwBytes) {
        stdout += chunk;
        stdoutBytes += chunkBytes;
      } else {
        const remaining = Math.max(0, maxBtwBytes - stdoutBytes);
        stdout += Buffer.from(chunk, 'utf8').subarray(0, remaining).toString('utf8');
        stdoutBytes = maxBtwBytes;
        stdoutTruncated = true;
      }
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      if (stderrBytes >= maxBtwBytes) return;
      const chunkBytes = Buffer.byteLength(chunk, 'utf8');
      if (stderrBytes + chunkBytes <= maxBtwBytes) {
        stderr += chunk;
        stderrBytes += chunkBytes;
      } else {
        const remaining = Math.max(0, maxBtwBytes - stderrBytes);
        stderr += Buffer.from(chunk, 'utf8').subarray(0, remaining).toString('utf8');
        stderrBytes = maxBtwBytes;
      }
    });
    const timer = setTimeout(() => req.abort(), 90_000);
    req.signal.addEventListener('abort', () => {
      try { child.kill('SIGTERM'); } catch {}
    }, { once: true });
    child.once('error', err => {
      clearTimeout(timer);
      if (btwAbort !== req || quitting) return;
      btwAbort = undefined;
      if (panel?.kind === 'btw') {
        panel = { ...panel, loading: false, error: err.message };
        render();
      }
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (btwAbort !== req || quitting) return;
      btwAbort = undefined;
      const baseAnswer = stdout.trim();
      const cleanAnswer = stdoutTruncated && baseAnswer
        ? `${baseAnswer}\n\n[Output truncated at 512 KB]`
        : baseAnswer;
      const cleanErr = stderr.trim();
      if (cleanAnswer) lastBtwAnswer = cleanAnswer;
      if (panel?.kind === 'btw') {
        panel = {
          ...panel,
          loading: false,
          answer: cleanAnswer,
          ...(code !== 0 && !cleanAnswer ? { error: cleanErr || `agy -p exited with code ${code}` } : {}),
        };
        render();
      }
    });
  }

  function addExtraDirectory(rawPath: string): void {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      panelError = 'Enter a directory path to add.';
      render();
      return;
    }
    const resolvedDir = resolve(options.cwd, trimmed);
    if (!statSync(resolvedDir, { throwIfNoEntry: false })?.isDirectory()) {
      panelError = `Not a directory: ${trimmed}`;
      render();
      return;
    }
    const canonicalAdded = normalizeWorkspacePath(resolvedDir);
    if (canonicalAdded === normalizeWorkspacePath(options.cwd) ||
      activeAdditionalDirs.some(dir => normalizeWorkspacePath(dir) === canonicalAdded)) {
      closePanel();
      showToast('Directory already in workspace scope', formatPathLabel(resolvedDir, options.cwd));
      return;
    }
    activeAdditionalDirs = [...activeAdditionalDirs, resolvedDir];
    refreshWorkspaceFiles();
    if (agent?.capabilities.additionalDirectories === false) {
      closePanel();
      showToast('Added local workspace root', formatPathLabel(resolvedDir, options.cwd));
      return;
    }
    showToast('Adding workspace root & reloading ACP', formatPathLabel(resolvedDir, options.cwd));
    reloadMcpSession();
  }

  function toggleThinkingVisibility(explicitArg?: string): void {
    const arg = explicitArg?.trim().toLowerCase() ?? '';
    let next: boolean;
    if (arg === 'on' || arg === 'true' || arg === '1') next = true;
    else if (arg === 'off' || arg === 'false' || arg === '0') next = false;
    else if (!arg) next = !userPrefs.thoughtExpanded;
    else {
      showToast('Usage: /thinking [on|off]');
      return;
    }
    const conv = stateManager.getConversation();
    const st = stateManager.getActive();
    for (const entry of conv.entries) {
      if (entry.type === 'thought') st.thoughtFoldOverrides.set(entry.id, next);
    }
    updatePrefs({ thoughtExpanded: next });
    try {
      agySettings = updateAgySettings({ showThinking: next });
    } catch {
      // Ignore if ~/.gemini settings.json is unwritable; local pref still applies.
    }
    closePanel();
    showToast(next ? 'Live thinking display: ON' : 'Live thinking display: OFF');
  }

  function toggleAllCardsFold(explicitExpand?: boolean): void {
    const conv = stateManager.getConversation();
    const st = stateManager.getActive();
    const grouped = groupTranscriptEntries(conv.entries);
    let expand = explicitExpand;
    if (expand === undefined) {
      const anyCollapsed = conv.entries.some(entry => {
        if (entry.type === 'thought') return !(st.thoughtFoldOverrides.get(entry.id) ?? userPrefs.thoughtExpanded);
        if (entry.type === 'tool' && !entry.promotedToPlan) {
          return st.toolFoldOverrides.get(entry.id) ?? (userPrefs.toolDisplay !== 'expanded');
        }
        return false;
      }) || grouped.some(item => {
        if (item.kind !== 'subagent-group') return false;
        const anyRunning = item.steps.some(s => s.call.status === 'in_progress' || s.call.status === 'pending');
        return !(st.thoughtFoldOverrides.get(item.id) ?? (userPrefs.toolDisplay === 'expanded' || anyRunning));
      });
      expand = anyCollapsed;
    }
    for (const entry of conv.entries) {
      if (entry.type === 'thought') st.thoughtFoldOverrides.set(entry.id, expand);
      else if (entry.type === 'tool') st.toolFoldOverrides.set(entry.id, !expand);
    }
    for (const item of grouped) {
      if (item.kind === 'subagent-group') st.thoughtFoldOverrides.set(item.id, expand);
    }
    closePanel();
    showToast(expand ? 'Expanded all reasoning & tool cards' : 'Collapsed all reasoning & tool cards');
  }

  function cycleAgentModeShortcut(): void {
    const option = modeOption();
    if (!option || option.type !== 'select') {
      showToast('Mode cycling unavailable', 'Current agy session did not advertise selectable modes');
      return;
    }
    const values = configValues(option);
    if (values.length < 2) {
      showToast('Mode cycling unavailable', `Only one mode offered (${configLabel(option)})`);
      return;
    }
    const idx = Math.max(0, values.findIndex(v => v.value === option.currentValue));
    const next = values[(idx + 1) % values.length]!;
    changeConfig(option, next.value);
    showToast(`Mode: ${next.name}`);
  }

  function copyTranscriptReplyOrBtw(arg: string): void {
    const trimmed = arg.trim().toLowerCase();
    if (trimmed === 'btw') {
      if (!lastBtwAnswer) {
        showToast('No /btw answer yet', 'Ask a side question with `/btw <question>` first');
        return;
      }
      void copyToClipboard(lastBtwAnswer).then(ok => {
        if (!quitting) showToast(ok ? 'Copied /btw answer' : 'Clipboard unavailable', ok ? `${lastBtwAnswer.length} chars` : undefined);
      });
      return;
    }
    const nth = trimmed ? Number.parseInt(trimmed, 10) : 1;
    if (!Number.isFinite(nth) || nth < 1) {
      showToast('Usage: /copy [n|btw]');
      return;
    }
    const replies = stateManager.getConversation().entries.filter(
      (entry): entry is Extract<TranscriptEntry, { type: 'message' }> =>
        entry.type === 'message' && entry.role === 'agent' && Boolean(entry.text.trim()),
    );
    const target = replies.at(-nth);
    if (!target) {
      showToast(nth === 1 ? 'No assistant reply yet' : `Only ${replies.length} assistant reply(ies) recorded`);
      return;
    }
    void copyToClipboard(target.text).then(ok => {
      if (!quitting) showToast(ok ? `Copied reply${nth > 1 ? ` #${nth} from latest` : ''}` : 'Clipboard unavailable', ok ? `${target.text.length} chars` : undefined);
    });
  }

  function forkConversationFromTurn(entryId: string, turnNumber: number): void {
    const forkPrompt = buildTurnForkPrompt(stateManager.getConversation().entries, entryId);
    if (!forkPrompt) {
      showToast('Could not fork turn', 'Turn entry not found');
      return;
    }
    runSessionAction(`Forking from turn #${turnNumber}`, async connected => {
      await persistActiveTranscript();
      await connected.newSession();
      void startConfigSync(connected, true, true);
      stateManager.getActive().draft = { text: forkPrompt, cursor: forkPrompt.length };
      closePanel();
      phase = 'Ready';
      showToast(`Forked from turn #${turnNumber}`, 'Review the handoff draft and press Enter to continue');
      surface?.focus(DOCK_DRAFT_ID);
    });
  }

  function openOfficialAgySplit(catalogId: string, returnPanel?: 'plugins' | 'mcp'): void {
    if (quitting) return;
    void openOfficialAgyInTernSplit(options.cwd, {
      executable: options.executable,
      ...(workspaceProfile?.accountHint ? { accountHint: workspaceProfile.accountHint } : {}),
    }).then(res => {
      if (quitting) return;
      if (res.ok) {
        showToast(
          `Opened official agy in Tern split (${catalogId})`,
          'Run /plugin to sign in or add accounts, then click Reload session.',
        );
        return;
      }
      if (!authBusy && !busy && !permissions.length) {
        handoffToOfficialAgy(`Sign in to ${catalogId} in official /plugin`, returnPanel);
      } else {
        showToast('Could not open official agy split', res.error);
      }
    });
  }

  function handoffToOfficialAgy(reason: string, returnPanel?: 'plugins' | 'mcp'): void {
    if (quitting || authBusy || busy || permissions.length) {
      showToast('Wait for current activity to finish before handing off to official agy.');
      return;
    }
    const sid = stateManager.activeSessionId || previousSessionId;
    outcome = {
      kind: 'handoff',
      reason,
      draft: stateManager.getActive().draft,
      ...(sid ? { previousSessionId: sid } : {}),
      ...(returnPanel ? { returnPanel } : {}),
    };
    quitting = true;
    stopped.resolve(null);
  }

  function openUrlExternally(url: string): void {
    void openExternalUrl(url).then(res => {
      if (quitting) return;
      if (res.ok) showToast('Opened URL in browser');
      else showToast('Could not open URL', res.error);
    });
  }

  function loadTemplates(): void {
    runExtAction(async () => {
      templatesList = await templatesStore.list();
    });
  }

  function savePromptTemplate(name: string, text: string): void {
    runExtAction(async () => {
      templatesList = await templatesStore.save(name, text);
      if (!quitting) {
        const savedName = name.trim();
        pickerSelected = savedName;
        openPanel({ kind: 'templates' });
        showToast('Saved workspace template', savedName);
      }
    });
  }

  function removePromptTemplate(name: string): void {
    runExtAction(async () => {
      templatesList = await templatesStore.remove(name);
      if (!quitting) {
        pickerSelected = templatesList[0]?.name ?? '';
        openPanel({ kind: 'templates' });
        showToast('Deleted workspace template', name);
      }
    });
  }

  function openSplit(filePath: string, line?: number): void {
    void openInTernSplit(options.cwd, filePath, { line, extraDirs: activeAdditionalDirs }).then(result => {
      if (quitting) return;
      if (result.ok && result.target) showToast('Opened in Tern split', formatPathLabel(result.target, options.cwd));
      else showToast('Could not open Tern split', result.error ?? 'Unknown error');
    });
  }

  function refreshWorktrees(): void {
    worktreesLoading = true;
    render();
    void listGitWorktrees(options.cwd).then(list => {
      if (quitting) return;
      worktreesList = list;
      worktreesLoading = false;
      render();
    }).catch(err => {
      if (quitting) return;
      worktreesList = [];
      worktreesLoading = false;
      panelError = err instanceof Error ? err.message : String(err);
      render();
    });
  }

  function openWorktreePane(worktreePath: string, mode: 'tab' | 'right'): void {
    void openAgyTernInTernPane(worktreePath, {
      mode,
      nativeChat: (launch?.surfaceMode ?? userPrefs.surfaceMode) === 'native-chat',
    }).then(res => {
      if (quitting) return;
      if (res.ok) {
        closePanel();
        showToast(mode === 'tab' ? 'Opened worktree in Tern tab' : 'Opened worktree in Tern split', basename(worktreePath));
      } else {
        showToast('Could not launch worktree pane', res.error ?? 'Unknown error');
      }
    });
  }

  function createAndLaunchWorktree(branch: string, mode: 'tab' | 'right'): void {
    const cleanBranch = branch.trim();
    if (!cleanBranch) return;
    worktreesLoading = true;
    panelError = '';
    render();
    void createGitWorktree(options.cwd, cleanBranch).then(created => {
      if (quitting) return;
      worktreesLoading = false;
      showToast(created.reusedBranch ? 'Attached existing branch worktree' : 'Created git worktree', `${created.branch} -> ${basename(created.path)}`);
      openWorktreePane(created.path, mode);
      refreshWorktrees();
    }).catch(err => {
      if (quitting) return;
      worktreesLoading = false;
      panelError = err instanceof Error ? err.message : String(err);
      render();
    });
  }

  function confirmRemoveWorktree(entry: GitWorktreeEntry): void {
    openPanel({
      kind: 'confirm',
      title: `Remove worktree ${entry.branch ?? basename(entry.path)}?`,
      detail: `Runs git worktree remove for ${entry.path}. Uncommitted edits inside that worktree are preserved unless forced.`,
      actionLabel: 'Remove worktree',
      returnTo: { kind: 'worktrees' },
      onConfirm: () => {
        openPanel({ kind: 'worktrees' });
        worktreesLoading = true;
        render();
        void removeGitWorktree(options.cwd, entry.path).then(() => {
          if (quitting) return;
          showToast('Removed git worktree', entry.branch ?? basename(entry.path));
          refreshWorktrees();
        }).catch(err => {
          if (quitting) return;
          worktreesLoading = false;
          panelError = err instanceof Error ? err.message : String(err);
          render();
        });
      },
    });
  }

  function recordTurnCheckpoint(turnNumber: number, promptLabel: string, notifyUser = false): void {
    const targetState = stateManager.getActive();
    void captureGitCheckpoint(options.cwd, turnNumber, promptLabel).then(ckpt => {
      if (quitting || !ckpt) {
        if (notifyUser && !quitting) showToast('Checkpoint unavailable', 'Not inside a git repository with commits');
        return;
      }
      targetState.checkpoints.push(ckpt);
      if (targetState.checkpoints.length > MAX_CHECKPOINTS_PER_SESSION) {
        targetState.checkpoints.splice(0, targetState.checkpoints.length - MAX_CHECKPOINTS_PER_SESSION);
      }
      checkpointDiffCache.delete(ckpt.id);
      if (notifyUser) {
        showToast(`Captured checkpoint #${ckpt.turnNumber}`, `tree ${ckpt.treeHash.slice(0, 8)}`);
      }
      if (panel?.kind === 'rewind') render();
    }).catch(() => {});
  }

  function loadCheckpointDiff(ckpt: TurnCheckpoint): void {
    const existing = checkpointDiffCache.get(ckpt.id);
    if (existing?.status === 'loading') return;
    checkpointDiffCache.set(ckpt.id, { status: 'loading' });
    void diffCheckpointAgainstWorkingTree(options.cwd, ckpt.treeHash).then(summary => {
      if (quitting) return;
      checkpointDiffCache.set(ckpt.id, { status: 'ready', summary });
      if (panel?.kind === 'rewind') render();
    }).catch(err => {
      if (quitting) return;
      checkpointDiffCache.set(ckpt.id, { status: 'ready', error: err instanceof Error ? err.message : String(err) });
      if (panel?.kind === 'rewind') render();
    });
  }

  function confirmRestoreCheckpoint(ckpt: TurnCheckpoint): void {
    if (busy) {
      showToast('Wait for the active turn before restoring a checkpoint');
      return;
    }
    const cached = checkpointDiffCache.get(ckpt.id);
    const count = cached?.summary?.changedFiles.length ?? 0;
    const filesHint = count > 0
      ? `${count} tracked file(s) will be restored to Turn #${ckpt.turnNumber} (${cached!.summary!.changedFiles.slice(0, 5).join(', ')}${count > 5 ? ', ...' : ''}).`
      : `All tracked files will be restored to the snapshot before Turn #${ckpt.turnNumber} (${ckpt.treeHash.slice(0, 8)}).`;
    openPanel({
      kind: 'confirm',
      title: `Rewind workspace to Turn #${ckpt.turnNumber}?`,
      detail: `${filesHint} Untracked files are never deleted.`,
      actionLabel: 'Restore checkpoint',
      returnTo: { kind: 'rewind' },
      onConfirm: () => {
        closePanel();
        void restoreGitCheckpoint(options.cwd, ckpt.treeHash).then(res => {
          if (quitting) return;
          checkpointDiffCache.clear();
          gitDiffCache.clear();
          void detectGitStatus(options.cwd).then(rows => {
            if (!quitting) { gitChanges = rows; render(); }
          }).catch(() => {});
          stateManager.getConversation().notice(
            `Rewound ${res.restoredFiles.length} tracked file(s) to checkpoint before Turn #${ckpt.turnNumber} (${ckpt.treeHash.slice(0, 8)}).`,
          );
          showToast('Workspace rewound', `${res.restoredFiles.length} tracked file(s) restored`);
          render();
        }).catch(err => {
          if (!quitting) showToast('Checkpoint restore failed', err instanceof Error ? err.message : String(err));
        });
      },
    });
  }

  function togglePinFile(rawPath: string): void {
    const cleaned = rawPath.trim().replace(/^@/, '');
    if (!cleaned) return;
    const abs = resolve(options.cwd, cleaned);
    const label = formatPathLabel(abs, options.cwd);
    const st = stateManager.getActive();
    const existingIdx = st.pinnedFiles.indexOf(label);
    if (existingIdx >= 0) {
      st.pinnedFiles.splice(existingIdx, 1);
      showToast('Unpinned file', label);
      render();
      return;
    }
    if (!existsSync(abs)) {
      showToast('File not found', cleaned);
      return;
    }
    st.pinnedFiles.push(label);
    showToast('Pinned sticky file', `${label} stays attached across turns`);
    render();
  }

  function updateInlineQuestionAnswer(entryId: string, questionId: string, value: string | readonly string[]): void {
    const existing = inlineQuestionAnswers.get(entryId) ?? {};
    inlineQuestionAnswers.set(entryId, { ...existing, [questionId]: value });
    render();
  }

  function submitInlineQuestions(
    entryId: string,
    fields: readonly QuestionField[],
    answers: Readonly<Record<string, string | readonly string[]>>,
  ): void {
    const state = createFollowUpSessionState('Follow-up answers', '', fields);
    for (const field of fields) {
      const val = answers[field.name];
      if (val === undefined) continue;
      state.answers[field.name] = Array.isArray(val) ? [...val] : (val as string);
    }
    const items = formatFollowUpAnswerItems(state);
    const reply = formatFollowUpPromptReply(state);
    if (!reply.trim()) {
      showToast('Select at least one answer before sending');
      return;
    }
    inlineQuestionAnswers.delete(entryId);
    if (!busy && agent && !disconnected) {
      stateManager.getConversation().recordFollowUpResponse('Follow-up answers', items, reply);
      submitPrompt(reply);
    } else {
      stateManager.getActive().draft = { text: reply, cursor: reply.length };
      render();
      surface?.focus(DOCK_DRAFT_ID);
      showToast('Answers loaded into composer');
    }
  }

  function setWorkspaceEntries(entries: WorkspaceEntry[]): void {
    workspaceEntries = entries;
    workspaceEntriesVersion++;
    prefixSearchCache.clear();
    cachedAtKey = '';
    ignoredPathsSet = new Set(entries.filter(item => item.ignored).map(item => item.path));
  }

  function refreshWorkspaceFiles(): void {
    lastWorkspaceIndexAt = Date.now();
    void listWorkspaceEntries(options.cwd, 2_400, activeAdditionalDirs).then(entries => {
      if (!quitting) { setWorkspaceEntries(entries); render(); }
    }).catch(() => {});
  }

  function startupStageLabel(stage: ConnectionStage | undefined): string {
    switch (stage) {
      case 'spawning': return 'Starting agy process (1/4)';
      case 'initializing': return 'Checking ACP & account auth (2/4)';
      case 'opening_session':
        return connectStartedAt !== undefined && Date.now() - connectStartedAt >= 5_000
          ? 'Opening workspace session (3/4 · starting MCP servers)'
          : 'Opening workspace session (3/4)';
      case 'syncing_config': return 'Syncing model & mode (4/4)';
      default: return phase || 'Connecting to Antigravity';
    }
  }

  function startConfigSync(
    connected: AgentSession,
    allowExplicitWarnings: boolean,
    applyDefaults = true,
  ): Promise<void> {
    const token = ++configSyncToken;
    const sessionId = connected.sessionId;
    startupSyncingConfig = true;
    connectionStage = 'syncing_config';
    if (!busy && !sessionOperation && !disconnected) scheduleRender();
    const task = applyPreferredConfigOptions(
      connected,
      allowExplicitWarnings,
      applyDefaults,
      () => quitting || token !== configSyncToken || connected.sessionId !== sessionId,
    ).catch(() => {}).finally(() => {
      if (!quitting && token === configSyncToken) {
        startupSyncingConfig = false;
        if (connectionStage === 'syncing_config') connectionStage = undefined;
        scheduleRender();
      }
    });
    configSyncPromise = task;
    return task;
  }

  async function applyPreferredConfigOptions(
    connected: AgentSession,
    allowExplicitWarnings: boolean,
    applyDefaults = true,
    shouldCancel?: () => boolean,
  ): Promise<void> {
    const requestedModel = options.initialConfig?.model;
    const requestedThinking = options.initialConfig?.thinking;
    const requestedMode = options.initialConfig?.mode;
    const preferredModel = requestedModel ?? (applyDefaults ? (userPrefs.rememberModel && userPrefs.lastModel ? userPrefs.lastModel : DEFAULT_MODEL_ID) : undefined);
    const preferredMode = requestedMode ?? (applyDefaults ? (userPrefs.defaultMode || DEFAULT_MODE_ID) : undefined);
    const preferredThinking = requestedThinking ?? (applyDefaults ? (userPrefs.rememberModel && userPrefs.lastThinking ? userPrefs.lastThinking : DEFAULT_THINKING_ID) : undefined);

    const requests: Array<{ opt: SessionConfigOption | undefined; wanted: string; label: string; explicit: boolean }> = [
      ...(preferredModel ? [{ opt: modelOption(connected.metadata.configOptions), wanted: preferredModel, label: 'model', explicit: !!requestedModel }] : []),
      ...(preferredMode ? [{
        opt: connected.metadata.configOptions.find(o => o.category === 'mode' || o.id === 'mode'),
        wanted: preferredMode,
        label: 'mode',
        explicit: !!requestedMode,
      }] : []),
      ...(preferredThinking ? [{ opt: thinkingOption(connected.metadata.configOptions), wanted: preferredThinking, label: 'thinking level', explicit: !!requestedThinking }] : []),
    ];
    for (const item of requests) {
      if (quitting || shouldCancel?.()) break;
      if (!item.opt) {
        if (item.explicit && allowExplicitWarnings) {
          stateManager.getConversation().notice(`Requested --${item.label.replace(' level', '')} "${item.wanted}", but this ACP session did not advertise that option.`);
        }
        continue;
      }
      const matched = configValues(item.opt).find(val =>
        val.value === item.wanted || val.name.toLowerCase() === item.wanted.toLowerCase());
      if (!matched) {
        if (item.explicit && allowExplicitWarnings) {
          stateManager.getConversation().notice(`Requested --${item.label.replace(' level', '')} "${item.wanted}" was not among session options.`, true);
        }
        continue;
      }
      if (item.opt.currentValue === matched.value) continue;
      try {
        await connected.setConfigOption(item.opt.id, matched.value);
        metadata = connected.metadata;
      } catch (err) {
        if (item.explicit && allowExplicitWarnings) {
          stateManager.getConversation().notice(`Failed to apply --${item.label.replace(' level', '')}: ${err instanceof Error ? err.message : String(err)}`, true);
        }
      }
    }
  }

  function loadGitDiffPreview(entry: GitStatusEntry): void {
    if (gitDiffCache.has(entry.path) || entry.status === '?' || entry.status === '??') return;
    gitDiffCache.set(entry.path, { status: 'loading', hunks: [] });
    void readGitFileDiff(options.cwd, entry.path).then(patch => {
      if (quitting) return;
      const parsed = parseUnifiedGitDiff(patch);
      gitDiffCache.set(entry.path, { status: 'ready', hunks: parsed.hunks });
      render();
    }).catch(() => {
      if (!quitting) {
        gitDiffCache.set(entry.path, { status: 'ready', hunks: [], error: 'Unable to read git diff' });
        render();
      }
    });
  }

  function promptRunCommand(command: string): void {
    const trimmed = command.trim();
    if (!trimmed || permissions.length || quitting) return;
    const preview = trimmed.replace(/\s+/g, ' ').slice(0, 48);
    openPanel({
      kind: 'confirm',
      title: 'Run command in Tern split?',
      detail: `Executes in ${options.cwd} via ${process.platform === 'win32' ? 'PowerShell' : '/bin/sh -lc'} (review full command below):`,
      code: trimmed,
      codeLang: 'sh',
      actionLabel: 'Run in split',
      returnTo: panel,
      onConfirm: () => {
        panel = undefined;
        panelError = '';
        render();
        surface?.focus(DOCK_DRAFT_ID);
        void runCommandInTernSplit(options.cwd, trimmed).then(result => {
          if (quitting) return;
          if (result.ok) showToast('Running in Tern split', preview);
          else showToast('Could not run in Tern split', result.error ?? 'Unknown error');
        });
      },
    });
  }

  async function openSessionWithFastResume(
    connected: AgentSession,
    id: string,
    requestedMode?: 'load' | 'resume',
  ): Promise<void> {
    const cached = stateManager.getCachedConversation(id);
    let preloadedDisk: { entries: TranscriptEntry[]; truncated: boolean } | undefined;
    let mode: 'load' | 'resume';
    if (requestedMode) {
      mode = requestedMode;
    } else if (connected.capabilities.resumeSession && connected.resumeSession) {
      if (cached && hasRichConversationHistory(cached)) {
        mode = 'resume';
      } else {
        const [cache, brain] = await Promise.all([
          transcriptStore.load(id),
          readOfficialBrainTranscript(id),
        ]);
        const disk = selectRicherTranscript(cache, brain);
        if (disk && disk.entries.length > 0) {
          preloadedDisk = disk;
          mode = 'resume';
        } else {
          mode = connected.capabilities.loadSession ? 'load' : 'resume';
        }
      }
    } else {
      mode = connected.capabilities.loadSession ? 'load' : 'resume';
    }

    let activeMode: 'load' | 'resume' = mode;
    let token = beginHistoryReplay(id, activeMode);
    try {
      if (activeMode === 'resume' && connected.resumeSession) {
        try {
          await connected.resumeSession(id);
        } catch (resumeErr) {
          if (!requestedMode && !disconnected && connected.capabilities.loadSession) {
            clearReplayState();
            activeMode = 'load';
            token = beginHistoryReplay(id, 'load');
            await connected.loadSession(id);
          } else {
            throw resumeErr;
          }
        }
      } else {
        await connected.loadSession(id);
      }
    } catch (err) {
      clearReplayState();
      throw err;
    }
    settleHistoryReplay(token, id, cached, activeMode, preloadedDisk);
  }

  function openConversation(id: string, requestedMode?: 'load' | 'resume'): void {
    if (id === stateManager.activeSessionId) { closePanel(); return; }
    const label = requestedMode === 'load' ? 'Loading conversation' : 'Opening conversation';
    runSessionAction(label, async connected => {
      await persistActiveTranscript();
      await openSessionWithFastResume(connected, id, requestedMode);
      void startConfigSync(connected, false, true);
      phase = replayCoordinator.isReplaying ? 'Syncing history' : 'Ready';
      closePanel();
      surface?.scroll('main.conversation', 'end');
    });
  }

  function collectTaskLogRefs(): Array<{ toolCallId: string; logPath: string }> {
    const conv = stateManager.getConversation();
    const refs: Array<{ toolCallId: string; logPath: string }> = [];
    const seen = new Set<string>();
    const inspectedId = panel?.kind === 'task-inspect' ? panel.toolCallId : undefined;
    if (inspectedId) {
      const inspectedStep = conv.getTool(inspectedId);
      const inspectedRef = inspectedStep ? extractBackgroundTaskRef(inspectedStep, options.cwd) : undefined;
      if (inspectedRef?.logPath) {
        refs.push({ toolCallId: inspectedRef.toolCallId, logPath: inspectedRef.logPath });
        seen.add(inspectedRef.toolCallId);
      }
    }
    for (let i = conv.entries.length - 1; i >= 0 && refs.length < 6; i--) {
      const entry = conv.entries[i];
      if (entry?.type !== 'tool' || seen.has(entry.call.toolCallId)) continue;
      const bgRef = extractBackgroundTaskRef(entry, options.cwd);
      if (bgRef?.logPath) {
        refs.push({ toolCallId: bgRef.toolCallId, logPath: bgRef.logPath });
        seen.add(bgRef.toolCallId);
      }
    }
    return refs;
  }

  function refreshLiveProcesses(): void {
    const pid = agent?.pid;
    if (!pid || quitting) {
      if (liveProcesses.length) {
        liveProcesses = [];
        syncTaskPolling(panel);
        render();
      }
      return;
    }
    if (liveProcessesInFlight) return;
    liveProcessesInFlight = true;
    const prevSessionKey = liveProcesses
      .filter(proc => proc.category !== 'mcp')
      .map(proc => `${proc.pid}:${proc.elapsed}`)
      .join('|');
    const logRefs = collectTaskLogRefs();
    void Promise.all([
      listLiveChildProcesses(pid),
      Promise.all(logRefs.map(async ref => ({
        toolCallId: ref.toolCallId,
        tail: await readTaskLogTail(ref.logPath),
      }))),
    ]).then(([procs, tails]) => {
      liveProcessesInFlight = false;
      if (quitting) return;
      liveProcesses = procs;
      let logChanged = false;
      for (const item of tails) {
        if (!item.tail) continue;
        if (taskLogCache.get(item.toolCallId) !== item.tail.text) {
          taskLogCache.set(item.toolCallId, item.tail.text);
          logChanged = true;
        }
      }
      while (taskLogCache.size > 32) {
        const oldestKey = taskLogCache.keys().next().value;
        if (!oldestKey) break;
        taskLogCache.delete(oldestKey);
      }
      syncTaskPolling(panel);
      const nextSessionKey = procs
        .filter(proc => proc.category !== 'mcp')
        .map(proc => `${proc.pid}:${proc.elapsed}`)
        .join('|');
      if (
        panel?.kind === 'tasks' ||
        panel?.kind === 'task-inspect' ||
        nextSessionKey !== prevSessionKey ||
        logChanged
      ) {
        render();
      }
    }).catch(() => {
      liveProcessesInFlight = false;
    });
  }

  function syncTaskPolling(activePanel: Panel | undefined): void {
    const hasSessionProcs = liveProcesses.some(proc => proc.category !== 'mcp');
    const hasActiveTools = activeToolSteps().length > 0;
    const shouldPoll =
      activePanel?.kind === 'tasks' ||
      activePanel?.kind === 'task-inspect' ||
      hasSessionProcs ||
      hasActiveTools;
    if (!shouldPoll || quitting) {
      clearInterval(taskPollTimer);
      taskPollTimer = undefined;
      return;
    }
    if (taskPollTimer) return;
    taskPollTimer = setInterval(() => {
      const stillHasSessionProcs = liveProcesses.some(proc => proc.category !== 'mcp');
      const stillActiveTools = activeToolSteps().length > 0;
      if (
        quitting ||
        (panel?.kind !== 'tasks' &&
          panel?.kind !== 'task-inspect' &&
          !stillHasSessionProcs &&
          !stillActiveTools)
      ) {
        clearInterval(taskPollTimer);
        taskPollTimer = undefined;
        return;
      }
      refreshLiveProcesses();
    }, 1_000);
  }

  function killTaskProcess(proc: LiveProcessInfo, force = false): void {
    if (quitting) return;
    void killLiveChildProcess(agent?.pid, proc.pid, force ? 'SIGKILL' : 'SIGTERM')
      .then(() => {
        if (quitting) return;
        showToast(force ? `Killed PID ${proc.pid} (SIGKILL)` : `Sent SIGTERM to PID ${proc.pid}`, proc.summary);
        setTimeout(() => { if (!quitting) refreshLiveProcesses(); }, 120);
      })
      .catch(err => {
        if (!quitting) showToast(`Could not kill PID ${proc.pid}`, err instanceof Error ? err.message : String(err));
      });
  }

  function jumpToTurnEntry(entryId: string, turnNumber: number): void {
    const activeConv = stateManager.getConversation();
    const activeSt = stateManager.getActive();
    const idx = activeConv.entries.findIndex(entry => entry.id === entryId);
    if (idx >= 0) {
      const needed = activeConv.entries.length - idx;
      if (needed > activeSt.historyVisibleCount) activeSt.historyVisibleCount = needed + 20;
    }
    activeSt.focusedTurnIndex = Math.max(0, turnNumber - 1);
    closePanel();
    surface?.reveal(`main.conversation.${entryId}`, 'start');
    showToast(`Turn ${turnNumber}`);
  }

  function loadCommitHistory(): void {
    if (commitHistoryLoading || quitting) return;
    commitHistoryLoading = true;
    render();
    const weeks = (process.stdout.columns || 100) < 84 ? 12 : 16;
    void readCommitHistory(options.cwd, { weeks }).then(grid => {
      if (quitting) return;
      commitHistory = grid;
    }).finally(() => {
      commitHistoryLoading = false;
      if (!quitting) render();
    });
  }

  function inspectCommit(commit: CommitEntry): void {
    if (quitting) return;
    void readCommitPatch(options.cwd, commit.hash).then(patch => {
      if (quitting) return;
      openInspect(
        `${commit.shortHash}: ${commit.subject}`,
        { type: 'file', path: `${commit.shortHash}.diff`, content: patch || 'Empty commit diff.' },
        `${commit.author} · ${commit.date} (${commit.relativeTime})`,
      );
    }).catch(err => {
      if (!quitting) showToast(`Cannot read commit ${commit.shortHash}`, err instanceof Error ? err.message : String(err));
    });
  }

  function mutateGitPath(action: 'stage' | 'unstage' | 'discard', filePath: string, status = ''): void {
    if (gitMutationBusy || quitting) return;
    gitMutationBusy = true;
    render();
    const task = action === 'stage'
      ? stageGitPath(options.cwd, filePath)
      : action === 'unstage'
        ? unstageGitPath(options.cwd, filePath)
        : discardGitPath(options.cwd, filePath, status);
    void task.then(async () => {
      if (quitting) return;
      gitDiffCache.delete(filePath);
      gitChanges = await detectGitStatus(options.cwd).catch(() => gitChanges);
      showToast(
        action === 'stage' ? 'Staged change' : action === 'unstage' ? 'Unstaged change' : 'Discarded change',
        filePath,
      );
    }).catch(err => {
      if (!quitting) {
        showToast(`Git ${action} failed`, err instanceof Error ? err.message : String(err));
      }
    }).finally(() => {
      gitMutationBusy = false;
      if (!quitting) render();
    });
  }

  function switchSessionTab(targetId: string): void {
    if (!targetId || targetId === stateManager.activeSessionId) return;
    const lock = configLockReason();
    if (lock || !agent) {
      showToast('Cannot switch session tab', lock ?? 'Wait until connected');
      return;
    }
    const mode: 'load' | 'resume' = stateManager.hasCachedConversation(targetId) && agent.capabilities.resumeSession
      ? 'resume'
      : 'load';
    openConversation(targetId, mode);
  }

  function closeSavedSession(id: string): void {
    runSessionAction('Closing session', async connected => {
      if (!connected.closeSession) throw new Error('Antigravity ACP does not support closing sessions.');
      await connected.closeSession(id);
      stateManager.deleteSession(id);
      openSessionTabs = removeOpenSessionTab(openSessionTabs, id);
      listedSessions = listedSessions.filter(row => row.sessionId !== id);
      pickerSelected = listedSessions[0]?.sessionId ?? '';
      showToast('Session closed on agy', sessionTitle(id));
      render();
    });
  }

  function newConversation(): void {
    runSessionAction('Starting conversation', async connected => {
      await persistActiveTranscript();
      clearReplayState();
      await connected.newSession();
      void startConfigSync(connected, false);
      phase = 'Ready';
      closePanel();
    });
  }

  function saveName(id: string, value: string): void {
    runSessionAction('Saving local name', async () => {
      await names.set(id, value);
      localNames.set(id, value.trim() || undefined);
      phase = 'Ready';
      closePanel();
    });
  }

  function openPanel(next: Panel): void {
    if (permissions.length || quitting) return;
    reportAbort?.abort();
    extAbort?.abort();
    codeSearchAbort?.abort();
    btwAbort?.abort();
    clearTimeout(codeSearchTimer);
    codeSearchTimer = undefined;
    const prevPanel = panel;
    if (next.kind === 'settings') {
      settingsChildPanel = false;
      orchestratorFromSettings = false;
    } else if (next.kind === 'orchestrator') {
      orchestratorFromSettings = prevPanel?.kind === 'settings';
    } else if (prevPanel?.kind === 'settings' &&
      (next.kind === 'permissions' || next.kind === 'account' || next.kind === 'config')) {
      settingsChildPanel = true;
    } else if (!(settingsChildPanel && (next.kind === 'account-switch' || next.kind === 'account'))) {
      settingsChildPanel = false;
    }
    panel = next;
    const name = next.kind === 'rename' ? localNames.get(next.sessionId) ?? sessionInfo.get(next.sessionId)?.title ?? '' : '';
    panelDraft = { text: name, cursor: name.length };
    panelSelection = 0;
    panelError = '';
    pickerTab = 'all';
    pickerSelected = '';
    if (next.kind === 'report') usageTab = 'overview';
    if (next.kind === 'changes') pickerTab = 'edits';
    if (next.kind === 'sessions') pickerTab = 'workspace';
    if (next.kind === 'tasks') pickerTab = liveProcesses.some(proc => proc.category !== 'mcp') || activeToolSteps().length ? 'live' : 'all';
    if (next.kind !== 'inspect') inspectReturnPanel = undefined;
    syncTaskPolling(next);
    if (next.kind === 'config') {
      const option = metadata.configOptions.find(candidate => candidate.id === next.id);
      if (option && option.type === 'select') pickerSelected = option.currentValue;
    }
    if (next.kind === 'sessions') pickerSelected = stateManager.activeSessionId;
    autocompleteDismissed = true;
    render();
    const needsCustomFocus = next.kind === 'rename' || next.kind === 'template-save' ||
      next.kind === 'mcp-add' || next.kind === 'plugin-install' || next.kind === 'plugin-import' ||
      next.kind === 'worktree-new' || next.kind === 'add-dir' ||
      (next.kind === 'config' && metadata.configOptions.find(candidate => candidate.id === next.id)?.type === 'boolean');
    const isPickerPanel = next.kind === 'commands' || next.kind === 'config' || next.kind === 'sessions' ||
      next.kind === 'changes' || next.kind === 'find' || next.kind === 'codesearch' ||
      next.kind === 'turns' || next.kind === 'queue' ||
      next.kind === 'tasks' || next.kind === 'mcp' || next.kind === 'plugins' ||
      next.kind === 'skills' || next.kind === 'hooks' || next.kind === 'artifacts' ||
      next.kind === 'agents' || next.kind === 'templates' || next.kind === 'worktrees' || next.kind === 'rewind';
    const followUpFocus = next.kind === 'followup' ? followUpFocusTarget(followUpState) : null;
    const targetFocus = next.kind === 'settings' ? 'layer.prefs'
      : isPickerPanel && !needsCustomFocus ? 'layer.picker'
      : needsCustomFocus ? 'layer.panel.query'
      : followUpFocus;
    surface?.focus(targetFocus);
    if (next.kind === 'report') loadReport(next.report);
    if (next.kind === 'tasks' || next.kind === 'task-inspect') refreshLiveProcesses();
    if (next.kind === 'commits') loadCommitHistory();
    if (next.kind === 'remote-control') loadRemoteControlStatus();
    if (next.kind === 'mcp' || next.kind === 'plugins' || next.kind === 'agents') loadExtensions(next.kind);
    if (next.kind === 'skills') refreshSkills();
    if (next.kind === 'hooks') refreshHooks();
    if (next.kind === 'artifacts') refreshArtifacts();
    if (next.kind === 'codesearch') runCodeSearchNow(panelDraft.text);
    if (next.kind === 'templates') loadTemplates();
    if (next.kind === 'worktrees') refreshWorktrees();
    if (next.kind === 'rewind') checkpointDiffCache.clear();
    if (next.kind === 'sessions' && agent?.capabilities.listSessions) {
      if (sessionsPrefetchInFlight) {
        sessionsLoading = true;
        render();
      } else if (!listedSessions.length || Date.now() - sessionsLoadedAt >= 3_000) {
        loadSessions(false, false, false);
      } else {
        warmSessionSearchIndex(listedSessions);
      }
    }
    if (next.kind === 'changes') {
      gitDiffCache.clear();
      void detectGitStatus(options.cwd).then(rows => {
        if (!quitting) { gitChanges = rows; render(); }
      }).catch(() => {});
    }
  }

  function changeConfig(option: SessionConfigOption, value: string | boolean): void {
    const lock = getConfigLockReason({
      agent,
      disconnected,
      agentConnecting,
      busy,
      changingConfig,
      sessionOperation,
      authBusy,
      hasPendingPermissions: permissions.length > 0,
    });
    if (lock || !agent) {
      showToast(`Cannot update ${option.name}`, lock ?? 'Antigravity session is not ready yet');
      return;
    }
    if (option.currentValue === value) {
      showToast(`${option.name} already set`, configLabel(option));
      return;
    }
    const myToken = ++configSyncToken;
    changingConfig = true;
    panelError = '';
    if (panel?.kind === 'settings') {
      const targetName = typeof value === 'string'
        ? (configValues(option).find(entry => entry.value === value)?.name ?? value)
        : (value ? 'On' : 'Off');
      showToast(`Updating ${option.name}...`, targetName);
    }
    render();
    const active = agent;
    configTask = configSyncPromise.catch(() => {}).then(() => {
      if (quitting || myToken !== configSyncToken) return;
      return active.setConfigOption(option.id, value);
    }).then(() => {
      if (quitting || myToken !== configSyncToken) return;
      if (userPrefs.rememberModel && typeof value === 'string') {
        if (option.category === 'model' || option.id === 'model') updatePrefs({ lastModel: value });
        else if (option.category === 'thought_level' || option.id === 'thought_level') updatePrefs({ lastThinking: value });
      }
      if (panel?.kind === 'config' && panel.id === option.id) {
        const returnedToSettings = settingsChildPanel;
        stepBackPanel();
        if (returnedToSettings) showToast(`${option.name} updated`);
      } else if (panel?.kind === 'settings') {
        showToast(`${option.name} updated`);
      }
    }).catch(error => {
      if (quitting || myToken !== configSyncToken) return;
      panelError = error instanceof Error ? error.message : String(error);
      showToast(`Could not update ${option.name}`, panelError);
    }).finally(() => {
      if (myToken === configSyncToken) changingConfig = false;
      render();
    });
  }

  function attachClipboardImage(allowTextFallback = false): void {
    if (quitting || authBusy || permissions.length) return;
    if (!allowTextFallback && agent && !agent.promptCapabilities?.image) {
      showToast('Images not supported', 'This ACP agent did not advertise image prompt support');
      return;
    }
    void readClipboardImage({ cwd: options.cwd }).then(loaded => {
      if (quitting) return;
      if (agent && !agent.promptCapabilities?.image) {
        showToast('Images not supported', 'This ACP agent did not advertise image prompt support');
        return;
      }
      const st = stateManager.getActive();
      if (!st.attachedImages.some(item => item.path === loaded.path)) {
        st.attachedImages = [...st.attachedImages, loaded];
        st.draft = insertInlineTokenAtCursor(st.draft, inlineAttachmentToken(loaded.path, 'image'));
      }
      showToast('Attached clipboard image', `${loaded.mimeType} (${Math.max(1, Math.round(loaded.size / 1024))} KB)`);
      render();
      surface?.focus(DOCK_DRAFT_ID);
    }).catch(async error => {
      if (quitting) return;
      const msg = error instanceof Error ? error.message : String(error);
      if (allowTextFallback && msg.includes('does not contain')) {
        const clipText = await readClipboardText().catch(() => undefined);
        if (quitting) return;
        if (clipText) {
          const pastedImg = resolvePastedImagePath(options.cwd, clipText);
          if (pastedImg) {
            attachFile(pastedImg);
            return;
          }
          const st = stateManager.getActive();
          const result = draftKey(
            st.draft,
            { name: 'paste', text: clipText, ctrl: false, alt: false, shift: false, meta: false },
            { wrapWidth: editorWrapWidth() },
          );
          recordUndo(st.draft, result.draft);
          st.draft = result.draft;
          autocompleteDismissed = false;
          commandSelection = 0;
          fileSelection = 0;
          render();
          surface?.focus(DOCK_DRAFT_ID);
          return;
        }
      }
      showToast('Clipboard image unavailable', msg);
    });
  }

  function chooseCommand(command: Command, args = '', completeOnly = false): void {
    if (permissions.length || authBusy || quitting) return;
    const st = stateManager.getActive();
    if (completeOnly || (!command.local && command.hint && !args)) {
      st.draft = { text: `/${command.name} ${args}`, cursor: command.name.length + 2 + args.length };
      closePanel();
      return;
    }
    if (command.local) {
      const acceptsArgs = Boolean(command.hint) ||
        command.local === 'sessions' ||
        command.local === 'rename' ||
        command.local === 'title' ||
        command.local === 'templates' ||
        command.local === 'help';
      if (args && !acceptsArgs) {
        stateManager.getConversation().notice(`/${command.name} does not take arguments in this frontend.`, true);
        render();
        return;
      }
      if (st.draft.text.startsWith('/')) stateManager.resetDraft();
      switch (command.local) {
        case 'exit': quit(); return;
        case 'help':
          openPanel({ kind: 'commands' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'keys': openPanel({ kind: 'keys' }); return;
        case 'update': checkUpdatesManually(true); return;
        case 'account':
        case 'login': openPanel({ kind: 'account' }); return;
        case 'switch-account': openPanel({ kind: 'account-switch' }); return;
        case 'logout': {
          if (!agent || disconnected || !authentication.logout) {
            openPanel({ kind: 'account' });
            showToast('Logout unavailable', 'Connect an active agy ACP session with logout support first');
            return;
          }
          openPanel({
            kind: 'confirm',
            title: 'Sign out of shared Antigravity credentials?',
            detail: 'Logs out via ACP logout(). Because agy shares credentials across CLI and App, signing out affects all Antigravity surfaces.',
            actionLabel: 'Sign out',
            onConfirm: () => {
              closePanel();
              const active = agent;
              if (!active) return;
              void active.logout().then(() => {
                if (quitting) return;
                agent = undefined;
                disconnected = true;
                phase = 'Logged out';
                openPanel({ kind: 'account' });
                showToast('Signed out of Antigravity');
              }).catch(err => {
                if (!quitting) showToast('Logout failed', err instanceof Error ? err.message : String(err));
              });
            },
          });
          return;
        }
        case 'settings':
          prefsPage = 'appearance';
          openPanel({ kind: 'settings' });
          return;
        case 'statusline':
          prefsPage = 'appearance';
          openPanel({ kind: 'settings' });
          prefsFocus = 'showKeyLegend';
          render();
          return;
        case 'permissions': openPanel({ kind: 'permissions' }); return;
        case 'changes': openPanel({ kind: 'changes' }); return;
        case 'commits': openPanel({ kind: 'commits' }); return;
        case 'tasks': openPanel({ kind: 'tasks' }); return;
        case 'paste-image': closePanel(); attachClipboardImage(); return;
        case 'copy': copyTranscriptReplyOrBtw(args); return;
        case 'find':
          openPanel({ kind: 'find' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'codesearch':
          openPanel({ kind: 'codesearch' });
          if (args) {
            panelDraft = { text: args, cursor: args.length };
            runCodeSearchNow(args);
          }
          return;
        case 'turns':
          openPanel({ kind: 'turns' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'queue':
          openPanel({ kind: 'queue' });
          return;
        case 'export': {
          closePanel();
          exportCurrentTranscript(args);
          return;
        }
        case 'expand':
          toggleAllCardsFold(true);
          return;
        case 'collapse':
          toggleAllCardsFold(false);
          return;
        case 'thinking':
          toggleThinkingVisibility(args);
          return;
        case 'sessions':
          openPanel({ kind: 'sessions' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'fork':
          forkActiveSession(args);
          return;
        case 'new': newConversation(); return;
        case 'rename':
          openPanel({ kind: 'rename', sessionId: stateManager.activeSessionId });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'title': {
          const trimmedTitle = args.trim();
          const lower = trimmedTitle.toLowerCase();
          if (lower === 'on' || lower === 'off') {
            showToast('Terminal window title synced with Tern', 'Use `/title <name>` to label this conversation');
            return;
          }
          openPanel({ kind: 'rename', sessionId: stateManager.activeSessionId });
          if (trimmedTitle) { panelDraft = { text: trimmedTitle, cursor: trimmedTitle.length }; render(); }
          return;
        }
        case 'usage': openPanel({ kind: 'report', report: 'usage' }); return;
        case 'context': openPanel({ kind: 'context' }); return;
        case 'credits': openPanel({ kind: 'report', report: 'credits' }); return;
        case 'changelog': openPanel({ kind: 'report', report: 'changelog' }); return;
        case 'mcp': openPanel({ kind: 'mcp' }); return;
        case 'plugins': openPanel({ kind: 'plugins' }); return;
        case 'skills': {
          const trimmedSkill = args.trim();
          if (trimmedSkill.toLowerCase() === 'reload') {
            openPanel({ kind: 'skills' });
            showToast('Reloading Agent Skills from disk...');
            return;
          }
          openPanel({ kind: 'skills' });
          if (trimmedSkill) { panelDraft = { text: trimmedSkill, cursor: trimmedSkill.length }; render(); }
          return;
        }
        case 'hooks': openPanel({ kind: 'hooks' }); return;
        case 'artifact':
          openPanel({ kind: 'artifacts' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'agents': openPanel({ kind: 'agents' }); return;
        case 'add-dir':
          if (args.trim()) {
            addExtraDirectory(args);
          } else {
            openPanel({ kind: 'add-dir' });
          }
          return;
        case 'open': {
          const splitMode = /\s--split$/.test(args) || args.startsWith('--split ');
          const targetPath = args.replace(/(?:^--split\s+|\s+--split$)/g, '').trim();
          if (!targetPath) {
            showToast('Usage: /open <path> [--split]');
            return;
          }
          closePanel();
          if (splitMode) openSplit(targetPath);
          else openInspectFile(targetPath);
          return;
        }
        case 'btw':
          runBtwQuestion(args);
          return;
        case 'remote-control': openPanel({ kind: 'remote-control' }); return;
        case 'follow': {
          const arg = args.trim().toLowerCase();
          const next = arg === 'on' || arg === 'true' || arg === '1'
            ? true
            : (arg === 'off' || arg === 'false' || arg === '0')
              ? false
              : !userPrefs.followEditsInSplit;
          updatePrefs({ followEditsInSplit: next });
          closePanel();
          showToast(
            next ? 'Live Follow Split enabled' : 'Live Follow Split disabled',
            next ? 'Modified files and image artifacts will open in a Tern preview split' : undefined,
          );
          return;
        }
        case 'profile': {
          const trimmed = args.trim();
          if (trimmed.toLowerCase() === 'save') {
            saveCurrentWorkspaceProfile();
            closePanel();
            return;
          }
          if (trimmed.toLowerCase() === 'clear' || trimmed.toLowerCase() === 'reset') {
            clearCurrentWorkspaceProfile();
            closePanel();
            return;
          }
          if (/^account\s+/i.test(trimmed)) {
            const email = trimmed.replace(/^account\s+/i, '').trim();
            if (!email || !email.includes('@') || /\s/.test(email)) {
              showToast('Invalid account email', 'Usage: /profile account user@domain.com');
              return;
            }
            saveCurrentWorkspaceProfile(email);
            closePanel();
            return;
          }
          openPanel({ kind: 'profile' });
          return;
        }
        case 'doc': {
          const targetPath = args.trim();
          if (targetPath) {
            const abs = resolve(options.cwd, targetPath);
            void readWorkspaceTextPreview(options.cwd, abs, 64 * 1024, activeAdditionalDirs).then(pv => {
              if (!quitting) openDocReview(basename(pv.path), pv.text, pv.path);
            }).catch(err => {
              if (!quitting) showToast('Cannot open doc', err instanceof Error ? err.message : targetPath);
            });
            return;
          }
          const latestAgent = [...stateManager.getConversation().entries]
            .reverse()
            .find((e): e is Extract<TranscriptEntry, { type: 'message' }> => e.type === 'message' && e.role === 'agent' && !!e.text.trim());
          if (!latestAgent) {
            showToast('No assistant reply yet', 'Usage: /doc <path.md> or wait for a response');
            return;
          }
          openDocReview('Latest Antigravity response', latestAgent.text);
          return;
        }
        case 'worktree': {
          const trimmed = args.trim();
          const newMatch = /^(?:new|add)\s+(.+)$/i.exec(trimmed);
          if (newMatch) {
            createAndLaunchWorktree(newMatch[1]!, 'tab');
            return;
          }
          const removeMatch = /^(?:remove|rm)\s+(.+)$/i.exec(trimmed);
          if (removeMatch) {
            const target = removeMatch[1]!.trim();
            void listGitWorktrees(options.cwd).then(list => {
              if (quitting) return;
              const match = list.find(w => w.branch === target || w.path === resolve(options.cwd, target) || basename(w.path) === target);
              if (!match) {
                showToast('Worktree not found', target);
                return;
              }
              confirmRemoveWorktree(match);
            }).catch(err => {
              if (!quitting) showToast('Git worktree error', err instanceof Error ? err.message : String(err));
            });
            return;
          }
          openPanel({ kind: 'worktrees' });
          return;
        }
        case 'rewind': {
          openPanel({ kind: 'rewind' });
          return;
        }
        case 'pin-file': {
          const target = args.trim();
          const st = stateManager.getActive();
          if (!target) {
            if (st.pinnedFiles.length) openPanel({ kind: 'context' });
            else showToast('No sticky pinned files', 'Usage: /pin-file <path> (stays attached across turns)');
            return;
          }
          if (target.toLowerCase() === 'clear') {
            st.pinnedFiles = [];
            showToast('Cleared all sticky pinned files');
            render();
            return;
          }
          togglePinFile(target);
          return;
        }
        case 'mic': {
          closePanel();
          toggleMicServe(args);
          return;
        }
        case 'agy': handoffToOfficialAgy('Opened official agy CLI via /agy'); return;
        case 'effort': {
          const option = thinkingOption(metadata.configOptions);
          if (!option) {
            prefsPage = 'session';
            openPanel({ kind: 'settings' });
            showToast('Effort selector unavailable', 'This agy session did not supply a thinking level option');
            return;
          }
          if (args) {
            const value = configValues(option).find(v => v.value.toLowerCase() === args.toLowerCase() || v.name.toLowerCase() === args.toLowerCase());
            openPanel({ kind: 'config', id: option.id });
            if (value) changeConfig(option, value.value);
            else { panelError = 'Choose one of the thinking levels supplied by this agy session.'; render(); }
          } else openPanel({ kind: 'config', id: option.id });
          return;
        }
        case 'mode': {
          const option = modeOption();
          if (!option) {
            openPanel({ kind: 'permissions' });
            showToast('Mode selector unavailable', 'This agy session did not supply a mode option');
            return;
          }
          if (args) {
            const value = configValues(option).find(v => v.value.toLowerCase() === args.toLowerCase() || v.name.toLowerCase() === args.toLowerCase());
            openPanel({ kind: 'config', id: option.id });
            if (value) changeConfig(option, value.value);
            else { panelError = 'Choose one of the execution modes supplied by this agy session.'; render(); }
          } else openPanel({ kind: 'config', id: option.id });
          return;
        }
        case 'templates':
          openPanel({ kind: 'templates' });
          if (args) { panelDraft = { text: args, cursor: args.length }; render(); }
          return;
        case 'model': {
          const trimmedArgs = args.trim();
          if (/^orchestrator(?:\s+(?:settings|config))?$/i.test(trimmedArgs)) {
            openPanel({ kind: 'orchestrator' });
            return;
          }
          const option = modelOption(metadata.configOptions);
          if (!option) {
            prefsPage = 'session';
            openPanel({ kind: 'settings' });
            showToast('Model selector unavailable', 'This agy session did not supply a model option');
            return;
          }
          if (trimmedArgs) {
            const values = configValues(option);
            const exact = values.find(value => value.value.toLowerCase() === trimmedArgs.toLowerCase() || value.name.toLowerCase() === trimmedArgs.toLowerCase());
            if (exact) {
              openPanel({ kind: 'config', id: option.id });
              changeConfig(option, exact.value);
              return;
            }
            const firstSpace = /\s/.exec(trimmedArgs);
            if (firstSpace && agent && !disconnected && !busy && option.type === 'select') {
              const sortedCandidates = [...values].sort((a, b) => Math.max(b.name.length, b.value.length) - Math.max(a.name.length, a.value.length));
              let matchedModel: (typeof values)[number] | undefined;
              let promptRemainder = '';
              const lowerArgs = trimmedArgs.toLowerCase();
              for (const candidate of sortedCandidates) {
                for (const key of [candidate.value, candidate.name]) {
                  const lowerKey = key.toLowerCase();
                  if (lowerArgs.startsWith(lowerKey) && /\s/.test(trimmedArgs[lowerKey.length] ?? '')) {
                    matchedModel = candidate;
                    promptRemainder = trimmedArgs.slice(lowerKey.length).trim();
                    break;
                  }
                }
                if (matchedModel) break;
              }
              if (matchedModel && promptRemainder) {
                const prevVal = String(option.currentValue);
                const active = agent;
                closePanel();
                oneShotRestoreModel = prevVal !== matchedModel.value ? { configId: option.id, previousValue: prevVal } : undefined;
                void (prevVal !== matchedModel.value
                  ? active.setConfigOption(option.id, matchedModel.value).then(() => { metadata = active.metadata; })
                  : Promise.resolve())
                  .then(() => {
                    if (quitting || disconnected) return;
                    showToast(`Running one-shot prompt on ${matchedModel.name}`);
                    submitPrompt(promptRemainder);
                  })
                  .catch(err => {
                    oneShotRestoreModel = undefined;
                    if (!quitting) showToast('One-shot /model failed', err instanceof Error ? err.message : String(err));
                  });
                return;
              }
            }
            openPanel({ kind: 'config', id: option.id });
            panelError = 'Choose one of the models supplied by this agy session.';
            render();
          } else {
            openPanel({ kind: 'config', id: option.id });
          }
          return;
        }
      }
    }
    const remoteLock = configLockReason();
    if (remoteLock) {
      showToast(`Cannot run /${command.name}`, remoteLock);
      return;
    }
    closePanel();
    stateManager.resetDraft();
    submitPrompt(`/${command.name}${args ? ` ${args}` : ''}`);
  }

  function submitPrompt(
    text: string,
    images: readonly LoadedImageAttachment[] = [],
    attachedFilePaths: readonly string[] = [],
    attachedDirPaths: readonly string[] = [],
  ): void {
    if (!agent || busy || changingConfig || sessionOperation || authBusy || disconnected || permissions.length) return;
    replayCoordinator.disarmLateReplay();
    stateManager.setRetryPayload(text, images, attachedFilePaths, attachedDirPaths);
    const activeConv = stateManager.getConversation();
    busy = true;
    elicitationAnsweredInTurn = false;
    stateManager.getActive().focusedTurnIndex = undefined;
    turnStartedAt = Date.now();
    turnStreamChars = 0;
    turnFirstChunkAt = undefined;
    cancelling = false;
    autocompleteDismissed = true;
    phase = 'Working';
    const missingImageTokens = images
      .map(image => inlineAttachmentToken(image.path, 'image'))
      .filter(token => !text.includes(token));
    const transcriptText = missingImageTokens.length
      ? `${missingImageTokens.join(' ')}${text ? `\n\n${text}` : ''}`
      : text;
    activeConv.startPrompt(transcriptText, clockTime());
    const turnNumber = activeConv.entries.filter(e => e.type === 'message' && e.role === 'user').length;
    recordTurnCheckpoint(turnNumber, text);
    render();
    surface?.scroll('main.conversation', 'end');
    const activeAgent = agent;
    const promptBody = text || 'Inspect the attached image.';
    let completedNormally = false;
    const entryCountBeforePrompt = activeConv.entries.length;
    turn = (async () => {
      const resources: ResourceAttachment[] = [];
      await configSyncPromise.catch(() => {});
      if (quitting || disconnected) return;
      if (activeAgent.promptCapabilities?.embeddedContext && (attachedFilePaths.length || attachedDirPaths.length)) {
        const [fileLoaded, dirLoaded] = await Promise.all([
          attachedFilePaths.length ? loadEmbeddedResourceAttachments(options.cwd, attachedFilePaths, 64 * 1024, activeAdditionalDirs) : Promise.resolve({ resources: [], overflowPaths: [] }),
          attachedDirPaths.length ? loadDirectorySummaryResources(options.cwd, attachedDirPaths, 80, activeAdditionalDirs) : Promise.resolve([]),
        ]);
        resources.push(...fileLoaded.resources, ...dirLoaded);
      }
      const reason = await activeAgent.prompt(promptBody, images, resources);
      if (quitting || disconnected) return;
      completedNormally = reason === 'end_turn';
      phase = reason === 'cancelled' ? 'Cancelled' : reason === 'end_turn' ? 'Ready' : `Stopped: ${reason.replaceAll('_', ' ')}`;
    })().catch(error => {
      if (quitting) return;
      phase = 'Prompt failed';
      activeConv.notice(error instanceof Error ? error.message : String(error), true, true);
    }).finally(() => {
      const elapsed = turnStartedAt ? Date.now() - turnStartedAt : 0;
      const firstTokenMs = turnStartedAt && turnFirstChunkAt ? Math.max(0, turnFirstChunkAt - turnStartedAt) : undefined;
      const streamedChars = turnStreamChars;
      const charsPerSec = turnFirstChunkAt && streamedChars > 0
        ? Math.round((streamedChars / Math.max(250, Date.now() - turnFirstChunkAt)) * 1000)
        : undefined;
      const ctxPct = formatContextUsage(metadata.usage)?.percent;
      if (elapsed > 0) {
        const turnCount = activeConv.entries.filter(e => e.type === 'message' && e.role === 'user').length;
        const activeSt = stateManager.getActive();
        activeSt.telemetry = appendTurnTelemetry(activeSt.telemetry, {
          turnNumber: turnCount,
          durationMs: elapsed,
          ...(firstTokenMs !== undefined ? { firstTokenMs } : {}),
          streamChars: streamedChars,
          ...(charsPerSec !== undefined ? { charsPerSec } : {}),
          ...(ctxPct !== undefined ? { contextPercent: ctxPct } : {}),
          completedAt: Date.now(),
        });
      }
      activeConv.finishTurn(Date.now(), !completedNormally);
      if (activeConv === stateManager.getConversation()) {
        void persistActiveTranscript();
        const activeSid = stateManager.activeSessionId;
        if (activeSid && !localNames.get(activeSid) && !sessionInfo.get(activeSid)?.title) {
          const firstUser = activeConv.entries.find(entry => entry.type === 'message' && entry.role === 'user');
          if (firstUser?.type === 'message') {
            const label = deriveAutoSessionTitle(firstUser.text);
            if (label) {
              localNames.set(activeSid, label);
              void names.set(activeSid, label).catch(() => {});
            }
          }
        }
      }
      busy = false;
      turnStartedAt = undefined;
      turnStreamChars = 0;
      turnFirstChunkAt = undefined;
      cancelling = false;
      clearPermissions();
      if (oneShotRestoreModel && agent && !disconnected && !quitting) {
        const restore = oneShotRestoreModel;
        oneShotRestoreModel = undefined;
        const active = agent;
        void active.setConfigOption(restore.configId, restore.previousValue)
          .then(() => {
            if (!quitting) {
              metadata = active.metadata;
              render();
            }
          })
          .catch(() => {});
      }
      if (!quitting && userPrefs.notifyOnTurnComplete && elapsed >= 8_000) {
        notifyAttention('agy-tern', completedNormally ? 'Turn complete' : phase);
      }
      const touchedWorkspace = activeConv.entries.slice(entryCountBeforePrompt).some(entry =>
        entry.type === 'tool' && (entry.call.kind === 'edit' || entry.call.kind === 'execute' ||
          entry.call.content?.some(item => item.type === 'diff')));
      if (!quitting && !disconnected && (touchedWorkspace || Date.now() - lastWorkspaceIndexAt > 30_000)) {
        refreshWorkspaceFiles();
      }
      const currentState = stateManager.getActive();
      if (completedNormally && !quitting && !disconnected && !permissions.length && currentState.queuedPrompts.length > 0) {
        const next = stateManager.drainNextQueued();
        if (next) {
          submitPrompt(formatPromptWithAttachments(next.text, next.files, next.dirs), next.images, next.files, next.dirs);
          return;
        }
      }
      render();
      refreshLiveProcesses();
      syncTaskPolling(panel);
      surface?.scroll('main.conversation', 'end');
      if (
        completedNormally &&
        !quitting &&
        !disconnected &&
        !panel &&
        !permissions.length &&
        !elicitations.length &&
        !replayCoordinator.isReplaying &&
        activeConv === stateManager.getConversation()
      ) {
        const turnEntries = activeConv.entries.slice(entryCountBeforePrompt);
        const lastAgentMsg = [...turnEntries].reverse().find(
          entry => entry.type === 'message' && entry.role === 'agent' && entry.text.trim(),
        );
        const mdQuestions = lastAgentMsg?.type === 'message'
          ? extractMarkdownFollowUpQuestions(lastAgentMsg.text)
          : [];
        if (mdQuestions.length > 0) {
          openFollowUpModal('Follow-up questions', 'Select an option or enter your answer below.', mdQuestions);
        } else if (!elicitationAnsweredInTurn) {
          const toolPrompt = [...turnEntries]
            .reverse()
            .filter((entry): entry is ToolStep => entry.type === 'tool' &&
              !(entry.call.status === 'completed' && (entry.call.rawOutput !== undefined || (entry.call.content?.length ?? 0) > 0)))
            .map(entry => ({ entry, parsed: extractToolFollowUpQuestions(entry.call) }))
            .find(item => item.parsed && item.parsed.fields.length > 0);
          if (toolPrompt?.parsed) {
            openFollowUpModal('Follow-up questions', toolPrompt.parsed.message, toolPrompt.parsed.fields);
          }
        }
      }
    });
  }

  function handleExternalSend(event?: SendEvent): void {
    const incoming = event?.text;
    if (typeof incoming === 'string' && incoming.trim()) {
      if (changingConfig || sessionOperation || authBusy || permissions.length || !agent || disconnected) return;
      const text = incoming;
      if (text.trimStart().startsWith('/')) {
        const match = resolveCommand(text, availableCommands());
        if (match && (!busy || match.command.local)) {
          chooseCommand(match.command, match.args);
          return;
        }
      }
      const trimmed = text.trim();
      if (trimmed && promptHistory.at(-1) !== trimmed) {
        promptHistory.push(trimmed);
        if (promptHistory.length > 50) promptHistory.splice(0, promptHistory.length - 50);
        void promptHistoryStore.append(trimmed).then(merged => {
          if (!quitting && merged.length) promptHistory.splice(0, promptHistory.length, ...merged);
        }).catch(() => {});
      }
      if (busy) {
        stateManager.enqueuePrompt({ text, files: [], dirs: [], images: [] });
        showToast('Queued prompt from Tern', trimmed.slice(0, 60));
        render();
        return;
      }
      submitPrompt(text, [], [], []);
      return;
    }
    send();
  }

  function send(): void {
    if (changingConfig || sessionOperation || authBusy || permissions.length) return;
    const st = stateManager.getActive();
    if (!st.draft.text.trim() && !st.attachedFiles.length && !st.attachedDirs.length && !st.attachedImages.length) return;
    const text = st.draft.text;
    if (text.trimStart().startsWith('/') && !st.attachedFiles.length && !st.attachedDirs.length && !st.attachedImages.length) {
      const match = resolveCommand(text, availableCommands());
      if (match) {
        if (busy && !match.command.local) {
          // Non-local server slash commands wait cleanly in queue like prompts.
        } else {
          chooseCommand(match.command, match.args);
          return;
        }
      } else {
        if (agent && !disconnected && metadata.availableCommands.length === 0) {
          stateManager.resetDraft();
          submitPrompt(text);
          return;
        }
        const token = text.trimStart().slice(1).split(/\s+/)[0] ?? '';
        const suggestions = filterCommands(availableCommands(), token).slice(0, 4).map(c => `/${c.name}`);
        const hint = suggestions.length ? ` Did you mean ${suggestions.join(', ')}?` : '';
        stateManager.getConversation().notice(`Command not available in this session.${hint} Use /help to see supported commands.`, true);
        render();
        return;
      }
    }
    if (!agent || disconnected) return;
    const trimmedPrompt = text.trim();
    if (trimmedPrompt && promptHistory.at(-1) !== trimmedPrompt) {
      promptHistory.push(trimmedPrompt);
      if (promptHistory.length > 50) promptHistory.splice(0, promptHistory.length - 50);
      void promptHistoryStore.append(trimmedPrompt).then(merged => {
        if (!quitting && merged.length) {
          promptHistory.splice(0, promptHistory.length, ...merged);
        }
      }).catch(() => {});
    }
    const filesToSend = mergePinnedAndAttachedFiles(st.pinnedFiles, st.attachedFiles);
    const dirsToSend = [...st.attachedDirs];
    const imagesToSend = [...st.attachedImages];
    stateManager.clearPendingDraftInputs();
    if (busy) {
      stateManager.enqueuePrompt({ text, files: filesToSend, dirs: dirsToSend, images: imagesToSend });
      showToast('Queued follow-up prompt', trimmedPrompt || `${imagesToSend.length} image(s)`);
      render();
      return;
    }
    submitPrompt(formatPromptWithAttachments(text, filesToSend, dirsToSend), imagesToSend, filesToSend, dirsToSend);
  }

  function autocomplete(): Command[] {
    const query = commandQuery(stateManager.getActive().draft.text);
    const active = !panel && !autocompleteDismissed && query !== undefined && !permissions.length && !sessionOperation && !authBusy;
    if (!active || query === undefined) return [];
    const cmds = availableCommands();
    const key = `${query}|${cmds.length}|${metadata.availableCommands.length}`;
    if (key === cachedCmdKey) return cachedCmdResult;
    cachedCmdKey = key;
    cachedCmdResult = filterCommands(cmds, query);
    return cachedCmdResult;
  }

  function activeAtMention(): { start: number; end: number; query: string } | undefined {
    const currentDraft = stateManager.getActive().draft;
    if (panel || autocompleteDismissed || permissions.length || sessionOperation || authBusy) return undefined;
    if (commandQuery(currentDraft.text) !== undefined) return undefined;
    return atMentionQuery(currentDraft.text, currentDraft.cursor);
  }

  function triggerPrefixSearch(query: string): void {
    const clean = query.trim();
    const minLen = clean.endsWith('/') ? 1 : 2;
    if (clean.length < minLen || prefixSearchCache.has(clean) || prefixSearchInFlight.has(clean) || quitting) return;
    prefixSearchInFlight.add(clean);
    void searchWorkspacePrefix(options.cwd, clean, 180, activeAdditionalDirs).then(found => {
      prefixSearchInFlight.delete(clean);
      if (prefixSearchCache.size >= 32) {
        const oldest = prefixSearchCache.keys().next().value;
        if (oldest !== undefined) prefixSearchCache.delete(oldest);
      }
      prefixSearchCache.set(clean, found);
      cachedAtKey = '';
      if (!quitting && found.length) {
        for (const item of found) {
          if (item.ignored) ignoredPathsSet.add(item.path);
        }
        scheduleRender();
      }
    }).catch(() => {
      prefixSearchInFlight.delete(clean);
      prefixSearchCache.set(clean, []);
    });
  }

  function atFileMatches(): WorkspaceEntry[] {
    const mention = activeAtMention();
    if (!mention) return [];
    const st = stateManager.getActive();
    const prefixExtra = prefixSearchCache.get(mention.query.trim()) ?? [];
    const key = `${mention.query}|${workspaceEntriesVersion}|${st.attachedFiles.join(',')}|${st.attachedDirs.join(',')}|${st.attachedImages.map(i => i.path).join(',')}|${prefixExtra.length}`;
    if (key === cachedAtKey) return cachedAtResult;

    const imagePaths = new Set(st.attachedImages.map(image => image.path));
    const combined = prefixExtra.length ? [...workspaceEntries, ...prefixExtra] : workspaceEntries;
    const seen = new Set<string>();
    const available: WorkspaceEntry[] = [];
    for (const entry of combined) {
      if (seen.has(entry.path)) continue;
      seen.add(entry.path);
      if (entry.kind === 'dir' ? st.attachedDirs.includes(entry.path) : (st.attachedFiles.includes(entry.path) || imagePaths.has(entry.path))) {
        continue;
      }
      available.push(entry);
    }
    const matches = filterWorkspaceEntries(available, mention.query, 16);
    cachedAtKey = key;
    cachedAtResult = matches;
    if ((mention.query.endsWith('/') || workspaceEntries.length >= 2_400 || matches.length < 8) && !prefixExtra.length) {
      triggerPrefixSearch(mention.query);
    }
    return matches;
  }

  function browseDirectoryMention(entry: WorkspaceEntry): void {
    const st = stateManager.getActive();
    const mention = activeAtMention();
    if (!mention) {
      attachFile(entry);
      return;
    }
    const dirPath = entry.path.endsWith('/') ? entry.path : `${entry.path}/`;
    const nextDraft = drillDownAtMention(st.draft, mention, dirPath);
    recordUndo(st.draft, nextDraft);
    st.draft = nextDraft;
    fileSelection = 0;
    autocompleteDismissed = false;
    cachedAtKey = '';
    triggerPrefixSearch(dirPath);
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function isDirectoryTarget(targetPath: string): boolean {
    if (targetPath.endsWith('/')) return true;
    try {
      return statSync(resolve(options.cwd, targetPath)).isDirectory();
    } catch {
      return false;
    }
  }

  function attachFile(target: string | WorkspaceEntry): void {
    const entry: WorkspaceEntry = typeof target === 'string'
      ? {
        path: isDirectoryTarget(target) ? (target.endsWith('/') ? target : `${target}/`) : target,
        kind: isDirectoryTarget(target) ? 'dir' : 'file',
        ignored: ignoredPathsSet.has(target) || ignoredPathsSet.has(`${target}/`),
      }
      : target;
    const st = stateManager.getActive();
    const mention = activeAtMention();
    const applyInline = (draft: Draft, token: string): Draft =>
      mention ? replaceAtMentionWithInlineToken(draft, mention, token) : insertInlineTokenAtCursor(draft, token);
    fileSelection = 0;
    autocompleteDismissed = true;
    if (entry.kind === 'dir') {
      const dirPath = entry.path.endsWith('/') ? entry.path : `${entry.path}/`;
      if (!st.attachedDirs.includes(dirPath)) st.attachedDirs = [...st.attachedDirs, dirPath];
      const inlineTok = inlineAttachmentToken(dirPath, 'dir');
      if (mention || !st.draft.text.includes(inlineTok)) st.draft = applyInline(st.draft, inlineTok);
      render();
      surface?.focus(DOCK_DRAFT_ID);
      return;
    }
    const filePath = entry.path;
    if (imageMimeType(filePath)) {
      if (!agent?.promptCapabilities?.image) {
        render();
        showToast('Images not supported', 'This ACP agent did not advertise image prompt support');
        surface?.focus(DOCK_DRAFT_ID);
        return;
      }
      const inlineTok = inlineAttachmentToken(filePath, 'image');
      if (mention || !st.draft.text.includes(inlineTok)) st.draft = applyInline(st.draft, inlineTok);
      render();
      void readImageAttachment(options.cwd, filePath, { extraDirs: activeAdditionalDirs }).then(loaded => {
        const currentSt = stateManager.getActive();
        if (!quitting && !currentSt.attachedImages.some(item => item.path === loaded.path)) {
          currentSt.attachedImages = [...currentSt.attachedImages, loaded];
        }
        render();
        surface?.focus(DOCK_DRAFT_ID);
      }).catch(error => {
        if (!quitting) {
          stateManager.getActive().draft = removeInlineToken(stateManager.getActive().draft, inlineTok);
          showToast('Could not attach image', error instanceof Error ? error.message : String(error));
          render();
        }
      });
      return;
    }
    if (!st.attachedFiles.includes(filePath)) st.attachedFiles = [...st.attachedFiles, filePath];
    const inlineTok = inlineAttachmentToken(filePath, 'file');
    if (mention || !st.draft.text.includes(inlineTok)) st.draft = applyInline(st.draft, inlineTok);
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function removeAttachment(filePath: string): void {
    const st = stateManager.getActive();
    st.attachedFiles = st.attachedFiles.filter(item => item !== filePath);
    st.draft = removeInlineToken(st.draft, inlineAttachmentToken(filePath, 'file'));
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function removeDirAttachment(dirPath: string): void {
    const st = stateManager.getActive();
    st.attachedDirs = st.attachedDirs.filter(item => item !== dirPath);
    st.draft = removeInlineToken(st.draft, inlineAttachmentToken(dirPath, 'dir'));
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function removeImageAttachment(filePath: string): void {
    const st = stateManager.getActive();
    st.attachedImages = st.attachedImages.filter(item => item.path !== filePath);
    st.draft = removeInlineToken(st.draft, inlineAttachmentToken(filePath, 'image'));
    render();
    surface?.focus(DOCK_DRAFT_ID);
  }

  function panelChoices(): Choice[] {
    if (!panel || panel.kind === 'report' || panel.kind === 'changes' || panel.kind === 'find' || panel.kind === 'inspect' ||
      panel.kind === 'doc-review' || panel.kind === 'worktrees' || panel.kind === 'rewind' || panel.kind === 'commands' || panel.kind === 'mcp' || panel.kind === 'plugins' || panel.kind === 'agents' ||
      panel.kind === 'templates' || panel.kind === 'sessions' || panel.kind === 'settings') return [];
    let choices: Choice[];
    if (panel.kind === 'account' || panel.kind === 'account-switch') {
      const method = loginMethod();
      const problem = method ? terminalLoginProblem(method) : 'No terminal login method advertised';
      const disabled = busy || changingConfig || !!sessionOperation || authBusy || !!problem;
      if (panel.kind === 'account-switch') return [
        { label: 'Cancel', detail: 'Keep the current login unchanged.', choose: () => openPanel({ kind: 'account' }) },
        { label: 'Sign out and choose account', detail: 'Clear shared agy credentials, then start official interactive login.',
          disabled: disabled || !agent || disconnected || !authentication.logout, choose: () => requestLogin(true) },
      ];
      return [
        { label: 'Sign in', detail: 'Open official terminal login. A cached account may be reused.',
          disabled, choose: () => requestLogin(false) },
        { label: 'Change account', detail: 'Review the shared-login warning before signing out and choosing another account.',
          disabled: disabled || !agent || disconnected || !authentication.logout, choose: () => openPanel({ kind: 'account-switch' }) },
        { label: 'Quota and usage', detail: 'Read the active account’s official CLI quota report.',
          disabled: !agent || disconnected, choose: () => openPanel({ kind: 'report', report: 'usage' }) },
        { label: 'Back to conversation', detail: 'Keep the current login and conversation.', choose: closePanel },
      ];
    }
    if (panel.kind === 'permissions') {
      const mode = modeOption();
      return [
        ...(mode ? [{ label: 'Change session mode', detail: 'Choose a mode supplied by agy; not an OS sandbox guarantee.',
          value: configLabel(mode), choose: () => openPanel({ kind: 'config', id: mode.id }) }] : []),
        { label: 'Back to conversation', detail: 'Leave permission and sandbox information.', choose: closePanel },
      ];
    }
    if (panel.kind === 'rename') {
      const id = panel.sessionId;
      return [
        { label: 'Save local name', detail: 'Stored only by agy-tern, not renamed in Antigravity.', choose: () => saveName(id, panelDraft.text) },
        { label: 'Use agy title', detail: 'Remove this frontend’s local name.', choose: () => saveName(id, '') },
      ];
    }
    if (panel.kind === 'template-save') {
      const trimmed = stateManager.getActive().draft.text.trim();
      return [
        { label: 'Save current draft as template',
          detail: trimmed ? `Save "${trimmed.slice(0, 48)}${trimmed.length > 48 ? '...' : ''}"` : 'Type a prompt in the composer draft first.',
          disabled: !trimmed || extLoading, choose: () => savePromptTemplate(panelDraft.text, stateManager.getActive().draft.text) },
        { label: 'Back to templates', detail: 'Return without saving.', choose: () => openPanel({ kind: 'templates' }) },
      ];
    }
    if (panel.kind === 'mcp-add') {
      return [
        { label: 'Add MCP server', detail: 'Runs `agy mcp add` using official CLI syntax.',
          disabled: !panelDraft.text.trim() || extLoading, choose: () => runAddMcp(panelDraft.text) },
        { label: 'Cancel', detail: 'Return to MCP servers.', choose: () => openPanel({ kind: 'mcp' }) },
      ];
    }
    if (panel.kind === 'plugin-install') {
      return [
        { label: 'Install plugin', detail: 'Runs `agy plugin install` for this directory or plugin@marketplace.',
          disabled: !panelDraft.text.trim() || extLoading, choose: () => runInstallPlugin(panelDraft.text) },
        { label: 'Cancel', detail: 'Return to plugins.', choose: () => openPanel({ kind: 'plugins' }) },
      ];
    }
    if (panel.kind === 'plugin-import') {
      return [
        { label: 'Import plugins', detail: 'Runs `agy plugin import <source>` (e.g. claude, gemini, or a directory).',
          disabled: !panelDraft.text.trim() || extLoading, choose: () => runImportPlugins(panelDraft.text) },
        { label: 'Cancel', detail: 'Return to plugins.', choose: () => openPanel({ kind: 'plugins' }) },
      ];
    }
    if (panel.kind === 'worktree-new') {
      const branch = panelDraft.text.trim();
      return [
        { label: 'Create worktree & open Tern tab', detail: 'Creates a sibling git worktree and launches agy-tern in a new Tern tab.',
          disabled: !branch || worktreesLoading, choose: () => createAndLaunchWorktree(branch, 'tab') },
        { label: 'Create worktree & open Tern split', detail: 'Creates a sibling git worktree and launches agy-tern side-by-side.',
          disabled: !branch || worktreesLoading, choose: () => createAndLaunchWorktree(branch, 'right') },
        { label: 'Cancel', detail: 'Return to worktree list.', choose: () => openPanel({ kind: 'worktrees' }) },
      ];
    }
    if (panel.kind === 'confirm') {
      const confirmPanel = panel;
      return [
        { label: confirmPanel.actionLabel, detail: confirmPanel.detail, disabled: extLoading, choose: confirmPanel.onConfirm },
        { label: 'Cancel', detail: 'Return without making changes.',
          choose: () => { if (confirmPanel.returnTo) openPanel(confirmPanel.returnTo); else closePanel(); } },
      ];
    }
    if (panel.kind === 'config') {
      const id = panel.id;
      const option = metadata.configOptions.find(option => option.id === id);
      choices = option?.type === 'boolean' ? [true, false].map(value => ({
        label: value ? 'On' : 'Off', detail: option.description ?? option.name,
        value: option.currentValue === value ? 'Current' : undefined, choose: () => changeConfig(option, value),
      })) : option ? configValues(option).map(value => ({
        label: value.name, detail: value.description ?? value.value,
        value: option.currentValue === value.value ? 'Current' : undefined, choose: () => changeConfig(option, value.value),
      })) : [];
    } else {
      choices = [];
    }
    const query = panelDraft.text.toLowerCase();
    return choices.filter(choice => `${choice.label} ${choice.detail}`.toLowerCase().includes(query));
  }

  function inspectFindMatch(match: ReturnType<typeof searchTranscript>[number]): void {
    const entry = match.entry;
    if (entry.type === 'tool') {
      const imgPath = extractToolImagePaths(entry.call, options.cwd).find(pathExists);
      if (imgPath) {
        const label = formatPathLabel(imgPath, options.cwd);
        openInspect(basename(label), { type: 'image-path', path: imgPath }, label);
        return;
      }
      const inlineImgs = extractToolInlineImages(entry.call);
      if (inlineImgs.length) {
        const img = inlineImgs[0]!;
        const blob = blobForImage(`tool:${entry.id}:0`, img.data, img.mimeType);
        if (blob) {
          openInspect(match.label, { type: 'image-blob', blob, mimeType: img.mimeType }, img.mimeType);
          return;
        }
      }
      const diffContent = entry.call.content?.find(c => c.type === 'diff');
      if (diffContent && diffContent.type === 'diff') {
        const label = formatPathLabel(diffContent.path, options.cwd);
        if (diffContent.oldText == null) {
          openInspect(basename(label), { type: 'file', path: label, content: diffContent.newText }, label);
        } else {
          const diff = buildUnifiedDiffHunks(diffContent.oldText, diffContent.newText);
          openInspect(basename(label), { type: 'diff', path: label, hunks: diff.hunks }, label);
        }
        return;
      }
    } else if (entry.type === 'message' && entry.images?.length) {
      const img = entry.images[0]!;
      const blob = blobForImage(`${entry.id}:img:0`, img.data, img.mimeType);
      if (blob && !entry.text.trim()) {
        openInspect(match.label, { type: 'image-blob', blob, mimeType: img.mimeType }, img.mimeType);
        return;
      }
    }
    openInspect(match.label, { type: 'file', path: match.detail || match.label, content: match.preview || match.detail }, match.detail);
  }

  function activeToolSteps(): ToolStep[] {
    const conv = stateManager.getConversation();
    if (cachedActiveToolsConversation === conv && cachedActiveToolsRev === conv.revision) {
      return cachedActiveTools;
    }
    cachedActiveToolsConversation = conv;
    cachedActiveToolsRev = conv.revision;
    cachedActiveTools = conv.entries.filter((entry): entry is ToolStep =>
      entry.type === 'tool' && (entry.call.status === 'in_progress' || entry.call.status === 'pending'));
    return cachedActiveTools;
  }

  function inspectTaskStep(step: ToolStep): void {
    const matched = matchToolStepToLiveProcess(step, liveProcesses, options.cwd);
    openPanel({
      kind: 'task-inspect',
      toolCallId: step.call.toolCallId,
      ...(matched ? { pid: matched.pid } : {}),
    });
  }

  function renderPanel(): JSX.Element | null {
    if (!panel) return null;
    const conv = stateManager.getConversation();
    const st = stateManager.getActive();
    return renderActivePanel({
      panel,
      options: { ...options, additionalDirectories: activeAdditionalDirs },
      workspaceName,
      rLayout: currentResponsiveLayout(),
      agent,
      metadata,
      authentication,
      authenticationKnown,
      disconnected,
      agentConnecting,
      authBusy,
      busy,
      cancelling,
      changingConfig,
      startupSyncingConfig,
      hasPendingPermissions: permissions.length > 0,
      extLoading,
      reportLoading,
      reportText,
      sessionsLoading,
      allSessionsLoading,
      sessionOperation,
      activeSessionId: stateManager.activeSessionId,
      previousSessionId,
      listedSessions,
      allListedSessions,
      nextSessionsCursor,
      allNextSessionsCursor,
      sessionInfo,
      localNames,
      sessionPreviews: sessionPreviewCache,
      sessionIndexing,
      mcpServers,
      pluginsList,
      agentsList,
      templatesList,
      gitChanges,
      gitDiffCache,
      entries: conv.entries,
      entriesRevision: conv.revision,
      draftText: st.draft.text,
      panelDraft,
      panelSelection,
      pickerTab,
      pickerSelected,
      prefsPage,
      prefsFocus,
      updateStatus,
      usageTab,
      panelError,
      userPrefs,
      supportedKinds: session ? new Set(session.caps.kinds) : undefined,
      commands: availableCommands(),
      sessionDiffs: panel.kind === 'changes' ? getSessionDiffs() : [],
      choices: panelChoices(),
      loginMethod: loginMethod(),
      modeOption: modeOption(),
      sessionTitle,
      pathExists,
      blobForImage,
      onRender: render,
      onFocus: target => surface?.focus(target === 'dock.draft' ? DOCK_DRAFT_ID : target),
      onEditPanelDraft: (event: EditEvent) => {
        panelDraft = editDraft(panelDraft, event);
        panelSelection = 0;
        if (panel?.kind === 'codesearch') scheduleCodeSearch(panelDraft.text);
        render();
      },
      onSetPickerTab: (tab, clearSelected) => {
        pickerTab = tab;
        if (clearSelected) pickerSelected = '';
        if (panel?.kind === 'sessions' && tab === 'all' && agent?.capabilities.listSessions) {
          if (allSessionsPrefetchInFlight) {
            allSessionsLoading = true;
          } else if (!allListedSessions.length || Date.now() - allSessionsLoadedAt >= 15_000) {
            loadSessions(false, false, true);
            return;
          } else {
            warmSessionSearchIndex(allListedSessions);
          }
        }
        render();
      },
      onSetPickerSelected: item => {
        pickerSelected = item;
        render();
      },
      onSetPrefsPage: page => {
        if (!isPrefsPageId(page)) return;
        prefsPage = page;
        prefsFocus = undefined;
        panelDraft = { text: '', cursor: 0 };
        render();
      },
      onSetPrefsFocus: rowId => {
        prefsFocus = rowId;
      },
      onSetUsageTab: tab => {
        usageTab = tab;
        render();
      },
      onOpenPanel: openPanel,
      onClosePanel: closePanel,
      onUpdatePrefs: updatePrefs,
      onResetPrefs: resetPrefs,
      onCheckUpdates: checkUpdatesManually,
      onShowToast: showToast,
      onChangeConfig: changeConfig,
      onChooseCommand: chooseCommand,
      onOpenConversation: openConversation,
      onNewConversation: newConversation,
      onLoadSessions: (append, allWorkspaces) => loadSessions(Boolean(append), false, Boolean(allWorkspaces)),
      onCloseSavedSession: closeSavedSession,
      onRequestSessionPreview: requestSessionPreview,
      onInspectConversationsStorage: () => {
        showToast('Checking storage', 'Running agy conversations list...');
        void listConversationsStorage({ ...options, signal }, { limit: 30, sort: 'size' }).then(output => {
          if (quitting) return;
          openInspect(
            'Conversation storage',
            { type: 'file', path: 'conversations-storage.txt', content: output || 'No saved conversations reported.' },
            'agy conversations list --limit 30 --sort size',
          );
        }).catch(error => {
          if (!quitting) showToast('Storage check failed', error instanceof Error ? error.message : String(error));
        });
      },
      onCompactConversations: () => {
        showToast('Checking compactable conversations', 'Running dry-run preview...');
        void compactConversations({ ...options, signal }, { dryRun: true }).then(preview => {
          if (quitting) return;
          const summary = preview.trim() || 'No idle conversations matched compaction.';
          openPanel({
            kind: 'confirm',
            title: 'Compact idle conversations?',
            detail: summary.length > 420 ? `${summary.slice(0, 417)}...` : summary,
            actionLabel: 'Compact now',
            returnTo: { kind: 'sessions' },
            onConfirm: () => {
              panel = { kind: 'sessions' };
              render();
              void compactConversations({ ...options, signal }, { yes: true }).then(result => {
                if (quitting) return;
                const firstLine = result.split(/\r?\n/).find(l => l.trim())?.trim() || 'Compaction finished';
                showToast('Conversations compacted', firstLine);
                loadSessions(false, true, false);
              }).catch(error => {
                if (!quitting) showToast('Compaction failed', error instanceof Error ? error.message : String(error));
              });
            },
          });
        }).catch(error => {
          if (!quitting) showToast('Compaction preview failed', error instanceof Error ? error.message : String(error));
        });
      },
      onLoadExtensions: loadExtensions,
      onToggleMcp: toggleMcp,
      onRemoveMcp: runRemoveMcp,
      onTogglePlugin: togglePlugin,
      onValidatePlugin: runValidatePlugin,
      onUninstallPlugin: runUninstallPlugin,
      onRemoveTemplate: removePromptTemplate,
      onSetDraft: next => {
        stateManager.getActive().draft = next;
        render();
      },
      onRefreshGitChanges: () => {
        gitDiffCache.clear();
        void detectGitStatus(options.cwd).then(rows => {
          if (!quitting) { gitChanges = rows; render(); }
        }).catch(() => {});
      },
      onLoadGitDiffPreview: loadGitDiffPreview,
      onInspectGitFile: filePath => {
        void readWorkspaceTextPreview(options.cwd, filePath, 64 * 1024, activeAdditionalDirs).then(preview => {
          if (!quitting) openInspect(basename(filePath), { type: 'file', path: preview.path, content: preview.text, truncated: preview.truncated }, filePath);
        }).catch(() => {});
      },
      onOpenInspect: openInspect,
      onOpenSplit: openSplit,
      onAttachFile: attachFile,
      onInspectFindMatch: inspectFindMatch,
      onJumpToEntry: targetEntry => {
        const activeConv = stateManager.getConversation();
        const activeSt = stateManager.getActive();
        const idx = activeConv.entries.indexOf(targetEntry);
        if (idx >= 0) {
          const needed = activeConv.entries.length - idx;
          if (needed > activeSt.historyVisibleCount) activeSt.historyVisibleCount = needed + 20;
        }
        if (targetEntry.type === 'thought') activeSt.thoughtFoldOverrides.set(targetEntry.id, true);
        else if (targetEntry.type === 'tool') activeSt.toolFoldOverrides.set(targetEntry.id, false);
        closePanel();
        surface?.reveal(`main.conversation.${targetEntry.id}`, 'start');
      },
      onInspectDirPath: dirPath => {
        void listDirectoryEntriesPreview(options.cwd, dirPath, 120, activeAdditionalDirs).then(pv => {
          if (!quitting) openInspect(pv.path, { type: 'dir', preview: pv }, pv.path);
        }).catch(() => {});
      },
      onCopy: text => {
        void copyToClipboard(text).then(copied => {
          if (!quitting) showToast(copied ? 'Copied to clipboard' : 'Clipboard unavailable', copied ? undefined : CLIPBOARD_UNAVAILABLE_HINT);
        });
      },
      onStopTurn: stop,
      onLoadReport: loadReport,
      followUp: followUpState,
      onUpdateFollowUp: updater => {
        if (!followUpState || quitting) return;
        updater(followUpState);
        render();
      },
      onSubmitFollowUp: submitFollowUp,
      onDeclineFollowUp: declineFollowUp,
      onCancelFollowUp: cancelFollowUp,
      pinnedTurnIds: st.pinnedTurnIds,
      queuedPrompts: st.queuedPrompts,
      canSendQueueHead: !busy && !permissions.length && !changingConfig && !sessionOperation && !authBusy && !!agent && !disconnected,
      gitMutationBusy,
      onJumpToTurn: jumpToTurnEntry,
      onTogglePinTurn: entryId => {
        const pinned = stateManager.togglePinnedTurn(entryId);
        showToast(pinned ? 'Turn pinned' : 'Turn unpinned');
        render();
      },
      onReusePrompt: text => {
        stateManager.getActive().draft = { text, cursor: text.length };
        render();
        surface?.focus(DOCK_DRAFT_ID);
      },
      onForkFromTurn: forkConversationFromTurn,
      workspaceProfile,
      onSaveWorkspaceProfile: () => saveCurrentWorkspaceProfile(),
      onClearWorkspaceProfile: clearCurrentWorkspaceProfile,
      onMoveQueued: (fromIdx, toIdx) => {
        if (stateManager.moveQueued(fromIdx, toIdx)) render();
      },
      onPullQueued: idx => {
        if (stateManager.pullQueuedAt(idx)) {
          closePanel();
          render();
          surface?.focus(DOCK_DRAFT_ID);
        }
      },
      onDropQueued: idx => {
        if (stateManager.dropQueuedAt(idx)) render();
      },
      onSendQueuedHead: () => {
        if (busy || permissions.length || changingConfig || sessionOperation || authBusy || !agent || disconnected) return;
        const next = stateManager.pullQueuedAt(0);
        if (!next) return;
        closePanel();
        submitPrompt(formatPromptWithAttachments(next.text, next.files, next.dirs), next.images, next.files, next.dirs);
      },
      onStageGitPath: filePath => mutateGitPath('stage', filePath),
      onUnstageGitPath: filePath => mutateGitPath('unstage', filePath),
      onDiscardGitPath: (filePath, status) => mutateGitPath('discard', filePath, status),
      liveProcesses,
      taskLogs: taskLogCache,
      onRefreshLiveProcesses: refreshLiveProcesses,
      onKillProcess: killTaskProcess,
      onInspectLiveTask: target => openPanel({ kind: 'task-inspect', ...target }),
      commitHistory,
      commitHistoryLoading,
      gitBranch,
      onRefreshCommits: loadCommitHistory,
      onInspectCommit: inspectCommit,
      usageHeatmap,
      usageHeatmapLoading,
      onReloadMcpSession: reloadMcpSession,
      onSignInPluginSplit: pluginName => openOfficialAgySplit(pluginName, 'plugins'),
      onHandoffOfficialAgy: handoffToOfficialAgy,
      onTriggerCompact: () => {
        closePanel();
        submitPrompt('/compact');
      },
      draftBudget: computeDraftContextBudget({
        draftText: st.draft.text,
        attachedFiles: mergePinnedAndAttachedFiles(st.pinnedFiles, st.attachedFiles),
        attachedDirs: st.attachedDirs,
        attachedImages: st.attachedImages,
        fileSizes: attachmentSizes.snapshot,
        usage: metadata.usage,
      }),
      attachedCounts: {
        files: mergePinnedAndAttachedFiles(st.pinnedFiles, st.attachedFiles).length,
        dirs: st.attachedDirs.length,
        images: st.attachedImages.length,
      },
      remoteControl: remoteControlStatus,
      remoteControlLoading,
      onRefreshRemoteControl: loadRemoteControlStatus,
      onStartRemoteControl: () => runRemoteControlToggle('start'),
      onStopRemoteControl: () => runRemoteControlToggle('stop'),
      onOpenExternalUrl: openUrlExternally,
      docReview,
      onOpenDocReview: openDocReview,
      onApplyDocEvent: applyDocEvent,
      onSendDocReview: sendDocReview,
      worktrees: worktreesList,
      worktreesLoading,
      onRefreshWorktrees: refreshWorktrees,
      onCreateWorktree: createAndLaunchWorktree,
      onOpenWorktreePane: openWorktreePane,
      onRemoveWorktree: confirmRemoveWorktree,
      checkpoints: st.checkpoints,
      checkpointDiffCache,
      onLoadCheckpointDiff: loadCheckpointDiff,
      onCaptureManualCheckpoint: () => {
        const nextTurn = conv.entries.filter(e => e.type === 'message' && e.role === 'user').length;
        recordTurnCheckpoint(nextTurn, 'Manual snapshot', true);
      },
      onRestoreCheckpoint: confirmRestoreCheckpoint,
      pinnedFiles: st.pinnedFiles,
      onTogglePinFile: togglePinFile,
      turnTelemetry: st.telemetry,
      agySettings,
      onUpdateOrchestratorSettings: updateOrchestratorSettings,
      skillsList,
      onRefreshSkills: refreshSkills,
      hooksList,
      onRefreshHooks: refreshHooks,
      artifactsList,
      onRefreshArtifacts: refreshArtifacts,
      onOpenArtifact: openArtifactItem,
      onInspectExternalTextFile: inspectExternalAgyFile,
      codeSearchMatches,
      codeSearchLoading,
      onRunCodeSearch: runCodeSearchNow,
      onAddExtraDirectory: addExtraDirectory,
      onStopBtw: stopBtwQuestion,
      onInsertBtwAnswer: text => {
        closePanel();
        stateManager.getActive().draft = { text, cursor: text.length };
        render();
        surface?.focus(DOCK_DRAFT_ID);
      },
    });
  }

  function render(): void {
    const rc = renderController;
    rc?.clearScheduledRender();
    if (!rc || !surface || surface.closed || quitting) return;
    if (process.stdout.rows) rc.rows = process.stdout.rows;
    const conv = stateManager.getConversation();
    const st = stateManager.getActive();
    const sid = stateManager.activeSessionId;
    pushPaneTitle(`AGY: ${sid ? sessionTitle(sid) : workspaceName}`);
    const permission = permissions[0];
    const approvalCall = permission && (conv.getTool(permission.request.toolCall.toolCallId)?.call ?? permission.request.toolCall);
    const approvalSummary = approvalCall ? summarizeToolCall(approvalCall, options.cwd) : undefined;
    const offered = permission?.request.options.filter(option => option.kind === 'allow_once' || option.kind === 'reject_once') ?? [];
    const selectedChoice = offered[approvalChoice];
    const firstDeny = offered.find(option => option.kind === 'reject_once');
    const suggestions = autocomplete();
    const selectedCommand = Math.min(commandSelection, Math.max(0, suggestions.length - 1));
    const atMatches = atFileMatches();
    const selectedFile = Math.min(fileSelection, Math.max(0, atMatches.length - 1));
    const currentModel = modelOption(metadata.configOptions);
    const currentThinking = thinkingOption(metadata.configOptions);
    const currentMode = modeOption();
    const draftCommand = st.draft.text.trimStart().startsWith('/')
      ? resolveCommand(st.draft.text, availableCommands())
      : undefined;
    const effectiveAttachedFiles = mergePinnedAndAttachedFiles(st.pinnedFiles, st.attachedFiles);
    const hasAttachments = effectiveAttachedFiles.length > 0 || st.attachedDirs.length > 0 || st.attachedImages.length > 0;
    if (effectiveAttachedFiles.length) attachmentSizes.warm(options.cwd, effectiveAttachedFiles);
    const draftBudget = hasAttachments
      ? computeDraftContextBudget({
        draftText: st.draft.text,
        attachedFiles: effectiveAttachedFiles,
        attachedDirs: st.attachedDirs,
        attachedImages: st.attachedImages,
        fileSizes: attachmentSizes.snapshot,
        usage: metadata.usage,
      })
      : undefined;
    const hasDraftContent = !!(st.draft.text.trim() || hasAttachments);
    const canSend = hasDraftContent && !busy && !changingConfig && !sessionOperation && !authBusy && !permission &&
      !!((agent && !disconnected) || (draftCommand && !hasAttachments));
    const canQueue = hasDraftContent && busy && !changingConfig && !sessionOperation && !authBusy && !permission &&
      !!agent && !disconnected;
    const activePlan = conv.currentPlan;
    const planSummary = formatPlanSummary(activePlan);
    const contextUsage = formatContextUsage(metadata.usage);
    if (cachedDiffCountConversation !== conv || cachedDiffCountRev !== conv.revision) {
      cachedDiffCountConversation = conv;
      cachedDiffCountRev = conv.revision;
      cachedDiffCount = countSessionDiffs(conv.entries);
    }
    const sessionDiffCount = cachedDiffCount;
    const loginAvailable = !!loginMethod() && !terminalLoginProblem(loginMethod()!) && !!agent && !disconnected && authentication.logout;
    const agentStatus: Tone = disconnected || phase.includes('failed') ? 'error' : busy ? 'warning' : agent ? 'success' : 'muted';
    const renderNow = Date.now();
    const activeTools = activeToolSteps();
    const sessionProcs = liveProcesses.filter(proc => proc.category !== 'mcp');
    const rowsNow = viewportRows();
    // Keep composer bar & chrome structurally stable across desktop/mobile resizes; CSS @media handles narrow phones.
    const showComposerBar = rowsNow >= 12;
    const startupBusy = agentConnecting || startupSyncingConfig || Boolean(sessionOperation);
    const startupLabel = sessionOperation ?? startupStageLabel(connectionStage);
    const planCompleted = Boolean(planSummary && planSummary.total > 0 && planSummary.done >= planSummary.total);
    const planDismissed = Boolean(activePlan && planCompleted && st.planDockDismissedId === activePlan.id);
    const showPinnedPlan = Boolean(activePlan && planSummary && !planDismissed);
    const planDockExpanded = st.planDockExpanded ?? (!planCompleted && rowsNow >= 24);
    const planBodyMaxH = (rowsNow >= 34 ? '10lines' : '6lines') as `${number}lines`;
    const showHud = !!(busy || startupBusy || activeTools.length > 0 || sessionProcs.length > 0 || (!showComposerBar && contextUsage));
    const activeToolTop = activeTools.at(-1);
    const activeToolSummary = activeToolTop ? summarizeToolCall(activeToolTop.call, options.cwd) : undefined;
    const recentToolsDesc = (activeTools.length > 0 || sessionProcs.length > 0)
      ? conv.entries.filter((entry): entry is ToolStep => entry.type === 'tool').slice().reverse()
      : [];
    const primarySessionProc = activeToolTop
      ? (matchToolStepToLiveProcess(activeToolTop, sessionProcs, options.cwd) ?? sessionProcs[0])
      : sessionProcs[0];
    const matchedProcStep = primarySessionProc
      ? matchLiveProcessToToolStep(primarySessionProc, recentToolsDesc, options.cwd)
      : undefined;
    const latestBgStep = !activeToolTop && sessionProcs.length > 0
      ? (matchedProcStep ?? recentToolsDesc.find(step => Boolean(extractBackgroundTaskRef(step, options.cwd))))
      : undefined;
    const latestBgRef = latestBgStep ? extractBackgroundTaskRef(latestBgStep, options.cwd) : undefined;
    const hudInspectTarget: { toolCallId?: string; pid?: number } | undefined = activeToolTop
      ? {
        toolCallId: activeToolTop.call.toolCallId,
        ...(primarySessionProc ? { pid: primarySessionProc.pid } : {}),
      }
      : primarySessionProc
        ? {
          pid: primarySessionProc.pid,
          ...(latestBgStep ? { toolCallId: latestBgStep.call.toolCallId } : {}),
        }
        : undefined;
    const tailEntry = conv.entries.at(-1);
    const activeThoughtTopic = !activeToolSummary && tailEntry?.type === 'thought' && tailEntry.endedAt === undefined
      ? summarizeThoughtTopic(tailEntry.text, 44)
      : undefined;
    const liveTaskLabel = activeToolSummary
      ? `Running${activeTools.length > 1 ? ` (${activeTools.length})` : ''}: ${activeToolSummary.title}${activeToolSummary.target ? ` · ${compactToolHeaderText(activeToolSummary.target, 36)}` : ''}${primarySessionProc ? ` (PID ${primarySessionProc.pid})` : ''}`
      : primarySessionProc
        ? `Waiting output${sessionProcs.length > 1 ? ` (${sessionProcs.length})` : ''}: ${compactToolHeaderText(primarySessionProc.summary, 42)} · PID ${primarySessionProc.pid}${latestBgRef?.taskId ? ` [${latestBgRef.taskId}]` : ''}`
        : activeThoughtTopic
          ? `Thinking: ${activeThoughtTopic}`
          : phase;
    const hudAgeMs = rc.stableAge(
      activeToolTop
        ? `hud:${activeToolTop.id}`
        : primarySessionProc
          ? `hud:proc:${primarySessionProc.pid}`
          : startupBusy
            ? 'hud:startup'
            : 'hud:turn',
      activeToolTop?.startedAt ?? latestBgStep?.startedAt ?? (startupBusy ? connectStartedAt : turnStartedAt),
    );
    const streamRate = busy && turnStreamChars > 0 && turnFirstChunkAt
      ? Math.max(1, Math.round(turnStreamChars / Math.max(0.25, (renderNow - turnFirstChunkAt) / 1000)))
      : undefined;
    const draftDecor = extractInlineReferenceDecor(st.draft.text, st.attachedFiles, st.attachedDirs, st.attachedImages);
    const layout = currentResponsiveLayout({
      hasPermission: !!permission,
      hasSuggestionsOrAt: suggestions.length > 0 || atMatches.length > 0,
      hasAttachments,
      hasHud: showHud,
      hasPinnedPlan: showPinnedPlan,
      pinnedPlanExpanded: planDockExpanded,
    });
    const entryCallbacks: EntryCallbacks = {
      cwd: options.cwd,
      working: busy,
      now: renderNow,
      agentStatus,
      agentAvatarBlob: antigravityLogoBlob,
      prefs: userPrefs,
      supportedKinds: session ? new Set(session.caps.kinds) : undefined,
      proseMaxW: layout.proseMaxW,
      thoughtFoldOverrides: st.thoughtFoldOverrides,
      toolFoldOverrides: st.toolFoldOverrides,
      canRetry: !!(st.lastPrompt || st.lastImages.length) && !busy && !!agent && !disconnected && !permission,
      canReconnect: disconnected && !agentConnecting && !authBusy && !busy,
      canSwitchAccount: loginAvailable && !busy && !authBusy,
      pathExists,
      getBlob: blobForImage,
      onInspect: openInspect,
      onInspectFile: openInspectFile,
      onToggleThought(id, open) {
        st.thoughtFoldOverrides.set(id, open);
        render();
      },
      onToggleTool(id, collapsed) {
        st.toolFoldOverrides.set(id, collapsed);
        render();
      },
      onRetry() {
        if (st.lastPrompt || st.lastImages.length || st.lastFiles.length || st.lastDirs.length) {
          submitPrompt(st.lastPrompt, st.lastImages, st.lastFiles, st.lastDirs);
        }
      },
      onReconnect() {
        reconnectAgent();
      },
      onSwitchModel() {
        openPanel(currentModel ? { kind: 'config', id: currentModel.id } : { kind: 'settings' });
      },
      onSwitchAccount() {
        openPanel({ kind: 'account-switch' });
      },
      onOpenAccount() {
        openPanel({ kind: 'account' });
      },
      onOpenChanges() {
        openPanel({ kind: 'changes' });
      },
      onOpenSplit(path, line) {
        openSplit(path, line);
      },
      onRunCommand(command) {
        promptRunCommand(command);
      },
      onAttachPath(path) {
        attachFile(path);
      },
      onExport() {
        exportCurrentTranscript();
      },
      onCopy(text) {
        void copyToClipboard(text).then(copied => {
          if (!quitting) showToast(copied ? 'Copied to clipboard' : 'Clipboard utility unavailable', copied ? undefined : CLIPBOARD_UNAVAILABLE_HINT);
        });
      },
      onResend(text) {
        stateManager.getActive().draft = { text, cursor: text.length };
        render();
        surface?.focus(DOCK_DRAFT_ID);
      },
      onLoadDeeperHistory() {
        void loadDeeperBrainHistory();
      },
      onOpenFollowUp: openFollowUpModal,
      pinnedTurnIds: st.pinnedTurnIds,
      onTogglePin(entryId) {
        const pinned = stateManager.togglePinnedTurn(entryId);
        showToast(pinned ? 'Turn pinned' : 'Turn unpinned');
        render();
      },
      pluginsList,
      onOpenPluginCard(catalogId) {
        openPanel({ kind: 'plugins' });
        pickerSelected = catalogId;
        render();
      },
      onInstallPluginCard(catalogId) {
        openPanel({ kind: 'plugins' });
        runInstallPlugin(catalogId);
      },
      onSignInPluginSplit(catalogId) {
        openOfficialAgySplit(catalogId, 'plugins');
      },
      onReloadSession: reloadMcpSession,
      onHandoffOfficialAgy: handoffToOfficialAgy,
      onOpenExternalUrl: openUrlExternally,
      onOpenDocReview: openDocReview,
      inlineQuestionAnswers,
      onUpdateInlineQuestion: updateInlineQuestionAnswer,
      onSubmitInlineQuestions: submitInlineQuestions,
    };

    const allEntries = conv.entries;
    const totalEntries = allEntries.length;
    const hiddenCount = Math.max(0, totalEntries - st.historyVisibleCount);
    const visibleEntries = hiddenCount > 0 ? allEntries.slice(hiddenCount) : allEntries;
    let turnCounter = 0;
    for (let i = 0; i < hiddenCount; i++) {
      const earlier = allEntries[i]!;
      if (earlier.type === 'message' && earlier.role === 'user') turnCounter++;
    }
    const renderedEntries: RenderedEntryRecord[] = [];
    const renderEntryNode = (entry: TranscriptEntry, idxInVisible: number): JSX.Element => {
      const globalIdx = hiddenCount + idxInVisible;
      const prev = globalIdx > 0 ? allEntries[globalIdx - 1] : undefined;
      const continued = entry.type === 'message' && prev?.type === 'message' && prev.role === entry.role;
      const streaming = busy && globalIdx === totalEntries - 1 && entry.type === 'message' && entry.role === 'agent';
      const recent = globalIdx >= Math.max(0, totalEntries - 8);
      const turnNumber = entry.type === 'message' && entry.role === 'user' ? ++turnCounter : undefined;
      const settled = isEntrySettled(entry, globalIdx, totalEntries, busy, replayCoordinator.isReplaying, activePlan);
      const foldKey = entry.type === 'thought'
        ? `${String(st.thoughtFoldOverrides.get(entry.id) ?? '')}:${Number(entry.endedAt === undefined && busy)}`
        : entry.type === 'compaction'
          ? String(st.thoughtFoldOverrides.get(entry.id) ?? '')
          : entry.type === 'tool' ? String(st.toolFoldOverrides.get(entry.id) ?? '') : '';
      const errorKey = entry.type === 'notice' && entry.error
        ? `${Number(entryCallbacks.canRetry)}${Number(entryCallbacks.canReconnect)}${Number(entryCallbacks.canSwitchAccount)}` : '';
      const stableAgeMs = entry.type === 'thought' || entry.type === 'tool'
        ? rc.stableAge(entry.id, entry.startedAt)
        : 0;
      const entryNow = entry.type === 'thought' || entry.type === 'tool'
        ? ((entry.startedAt ?? renderNow) + stableAgeMs)
        : renderNow;
      const entryAgentStatus = entry.type === 'message' && entry.role === 'agent' ? agentStatus : '';
      const entryRecent = entry.type === 'tool' ? (recent ? 1 : 0) : 0;
      const entryPinned = entry.type === 'message' && entry.role === 'user' && st.pinnedTurnIds.has(entry.id) ? 1 : 0;
      const inlineQKey = entry.type === 'message' && entry.role === 'agent'
        ? JSON.stringify(inlineQuestionAnswers.get(entry.id) ?? '')
        : '';
      const sig = `${conv.revisionOf(entry)}|${continued ? 1 : 0}|${streaming ? 1 : 0}|${entryRecent}|${turnNumber ?? ''}|${entryPinned}|${settled ? 1 : 0}|${foldKey}|${errorKey}|${entryAgentStatus}|${antigravityLogoBlob ? 1 : 0}|${userPrefs.diffMode}|${userPrefs.toolDisplay}|${Number(userPrefs.thoughtExpanded)}|${userPrefs.transcriptDensity}|${Number(userPrefs.showTimestamps)}|${layout.proseMaxW}|${pathPresenceCache.version}|${inlineQKey}`;
      const record = rc.renderEntryMemoized(entry, { sig, settled }, () => (
        <Entry key={entry.id} entry={entry} continued={continued} streaming={streaming} recent={recent} turnNumber={turnNumber}
          callbacks={entryNow === renderNow ? entryCallbacks : { ...entryCallbacks, now: entryNow }} />
      ));
      renderedEntries.push(record);
      return record.node;
    };
    const useNativeChat = (launch?.surfaceMode ?? userPrefs.surfaceMode) === 'native-chat';
    const dockSessionKey = sid || '__boot__';
    if (sid && composerDockedSessions.has('__boot__')) {
      composerDockedSessions.add(sid);
    }
    const hasDraftActivity = Boolean(
      st.draft.text.length ||
      st.attachedFiles.length ||
      st.attachedDirs.length ||
      st.attachedImages.length,
    );
    if (hasDraftActivity || visibleEntries.length > 0 || busy || Boolean(permission)) {
      composerDockedSessions.add(dockSessionKey);
    }
    const centerComposer = !useNativeChat &&
      visibleEntries.length === 0 &&
      !layout.compactEmpty &&
      rowsNow >= 24 &&
      !busy &&
      !permission &&
      !hasDraftActivity &&
      !composerDockedSessions.has(dockSessionKey);
    const transcriptBody = <>
      {hiddenCount > 0 && <row key="older-history" justify="between" align="center" gap="sm" wrap>
        <text><span s="muted">{hiddenCount} earlier {hiddenCount === 1 ? 'entry' : 'entries'} hidden for speed</span></text>
        <row gap="xs">
          <button size="sm" variant="quiet" onClick={() => { st.historyVisibleCount += 50; render(); }}>Load 50 more</button>
          <button size="sm" variant="quiet" onClick={() => { st.historyVisibleCount = totalEntries; render(); }}>Show all ({totalEntries})</button>
        </row>
      </row>}
      {visibleEntries.length ? groupTranscriptEntries(visibleEntries).map(item => {
        if (item.kind === 'single') return renderEntryNode(item.entry, item.index);
        const anyRunning = item.steps.some(s => s.call.status === 'in_progress' || s.call.status === 'pending');
        const open = st.thoughtFoldOverrides.get(item.id) ?? (userPrefs.toolDisplay === 'expanded' || anyRunning);
        const stepSig = item.steps
          .map(s => `${s.id}:${conv.revisionOf(s)}:${String(st.toolFoldOverrides.get(s.id) ?? '')}`)
          .join('|');
        const sig = `${item.id}|${open ? 1 : 0}|${stepSig}|${userPrefs.diffMode}|${pathPresenceCache.version}`;
        const settled = !anyRunning && !busy && !replayCoordinator.isReplaying;
        const node = <SubagentGroupCard key={item.id} id={item.id} steps={item.steps}
          callbacks={entryCallbacks} open={open}
          onToggle={nextOpen => { st.thoughtFoldOverrides.set(item.id, nextOpen); render(); }} />;
        renderedEntries.push({
          wireId: `main.conversation.${item.id}`,
          sig,
          settled,
          node,
        });
        return node;
      }) :
        <WelcomeEmptyState
          useNativeChat={useNativeChat}
          compactEmpty={layout.compactEmpty}
          workspaceName={workspaceName}
          agent={agent}
          disconnected={disconnected}
          permission={permission}
          connectionLabel={startupStageLabel(connectionStage)}
          hudAgeMs={hudAgeMs}
          antigravityLogoBlob={antigravityLogoBlob}
          rowsNow={rowsNow}
          hideSuggestions={centerComposer}
          onOpenSettings={() => openPanel({ kind: 'settings' })}
          onOpenSessions={() => openPanel({ kind: 'sessions' })}
          onOpenChanges={() => openPanel({ kind: 'changes' })}
          onSubmitExplain={() => submitPrompt('Summarize this project structure.')}
          onReconnect={reconnectAgent}
          onOpenAccount={() => openPanel({ kind: 'account' })}
        />}
    </>;
    const activeSubagentCount = countActiveSubagents(conv.entries);
    const canSendQueueHead = !busy && !permission && !changingConfig && !sessionOperation && !authBusy && !!agent && !disconnected;
    const canSendExternal = Boolean(agent && !disconnected && !authBusy && !permissions.length && !changingConfig && !sessionOperation);
    const view: Renderable = {
      main: <col>
        {userPrefs.showSessionTabs && openSessionTabs.length > 1 && rowsNow >= 12 && <SessionTabsBar
          openSessionTabs={openSessionTabs}
          activeSessionId={sid}
          sessionTitle={sessionTitle}
          canCreateNew={!(busy || !!permission || !!sessionOperation || !agent || disconnected)}
          onSwitchTab={switchSessionTab}
          onNewConversation={newConversation}
        />}
        {useNativeChat
          ? <col key="conversation" role="agy.conversation" gap="md" aria="Conversation">{transcriptBody}</col>
          : <scroll key="conversation" role="agy.conversation" bar="always" stick={visibleEntries.length ? 'end' : undefined}
            max={session?.caps.features.includes('styles') ? undefined : { h: layout.scrollMaxH }} gap="md" aria="Conversation">
            {transcriptBody}
          </scroll>}
      </col>,
      dock: <col align="center" gap="none">
        <col key="shell" role="agy.dock.center" max={{ w: '92ch' }} gap="xs">
          {showPinnedPlan && activePlan && planSummary && <PinnedPlanDock
            plan={activePlan}
            summary={planSummary}
            expanded={planDockExpanded}
            maxBodyH={planBodyMaxH}
            onToggleExpanded={next => {
              st.planDockExpanded = next;
              render();
            }}
            onDismiss={planCompleted ? () => {
              st.planDockDismissedId = activePlan.id;
              render();
            } : undefined}
          />}
          {showHud && <WorkingHudRow
            useNativeChat={useNativeChat}
            busy={busy}
            cancelling={cancelling}
            startupBusy={startupBusy}
            startupLabel={startupLabel}
            activeToolsCount={activeTools.length}
            sessionProcs={sessionProcs}
            primarySessionProc={primarySessionProc}
            liveTaskLabel={liveTaskLabel}
            streamRate={streamRate}
            hudAgeMs={hudAgeMs}
            activeSubagentCount={activeSubagentCount}
            hudInspectTarget={hudInspectTarget}
            showComposerBar={showComposerBar}
            contextUsage={contextUsage}
            metadata={metadata}
            contextHovercard={!showComposerBar && contextUsage ? cachedHoverKv(
              'hud-context',
              `${metadata.usage?.used ?? ''}|${metadata.usage?.size ?? ''}|${metadata.usage?.cost?.amount ?? ''}|${metadata.usage?.cost?.currency ?? ''}|${metadata.tier?.name ?? ''}`,
              () => [
                { k: 'Context used', v: `${metadata.usage?.used.toLocaleString()} tokens` },
                { k: 'Window', v: `${metadata.usage?.size.toLocaleString()} tokens` },
                ...(metadata.usage?.cost ? [{ k: 'Session cost', v: `${metadata.usage.cost.amount} ${metadata.usage.cost.currency}` }] : []),
                ...(metadata.tier ? [{ k: 'Subscription tier', v: metadata.tier.name }] : []),
                { k: 'Action', v: 'Click to open /usage' },
              ],
            ) : undefined}
            onInspectTask={target => openPanel({ kind: 'task-inspect', ...target })}
            onOpenTasks={() => openPanel({ kind: 'tasks' })}
            onStop={stop}
            onKillProcess={proc => killTaskProcess(proc, false)}
            onOpenUsage={() => { if (agent && !disconnected && !permission) openPanel({ kind: 'report', report: 'usage' }); }}
          />}
          {permission && approvalCall && approvalSummary && <ApprovalToolCard
            permission={permission}
            permissions={permissions}
            approvalCall={approvalCall}
            approvalSummary={approvalSummary}
            cwd={options.cwd}
            diffMode={userPrefs.diffMode}
            layout={layout}
            offered={offered}
            selectedChoice={selectedChoice}
            firstDeny={firstDeny}
            pathExists={pathExists}
            getBlob={blobForImage}
            onInspect={openInspect}
            onOpenSplit={openSplit}
            onCopy={entryCallbacks.onCopy}
            onAnswer={answer}
          />}
          {suggestions.length > 0 && <list key="commands" selected={`dock.shell.commands.row-${selectedCommand}`} max={{ lines: layout.dockPopupMaxLines }}>
            {suggestions.map((command, index) => <item key={`row-${index}`} label={`/${command.name}`}
              detail={command.description} value={command.hint ? 'Arguments' : command.local ? 'Panel' : 'agy'}
              title={`/${command.name}: ${command.description}${command.hint ? ` · ${command.hint}` : ''}`}
              onClick={() => chooseCommand(command)} />)}
          </list>}
          {atMatches.length > 0 && <list key="files" selected={`dock.shell.files.row-${selectedFile}`} max={{ lines: layout.dockPopupMaxLines }}>
            {atMatches.map((entry, index) => {
              const isDir = entry.kind === 'dir';
              const cleanPath = isDir ? entry.path.replace(/\/+$/, '') : entry.path;
              const isImg = !isDir && !!imageMimeType(entry.path);
              const icon = isDir ? 'folder' : isImg ? 'file-image' : 'file';
              const label = isDir ? `${basename(cleanPath) || cleanPath}/` : basename(entry.path);
              const detail = entry.ignored ? `${entry.path} [gitignored]` : entry.path;
              const value = isDir
                ? (entry.ignored ? 'Tab open · Enter attach · gitignored' : 'Tab open · Enter attach')
                : isImg
                  ? (entry.ignored ? 'Image · gitignored' : 'Image')
                  : (entry.ignored ? 'gitignored' : 'Attach');
              return <item key={`row-${index}`} icon={icon} label={label}
                detail={detail} value={value} title={isDir ? `Tab to browse inside ${detail}, Enter/click to attach` : `Attach ${detail}`}
                onClick={() => attachFile(entry)} />;
            })}
          </list>}
          {st.queuedPrompts.length > 0 && <QueuedPromptsList
            useNativeChat={useNativeChat}
            queuedPrompts={st.queuedPrompts}
            canSendQueueHead={canSendQueueHead}
            onSendHead={() => {
              const next = stateManager.pullQueuedAt(0);
              if (!next) return;
              submitPrompt(formatPromptWithAttachments(next.text, next.files, next.dirs), next.images, next.files, next.dirs);
            }}
            onEditAt={idx => {
              const pulled = stateManager.pullQueuedAt(idx);
              if (!pulled) return;
              render();
              surface?.focus(DOCK_DRAFT_ID);
            }}
            onDropAt={idx => {
              stateManager.dropQueuedAt(idx);
              render();
            }}
            onManage={() => openPanel({ kind: 'queue' })}
          />}
          <col key="composer" role="omp.editor" {...({ composerPart: 'composer', foldUnfocused: false } as Record<string, unknown>)} tone={busy ? 'pending' : undefined} gap="xs">
            {rowsNow >= 12 && <row key="ctx" role="agy.composer.context" justify="between" align="center" gap="sm" wrap>
              <button size="sm" variant="quiet" icon="folder"
                disabled={(!!permission || authBusy) && 'Finish current prompt'}
                title={`Working directory: ${options.cwd}${activeAdditionalDirs.length ? ` (+${activeAdditionalDirs.length} --add-dir)` : ''}`}
                hovercard={cachedHoverKv(
                  'composer-cwd',
                  `${options.cwd}|${gitBranch ?? ''}|${activeAdditionalDirs.join(',')}`,
                  () => [
                    { k: 'Directory', v: options.cwd },
                    ...(gitBranch ? [{ k: 'Git branch', v: gitBranch }] : []),
                    ...(activeAdditionalDirs.length ? [{ k: 'Extra dirs', v: activeAdditionalDirs.join(', ') }] : []),
                    { k: 'Action', v: 'Click to inspect /changes' },
                  ],
                )}
                onClick={() => openPanel({ kind: 'changes' })}>
                {gitBranch
                  ? `${formatCompactWorkspacePath(options.cwd, 26)} (${gitBranch})`
                  : formatCompactWorkspacePath(options.cwd, 30)}
              </button>
              <button size="sm" variant="quiet" icon="history"
                disabled={(!!permission || authBusy) && 'Finish current prompt'}
                title={sid ? `Active session: ${sessionTitle(sid)} (${sid})` : 'Connecting session'}
                hovercard={cachedHoverKv(
                  'composer-session',
                  `${sid}|${sid ? sessionTitle(sid) : ''}|${phase}`,
                  () => [
                    { k: 'Session', v: sid ? sessionTitle(sid) : phase },
                    ...(sid ? [{ k: 'Session ID', v: sid }] : []),
                    { k: 'Action', v: 'Click to browse /sessions' },
                  ],
                )}
                onClick={() => openPanel({ kind: 'sessions' })}>
                {sid
                  ? (() => {
                    const label = sessionTitle(sid);
                    const maxLen = 22;
                    const short = label.length > maxLen ? `${label.slice(0, maxLen - 3)}...` : label;
                    return `${short} · ${sid.slice(0, 8)}`;
                  })()
                  : phase}
              </button>
            </row>}
            {hasAttachments && <row key="attachments" role="omp.composer.chips" gap="xs" wrap>
              {st.pinnedFiles.map(file => <attachment key={`pin:${file}`} variant="chip" ext="PIN"
                name={basename(file)} path={file} meta={`${file} · pinned sticky`}
                actions={[{ act: 'preview', icon: 'expand', title: 'Inspect pinned file' }]}
                removable
                onAction={{
                  preview: () => {
                    void readWorkspaceTextPreview(options.cwd, file, 64 * 1024, activeAdditionalDirs).then(pv => {
                      if (!quitting) openInspect(basename(file), { type: 'file', path: pv.path, content: pv.text, truncated: pv.truncated }, file);
                    }).catch(() => {});
                  },
                  remove: () => togglePinFile(file),
                }} />)}
              {st.attachedImages.map(image => <attachment key={`img:${image.path}`} variant="tile"
                name={basename(image.path)} mime={image.mimeType} size={image.size} path={image.path}
                blob={blobForImage(`att:${image.path}`, image.data, image.mimeType)}
                actions={[{ act: 'preview', icon: 'expand', title: 'Center preview' }]}
                removable
                onAction={{
                  preview: () => {
                    const blob = blobForImage(`att:${image.path}`, image.data, image.mimeType);
                    if (blob) openInspect(basename(image.path), { type: 'image-blob', blob, mimeType: image.mimeType, name: basename(image.path) }, image.path);
                  },
                  remove: () => removeImageAttachment(image.path),
                }} />)}
              {st.attachedDirs.map(dir => {
                const clean = dir.replace(/\/+$/, '');
                const isIgnored = ignoredPathsSet.has(dir);
                return <attachment key={`dir:${dir}`} variant="chip" ext="DIR" mime="inode/directory"
                  name={`${basename(clean) || clean}/`}
                  path={dir} meta={isIgnored ? `${dir} · gitignored` : `${dir} · directory`}
                  actions={[{ act: 'preview', icon: 'expand', title: 'Inspect directory' }]}
                  removable
                  onAction={{
                    preview: () => {
                      void listDirectoryEntriesPreview(options.cwd, dir, 120, activeAdditionalDirs).then(pv => {
                        if (!quitting) openInspect(pv.path, { type: 'dir', preview: pv }, pv.path);
                      }).catch(() => {});
                    },
                    remove: () => removeDirAttachment(dir),
                  }} />;
              })}
              {st.attachedFiles.map(file => {
                const isIgnored = ignoredPathsSet.has(file);
                return <attachment key={file} variant="chip" name={basename(file)}
                  path={file} meta={isIgnored ? `${file} · gitignored` : file}
                  actions={[{ act: 'preview', icon: 'expand', title: 'Inspect file' }]}
                  removable
                  onAction={{
                    preview: () => {
                      void readWorkspaceTextPreview(options.cwd, file, 64 * 1024, activeAdditionalDirs).then(pv => {
                        if (!quitting) openInspect(basename(file), { type: 'file', path: pv.path, content: pv.text, truncated: pv.truncated }, file);
                      }).catch(() => {});
                    },
                    remove: () => removeAttachment(file),
                  }} />;
              })}
              {draftBudget && draftBudget.totalEstimatedTokens > 0 && <text key="budget"
                hovercard={cachedHoverKv(
                  'draft-budget',
                  `${draftBudget.totalEstimatedTokens}|${draftBudget.remainingTokens ?? ''}|${draftBudget.entries.length}`,
                  () => [
                    { k: 'Estimated prompt', v: `~${formatCompactTokens(draftBudget.totalEstimatedTokens)} tokens` },
                    { k: 'Draft text', v: `~${formatCompactTokens(draftBudget.draftTokens)} tokens` },
                    { k: 'Attachments', v: `~${formatCompactTokens(draftBudget.attachmentTokens)} tokens (${draftBudget.entries.length})` },
                    ...(draftBudget.remainingTokens !== undefined
                      ? [{ k: 'Remaining window', v: `${draftBudget.remainingTokens.toLocaleString()} tokens (${draftBudget.percentOfRemaining ?? 0}%)` }]
                      : []),
                  ],
                )}>
                <span s={draftBudget.level === 'tight' ? 'error' : draftBudget.level === 'warn' ? 'warning' : 'muted'}>
                  {`Est. ~${formatCompactTokens(draftBudget.totalEstimatedTokens)} tok${draftBudget.percentOfRemaining !== undefined ? ` (${draftBudget.percentOfRemaining}% left)` : ''}`}
                </span>
              </text>}
            </row>}
            <row key="line" role="omp.composer.line" align="start" gap="sm">
              <editor key="draft" role={busy ? 'agy.draft.busy' : undefined}
                mode={(suggestions.length > 0 || atMatches.length > 0) ? 'insert' : undefined}
                decor={draftDecor.length ? draftDecor : undefined}
                grow={1} aria="Message to Antigravity" text={st.draft.text} cursor={st.draft.cursor} anchor={st.draft.anchor}
                placeholder={disconnected ? 'Use /account to sign in, or draft a message' : busy ? 'Draft your next message' : 'Message Antigravity, / for commands, @ for files & dirs'}
                readonly={authBusy} maxLines={layout.composerMaxLines} variant="well"
                {...({ sendable: canSendExternal } as Record<string, unknown>)}
                onFocus={() => surface?.focus(DOCK_DRAFT_ID)}
                onEdit={event => {
                  if (!authBusy) {
                    const currentSt = stateManager.getActive();
                    const pastedImg = event.text && event.text.length >= 4
                      ? resolvePastedImagePath(options.cwd, event.text)
                      : undefined;
                    if (pastedImg) {
                      if (event.from !== event.to) {
                        const cleared = editDraft(currentSt.draft, { ...event, text: '', cursor: event.from });
                        recordUndo(currentSt.draft, cleared);
                        currentSt.draft = cleared;
                      }
                      attachFile(pastedImg);
                      return;
                    }
                    const next = editDraft(currentSt.draft, event);
                    recordUndo(currentSt.draft, next);
                    currentSt.draft = next;
                    autocompleteDismissed = false;
                    commandSelection = 0;
                    fileSelection = 0;
                    scheduleRender();
                  }
                }}
                onUndo={() => { if (!authBusy) applyUndo(); }}
                onSend={handleExternalSend}
                onAction={{ send, stop }} />
            </row>
            <row key="composer-bar" role="omp.composer.bar" {...({ composerPart: 'bar' } as Record<string, unknown>)} justify="between" align="center" gap="sm" wrap>
              <row role="agy.composer.bar.left" gap="xs" align="center" wrap>
                {showComposerBar && currentModel && <button size="sm" variant="quiet" icon="model"
                  disabled={(!agent || disconnected || !!permission) && 'Wait until connected'}
                  title="Change model (/model)"
                  onClick={() => openPanel({ kind: 'config', id: currentModel.id })}>
                  {configLabel(currentModel)}
                </button>}
                {showComposerBar && currentThinking && <row role="agy.composer.effort" gap="xs" align="center">
                  <effort level={thinkingToEffort(String(currentThinking.currentValue))} />
                  <button size="sm" variant="quiet"
                    disabled={(!agent || disconnected || !!permission) && 'Wait until connected'}
                    title="Change thinking effort (/effort)"
                    onClick={() => openPanel({ kind: 'config', id: currentThinking.id })}>
                    {configLabel(currentThinking)}
                  </button>
                </row>}
                {showComposerBar && currentModel && !currentThinking && isOrchestratorModelId(String(currentModel.currentValue)) && (
                  <button role="agy.composer.effort" size="sm" variant="quiet" icon="thinking"
                    disabled={(!agent || disconnected || !!permission) && 'Wait until connected'}
                    title="Configure Orchestrator Planner & Executor (/model -> Orchestrator)"
                    onClick={() => openPanel({ kind: 'orchestrator' })}>
                    {formatOrchestratorSummary(agySettings.orchestrator, configLabel(currentModel))}
                  </button>
                )}
                {showComposerBar && currentMode && <button size="sm" variant="quiet" icon="shield"
                  disabled={(!agent || !!permission) && 'Wait until connected'}
                  title="Session mode (Shift+Tab to cycle, /mode)"
                  onClick={() => openPanel({ kind: 'config', id: currentMode.id })}>
                  {configLabel(currentMode)}
                </button>}
              </row>
              <row role="agy.composer.bar.right" gap="sm" align="center" wrap>
                {showComposerBar && contextUsage && <meter key="context" style="bar" size="sm"
                  value={contextUsage.percent / 100}
                  thresholds={{ warn: 0.75, bad: 0.9 }}
                  label={contextUsage.summary}
                  title={`Session context: ${metadata.usage?.used.toLocaleString()} / ${metadata.usage?.size.toLocaleString()} tokens (click for /usage)`}
                  hovercard={cachedHoverKv(
                    'bar-context',
                    `${metadata.usage?.used ?? ''}|${metadata.usage?.size ?? ''}|${metadata.usage?.cost?.amount ?? ''}|${metadata.usage?.cost?.currency ?? ''}|${metadata.tier?.name ?? ''}`,
                    () => [
                      { k: 'Context used', v: `${metadata.usage?.used.toLocaleString()} tokens` },
                      { k: 'Window', v: `${metadata.usage?.size.toLocaleString()} tokens` },
                      ...(metadata.usage?.cost ? [{ k: 'Session cost', v: `${metadata.usage.cost.amount} ${metadata.usage.cost.currency}` }] : []),
                      ...(metadata.tier ? [{ k: 'Subscription tier', v: metadata.tier.name }] : []),
                      { k: 'Action', v: 'Click to open /usage' },
                    ],
                  )}
                  onClick={openUsageModal} />}
                {showComposerBar && contextUsage && contextUsage.percent >= 75 && !busy && agent && !disconnected && !permission && (
                  <button key="compact-advisor" size="sm"
                    variant={contextUsage.percent >= 90 ? 'danger' : 'quiet'}
                    icon="context"
                    title={`Context window at ${contextUsage.percent}%: click to run /compact`}
                    onClick={() => submitPrompt('/compact')}>
                    Compact
                  </button>
                )}
                {showComposerBar && <button key="usage" role={contextUsage ? 'agy.composer.usage.redundant' : 'agy.composer.usage'}
                  size="sm" variant="quiet" icon={contextUsage ? undefined : 'context'}
                  disabled={(!!permission || authBusy) && 'Finish current prompt'}
                  title="Check quota & usage (/usage)"
                  hovercard={cachedHoverKv(
                    'bar-usage-btn',
                    `${metadata.usage?.used ?? ''}|${metadata.usage?.size ?? ''}|${metadata.usage?.cost?.amount ?? ''}|${metadata.usage?.cost?.currency ?? ''}|${metadata.tier?.name ?? ''}`,
                    () => [
                      ...(metadata.tier ? [{ k: 'Subscription tier', v: metadata.tier.name }] : []),
                      ...(contextUsage ? [{ k: 'Context used', v: `${metadata.usage?.used.toLocaleString()} / ${metadata.usage?.size.toLocaleString()} tokens` }] : []),
                      ...(metadata.usage?.cost ? [{ k: 'Session cost', v: `${metadata.usage.cost.amount} ${metadata.usage.cost.currency}` }] : []),
                      { k: 'Action', v: 'Click to inspect /usage quota' },
                    ],
                  )}
                  onClick={openUsageModal}>
                  {metadata.usage?.cost && metadata.usage.cost.amount > 0 ? `${metadata.usage.cost.amount.toFixed(4)} ${metadata.usage.cost.currency}` : 'Usage'}
                </button>}
                {busy ? <>
                  {hasDraftContent && <button size="sm" variant="default" icon="plus"
                    disabled={(!canQueue) && 'Wait until ready'}
                    onClick={send}>Queue</button>}
                  <button size="sm" variant="danger" icon="stop" keys={['esc']}
                    disabled={cancelling && 'Cancellation requested'}
                    onClick={stop}>{cancelling ? 'Stopping...' : 'Stop'}</button>
                </> : <button size="sm" variant={permission ? 'default' : 'primary'} icon="send" keys={['enter']}
                  disabled={(!canSend) && (permission ? 'Resolve approval first' : 'Type a message')}
                  onClick={send}>Send</button>}
              </row>
            </row>
          </col>
          <col key="dock-lift" role={centerComposer ? 'agy.dock.lift' : 'agy.dock.floor'} align="center" gap="sm">
            {centerComposer && agent && !disconnected && !permission ? <suggestions key="dock-suggestions" variant="chips"
              items={[
                { id: 'explain', text: 'Summarize this project structure', icon: 'compass' },
                { id: 'changes', text: 'Review /changes', icon: 'diff' },
                { id: 'settings', text: 'Open /settings', icon: 'settings' },
                { id: 'sessions', text: 'Open /sessions', icon: 'history' },
              ]}
              onActivate={event => {
                if (event.item === 'settings') openPanel({ kind: 'settings' });
                else if (event.item === 'sessions') openPanel({ kind: 'sessions' });
                else if (event.item === 'changes') openPanel({ kind: 'changes' });
                else if (event.item === 'explain') submitPrompt('Summarize this project structure.');
              }} /> : <spacer size="xs" />}
          </col>
          <status key="bar" role="agy.dock.status" transparent>
            <seg key="state" priority={10}
              tone={busy || authBusy || agentConnecting || !!sessionOperation ? 'accent' : disconnected || phase.includes('failed') ? 'error' : agent ? 'success' : 'muted'}
              text={authBusy ? 'Signing in' : sessionOperation ?? phase}
              title={disconnected && !agentConnecting ? 'Click to reconnect agy ACP' : busy ? 'Click to inspect running task (/tasks)' : undefined}
              onClick={() => {
                if (disconnected && !agentConnecting && !authBusy) reconnectAgent();
                else if (busy && !permission && !authBusy) openPanel({ kind: 'tasks' });
              }} />
            {st.historyIndex !== undefined && <seg key="history" priority={6} icon="history" tone="accent"
              text={`History ${st.historyIndex + 1}/${promptHistory.length}`}
              title="Up/Down within 1.2s cycles prompts; pause or move cursor to edit lines" />}
            {!showComposerBar && <seg key="model" priority={9} icon="model"
              tone={(!agent || disconnected || !!permission) ? 'muted' : undefined}
              text={currentModel ? configLabel(currentModel) : 'Model'}
              hovercard={cachedHoverKv(
                'seg-model',
                `${currentModel ? configLabel(currentModel) : ''}|${currentModel?.currentValue ?? ''}`,
                () => [
                  { k: 'Model', v: currentModel ? configLabel(currentModel) : 'Not reported' },
                  ...(currentModel ? [{ k: 'Option ID', v: String(currentModel.currentValue) }] : []),
                  { k: 'Shortcut', v: 'Click or type /model' },
                ],
              )}
              onClick={() => {
                if (agent && !disconnected && !permission) {
                  openPanel(currentModel ? { kind: 'config', id: currentModel.id } : { kind: 'settings' });
                } else {
                  showToast('Cannot open Model picker', configLockReason() ?? 'Wait until connected');
                }
              }} />}
            {!showComposerBar && currentThinking && <seg key="thinking" priority={7} icon="thinking"
              tone={(!agent || disconnected || !!permission) ? 'muted' : undefined}
              text={configLabel(currentThinking)}
              hovercard={cachedHoverKv(
                'seg-thinking',
                configLabel(currentThinking),
                () => [
                  { k: 'Thinking level', v: configLabel(currentThinking) },
                  { k: 'Action', v: 'Click to change reasoning effort' },
                ],
              )}
              onClick={() => {
                if (agent && !disconnected && !permission) openPanel({ kind: 'config', id: currentThinking.id });
                else showToast('Cannot open Thinking level', configLockReason() ?? 'Wait until connected');
              }} />}
            {!showComposerBar && <seg key="mode" priority={6} icon="shield"
              tone={(!agent || !!permission) ? 'muted' : undefined}
              text={currentMode ? configLabel(currentMode) : 'Permissions'}
              hovercard={cachedHoverKv(
                'seg-mode',
                currentMode ? configLabel(currentMode) : '',
                () => [
                  { k: 'Mode', v: currentMode ? configLabel(currentMode) : 'Not reported' },
                  { k: 'Sandbox', v: '--sandbox requested (unverified)' },
                  { k: 'Shortcut', v: 'Click or type /permissions' },
                ],
              )}
              onClick={() => {
                if (agent && !permission) openPanel({ kind: 'permissions' });
                else showToast('Cannot open Permissions', configLockReason() ?? 'Wait until connected');
              }} />}
            <seg key="sessions" priority={4} icon="history"
              tone={(!agent || disconnected || !!permission || busy || changingConfig || !!sessionOperation) ? 'muted' : undefined}
              text={sid ? sessionTitle(sid) : 'Sessions'}
              hovercard={cachedHoverKv(
                'seg-sessions',
                `${sid}|${sid ? sessionTitle(sid) : ''}`,
                () => [
                  { k: 'Conversation', v: sid ? sessionTitle(sid) : 'No active session' },
                  ...(sid ? [{ k: 'Session ID', v: sid }] : []),
                  { k: 'Shortcut', v: 'Click or type /sessions' },
                ],
              )}
              onClick={() => {
                if (agent && !disconnected && !permission && !busy && !changingConfig && !sessionOperation) {
                  openPanel({ kind: 'sessions' });
                } else {
                  showToast('Cannot open Sessions', configLockReason() ?? 'Wait until connected');
                }
              }} />
            <seg key="branch" priority={2} icon="branch"
              text={gitBranch ? `${workspaceName} · ${gitBranch}` : workspaceName}
              title={options.cwd} />
            {(options.agentName || activeAdditionalDirs.length > 0) && <seg key="scope" priority={5} icon="tern"
              text={[
                ...(options.agentName ? [options.agentName] : []),
                ...(activeAdditionalDirs.length ? [`+${activeAdditionalDirs.length} dir`] : []),
              ].join(' · ')}
              hovercard={cachedHoverKv(
                'seg-scope',
                `${options.agentName ?? ''}|${activeAdditionalDirs.length}`,
                () => [
                  { k: 'Agent profile', v: options.agentName ?? 'Default' },
                  { k: 'Workspace roots', v: String(1 + activeAdditionalDirs.length) },
                  { k: 'Shortcut', v: 'Click or type /agents' },
                ],
              )}
              onClick={() => { if (!permission && !authBusy) openPanel({ kind: 'agents' }); }} />}
            {micServe?.running && <seg key="mic" side="right" priority={3} icon="mic" tone="accent"
              text="Mic"
              title={`agy mic-serve active on ${micServe.addr} (click or /mic stop)`}
              onClick={() => toggleMicServe('stop')} />}
            {userPrefs.followEditsInSplit && <seg key="follow" side="right" priority={4} icon="split" tone="accent"
              text="Follow"
              title="Live Follow Split active (click or type /follow to toggle off)"
              onClick={() => {
                updatePrefs({ followEditsInSplit: false });
                showToast('Live Follow Split disabled');
              }} />}
            {sessionDiffCount > 0 && <seg key="changes" side="right" priority={8} icon="diff" tone="accent"
              text={`Changes (${sessionDiffCount})`}
              title={`Inspect ${sessionDiffCount} session edit${sessionDiffCount === 1 ? '' : 's'} (/changes)`}
              onClick={() => { if (!permission && !authBusy) openPanel({ kind: 'changes' }); }} />}
            <seg key="commands" side="right" priority={5} icon="slash" text="Commands"
              tone={(!agent || disconnected || !!permission) ? 'muted' : undefined}
              title="Commands (/)"
              onClick={() => { if (agent && !disconnected && !permission) openPanel({ kind: 'commands' }); }} />
            <seg key="settings" side="right" priority={6} icon="settings" text="Settings"
              title="Settings & Preferences (/settings)"
              onClick={() => { if (!permission && !authBusy) openPanel({ kind: 'settings' }); }} />
            {!contextUsage && <seg key="usage" side="right" priority={5} icon="context" text="Usage"
              tone={(!agent || disconnected || !!permission) ? 'muted' : undefined}
              title="Usage & Quota (/usage)"
              onClick={() => { if (agent && !disconnected && !permission) openPanel({ kind: 'report', report: 'usage' }); }} />}
            <seg key="account" side="right" priority={8} icon="user"
              text={metadata.tier ? metadata.tier.name : 'Account'}
              hovercard={cachedHoverKv(
                'seg-account',
                `${disconnected ? 1 : agent ? 2 : 0}|${metadata.tier?.name ?? ''}`,
                () => [
                  { k: 'ACP', v: disconnected ? 'Disconnected' : agent ? 'Connected' : 'Connecting' },
                  { k: 'Subscription tier', v: metadata.tier ? metadata.tier.name : 'Not reported' },
                  { k: 'Shortcut', v: 'Click or type /account' },
                ],
              )}
              onClick={() => { if (!permission && !authBusy) openPanel({ kind: 'account' }); }} />
            <seg key="quit" side="right" priority={9} icon="power" text="Quit"
              title="Quit agy-tern and return to terminal (Ctrl+C)"
              onClick={() => quit(true)} />
          </status>
          {layout.showKeyLegend && <text key="keys" role="agy.dock.keys" wrap="word">
            <span s="key">Enter</span><span s="muted"> send  </span>
            <span s="key">/</span><span s="muted"> commands  </span>
            <span s="key">@</span><span s="muted"> files/dirs  </span>
            <span s="key">Shift+Enter</span><span s="muted"> newline  </span>
            <span s="key">Esc</span><span s="muted"> stop  </span>
            <span s="key">PgUp/PgDn</span><span s="muted"> scroll  </span>
            {permission && <><span s="key">Tab/Shift+Tab</span><span s="muted"> choice  </span>
              <span s="key">Ctrl+Y</span><span s="muted"> allow  </span>
              <span s="key">Ctrl+N</span><span s="muted"> deny  </span></>}
            <span s="key">Ctrl+C</span><span s="muted"> quit</span>
          </text>}
        </col>
      </col>,
      layer: <col>
        {toastMessage && <toast key="toast" text={toastMessage.text} sub={toastMessage.sub} />}
        {renderPanel()}
      </col>,
    };
    rc.commitFrame(view, renderedEntries, replayCoordinator.isReplaying, busy);
    syncProgramStatus();
  }

  process.on('SIGTERM', terminate);
  process.on('SIGINT', interrupt);
  registerHangupHandler(terminateExternal);
  process.stdout.on('resize', onStdoutResize);
  process.stdin.on('end', terminateExternal);
  process.stdin.on('close', terminateExternal);
  process.stdin.on('error', inputError);
  signal.addEventListener('abort', terminateExternal, { once: true });
  try {
    session = await connect({ app: 'agy-tern', features: ['edit', 'undo', 'send'], exitHooks: false });
    if (!session) return quitting ? outcome : { kind: 'unavailable' };
    if (signal.aborted || quitting) return outcome;
    const initialNativeChat = (launch?.surfaceMode ?? userPrefs.surfaceMode) === 'native-chat';
    const surfaceTitle = `${workspaceName} · agy-tern`;
    surface = session.open(initialNativeChat
      ? { mode: 'inline', role: 'omp.session', title: surfaceTitle, font: userPrefs.surfaceFont }
      : { mode: 'screen', title: surfaceTitle, font: userPrefs.surfaceFont });
    antigravityLogoBlob = loadAntigravityLogoBlob();
    if (session.caps.features.includes('styles')) {
      surface.stylesheet('agy-composer', COMPOSER_LAYOUT_CSS);
    }
    renderController = new TernRenderController({
      session,
      surface,
      title: 'Antigravity · agy-tern',
      maxFps: userPrefs.maxFps,
      motion: userPrefs.motion,
      initialCols: process.stdout.columns || 120,
      initialRows: process.stdout.rows || 40,
    });
    syncMotionStylesheet();
    void promptHistoryStore.load().then(saved => {
      if (quitting || !saved.length) return;
      const merged = [...saved];
      for (const item of promptHistory) {
        if (merged.at(-1) !== item) merged.push(item);
      }
      promptHistory.splice(0, promptHistory.length, ...merged.slice(-50));
    }).catch(() => {});
    refreshWorkspaceFiles();
    void detectGitBranch(options.cwd).then(branch => {
      if (!quitting && branch) { gitBranch = branch; render(); }
    });
    void listPlugins({ ...options, signal }).then(rows => {
      if (!quitting && rows.length) { pluginsList = rows; render(); }
    }).catch(() => {});
    if (launch?.openAccount) {
      openPanel({ kind: 'account' });
      panelError = launch.notice?.text ?? '';
    } else if (launch?.openPanel) {
      openPanel({ kind: launch.openPanel });
    }
    render();
    surface.focus(launch?.openAccount || launch?.openPanel ? (launch.openPanel ? 'layer.picker' : null) : DOCK_DRAFT_ID);

    const startAgentConnection = (resumeId?: string): Promise<void> => {
      if (quitting || agentConnecting) return Promise.resolve();
      agentConnecting = true;
      disconnected = false;
      connectStartedAt = Date.now();
      connectionStage = 'spawning';
      phase = resumeId ? 'Reconnecting to Antigravity' : 'Connecting to Antigravity';
      render();
      let slowStartupHintTimer: ReturnType<typeof setTimeout> | undefined;
      const clearSlowStartupHint = (): void => {
        if (slowStartupHintTimer) {
          clearTimeout(slowStartupHintTimer);
          slowStartupHintTimer = undefined;
        }
      };
      return connectAgent({ ...options, additionalDirectories: activeAdditionalDirs, signal }, {
        connectionStage(stage) {
          if (quitting) return;
          connectionStage = stage;
          if (stage === 'opening_session' && !slowStartupHintTimer) {
            slowStartupHintTimer = setTimeout(() => {
              slowStartupHintTimer = undefined;
              if (!quitting && agentConnecting && connectionStage === 'opening_session') render();
            }, 5_000);
          } else if (stage !== 'opening_session') {
            clearSlowStartupHint();
          }
          render();
        },
        authentication(next) {
          if (!quitting) { authentication = next; authenticationKnown = true; render(); }
        },
        metadata(next) {
          if (!quitting) { metadata = next; commandSelection = 0; render(); }
        },
        sessionChanged(id) {
          const prevId = stateManager.activeSessionId;
          if (prevId && prevId !== id) {
            void persistActiveTranscript();
          }
          const switched = stateManager.switchSession(id, {
            freshConversation: prevId !== id && replayCoordinator.isReplaying && replayCoordinator.currentPhase !== 'idle',
          });
          openSessionTabs = recordOpenSessionTab(openSessionTabs, id);
          if (prevId && prevId !== id && switched) {
            gitDiffCache.clear();
            cachedDiffCountConversation = undefined;
            cachedDiffsConversation = undefined;
            cachedSessionDiffs = [];
            renderController?.resetSessionTracking();
          }
          clearPermissions();
          clearElicitations();
          render();
        },
        update(notification) {
          if (quitting) return;
          const update = notification.update;
          if (update.sessionUpdate === 'session_info_update') {
            const info = sessionInfo.get(notification.sessionId) ?? { sessionId: notification.sessionId, cwd: options.cwd };
            if (update.title !== undefined) info.title = update.title;
            if (update.updatedAt !== undefined) info.updatedAt = update.updatedAt;
            sessionInfo.set(notification.sessionId, info);
          }
          const route = replayCoordinator.onUpdate(notification.sessionId, update);
          if (route === 'shadow') {
            return;
          }
          const conv = stateManager.getConversation();
          if (busy && (update.sessionUpdate === 'agent_message_chunk' || update.sessionUpdate === 'agent_thought_chunk') &&
            update.content.type === 'text' && update.content.text) {
            turnFirstChunkAt ??= Date.now();
            turnStreamChars += update.content.text.length;
          }
          if (!busy || update.sessionUpdate !== 'user_message_chunk') {
            conv.update(update, Date.now(), busy ? clockTime() : undefined);
          }
          if (route === 'replaying' && replayPlaceholderId) {
            conv.removeNotice(replayPlaceholderId);
            replayPlaceholderId = undefined;
          }
          const st = stateManager.getActive();
          if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
            refreshLiveProcesses();
            syncTaskPolling(panel);
            if (!replayCoordinator.isReplaying && userPrefs.followEditsInSplit) {
              const updatedCall = conv.getTool(update.toolCallId)?.call;
              if (updatedCall) followToolInSplit(updatedCall);
            }
          }
          if (busy && !replayCoordinator.isReplaying && userPrefs.autoPreviewMedia && !panel && !permissions.length) {
            if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
              const call = conv.getTool(update.toolCallId)?.call;
              if (call) {
                const imgPath = extractToolImagePaths(call, options.cwd).find(p => pathExists(p) && !st.previewedMedia.has(`path:${p}`));
                if (imgPath) {
                  st.previewedMedia.add(`path:${imgPath}`);
                  const label = formatPathLabel(imgPath, options.cwd);
                  openInspect(basename(label), { type: 'image-path', path: imgPath }, label);
                  return;
                }
                const inlineImg = extractToolInlineImages(call)[0];
                if (inlineImg) {
                  const imgKey = `tool-inline:${call.toolCallId}:${inlineImg.data.slice(0, 48)}`;
                  if (!st.previewedMedia.has(imgKey)) {
                    st.previewedMedia.add(imgKey);
                    const blob = blobForImage(imgKey, inlineImg.data, inlineImg.mimeType);
                    if (blob) {
                      openInspect(call.title ?? 'Live image preview', { type: 'image-blob', blob, mimeType: inlineImg.mimeType }, inlineImg.mimeType);
                      return;
                    }
                  }
                }
              }
            } else if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'image') {
              const imgKey = `msg-inline:${notification.sessionId}:${update.content.data.slice(0, 48)}`;
              if (!st.previewedMedia.has(imgKey)) {
                st.previewedMedia.add(imgKey);
                const blob = blobForImage(imgKey, update.content.data, update.content.mimeType);
                if (blob) {
                  openInspect('Live image preview', { type: 'image-blob', blob, mimeType: update.content.mimeType }, update.content.mimeType);
                  return;
                }
              }
            }
          }
          scheduleRender();
        },
        permission(prompt) {
          if (quitting || authBusy || cancelling || disconnected) { prompt.answer(null); return; }
          if (panel?.kind !== 'followup' || panel.source !== 'elicitation') closePanel();
          const conv = stateManager.getConversation();
          conv.tool(prompt.request.toolCall);
          if (!prompt.request.options.some(option => option.kind === 'allow_once')) {
            const deny = prompt.request.options.find(option => option.kind === 'reject_once');
            conv.tool(prompt.request.toolCall).approved = 'denied';
            conv.notice(`${prompt.request.toolCall.title ?? prompt.request.toolCall.toolCallId}: no one-time allowance offered; request denied.`);
            prompt.answer(deny?.optionId ?? null);
          } else {
            permissions.push(prompt);
            if (userPrefs.notifyOnTurnComplete) {
              notifyAttention('agy-tern', `Approval required: ${prompt.request.toolCall.title ?? 'tool call'}`);
            }
          }
          render();
        },
        elicitation(prompt) {
          if (quitting || authBusy || cancelling || disconnected || permissions.length > 0) {
            prompt.answer(null);
            return;
          }
          elicitations.push(prompt);
          if (elicitations.length === 1) {
            activateNextElicitation();
          }
          if (userPrefs.notifyOnTurnComplete) {
            notifyAttention('agy-tern', `Follow-up question: ${prompt.request.message}`);
          }
          render();
        },
        elicitationComplete(notification) {
          if (quitting) return;
          const idx = elicitations.findIndex(item => 'elicitationId' in item.request && item.request.elicitationId === notification.elicitationId);
          if (idx >= 0) {
            const [done] = elicitations.splice(idx, 1);
            done?.answer({ action: 'accept' });
            if (idx === 0) activateNextElicitation();
            showToast('Browser action completed');
            render();
          }
        },
        diagnostic(text) {
          if (!quitting) { stateManager.getConversation().notice(text); render(); }
        },
        disconnected(message) {
          if (quitting) return;
          agent = undefined;
          agentConnecting = false;
          startupSyncingConfig = false;
          connectionStage = undefined;
          disconnected = true;
          phase = 'Disconnected';
          clearPermissions();
          clearElicitations();
          stateManager.getConversation().notice(message, true);
          process.exitCode = 1;
          render();
        },
      }).then(async connected => {
        clearSlowStartupHint();
        if (quitting) { await connected.close(); return; }
        agent = connected;
        agentConnecting = false;
        process.exitCode = undefined;
        metadata = connected.metadata;
        if (stateManager.activeSessionId !== connected.sessionId) {
          stateManager.switchSession(connected.sessionId);
          openSessionTabs = recordOpenSessionTab(openSessionTabs, connected.sessionId);
        }
        const targetId = resumeId ?? launch?.conversationId;
        const loadingExisting = Boolean((targetId && targetId !== connected.sessionId) || (!resumeId && launch?.continueLast));
        if (!resumeId && !loadingExisting) {
          void startConfigSync(connected, true, true);
        }
        if (quitting) return;
        if (targetId && targetId !== connected.sessionId) {
          try {
            if (connected.capabilities.loadSession || (connected.capabilities.resumeSession && connected.resumeSession)) {
              await openSessionWithFastResume(connected, targetId);
            } else if (!resumeId) {
              stateManager.getConversation().notice(`Cannot open --conversation ${targetId}: session load/resume not advertised.`, true);
            }
          } catch (err) {
            clearReplayState();
            stateManager.getConversation().notice(`Failed to open conversation ${targetId}: ${err instanceof Error ? err.message : String(err)}`, true);
          }
          void startConfigSync(connected, !resumeId, true);
        } else if (!resumeId && launch?.continueLast && connected.capabilities.listSessions) {
          try {
            const list = await connected.listSessions();
            const sorted = [...list.sessions].sort((a, b) => (Date.parse(b.updatedAt ?? '') || 0) - (Date.parse(a.updatedAt ?? '') || 0));
            const latest = sorted[0];
            if (latest && latest.sessionId !== connected.sessionId) {
              if (connected.capabilities.loadSession || (connected.capabilities.resumeSession && connected.resumeSession)) {
                await openSessionWithFastResume(connected, latest.sessionId);
              }
              void startConfigSync(connected, true, true);
            } else if (!latest) {
              stateManager.getConversation().notice('No previous conversation found in this workspace for --continue; started a new session.');
            }
          } catch (err) {
            clearReplayState();
            stateManager.getConversation().notice(`Failed to continue latest conversation: ${err instanceof Error ? err.message : String(err)}`, true);
          }
        }
        if (quitting) return;
        if (!startupSyncingConfig) connectionStage = undefined;
        phase = replayCoordinator.isReplaying ? 'Syncing history' : 'Ready';
        render();
        if (!replayCoordinator.isReplaying) surface?.scroll('main.conversation', 'end');
        if (resumeId) showToast('Reconnected to Antigravity');
        else {
          if (launch?.initialPrompt && !disconnected) submitPrompt(launch.initialPrompt);
          if (!options.executable || options.executable === 'agy') {
            void import('./updater')
              .then(m => m.checkForUpdatePassive())
              .then(res => {
                if (res && !quitting) {
                  updateStatus = { checking: false, latestTag: res.latestTag, updateAvailable: res.updateAvailable };
                  if (!panel && !toastMessage) {
                    showToast(`Update available: ${res.latestTag}`, 'Run `agy-tern update` to upgrade');
                  }
                }
              })
              .catch(() => {});
          }
        }
      }).catch(error => {
        clearSlowStartupHint();
        if (quitting) return;
        agent = undefined;
        agentConnecting = false;
        startupSyncingConfig = false;
        connectionStage = undefined;
        disconnected = true;
        phase = 'Connection failed';
        clearPermissions();
        stateManager.getConversation().notice(error instanceof Error ? error.message : String(error), true);
        process.exitCode = 1;
        render();
      });
    };

    connectRunner = startAgentConnection;
    startup = startAgentConnection();
    while (!quitting) {
      const input = await Promise.race([session.next(), stopped.promise]);
      if (!input || surface.closed) break;
      if (input.type === 'event') {
        if (input.event.ev === 'error') {
          stateManager.getConversation().notice(`Tern: ${input.event.msg}`, true);
          render();
        } else if (input.event.ev === 'unknown' && panel?.kind === 'doc-review' && docReview) {
          const raw = input.event.raw;
          const evName = raw['ev'];
          if (evName === 'comment' || evName === 'uncomment' || evName === 'editing' || evName === 'change') {
            applyDocEvent(raw);
          }
        } else {
          renderController.handleSessionEvent(input.event, render, process.stdout.rows || undefined);
          if (input.event.ev === 'motion') syncMotionStylesheet();
        }
        continue;
      }
      renderController.noteVisibleActivity(render);
      const key = input.key;
      if (((key.ctrl || key.meta) && key.name === 'q') || (key.ctrl && key.name === 'c')) { quit(true); continue; }
      if (key.ctrl && !key.alt && !key.meta && key.name === 'k' && !permissions.length && !authBusy) {
        if (panel?.kind === 'commands') closePanel();
        else openPanel({ kind: 'commands' });
        continue;
      }
      if (!panel && !permissions.length && !authBusy) {
        if (key.ctrl && !key.alt && !key.meta && key.name === 'tab') {
          const nextTab = cycleOpenSessionTab(openSessionTabs, stateManager.activeSessionId, key.shift ? -1 : 1);
          if (nextTab) switchSessionTab(nextTab);
          continue;
        }
        if (key.alt && !key.ctrl && !key.meta && /^[1-6]$/.test(key.name)) {
          const targetTab = openSessionTabs[Number(key.name) - 1];
          if (targetTab) {
            switchSessionTab(targetTab);
            continue;
          }
        }
      }
      if (key.name === 'escape') {
        if (panel) {
          lastIdleEscapeAt = 0;
          stepBackPanel();
        } else if (autocomplete().length) {
          lastIdleEscapeAt = 0;
          autocompleteDismissed = true;
          render();
        } else if (busy) {
          lastIdleEscapeAt = 0;
          stop();
        } else if (!permissions.length && !authBusy && !stateManager.getActive().draft.text.trim()) {
          const now = Date.now();
          if (now - lastIdleEscapeAt <= 700 && stateManager.getConversation().entries.some(e => e.type === 'message' && e.role === 'user')) {
            lastIdleEscapeAt = 0;
            openPanel({ kind: 'turns' });
          } else {
            lastIdleEscapeAt = now;
          }
        } else {
          lastIdleEscapeAt = 0;
          stop();
        }
        continue;
      }
      lastIdleEscapeAt = 0;
      if (panel && !permissions.length) {
        const current = panel;
        const scrollContainerByKey = (containerId: string, keyName: string): boolean => {
          const action = keyName === 'up' ? 'line-up'
            : keyName === 'down' ? 'line-down'
            : keyName === 'page_up' ? 'page-up'
            : keyName === 'page_down' ? 'page-down'
            : keyName === 'home' ? 'start'
            : keyName === 'end' ? 'end'
            : undefined;
          if (!action || !surface) return false;
          surface.scroll(containerId, action);
          return true;
        };
        if (current.kind === 'commits') {
          if (scrollContainerByKey('layer.panel.overlay-scroll', key.name)) continue;
          if (!key.ctrl && !key.meta && !key.alt && key.name === 'r') loadCommitHistory();
          continue;
        }
        if (current.kind === 'task-inspect') {
          if (scrollContainerByKey('layer.panel.inspect-scroll', key.name)) continue;
          const tools = stateManager.getConversation().entries.filter((entry): entry is ToolStep => entry.type === 'tool');
          const proc = current.pid !== undefined ? liveProcesses.find(item => item.pid === current.pid) : undefined;
          const step = current.toolCallId
            ? tools.find(entry => entry.call.toolCallId === current.toolCallId)
            : (proc ? matchLiveProcessToToolStep(proc, tools, options.cwd) : undefined);
          const resolvedProc = proc ?? (step ? matchToolStepToLiveProcess(step, liveProcesses, options.cwd) : undefined);
          if (!key.ctrl && !key.meta && !key.alt && key.name === 'c') {
            const copyText = (step && taskLogCache.get(step.call.toolCallId)?.trim()) ||
              (step && extractToolLiveOutput(step)) ||
              (step && buildTaskDetailText(step, options.cwd, resolvedProc)) ||
              resolvedProc?.commandLine;
            if (copyText) {
              void copyToClipboard(copyText).then(copied => {
                if (!quitting) showToast(copied ? 'Copied to clipboard' : 'Clipboard utility unavailable', copied ? undefined : CLIPBOARD_UNAVAILABLE_HINT);
              });
            }
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 'k' && resolvedProc) {
            openPanel({
              kind: 'confirm',
              title: `Kill child process PID ${resolvedProc.pid}?`,
              detail: `Sends SIGTERM to "${resolvedProc.summary}".`,
              actionLabel: 'Kill process',
              returnTo: current,
              onConfirm: () => killTaskProcess(resolvedProc, false),
            });
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 'r') {
            refreshLiveProcesses();
          }
          continue;
        }
        if (current.kind === 'inspect') {
          const item = current.item;
          if (scrollContainerByKey('layer.panel.inspect-scroll', key.name)) {
            // handled by shared helper
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 'c') {
            const copyText = item.type === 'file' ? item.content
              : item.type === 'diff' ? item.hunks.flatMap(h => h.lines).join('\n')
              : item.type === 'dir' ? item.preview.entries.map(e => `${e.kind === 'dir' ? `${e.name}/` : e.name}${e.ignored ? ' [gitignored]' : ''}`).join('\n')
              : undefined;
            if (copyText !== undefined) {
              void copyToClipboard(copyText).then(copied => {
                if (!quitting) showToast(copied ? 'Copied to clipboard' : 'Clipboard utility unavailable', copied ? undefined : CLIPBOARD_UNAVAILABLE_HINT);
              });
            }
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 'l' && item.type === 'diff') {
            const next: DiffMode = userPrefs.diffMode === 'auto' ? 'unified' : userPrefs.diffMode === 'unified' ? 'split' : 'auto';
            updatePrefs({ diffMode: next });
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 'a') {
            const attachTarget = item.type === 'file' || item.type === 'diff' ? item.path : item.type === 'dir' ? item.preview.path : undefined;
            if (attachTarget && pathExists(resolve(options.cwd, attachTarget.replace(/\/+$/, '')))) {
              closePanel();
              attachFile(attachTarget);
            }
          } else if (!key.ctrl && !key.meta && !key.alt && key.name === 's' && (item.type === 'file' || item.type === 'diff')) {
            if (pathExists(resolve(options.cwd, item.path.replace(/\/+$/, '')))) {
              openSplit(item.path);
            }
          } else if (!key.ctrl && !key.meta && !key.alt && (key.name === 'u' || key.name === 'backspace') && item.type === 'dir') {
            const cleanDir = item.preview.path.replace(/\/+$/, '');
            const parentDir = cleanDir.includes('/')
              ? `${cleanDir.slice(0, cleanDir.lastIndexOf('/'))}/`
              : cleanDir && cleanDir !== '.'
                ? '.'
                : undefined;
            if (parentDir) {
              void listDirectoryEntriesPreview(options.cwd, parentDir, 120, activeAdditionalDirs).then(pv => {
                if (!quitting) openInspect(pv.path, { type: 'dir', preview: pv }, pv.path);
              }).catch(() => {});
            }
          }
          continue;
        }
        if (current.kind === 'followup') {
          if (key.name === 'page_up' || key.name === 'page_down') {
            surface.scroll('layer.panel.overlay-scroll', key.name === 'page_up' ? 'page-up' : 'page-down');
            continue;
          }
          if (!followUpState) {
            if (key.name === 'enter' && !key.shift) submitFollowUp();
            continue;
          }
          const step = stepFollowUpKey(followUpState, key, { hasFreeNote: current.source === 'prompt' });
          if (step.submit) {
            submitFollowUp();
            continue;
          }
          if (step.handled) {
            render();
            if (step.focusTarget !== undefined) surface.focus(step.focusTarget);
          }
          continue;
        }
        if (current.kind === 'orchestrator') {
          const choices = buildOrchestratorChoices(metadata.availableModels);
          const curPlanner = parseModelLabelAndEffort(agySettings.orchestrator?.planner ?? formatOrchestratorModelLabel(choices.planners[0]!.base, choices.planners[0]!.defaultEffort));
          const curExecutor = parseModelLabelAndEffort(agySettings.orchestrator?.executor ?? formatOrchestratorModelLabel(choices.executors[0]!.base, choices.executors[0]!.defaultEffort));
          const pFam = choices.planners.find(f => f.base === curPlanner.base) ?? choices.planners[0]!;
          const eFam = choices.executors.find(f => f.base === curExecutor.base) ?? choices.executors[0]!;
          const pEff = pFam.efforts.find(e => e.toLowerCase() === (curPlanner.effort ?? '').toLowerCase()) ?? pFam.defaultEffort;
          const eEff = eFam.efforts.find(e => e.toLowerCase() === (curExecutor.effort ?? '').toLowerCase()) ?? eFam.defaultEffort;
          const fullPlanner = formatOrchestratorModelLabel(pFam.base, pEff);
          const fullExecutor = formatOrchestratorModelLabel(eFam.base, eEff);
          const row = panelSelection % 4;
          if (key.name === 'up' || (key.name === 'tab' && key.shift)) {
            panelSelection = (panelSelection + 3) % 4;
            render();
          } else if (key.name === 'down' || key.name === 'tab') {
            panelSelection = (panelSelection + 1) % 4;
            render();
          } else if (key.name === 'left' || key.name === 'right') {
            const delta = key.name === 'left' ? -1 : 1;
            if (row === 0) {
              const idx = Math.max(0, choices.planners.indexOf(pFam));
              const nextFam = choices.planners[(idx + choices.planners.length + delta) % choices.planners.length]!;
              const nextEff = nextFam.efforts.includes(pEff) ? pEff : nextFam.defaultEffort;
              updateOrchestratorSettings({ planner: formatOrchestratorModelLabel(nextFam.base, nextEff), executor: fullExecutor });
            } else if (row === 1) {
              const idx = Math.max(0, pFam.efforts.indexOf(pEff));
              const nextEff = pFam.efforts[(idx + pFam.efforts.length + delta) % pFam.efforts.length]!;
              updateOrchestratorSettings({ planner: formatOrchestratorModelLabel(pFam.base, nextEff), executor: fullExecutor });
            } else if (row === 2) {
              const idx = Math.max(0, choices.executors.indexOf(eFam));
              const nextFam = choices.executors[(idx + choices.executors.length + delta) % choices.executors.length]!;
              const nextEff = nextFam.efforts.includes(eEff) ? eEff : nextFam.defaultEffort;
              updateOrchestratorSettings({ planner: fullPlanner, executor: formatOrchestratorModelLabel(nextFam.base, nextEff) });
            } else {
              const idx = Math.max(0, eFam.efforts.indexOf(eEff));
              const nextEff = eFam.efforts[(idx + eFam.efforts.length + delta) % eFam.efforts.length]!;
              updateOrchestratorSettings({ planner: fullPlanner, executor: formatOrchestratorModelLabel(eFam.base, nextEff) });
            }
          } else if (key.name === 'enter' && !key.shift && !busy && !changingConfig && !disconnected) {
            updateOrchestratorSettings({ planner: fullPlanner, executor: fullExecutor }, true);
          }
          continue;
        }
        if (current.kind === 'btw') {
          if (scrollContainerByKey('layer.panel.overlay-scroll', key.name)) continue;
          if (!key.ctrl && !key.meta && !key.alt && key.name === 'c' && current.answer) {
            void copyToClipboard(current.answer).then(copied => {
              if (!quitting) showToast(copied ? 'Copied /btw answer' : 'Clipboard unavailable');
            });
          }
          continue;
        }
        if (current.kind === 'add-dir') {
          if (key.name === 'enter' && !key.shift && panelDraft.text.trim()) {
            addExtraDirectory(panelDraft.text.trim());
          } else {
            panelDraft = draftKey(panelDraft, key).draft;
            render();
          }
          continue;
        }
        if ((current.kind === 'report' || current.kind === 'account' || current.kind === 'account-switch' || current.kind === 'permissions' || current.kind === 'keys' || current.kind === 'context' || current.kind === 'remote-control' || current.kind === 'profile') &&
          (key.name === 'page_up' || key.name === 'page_down' || key.name === 'home' || key.name === 'end' ||
            ((current.kind === 'keys' || current.kind === 'context' || current.kind === 'remote-control' || current.kind === 'profile') && (key.name === 'up' || key.name === 'down')))) {
          surface.scroll('layer.panel.overlay-scroll',
            key.name === 'up' ? 'line-up'
              : key.name === 'down' ? 'line-down'
              : key.name === 'page_up' ? 'page-up'
              : key.name === 'page_down' ? 'page-down'
              : key.name === 'home' ? 'start' : 'end');
          continue;
        }
        if (current.kind === 'settings') {
          const settingsView = buildSettingsViewData({
            userPrefs,
            metadata,
            modeOption: modeOption(),
            options,
            workspaceName,
            agent,
            disconnected,
            agentConnecting,
            busy,
            changingConfig,
            startupSyncingConfig,
            authBusy,
            hasPendingPermissions: permissions.length > 0,
            sessionOperation,
            updateStatus,
            agySettings,
          });
          const step = stepSettingsKey(
            { page: prefsPage, focusRowId: prefsFocus, draft: panelDraft },
            key,
            settingsView.sections,
            metadata.configOptions,
          );
          prefsPage = step.page;
          prefsFocus = step.focusRowId;
          panelDraft = step.draft;
          const effect = step.effect;
          if (effect) {
            if (effect.kind === 'prefs') {
              updatePrefs(effect.patch);
              continue;
            }
            if (effect.kind === 'config') {
              const opt = metadata.configOptions.find(candidate => candidate.id === effect.optionId);
              if (opt) changeConfig(opt, effect.value);
              continue;
            }
            if (effect.kind === 'open-config') {
              openPanel({ kind: 'config', id: effect.optionId });
              continue;
            }
            if (effect.kind === 'disabled') {
              showToast('Option locked', effect.reason);
              continue;
            }
            if (effect.kind === 'action') {
              if (effect.act.startsWith('open-config:')) {
                openPanel({ kind: 'config', id: effect.act.slice('open-config:'.length) });
                continue;
              }
              if (effect.act === 'reset-prefs') {
                resetPrefs();
                continue;
              }
              if (effect.act === 'clear-remembered-model') {
                updatePrefs({ lastModel: undefined, lastThinking: undefined });
                showToast('Remembered model cleared', `Default for new sessions: ${DEFAULT_MODEL_ID} (${DEFAULT_THINKING_ID})`);
                continue;
              }
              if (effect.act === 'open-permissions') {
                openPanel({ kind: 'permissions' });
                continue;
              }
              if (effect.act === 'open-account') {
                openPanel({ kind: 'account' });
                continue;
              }
              if (effect.act === 'check-updates') {
                checkUpdatesManually();
                continue;
              }
              if (effect.act === 'open-orchestrator') {
                openPanel({ kind: 'orchestrator' });
                continue;
              }
            }
          }
          render();
          continue;
        }
        const configOpt = current.kind === 'config' ? metadata.configOptions.find(candidate => candidate.id === current.id) : undefined;
        if (current.kind === 'config' && configOpt?.type === 'select' && (configOpt.id === 'model' || configOpt.category === 'model') &&
          key.alt && !key.ctrl && !key.meta && key.name === 'o') {
          openPanel({ kind: 'orchestrator' });
          continue;
        }
        if (current.kind === 'commands' || current.kind === 'mcp' || current.kind === 'plugins' || current.kind === 'skills' ||
          current.kind === 'hooks' || current.kind === 'artifacts' || current.kind === 'codesearch' || current.kind === 'agents' ||
          current.kind === 'templates' || current.kind === 'worktrees' || current.kind === 'rewind' || current.kind === 'find' || current.kind === 'turns' || current.kind === 'queue' ||
          current.kind === 'tasks' || current.kind === 'changes' || current.kind === 'sessions' ||
          (current.kind === 'config' && configOpt?.type === 'select')) {
          let tabIds: string[] = [];
          let visibleIds: string[] = [];
          let activate: (chosenId: string) => void = () => {};
          if (current.kind === 'commands') {
            tabIds = ['all', 'frontend', 'workflow', 'skill'];
            const matches = filterCommandsForTab(availableCommands(), pickerTab, panelDraft.text);
            visibleIds = matches.map(c => c.name);
            activate = chosenId => {
              const cmd = matches.find(c => c.name === chosenId);
              if (cmd) chooseCommand(cmd);
            };
          } else if (current.kind === 'mcp') {
            tabIds = ['all', 'enabled', 'disabled'];
            const matches = filterMcpServers(mcpServers, pickerTab, panelDraft.text);
            visibleIds = matches.map(s => s.name);
            activate = chosenId => {
              if (extLoading) return;
              const srv = matches.find(s => s.name === chosenId);
              if (srv) toggleMcp(srv.name, srv.status !== 'enabled');
            };
          } else if (current.kind === 'plugins') {
            tabIds = ['all', 'enabled', 'disabled'];
            const matches = filterPluginsList(pluginsList, pickerTab, panelDraft.text);
            visibleIds = matches.map(p => p.name);
            activate = chosenId => {
              if (extLoading) return;
              const plug = matches.find(p => p.name === chosenId);
              if (plug) togglePlugin(plug.name, !plug.enabled);
            };
          } else if (current.kind === 'skills') {
            tabIds = ['all', 'workspace', 'global', 'plugin', 'builtin'];
            const matches = filterSkillsList(skillsList, pickerTab, panelDraft.text);
            visibleIds = matches.map(s => s.name);
            activate = chosenId => {
              const skill = matches.find(s => s.name === chosenId);
              if (!skill) return;
              closePanel();
              stateManager.getActive().draft = { text: `/${skill.name} `, cursor: skill.name.length + 2 };
              render();
              surface?.focus(DOCK_DRAFT_ID);
            };
          } else if (current.kind === 'hooks') {
            tabIds = ['all', 'workspace', 'global', 'plugin'];
            const matches = filterHooksList(hooksList, pickerTab, panelDraft.text);
            visibleIds = matches.map(h => h.id);
            activate = chosenId => {
              const hook = matches.find(h => h.id === chosenId);
              if (hook) inspectExternalAgyFile(`Hooks: ${hook.event}`, hook.sourcePath);
            };
          } else if (current.kind === 'artifacts') {
            tabIds = ['all', 'docs', 'images'];
            const matches = filterArtifactsList(artifactsList, pickerTab, panelDraft.text);
            visibleIds = matches.map(a => a.path);
            activate = chosenId => {
              const art = matches.find(a => a.path === chosenId);
              if (art) openArtifactItem(art);
            };
          } else if (current.kind === 'codesearch') {
            tabIds = ['all'];
            visibleIds = codeSearchMatches.map(m => m.id);
            activate = chosenId => {
              const hit = codeSearchMatches.find(m => m.id === chosenId);
              if (hit) {
                void readWorkspaceTextPreview(options.cwd, hit.path, 64 * 1024, activeAdditionalDirs).then(pv => {
                  if (!quitting) openInspect(basename(hit.path), { type: 'file', path: pv.path, content: pv.text, truncated: pv.truncated }, `${hit.path}:${hit.line}`);
                }).catch(() => {});
              }
            };
          } else if (current.kind === 'agents') {
            tabIds = ['all'];
            visibleIds = filterAgentsList(agentsList, panelDraft.text).map(a => a.name);
            activate = () => closePanel();
          } else if (current.kind === 'templates') {
            tabIds = ['all'];
            const matches = filterTemplatesList(templatesList, panelDraft.text);
            visibleIds = matches.map(t => t.name);
            activate = chosenId => {
              const tpl = matches.find(t => t.name === chosenId);
              if (!tpl) return;
              closePanel();
              stateManager.getActive().draft = { text: tpl.text, cursor: tpl.text.length };
              render();
              surface?.focus(DOCK_DRAFT_ID);
            };
          } else if (current.kind === 'worktrees') {
            tabIds = ['all'];
            const needle = panelDraft.text.trim().toLowerCase();
            const matches = worktreesList.filter(w => !needle || `${w.branch ?? ''} ${w.path} ${w.head}`.toLowerCase().includes(needle));
            visibleIds = matches.map(w => w.path);
            activate = chosenId => {
              const entry = matches.find(w => w.path === chosenId);
              if (entry) openWorktreePane(entry.path, 'tab');
            };
          } else if (current.kind === 'rewind') {
            tabIds = ['all'];
            const needle = panelDraft.text.trim().toLowerCase();
            const matches = [...stateManager.getActive().checkpoints].reverse().filter(c =>
              !needle || `#${c.turnNumber} ${c.promptPreview} ${c.branch ?? ''} ${c.treeHash}`.toLowerCase().includes(needle));
            visibleIds = matches.map(c => c.id);
            activate = chosenId => {
              const ckpt = matches.find(c => c.id === chosenId);
              if (ckpt && !busy) confirmRestoreCheckpoint(ckpt);
            };
          } else if (current.kind === 'find') {
            tabIds = ['all', 'message', 'tool', 'thought'];
            const activeConv = stateManager.getConversation();
            const matches = filterFindMatches(searchTranscriptCached(activeConv.entries, activeConv.revision, options.cwd, panelDraft.text), pickerTab);
            visibleIds = matches.map(m => m.id);
            activate = chosenId => {
              const match = matches.find(m => m.id === chosenId);
              if (match) inspectFindMatch(match);
            };
          } else if (current.kind === 'turns') {
            tabIds = ['all', 'pinned'];
            const activeSt = stateManager.getActive();
            const matches = filterTurnOutline(
              buildTurnOutline(stateManager.getConversation().entries, activeSt.pinnedTurnIds),
              pickerTab,
              panelDraft.text,
            );
            visibleIds = matches.map(item => item.entryId);
            activate = chosenId => {
              const item = matches.find(entry => entry.entryId === chosenId);
              if (item) jumpToTurnEntry(item.entryId, item.turnNumber);
            };
          } else if (current.kind === 'queue') {
            tabIds = [];
            const queue = stateManager.getActive().queuedPrompts;
            const needle = panelDraft.text.trim().toLowerCase();
            const matches = needle
              ? queue.map((item, idx) => ({ item, idx })).filter(({ item, idx }) => `#${idx + 1} ${item.text}`.toLowerCase().includes(needle))
              : queue.map((item, idx) => ({ item, idx }));
            visibleIds = matches.map(({ item }) => item.id);
            activate = chosenId => {
              const hit = matches.find(({ item }) => item.id === chosenId);
              if (!hit) return;
              if (stateManager.pullQueuedAt(hit.idx)) {
                closePanel();
                render();
                surface?.focus(DOCK_DRAFT_ID);
              }
            };
          } else if (current.kind === 'tasks') {
            const needle = panelDraft.text.trim().toLowerCase();
            const sessionProcs = liveProcesses.filter(proc => proc.category !== 'mcp');
            const mcpProcs = liveProcesses.filter(proc => proc.category === 'mcp');
            const allToolsRaw = stateManager.getConversation().entries
              .filter((entry): entry is ToolStep => entry.type === 'tool')
              .slice()
              .reverse();
            const filterProc = (proc: LiveProcessInfo): boolean =>
              !needle || `pid ${proc.pid} ${proc.summary} ${proc.commandLine} ${proc.stat} ${proc.category}`.toLowerCase().includes(needle);
            const matchedSessionProcs = sessionProcs.filter(filterProc);
            const matchedMcpProcs = mcpProcs.filter(filterProc);
            const matchedToolIds = new Set(matchedSessionProcs.flatMap(proc => {
              const linked = matchLiveProcessToToolStep(proc, allToolsRaw, options.cwd);
              return linked ? [linked.id] : [];
            }));
            const filteredTools = allToolsRaw.filter(step => {
              const isRunning = step.call.status === 'in_progress' || step.call.status === 'pending';
              if (pickerTab === 'live' && (!isRunning || matchedToolIds.has(step.id))) return false;
              if (pickerTab === 'done' && isRunning) return false;
              if (pickerTab === 'mcp') return false;
              if (!needle) return true;
              const summary = summarizeToolCall(step.call, options.cwd);
              return `${summary.title} ${summary.target ?? ''} ${step.call.toolCallId}`.toLowerCase().includes(needle);
            });
            tabIds = ['live', 'all', 'done', 'mcp'];
            const listedProcs = pickerTab === 'mcp'
              ? matchedMcpProcs
              : (pickerTab === 'live' || pickerTab === 'all' ? matchedSessionProcs : []);
            visibleIds = [
              ...listedProcs.map(proc => `proc:${proc.pid}`),
              ...(pickerTab === 'mcp' ? [] : filteredTools.map(s => s.id)),
            ];
            activate = chosenId => {
              if (chosenId.startsWith('proc:')) {
                const pid = Number(chosenId.slice(5));
                const proc = liveProcesses.find(item => item.pid === pid);
                const linked = proc && proc.category !== 'mcp'
                  ? matchLiveProcessToToolStep(proc, allToolsRaw, options.cwd)
                  : undefined;
                openPanel({ kind: 'task-inspect', pid, ...(linked ? { toolCallId: linked.call.toolCallId } : {}) });
                return;
              }
              const step = allToolsRaw.find(s => s.id === chosenId);
              if (step) inspectTaskStep(step);
            };
          } else if (current.kind === 'changes') {
            const needle = panelDraft.text.trim().toLowerCase();
            const sessionDiffs = getSessionDiffs();
            const usingGit = pickerTab === 'git' || pickerTab === 'untracked';
            const filteredEdits = sessionDiffs.filter(item => item.path.toLowerCase().includes(needle));
            const filteredGit = gitChanges.filter(item =>
              (pickerTab === 'untracked' ? item.status === '?' : item.status !== '?') &&
              `${item.status} ${item.path}`.toLowerCase().includes(needle));
            tabIds = ['edits', 'git', 'untracked'];
            visibleIds = usingGit ? filteredGit.map(item => `git:${item.path}`) : filteredEdits.map(item => item.id);
            activate = chosenId => {
              const chosenPath = usingGit
                ? filteredGit.find(item => `git:${item.path}` === chosenId)?.path
                : filteredEdits.find(item => item.id === chosenId)?.path;
              if (chosenPath) { closePanel(); attachFile(chosenPath); }
            };
          } else if (current.kind === 'sessions') {
            const sourceRows = pickerTab === 'workspace'
              ? listedSessions
              : (allListedSessions.length ? allListedSessions : listedSessions);
            const rows = new Map(sourceRows.map(row => [row.sessionId, row]));
            const sid = stateManager.activeSessionId;
            if (sid) rows.set(sid, sessionInfo.get(sid) ?? { sessionId: sid, cwd: options.cwd });
            tabIds = ['workspace', 'all', 'named'];
            visibleIds = filterSessionRows([...rows.values()], localNames, sid, sessionTitle, pickerTab, panelDraft.text, {
              currentCwd: options.cwd,
              previews: sessionPreviewCache,
            }).map(row => row.sessionId);
            activate = chosenId => {
              if (!changingConfig && !sessionOperation && !busy && !disconnected &&
                (chosenId === sid || agent?.capabilities.loadSession)) {
                openConversation(chosenId);
              }
            };
          } else if (configOpt?.type === 'select') {
            const groups = groupSelectConfigOptions(configOpt);
            tabIds = groups.length > 1 ? ['all', ...groups.map(g => g.id)] : [];
            const needle = panelDraft.text.trim().toLowerCase();
            visibleIds = configValues(configOpt)
              .filter(val => {
                if (pickerTab !== 'all') {
                  const g = groups.find(group => group.id === pickerTab);
                  if (g && !g.options.some(entry => entry.value === val.value)) return false;
                }
                return `${val.name} ${val.value} ${val.description ?? ''}`.toLowerCase().includes(needle);
              })
              .map(val => val.value);
            activate = chosenId => {
              if (!changingConfig && !busy && !disconnected) changeConfig(configOpt, chosenId);
            };
          }
          const prevTab = pickerTab;
          const prevQuery = panelDraft.text;
          const step = stepPickerKey({ tab: pickerTab, selected: pickerSelected, draft: panelDraft }, key, tabIds, visibleIds);
          pickerTab = step.tab;
          pickerSelected = step.selected;
          panelDraft = step.draft;
          if (current.kind === 'codesearch' && panelDraft.text !== prevQuery) {
            scheduleCodeSearch(panelDraft.text);
          }
          if (current.kind === 'sessions' && pickerTab === 'all' && prevTab !== 'all' && agent?.capabilities.listSessions) {
            if (allSessionsPrefetchInFlight) {
              allSessionsLoading = true;
            } else if (!allListedSessions.length || Date.now() - allSessionsLoadedAt >= 15_000) {
              loadSessions(false, false, true);
              continue;
            } else {
              warmSessionSearchIndex(allListedSessions);
            }
          }
          if (step.activateId) {
            activate(step.activateId);
            continue;
          }
          render();
          continue;
        }
        const choices = panelChoices();
        if (current.kind === 'report' && current.report === 'usage' && (key.name === 'left' || key.name === 'right')) {
          const tabs = ['overview', 'details', 'raw'];
          const idx = Math.max(0, tabs.indexOf(usageTab));
          usageTab = tabs[(idx + (key.name === 'left' ? tabs.length - 1 : 1)) % tabs.length]!;
        } else if (key.name === 'tab' || key.name === 'down' || key.name === 'up') {
          const count = current.kind === 'report' ? 2 : choices.length;
          const previous = key.name === 'up' || (key.name === 'tab' && key.shift);
          panelSelection = count ? (panelSelection + (previous ? count - 1 : 1)) % count : 0;
        } else if (key.name === 'enter' && !key.shift && !changingConfig && !sessionOperation && !authBusy) {
          if (current.kind === 'report') {
            if (panelSelection % 2) closePanel();
            else if (!reportLoading) loadReport(current.report);
          } else {
            const choice = choices[Math.min(panelSelection, choices.length - 1)];
            if (!choice?.disabled) choice?.choose();
          }
        } else if (current.kind !== 'report' && current.kind !== 'permissions' && current.kind !== 'account' &&
          current.kind !== 'account-switch' && current.kind !== 'confirm') {
          panelDraft = draftKey(panelDraft, key).draft;
          panelSelection = 0;
        }
        render();
        continue;
      }
      const isNavPrev = key.name === 'up' || (key.ctrl && !key.alt && !key.meta && key.name === 'p');
      const isNavNext = key.name === 'down' || (key.ctrl && !key.alt && !key.meta && key.name === 'n');
      const suggestions = autocomplete();
      if (suggestions.length && (isNavPrev || isNavNext)) {
        commandSelection = (commandSelection + (isNavPrev ? suggestions.length - 1 : 1)) % suggestions.length;
        render();
        continue;
      }
      if (suggestions.length && !key.shift && (key.name === 'enter' || key.name === 'tab')) {
        chooseCommand(suggestions[Math.min(commandSelection, suggestions.length - 1)], '', key.name === 'tab');
        continue;
      }
      const fileMatches = atFileMatches();
      if (fileMatches.length && (isNavPrev || isNavNext)) {
        fileSelection = (fileSelection + (isNavPrev ? fileMatches.length - 1 : 1)) % fileMatches.length;
        render();
        continue;
      }
      if (fileMatches.length && !key.shift && (key.name === 'enter' || key.name === 'tab')) {
        const chosen = fileMatches[Math.min(fileSelection, fileMatches.length - 1)]!;
        if (key.name === 'tab' && chosen.kind === 'dir') {
          browseDirectoryMention(chosen);
        } else {
          attachFile(chosen);
        }
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && key.name === 'o' && !permissions.length && !authBusy) {
        toggleAllCardsFold();
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && key.name === 'r' && !permissions.length && !authBusy) {
        openPanel({ kind: 'artifacts' });
        continue;
      }
      if (key.alt && !key.ctrl && !key.meta && key.name === 'p' && !permissions.length && !authBusy) {
        const currentSt = stateManager.getActive();
        const currentPlan = stateManager.getConversation().currentPlan;
        const currentSummary = formatPlanSummary(currentPlan);
        if (currentPlan && currentSummary) {
          const allDone = currentSummary.done >= currentSummary.total && currentSummary.total > 0;
          const currentlyExpanded = currentSt.planDockExpanded ?? (!allDone && viewportRows() >= 24);
          currentSt.planDockDismissedId = undefined;
          currentSt.planDockExpanded = !currentlyExpanded;
          render();
        }
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && key.name === 'd' && !permissions.length && !authBusy &&
        !stateManager.getActive().draft.text) {
        quit();
        continue;
      }
      if (key.shift && key.name === 'tab' && !key.ctrl && !key.alt && !key.meta && !permissions.length && !authBusy &&
        !suggestions.length && !fileMatches.length) {
        cycleAgentModeShortcut();
        continue;
      }
      if (key.name === 'page_up' || key.name === 'page_down') {
        surface.scroll('main.conversation', key.name === 'page_up' ? 'page-up' : 'page-down');
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && (key.name === 'home' || key.name === 'end')) {
        surface.scroll('main.conversation', key.name === 'home' ? 'start' : 'end');
        continue;
      }
      if ((key.ctrl && key.shift && !key.alt && !key.meta && key.name === 'z') ||
        (key.alt && !key.ctrl && !key.meta && key.name === 'up')) {
        jumpLatestReply();
        continue;
      }
      if (key.name === 'tab' && permissions[0]) {
        const choices = permissions[0].request.options.filter(option => option.kind === 'allow_once' || option.kind === 'reject_once');
        approvalChoice = (approvalChoice + (key.shift ? choices.length - 1 : 1)) % choices.length;
        render();
        continue;
      }
      if ((key.ctrl || key.meta) && (key.name === 'y' || key.name === 'n') && permissions[0]) {
        const permission = permissions[0];
        const choices = permission.request.options.filter(option => option.kind === 'allow_once' || option.kind === 'reject_once');
        const kind = key.name === 'y' ? 'allow_once' : 'reject_once';
        const selected = choices[approvalChoice];
        const choice = selected?.kind === kind ? selected : choices.find(option => option.kind === kind);
        if (choice || key.name === 'n') answer(permission, choice?.optionId ?? null);
        continue;
      }
      if (authBusy) continue;
      if ((key.ctrl || key.meta) && !key.alt && key.name === 'z') {
        applyUndo();
        continue;
      }
      if (key.alt && !key.ctrl && !key.meta && key.name === 'v') {
        attachClipboardImage(false);
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && !key.shift && key.name === 'v') {
        attachClipboardImage(true);
        continue;
      }
      if (key.ctrl && !key.alt && !key.meta && (key.name === 'up' || key.name === 'down')) {
        jumpUserTurn(key.name === 'up' ? -1 : 1);
        continue;
      }
      if (key.name === 'paste') {
        if (!key.text?.trim()) {
          attachClipboardImage(false);
          continue;
        }
        const pastedImg = resolvePastedImagePath(options.cwd, key.text);
        if (pastedImg) {
          attachFile(pastedImg);
          continue;
        }
      }
      const wrapWidth = editorWrapWidth();
      const activeSt = stateManager.getActive();
      if (!key.ctrl && !key.alt && !key.meta && !key.shift && (key.name === 'up' || key.name === 'down')) {
        const dir = key.name === 'up' ? -1 : 1;
        const now = Date.now();
        const canStepHistory = shouldStepPromptHistory({
          direction: dir,
          draft: activeSt.draft,
          historyIndex: activeSt.historyIndex,
          historySteppedAt: activeSt.historySteppedAt,
          now,
          wrapWidth,
        });
        if (canStepHistory && stepPromptHistory(dir, now)) {
          autocompleteDismissed = true;
          commandSelection = 0;
          fileSelection = 0;
          render();
          continue;
        }
      }
      const result = draftKey(activeSt.draft, key, { wrapWidth, ctrlASelectsAll: userPrefs.ctrlASelectsAll });
      if (result.draft.text !== activeSt.draft.text || result.draft.cursor !== activeSt.draft.cursor) {
        activeSt.historySteppedAt = undefined;
      }
      recordUndo(activeSt.draft, result.draft);
      activeSt.draft = result.draft;
      autocompleteDismissed = false;
      commandSelection = 0;
      fileSelection = 0;
      if (result.send) send();
      else scheduleRender();
    }
  } catch (error) {
    if (!session) throw error;
    process.exitCode = 1;
    disconnected = true;
    busy = false;
    phase = 'Frontend failed';
    clearPermissions();
    stateManager.getConversation().notice(error instanceof Error ? error.message : String(error), true);
    render();
    while (!quitting && !session.closed && surface && !surface.closed) {
      const input = await Promise.race([session.next(), stopped.promise]);
      if (!input) break;
      if (input.type === 'key' && (input.key.name === 'escape' ||
        ((input.key.ctrl || input.key.meta) && input.key.name === 'q') || (input.key.ctrl && input.key.name === 'c'))) {
        process.exitCode = undefined;
        quit(true);
        break;
      }
    }
  } finally {
    if (!quitting) quit(false);
    try {
      await persistActiveTranscript();
      await startup;
      await agent?.close();
      await turn;
      await configTask;
      await reportTask;
      await sessionTask;
      await authTask;
    } finally {
      try {
        if (surface && !surface.closed) {
          const finalOutcome = outcome as NativeChatResult;
          const handingOff = finalOutcome.kind === 'handoff' || finalOutcome.kind === 'login';
          const dropToShell = finalOutcome.kind === 'quit' && Boolean(finalOutcome.returnToShell) && shouldDropToShellOnQuit();
          const useNativeChat = (launch?.surfaceMode ?? userPrefs.surfaceMode) === 'native-chat';
          if (handingOff) {
            surface.suspend();
            await surface.close({ keep: false });
          } else {
            await surface.close({ keep: useNativeChat && !dropToShell });
          }
        }
        await session?.close();
      }
      finally {
        process.off('SIGTERM', terminate);
        process.off('SIGINT', interrupt);
        unregisterHangupHandler(terminateExternal);
        process.stdout.off('resize', onStdoutResize);
        process.stdin.off('end', terminateExternal);
        process.stdin.off('close', terminateExternal);
        process.stdin.off('error', inputError);
        signal.removeEventListener('abort', terminateExternal);
        clearTimeout(toastTimer);
        replayCoordinator.dispose();
        renderController?.dispose();
        pathPresenceCache.clear();
        micServe?.stop();
        micServe = undefined;
        emitProgramStatus('idle');
      }
    }
  }
  return outcome;
}
