import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { chmodBestEffort, defaultAgyTernStateDir } from './platform';

/**
 * Non-secret per-workspace preset (model, thinking, mode, extra dirs, and optional AGY_ACCOUNT email hint).
 * Never stores tokens, OAuth secrets, or credentials.
 */
export interface WorkspaceProfile {
  label?: string;
  model?: string;
  thinking?: string;
  mode?: string;
  agentName?: string;
  additionalDirectories?: string[];
  accountHint?: string;
  updatedAt: string;
}

type ProfileMap = Record<string, WorkspaceProfile>;

const MAX_PROFILES = 128;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, maxLen = 200): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\0-\u001f\u007f]/.test(trimmed)) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanAccountHint(value: unknown): string | undefined {
  const s = cleanString(value, 160);
  if (!s) return undefined;
  if (/\s/.test(s) || !s.includes('@')) return undefined;
  return s;
}

export function normalizeWorkspaceProfile(raw: unknown): WorkspaceProfile | undefined {
  if (!isRecord(raw)) return undefined;
  const label = cleanString(raw.label, 80);
  const model = cleanString(raw.model, 120);
  const thinking = cleanString(raw.thinking, 40);
  const mode = cleanString(raw.mode, 40);
  const agentName = cleanString(raw.agentName, 80);
  const accountHint = cleanAccountHint(raw.accountHint);
  const additionalDirectories = Array.isArray(raw.additionalDirectories)
    ? [...new Set(raw.additionalDirectories.map(d => cleanString(d, 512)).filter((d): d is string => Boolean(d)))].slice(0, 16)
    : [];
  const hasAny = Boolean(label || model || thinking || mode || agentName || accountHint || additionalDirectories.length);
  if (!hasAny) return undefined;
  const updatedAt = cleanString(raw.updatedAt, 40) ?? new Date().toISOString();
  return {
    ...(label ? { label } : {}),
    ...(model ? { model } : {}),
    ...(thinking ? { thinking } : {}),
    ...(mode ? { mode } : {}),
    ...(agentName ? { agentName } : {}),
    ...(additionalDirectories.length ? { additionalDirectories } : {}),
    ...(accountHint ? { accountHint } : {}),
    updatedAt,
  };
}

function decodeProfiles(contents: Buffer): ProfileMap {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(contents);
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) return {};
    const out: ProfileMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || !isAbsolute(key)) continue;
      const normalized = normalizeWorkspaceProfile(value);
      if (normalized) out[resolve(key)] = normalized;
    }
    return out;
  } catch {
    return {};
  }
}

/** Merge explicit CLI flags over a saved workspace profile (CLI flags always win). */
export function mergeLaunchWithWorkspaceProfile<T extends {
  model?: string;
  mode?: string;
  thinking?: string;
  agentName?: string;
  additionalDirectories: string[];
}>(parsed: T, profile: WorkspaceProfile | undefined, dirExists: (dir: string) => boolean): T {
  if (!profile) return parsed;
  const extraFromProfile = (profile.additionalDirectories ?? [])
    .filter(dir => dirExists(dir) && !parsed.additionalDirectories.includes(dir));
  return {
    ...parsed,
    model: parsed.model ?? profile.model,
    mode: parsed.mode ?? profile.mode,
    thinking: parsed.thinking ?? profile.thinking,
    agentName: parsed.agentName ?? profile.agentName,
    additionalDirectories: [...parsed.additionalDirectories, ...extraFromProfile],
  };
}

/** Persistent local XDG store for per-workspace presets (`profiles.json`, 0700/0600). */
export class WorkspaceProfilesStore {
  private readonly directory: string;
  private readonly filePath: string;
  private writeChain: Promise<unknown> = Promise.resolve();

  constructor(stateDirectory?: string) {
    this.directory = resolve(stateDirectory ?? defaultAgyTernStateDir());
    this.filePath = join(this.directory, 'profiles.json');
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(fn, fn);
    this.writeChain = next.catch(() => {});
    return next;
  }

  loadAllSync(): ProfileMap {
    try {
      return decodeProfiles(readFileSync(this.filePath));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
      return {};
    }
  }

  getSync(cwd: string): WorkspaceProfile | undefined {
    return this.loadAllSync()[resolve(cwd)];
  }

  async loadAll(): Promise<ProfileMap> {
    try {
      return decodeProfiles(await readFile(this.filePath));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
      return {};
    }
  }

  async get(cwd: string): Promise<WorkspaceProfile | undefined> {
    const all = await this.loadAll();
    return all[resolve(cwd)];
  }

  private async writeMap(map: ProfileMap): Promise<void> {
    const entries = Object.entries(map)
      .sort((a, b) => (b[1].updatedAt ?? '').localeCompare(a[1].updatedAt ?? ''))
      .slice(0, MAX_PROFILES);
    const trimmed: ProfileMap = Object.fromEntries(entries);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await chmodBestEffort(this.directory, 0o700);
    const temporary = join(this.directory, `${randomUUID()}.tmp`);
    const file = await open(temporary, 'wx', 0o600);
    try {
      try {
        if (process.platform !== 'win32') await file.chmod(0o600);
        await file.writeFile(`${JSON.stringify(trimmed, null, 2)}\n`, 'utf8');
      } finally {
        await file.close();
      }
      await rename(temporary, this.filePath);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async save(cwd: string, profile: Omit<WorkspaceProfile, 'updatedAt'> & { updatedAt?: string }): Promise<WorkspaceProfile | undefined> {
    return this.runSerialized(async () => {
      const normalized = normalizeWorkspaceProfile({
        ...profile,
        updatedAt: profile.updatedAt ?? new Date().toISOString(),
      });
      const all = await this.loadAll();
      const key = resolve(cwd);
      if (!normalized) {
        delete all[key];
      } else {
        all[key] = normalized;
      }
      await this.writeMap(all);
      return normalized;
    });
  }

  async remove(cwd: string): Promise<void> {
    return this.runSerialized(async () => {
      const all = await this.loadAll();
      const key = resolve(cwd);
      if (!(key in all)) return;
      delete all[key];
      await this.writeMap(all);
    });
  }
}
