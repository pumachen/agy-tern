import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, unlink } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { chmodBestEffort, defaultAgyTernStateDir } from './platform';

function normalizeName(name: string): string {
  if (!name.isWellFormed() || /[\p{Cc}\u2028\u2029]/u.test(name)) {
    throw new Error('Session names must be a single line without control characters');
  }
  const trimmed = name.trim();
  if (trimmed.length > 160) throw new Error('Session names must be at most 160 UTF-16 units');
  return trimmed;
}

/** Derive a sanitized single-line session label from an initial user prompt. */
export function deriveAutoSessionTitle(text: string, maxChars = 48): string | undefined {
  if (maxChars <= 0) return undefined;
  const cleaned = text
    .toWellFormed()
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return undefined;
  const chars = Array.from(cleaned);
  let out = chars.length > maxChars ? chars.slice(0, maxChars).join('').trimEnd() : cleaned;
  while (out.length > 160) {
    const units = Array.from(out);
    units.pop();
    out = units.join('').trimEnd();
  }
  return out || undefined;
}

// Frontend labels only; this never renames a session on the ACP server.
export class SessionNames {
  private readonly cwd: string;
  private readonly directory: string;
  private writeChain: Promise<unknown> = Promise.resolve();

  constructor(cwd: string, stateDirectory?: string) {
    this.cwd = resolve(cwd);
    this.directory = resolve(stateDirectory ?? join(defaultAgyTernStateDir(), 'session-names'));
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(fn, fn);
    this.writeChain = next.catch(() => {});
    return next;
  }

  private filename(sessionId: string): string {
    const hash = createHash('sha256').update(JSON.stringify([this.cwd, sessionId])).digest('hex');
    return join(this.directory, `${hash}.txt`);
  }

  async get(sessionId: string): Promise<string | undefined> {
    let contents: Buffer;
    try {
      contents = await readFile(this.filename(sessionId));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
      throw error;
    }
    const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(contents);
    const normalized = normalizeName(name);
    if (!normalized || name !== normalized) throw new Error('Stored session name is empty or untrimmed');
    return name;
  }

  /** Batch-read local names for many session IDs using a single directory scan to avoid N+1 ENOENT syscalls. */
  async getMany(sessionIds: readonly string[]): Promise<Map<string, string | undefined>> {
    const result = new Map<string, string | undefined>();
    if (!sessionIds.length) return result;
    let present: Set<string>;
    try {
      present = new Set(await readdir(this.directory));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        for (const id of sessionIds) result.set(id, undefined);
        return result;
      }
      throw error;
    }
    await Promise.all(sessionIds.map(async (sessionId) => {
      const file = this.filename(sessionId);
      if (!present.has(basename(file))) {
        result.set(sessionId, undefined);
        return;
      }
      try {
        result.set(sessionId, await this.get(sessionId));
      } catch {
        result.set(sessionId, undefined);
      }
    }));
    return result;
  }

  async set(sessionId: string, name: string): Promise<void> {
    await this.runSerialized(async () => {
      name = normalizeName(name);
      const filename = this.filename(sessionId);
      if (!name) {
        try {
          await unlink(filename);
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
        }
        return;
      }
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await chmodBestEffort(this.directory, 0o700);
      const temporary = join(this.directory, `${randomUUID()}.tmp`);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try {
          if (process.platform !== 'win32') await file.chmod(0o600);
          await file.writeFile(name, 'utf8');
        } finally {
          await file.close();
        }
        await rename(temporary, filename);
      } finally {
        await rm(temporary, { force: true });
      }
    });
  }
}
