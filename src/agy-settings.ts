import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import type { AvailableModelInfo } from './contracts';
import { chmodSyncBestEffort } from './platform';

const execFileAsync = promisify(execFile);

export interface OrchestratorSettings {
  planner?: string;
  executor?: string;
}

export interface AgySettingsSnapshot {
  orchestrator?: OrchestratorSettings;
  showThinking?: boolean;
  colorScheme?: string;
  verbosity?: string;
  agentMode?: string;
  editor?: string;
}

export interface OrchestratorModelFamily {
  readonly base: string;
  readonly efforts: readonly string[];
  readonly defaultEffort: string;
}

export interface OrchestratorChoices {
  readonly planners: readonly OrchestratorModelFamily[];
  readonly executors: readonly OrchestratorModelFamily[];
}

export type AgySkillScope = 'workspace' | 'global' | 'plugin' | 'builtin';

export interface AgySkillEntry {
  readonly name: string;
  readonly description: string;
  readonly scope: AgySkillScope;
  readonly filePath: string;
  readonly pluginName?: string;
}

export type AgyHookScope = 'workspace' | 'global' | 'plugin';

export interface AgyHookEntry {
  readonly id: string;
  readonly event: string;
  readonly matcher: string;
  readonly command: string;
  readonly scope: AgyHookScope;
  readonly sourcePath: string;
  readonly pluginName?: string;
  readonly timeout?: number;
}

export interface SessionArtifactEntry {
  readonly name: string;
  readonly path: string;
  readonly kind: 'markdown' | 'image' | 'text';
  readonly sizeBytes: number;
  readonly updatedAtMs: number;
}

export interface CodeSearchMatch {
  readonly id: string;
  readonly path: string;
  readonly line: number;
  readonly col: number;
  readonly preview: string;
}

export const DEFAULT_ORCHESTRATOR_PLANNER = 'Gemini 4 Neon (High)';
export const DEFAULT_ORCHESTRATOR_EXECUTOR = 'Gemini 4 Hydrogen (High)';

const EFFORT_ORDER = ['Low', 'Medium', 'High', 'XHigh', 'Max'] as const;

const DEFAULT_PLANNER_FAMILIES: readonly OrchestratorModelFamily[] = [
  { base: 'Gemini 4 Neon', efforts: ['Low', 'Medium', 'High', 'XHigh'], defaultEffort: 'High' },
  { base: 'Gemini 4 Carbon', efforts: ['Low', 'Medium', 'High'], defaultEffort: 'High' },
  { base: 'Claude Opus 5.5', efforts: ['Low', 'Medium', 'High'], defaultEffort: 'High' },
];

const DEFAULT_EXECUTOR_FAMILIES: readonly OrchestratorModelFamily[] = [
  { base: 'Gemini 4 Hydrogen', efforts: ['Low', 'Medium', 'High', 'XHigh'], defaultEffort: 'High' },
  { base: 'Gemini 4 Neon', efforts: ['Low', 'Medium', 'High', 'XHigh'], defaultEffort: 'High' },
  { base: 'Claude Sonnet 5.5', efforts: ['Low', 'Medium', 'High'], defaultEffort: 'High' },
];

/** Return the path to official `~/.gemini/antigravity-cli/settings.json`. */
export function defaultAgySettingsPath(homeDir = homedir()): string {
  return join(homeDir, '.gemini', 'antigravity-cli', 'settings.json');
}

function asPlainObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

/** Read non-secret UI and orchestrator configuration from official agy settings.json. */
export function readAgySettings(settingsPath = defaultAgySettingsPath()): AgySettingsSnapshot {
  try {
    if (!existsSync(settingsPath)) return {};
    const parsed = asPlainObject(JSON.parse(readFileSync(settingsPath, 'utf8')));
    if (!parsed) return {};
    const rawOrch = asPlainObject(parsed.orchestrator);
    const orchestrator = rawOrch
      ? {
        ...(typeof rawOrch.planner === 'string' && rawOrch.planner.trim() ? { planner: rawOrch.planner.trim() } : {}),
        ...(typeof rawOrch.executor === 'string' && rawOrch.executor.trim() ? { executor: rawOrch.executor.trim() } : {}),
      }
      : undefined;
    return {
      ...(orchestrator && (orchestrator.planner || orchestrator.executor) ? { orchestrator } : {}),
      ...(typeof parsed.showThinking === 'boolean' ? { showThinking: parsed.showThinking } : {}),
      ...(typeof parsed.colorScheme === 'string' ? { colorScheme: parsed.colorScheme } : {}),
      ...(typeof parsed.verbosity === 'string' ? { verbosity: parsed.verbosity } : {}),
      ...(typeof parsed.agentMode === 'string' ? { agentMode: parsed.agentMode } : {}),
      ...(typeof parsed.editor === 'string' ? { editor: parsed.editor } : {}),
    };
  } catch {
    return {};
  }
}

/** Atomically update non-secret keys in official settings.json with 0600 permissions while preserving unknown keys. */
export function updateAgySettings(
  patch: Partial<Pick<AgySettingsSnapshot, 'orchestrator' | 'showThinking' | 'colorScheme'>>,
  settingsPath = defaultAgySettingsPath(),
): AgySettingsSnapshot {
  let base: Record<string, unknown> = {};
  try {
    if (existsSync(settingsPath)) {
      const parsed = asPlainObject(JSON.parse(readFileSync(settingsPath, 'utf8')));
      if (parsed) base = { ...parsed };
    }
  } catch {
    throw new Error(`Cannot safely update malformed settings file: ${settingsPath}`);
  }

  if ('orchestrator' in patch) {
    const nextOrch = patch.orchestrator;
    const cleanPlanner = nextOrch?.planner?.trim() || undefined;
    const cleanExecutor = nextOrch?.executor?.trim() || undefined;
    if (!cleanPlanner && !cleanExecutor) {
      delete base.orchestrator;
    } else {
      base.orchestrator = {
        ...(cleanPlanner ? { planner: cleanPlanner } : {}),
        ...(cleanExecutor ? { executor: cleanExecutor } : {}),
      };
    }
  }
  if ('showThinking' in patch) {
    if (patch.showThinking === undefined || patch.showThinking === false) {
      delete base.showThinking;
    } else {
      base.showThinking = true;
    }
  }
  if ('colorScheme' in patch) {
    if (!patch.colorScheme?.trim()) delete base.colorScheme;
    else base.colorScheme = patch.colorScheme.trim();
  }

  const dir = dirname(settingsPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = join(dir, `.settings.${process.pid}.${Date.now()}.tmp`);
  writeFileSync(tempPath, `${JSON.stringify(base, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  chmodSyncBestEffort(tempPath, 0o600);
  renameSync(tempPath, settingsPath);
  chmodSyncBestEffort(settingsPath, 0o600);
  return readAgySettings(settingsPath);
}

export function isOrchestratorModelId(modelIdOrName: string): boolean {
  return modelIdOrName.trim().toLowerCase().includes('orchestrator');
}

export function parseModelLabelAndEffort(label: string): { base: string; effort?: string } {
  const trimmed = label.trim();
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(trimmed);
  if (!match) return { base: trimmed };
  const base = match[1]!.trim();
  const rawEffort = match[2]!.trim();
  const normalized = EFFORT_ORDER.find(candidate => candidate.toLowerCase() === rawEffort.toLowerCase()) ?? rawEffort;
  return { base, effort: normalized };
}

export function formatOrchestratorModelLabel(base: string, effort: string): string {
  const normalized = EFFORT_ORDER.find(candidate => candidate.toLowerCase() === effort.trim().toLowerCase()) ?? effort.trim();
  return normalized ? `${base.trim()} (${normalized})` : base.trim();
}

function collectFamilyEfforts(availableModels: readonly AvailableModelInfo[]): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const model of availableModels) {
    if (isOrchestratorModelId(model.modelId) || isOrchestratorModelId(model.name)) continue;
    const { base, effort } = parseModelLabelAndEffort(model.name);
    if (!base) continue;
    let efforts = map.get(base);
    if (!efforts) {
      efforts = new Set<string>();
      map.set(base, efforts);
    }
    if (effort) efforts.add(effort);
  }
  const ordered = new Map<string, string[]>();
  for (const [base, set] of map) {
    const sorted = [...set].sort((a, b) => {
      const ia = EFFORT_ORDER.indexOf(a as (typeof EFFORT_ORDER)[number]);
      const ib = EFFORT_ORDER.indexOf(b as (typeof EFFORT_ORDER)[number]);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });
    if (sorted.length) ordered.set(base, sorted);
  }
  return ordered;
}

/** Build Planner and Executor model families matching agy Orchestrator capabilities. */
export function buildOrchestratorChoices(availableModels?: readonly AvailableModelInfo[]): OrchestratorChoices {
  if (!availableModels?.length) {
    return { planners: DEFAULT_PLANNER_FAMILIES, executors: DEFAULT_EXECUTOR_FAMILIES };
  }
  const familyEfforts = collectFamilyEfforts(availableModels);
  const mapRole = (defaults: readonly OrchestratorModelFamily[]): OrchestratorModelFamily[] => {
    const matched = defaults
      .filter(entry => familyEfforts.has(entry.base))
      .map(entry => {
        const efforts = familyEfforts.get(entry.base)!;
        const defaultEffort = efforts.includes('High') ? 'High' : efforts.at(-1)!;
        return { base: entry.base, efforts, defaultEffort };
      });
    return matched.length ? matched : [...defaults];
  };
  return {
    planners: mapRole(DEFAULT_PLANNER_FAMILIES),
    executors: mapRole(DEFAULT_EXECUTOR_FAMILIES),
  };
}

function shortenOrchestratorPart(label: string): string {
  const { base, effort } = parseModelLabelAndEffort(label);
  const shortBase = base
    .replace(/^Gemini\s+4\s+/i, '')
    .replace(/^Claude\s+/i, '');
  return effort ? `${shortBase} (${effort})` : shortBase;
}

/** Format a compact summary of the active Orchestrator Planner -> Executor configuration. */
export function formatOrchestratorSummary(orch?: OrchestratorSettings, currentModelLabel?: string): string {
  const labelHint = currentModelLabel?.toLowerCase() ?? '';
  const defaultPlanner = labelHint.includes('carbon')
    ? 'Gemini 4 Carbon (High)'
    : labelHint.includes('argon')
      ? 'Gemini 4 Argon (High)'
      : DEFAULT_ORCHESTRATOR_PLANNER;
  const planner = orch?.planner?.trim() || defaultPlanner;
  const executor = orch?.executor?.trim() || DEFAULT_ORCHESTRATOR_EXECUTOR;
  return `${shortenOrchestratorPart(planner)} -> ${shortenOrchestratorPart(executor)}`;
}

function extractSkillFrontmatter(markdown: string, fallbackName: string): { name: string; description: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) {
    const firstLine = markdown.split(/\r?\n/).find(line => line.trim() && !line.startsWith('#'))?.trim() ?? '';
    return { name: fallbackName, description: firstLine.slice(0, 140) };
  }
  const fm = match[1]!;
  const nameMatch = /^name:\s*(.+)$/m.exec(fm);
  const name = (nameMatch?.[1] ?? fallbackName).trim().replace(/^['"]|['"]$/g, '');
  const descInline = /^description:[ \t]+(?![>|])(.+)$/m.exec(fm);
  let description = '';
  if (descInline) {
    description = descInline[1]!.trim().replace(/^['"]|['"]$/g, '');
  } else {
    const blockMatch = /^description:[ \t]*[>|]-?\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(fm);
    if (blockMatch) {
      description = blockMatch[1]!
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .join(' ');
    }
  }
  return { name: name || fallbackName, description };
}

function walkAncestorsToRepoRoot(startDir: string): string[] {
  const dirs: string[] = [];
  let cursor = resolve(startDir);
  while (true) {
    dirs.push(cursor);
    if (existsSync(join(cursor, '.git'))) break;
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return dirs;
}

async function scanSkillsFolder(
  skillsDir: string,
  scope: AgySkillScope,
  seen: Map<string, AgySkillEntry>,
  pluginName?: string,
): Promise<void> {
  if (!existsSync(skillsDir)) return;
  let entries;
  try {
    entries = await readdir(skillsDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const dirent of entries) {
    if (!dirent.isDirectory() && !dirent.isSymbolicLink()) continue;
    const skillDir = join(skillsDir, dirent.name);
    const skillMd = join(skillDir, 'SKILL.md');
    if (!existsSync(skillMd)) continue;
    try {
      const content = await readFile(skillMd, 'utf8');
      const parsed = extractSkillFrontmatter(content, dirent.name);
      const key = parsed.name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, {
          name: parsed.name,
          description: parsed.description,
          scope,
          filePath: skillMd,
          ...(pluginName ? { pluginName } : {}),
        });
      }
    } catch {
      // Ignore unreadable individual skill files.
    }
  }
}

async function scanPluginsSkills(pluginsRoot: string, seen: Map<string, AgySkillEntry>): Promise<void> {
  if (!existsSync(pluginsRoot)) return;
  let entries;
  try {
    entries = await readdir(pluginsRoot, { withFileTypes: true });
  } catch {
    return;
  }
  for (const dirent of entries) {
    if (!dirent.isDirectory() && !dirent.isSymbolicLink()) continue;
    await scanSkillsFolder(join(pluginsRoot, dirent.name, 'skills'), 'plugin', seen, dirent.name);
  }
}

/** Discover all SKILL.md definitions across workspace, global, plugin, and built-in scopes by precedence. */
export async function discoverAgySkills(
  cwd: string,
  extraDirs: readonly string[] = [],
  homeDir = homedir(),
): Promise<AgySkillEntry[]> {
  const seen = new Map<string, AgySkillEntry>();
  const roots = [...walkAncestorsToRepoRoot(cwd), ...extraDirs.map(dir => resolve(cwd, dir))];

  for (const root of roots) {
    await scanSkillsFolder(join(root, '.agents', 'skills'), 'workspace', seen);
    await scanSkillsFolder(join(root, '.agent', 'skills'), 'workspace', seen);
    await scanPluginsSkills(join(root, '.agents', 'plugins'), seen);
  }
  await scanSkillsFolder(join(homeDir, '.gemini', 'antigravity-cli', 'skills'), 'global', seen);
  await scanSkillsFolder(join(homeDir, '.gemini', 'config', 'skills'), 'global', seen);
  await scanPluginsSkills(join(homeDir, '.gemini', 'config', 'plugins'), seen);
  await scanSkillsFolder(join(homeDir, '.gemini', 'antigravity-cli', 'builtin', 'skills'), 'builtin', seen);

  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function parseHooksJsonFile(
  filePath: string,
  scope: AgyHookScope,
  pluginName?: string,
): Promise<AgyHookEntry[]> {
  if (!existsSync(filePath)) return [];
  try {
    const raw = asPlainObject(JSON.parse(await readFile(filePath, 'utf8')));
    if (!raw) return [];
    const hookMap = asPlainObject(raw.hooks) ?? raw;
    const rows: AgyHookEntry[] = [];
    for (const [event, groups] of Object.entries(hookMap)) {
      if (event.startsWith('$') || !Array.isArray(groups)) continue;
      groups.forEach((group, groupIdx) => {
        const groupRec = asPlainObject(group);
        if (!groupRec) return;
        const matcher = typeof groupRec.matcher === 'string' && groupRec.matcher.trim() ? groupRec.matcher.trim() : '*';
        if (Array.isArray(groupRec.hooks)) {
          groupRec.hooks.forEach((leaf, leafIdx) => {
            const leafRec = asPlainObject(leaf);
            const cmd = typeof leafRec?.command === 'string' ? leafRec.command.trim() : '';
            if (!cmd) return;
            rows.push({
              id: `${scope}:${pluginName ?? 'core'}:${event}:${groupIdx}:${leafIdx}`,
              event,
              matcher,
              command: cmd,
              scope,
              sourcePath: filePath,
              ...(pluginName ? { pluginName } : {}),
              ...(typeof leafRec?.timeout === 'number' ? { timeout: leafRec.timeout } : {}),
            });
          });
        } else if (typeof groupRec.command === 'string' && groupRec.command.trim()) {
          rows.push({
            id: `${scope}:${pluginName ?? 'core'}:${event}:${groupIdx}`,
            event,
            matcher,
            command: groupRec.command.trim(),
            scope,
            sourcePath: filePath,
            ...(pluginName ? { pluginName } : {}),
            ...(typeof groupRec.timeout === 'number' ? { timeout: groupRec.timeout } : {}),
          });
        }
      });
    }
    return rows;
  } catch {
    return [];
  }
}

/** Discover configured lifecycle hooks across workspace, global, and plugin hooks.json files. */
export async function discoverAgyHooks(
  cwd: string,
  extraDirs: readonly string[] = [],
  homeDir = homedir(),
): Promise<AgyHookEntry[]> {
  const results: AgyHookEntry[] = [];
  const seenFiles = new Set<string>();
  const addFrom = async (filePath: string, scope: AgyHookScope, pluginName?: string): Promise<void> => {
    const abs = resolve(filePath);
    if (seenFiles.has(abs)) return;
    seenFiles.add(abs);
    results.push(...await parseHooksJsonFile(abs, scope, pluginName));
  };

  for (const root of [...walkAncestorsToRepoRoot(cwd), ...extraDirs.map(dir => resolve(cwd, dir))]) {
    await addFrom(join(root, '.agents', 'hooks.json'), 'workspace');
    await addFrom(join(root, '.agent', 'hooks.json'), 'workspace');
  }
  await addFrom(join(homeDir, '.gemini', 'config', 'hooks.json'), 'global');

  const pluginsDir = join(homeDir, '.gemini', 'config', 'plugins');
  if (existsSync(pluginsDir)) {
    try {
      const plugins = await readdir(pluginsDir, { withFileTypes: true });
      for (const plug of plugins) {
        if (!plug.isDirectory() && !plug.isSymbolicLink()) continue;
        await addFrom(join(pluginsDir, plug.name, 'hooks.json'), 'plugin', plug.name);
        await addFrom(join(pluginsDir, plug.name, 'hooks', 'hooks.json'), 'plugin', plug.name);
      }
    } catch {
      // Ignore unreadable plugins directory.
    }
  }
  return results;
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const MARKDOWN_EXTS = new Set(['.md', '.markdown', '.mdx']);

function canonicalPath(target: string): string {
  const abs = resolve(target);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

function isWithinDir(child: string, parent: string): boolean {
  if (process.platform === 'win32') {
    const c = child.toLowerCase();
    const p = parent.toLowerCase();
    return c === p || c.startsWith(`${p}${sep}`);
  }
  return child === parent || child.startsWith(`${parent}${sep}`);
}

/** Reject secret, key, token, or dotenv filenames when inspecting external agy/brain files. */
export function isBlockedSecretFilename(filePath: string): boolean {
  const baseName = basename(filePath).toLowerCase();
  return (
    baseName === '.env' ||
    baseName.startsWith('.env.') ||
    /oauth|credential|secret|token|keyring|\.pem$|\.key$/i.test(baseName)
  );
}

/** Resolve a session's brain directory safely inside `brainRoot`, rejecting traversal and escaping symlinks. */
export function resolveSafeSessionBrainDir(
  sessionId: string,
  brainRoot = join(homedir(), '.gemini', 'antigravity-cli', 'brain'),
): string | undefined {
  const cleaned = sessionId.trim();
  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.includes('/') || cleaned.includes('\\') || /[\u0000-\u001f\u007f]/.test(cleaned)) {
    return undefined;
  }
  const realRoot = canonicalPath(brainRoot);
  const candidate = resolve(realRoot, cleaned);
  if (!existsSync(candidate)) return undefined;
  const realSession = canonicalPath(candidate);
  if (realSession === realRoot || !isWithinDir(realSession, realRoot)) return undefined;
  try {
    if (!statSync(realSession).isDirectory()) return undefined;
  } catch {
    return undefined;
  }
  return realSession;
}

/** Validate an artifact path against the active session's brain directory and secret-file rules. */
export function resolveSafeArtifactPath(
  sessionId: string,
  artifactPath: string,
  brainRoot = join(homedir(), '.gemini', 'antigravity-cli', 'brain'),
): string | undefined {
  const sessionDir = resolveSafeSessionBrainDir(sessionId, brainRoot);
  if (!sessionDir) return undefined;
  const cleaned = artifactPath.trim();
  if (!cleaned || /[\u0000-\u001f\u007f]/.test(cleaned) || isBlockedSecretFilename(cleaned)) {
    return undefined;
  }
  const candidate = resolve(sessionDir, cleaned);
  if (!existsSync(candidate)) return undefined;
  const realTarget = canonicalPath(candidate);
  if (realTarget === sessionDir || !isWithinDir(realTarget, sessionDir) || isBlockedSecretFilename(realTarget)) return undefined;
  try {
    if (!statSync(realTarget).isFile()) return undefined;
  } catch {
    return undefined;
  }
  return realTarget;
}

/** List non-internal conversation artifacts inside `~/.gemini/antigravity-cli/brain/<sessionId>/`. */
export async function listSessionArtifacts(
  sessionId: string,
  brainRoot = join(homedir(), '.gemini', 'antigravity-cli', 'brain'),
): Promise<SessionArtifactEntry[]> {
  const sessionDir = resolveSafeSessionBrainDir(sessionId, brainRoot);
  if (!sessionDir) return [];

  const entries: SessionArtifactEntry[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    let items;
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (item.name.startsWith('.')) continue;
      const fullPath = join(dir, item.name);
      if (item.isDirectory()) {
        if (depth < 1 && isWithinDir(canonicalPath(fullPath), sessionDir)) {
          await walk(fullPath, depth + 1);
        }
        continue;
      }
      if (!item.isFile()) continue;
      if (isBlockedSecretFilename(fullPath)) continue;
      const realFullPath = canonicalPath(fullPath);
      if (!isWithinDir(realFullPath, sessionDir)) continue;
      try {
        const st = statSync(realFullPath);
        if (!st.isFile()) continue;
        const ext = extname(item.name).toLowerCase();
        const kind: SessionArtifactEntry['kind'] = MARKDOWN_EXTS.has(ext)
          ? 'markdown'
          : IMAGE_EXTS.has(ext)
            ? 'image'
            : 'text';
        entries.push({
          name: relative(sessionDir, fullPath) || item.name,
          path: realFullPath,
          kind,
          sizeBytes: st.size,
          updatedAtMs: st.mtimeMs,
        });
      } catch {
        // Ignore transient or unreadable files.
      }
    }
  };
  await walk(sessionDir, 0);
  entries.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return entries;
}

/** Search code across workspace roots using ripgrep with clean fallback. */
export async function searchWorkspaceCode(
  cwd: string,
  query: string,
  signal?: AbortSignal,
  extraDirs: readonly string[] = [],
): Promise<CodeSearchMatch[]> {
  const needle = query.trim();
  if (needle.length < 2) return [];
  const roots = [cwd, ...extraDirs].map(dir => resolve(cwd, dir));
  try {
    const args = [
      '--line-number',
      '--column',
      '--no-heading',
      '--ignore-case',
      '--max-count', '5',
      '--max-filesize', '512K',
      '--color', 'never',
      '--glob', '!.git',
      '--glob', '!node_modules',
      '--',
      needle,
      ...roots,
    ];
    const { stdout } = await execFileAsync('rg', args, {
      cwd,
      signal,
      timeout: 5_000,
      maxBuffer: 512 * 1024,
      encoding: 'utf8',
    });
    const matches: CodeSearchMatch[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      if (!line) continue;
      const parsed = /^(.+?):(\d+):(\d+):(.*)$/.exec(line);
      if (!parsed) continue;
      const relPath = relative(cwd, parsed[1]!) || parsed[1]!;
      const lineNum = Number(parsed[2]);
      const col = Number(parsed[3]);
      const preview = parsed[4]!.trim().slice(0, 140);
      matches.push({
        id: `${relPath}:${lineNum}:${col}`,
        path: relPath,
        line: lineNum,
        col,
        preview,
      });
      if (matches.length >= 100) break;
    }
    return matches;
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    if (code === 1) return [];
    if (code !== 'ENOENT') throw err;
  }

  // Fallback bounded scan when rg is unavailable.
  const matches: CodeSearchMatch[] = [];
  const needleLower = needle.toLowerCase();
  const skipDirs = new Set(['.git', 'node_modules', 'dist', 'build', '.next']);
  const scanDir = (dir: string, depth: number): void => {
    if (matches.length >= 80 || depth > 4 || signal?.aborted) return;
    let items;
    try {
      items = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (matches.length >= 80 || signal?.aborted) break;
      const fullPath = join(dir, item.name);
      if (item.isDirectory()) {
        if (!skipDirs.has(item.name)) scanDir(fullPath, depth + 1);
      } else if (item.isFile()) {
        try {
          const st = statSync(fullPath);
          if (st.size > 256 * 1024) continue;
          const text = readFileSync(fullPath, 'utf8');
          if (text.includes('\0')) continue;
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length && matches.length < 80; i++) {
            const idx = lines[i]!.toLowerCase().indexOf(needleLower);
            if (idx >= 0) {
              const relPath = relative(cwd, fullPath) || basename(fullPath);
              matches.push({
                id: `${relPath}:${i + 1}:${idx + 1}`,
                path: relPath,
                line: i + 1,
                col: idx + 1,
                preview: lines[i]!.trim().slice(0, 140),
              });
            }
          }
        } catch {
          // Ignore unreadable files.
        }
      }
    }
  };
  for (const root of roots) scanDir(root, 0);
  return matches;
}
