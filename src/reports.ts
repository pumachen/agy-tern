import { execFile, spawn } from 'node:child_process';
import { promisify, stripVTControlCharacters } from 'node:util';
import type { AgentOptions } from './contracts';
import { buildSpawnSpec } from './platform';

export type OfficialReport = 'usage' | 'credits' | 'changelog';
const execute = promisify(execFile);
const REPORTS: readonly string[] = ['usage', 'credits', 'changelog'];
const DIRECT_SUBCOMMAND_CACHE = new Map<string, Set<string>>();

/** Extract advertised CLI subcommands from `agy help` output. */
export function parseHelpSubcommands(helpText: string): Set<string> {
  const clean = stripVTControlCharacters(helpText);
  const found = new Set<string>();
  let inSection = false;
  for (const rawLine of clean.split(/\r?\n/)) {
    if (/^\s*Available subcommands:\s*$/i.test(rawLine)) {
      inSection = true;
      continue;
    }
    if (!inSection) continue;
    if (!rawLine.trim()) {
      if (found.size > 0) break;
      continue;
    }
    const match = /^\s{2,}([a-z][a-z0-9-]*)\s{2,}/i.exec(rawLine);
    if (match?.[1]) found.add(match[1].toLowerCase());
    else if (!/^\s/.test(rawLine)) break;
  }
  return found;
}

async function detectDirectSubcommands(executable: string, cwd: string, signal?: AbortSignal): Promise<Set<string>> {
  const cached = DIRECT_SUBCOMMAND_CACHE.get(executable);
  if (cached) return cached;
  if (signal?.aborted) return new Set();
  const discovered = await new Promise<Set<string>>(resolve => {
    let settled = false;
    const finish = (set: Set<string>): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(set);
    };
    const spec = buildSpawnSpec(executable, ['help']);
    const child = spawn(spec.command, spec.args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
    });
    let output = '';
    const onAbort = (): void => {
      try { child.kill('SIGTERM'); } catch {}
      finish(new Set());
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch {}
      finish(new Set());
    }, 2_500);
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', chunk => {
      if (output.length < 32_768) output += String(chunk);
    });
    child.stderr.on('data', chunk => {
      if (output.length < 32_768) output += String(chunk);
    });
    child.once('error', () => finish(new Set()));
    child.once('close', code => {
      finish(code === 0 ? parseHelpSubcommands(output) : new Set());
    });
  });
  if (!signal?.aborted) {
    DIRECT_SUBCOMMAND_CACHE.set(executable, discovered);
  }
  return discovered;
}

export async function readOfficialReport(options: AgentOptions, command: OfficialReport, signal?: AbortSignal): Promise<string> {
  if (!REPORTS.includes(command)) throw new Error('This is not an information-only CLI command.');
  const executable = options.executable ?? 'agy';
  const combinedSignal = options.signal && signal ? AbortSignal.any([options.signal, signal]) : signal ?? options.signal;
  if (combinedSignal?.aborted) {
    const abortErr = new Error('The operation was aborted');
    (abortErr as NodeJS.ErrnoException).code = 'ABORT_ERR';
    throw abortErr;
  }

  // Prefer official direct CLI subcommands (`agy usage` in 1.5.22+, `agy changelog` in 1.5.20+) when advertised,
  // avoiding a dummy `--print` conversation turn.
  if (command === 'usage' || command === 'changelog') {
    const directSubcommands = await detectDirectSubcommands(executable, options.cwd, combinedSignal);
    if (directSubcommands.has(command)) {
      try {
        const directSpec = buildSpawnSpec(executable, [command]);
        const { stdout } = await execute(directSpec.command, directSpec.args, {
          cwd: options.cwd,
          signal: combinedSignal,
          timeout: 15_000,
          maxBuffer: 1_048_576,
          encoding: 'utf8',
          windowsHide: true,
          ...(directSpec.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
        });
        const directText = stripVTControlCharacters(stdout).trim();
        if (directText) return directText;
      } catch (error) {
        if (combinedSignal?.aborted) throw error;
        // Fall back to `--print /<command>` when direct subcommand fails unexpectedly.
      }
    }
  }

  const printSpec = buildSpawnSpec(executable, [
    '--print', `/${command}`, '--output-format', 'text',
    '--disable-slash-commands=false', '--sandbox', '--print-timeout', '20s',
  ]);
  const { stdout } = await execute(printSpec.command, printSpec.args, {
    cwd: options.cwd,
    signal: combinedSignal,
    timeout: 25_000,
    maxBuffer: 1_048_576,
    encoding: 'utf8',
    windowsHide: true,
    ...(printSpec.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
  });
  const text = stripVTControlCharacters(stdout).trim();
  if (!text) throw new Error(`Official agy /${command} returned no report.`);
  return text;
}

export interface QuotaRow {
  group: string;
  limit: string;
  remaining: string;
  reset: string;
}

function splitQuotaLine(line: string): string[] | undefined {
  if (line.includes('\t')) {
    const cells = line.split('\t').map(cell => cell.trim());
    return cells.length === 4 ? cells : undefined;
  }
  const spaceCols = line.trim().split(/\s{2,}/).map(cell => cell.trim());
  if (spaceCols.length === 4) return spaceCols;
  const match = /^(.+?)\s{2,}(.+?)\s+(\d+(?:\.\d+)?%)\s+(.+)$/.exec(line.trim());
  if (!match) return undefined;
  return [match[1]!.trim(), match[2]!.trim(), match[3]!.trim(), match[4]!.trim()];
}

export function parseQuotaReport(text: string): QuotaRow[] | undefined {
  if (!text.trim()) return undefined;
  const rawLines = text.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const lines = rawLines.length > 1 && /^quota\s*:?$/i.test(rawLines[0]!) ? rawLines.slice(1) : rawLines;
  const rows: QuotaRow[] = [];
  for (const line of lines) {
    const cells = splitQuotaLine(line);
    if (!cells) return undefined;
    const [group, limit, remaining, reset] = cells;
    if (!group || !limit || !reset || !/^\d+(?:\.\d+)?%$/.test(remaining!) || Number(remaining!.slice(0, -1)) > 100) {
      return undefined;
    }
    rows.push({ group, limit, remaining: remaining!, reset });
  }
  return rows.length ? rows : undefined;
}
