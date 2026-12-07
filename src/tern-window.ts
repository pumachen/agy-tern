import { execFile, spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { buildSpawnSpec } from './platform';

const execFileAsync = promisify(execFile);

export interface TernOpenResult {
  ok: boolean;
  target?: string;
  error?: string;
}

function canonicalRoot(target: string): string {
  const abs = resolve(target);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

function isWithinAnyRoot(realTarget: string, roots: readonly string[]): boolean {
  return roots.some(root => realTarget === root || realTarget.startsWith(`${root}${sep}`));
}

/** Check whether a target path is safe to pass to `tern open` and stays inside allowed workspace roots. */
export function resolveTernTarget(
  cwd: string,
  filePath: string,
  line?: number,
  extraDirs: readonly string[] = [],
): string {
  const cleaned = filePath.trim();
  if (!cleaned || cleaned.startsWith('-') || /[\0-\u001f\u007f]/.test(cleaned)) {
    throw new Error(`Invalid file target: ${filePath}`);
  }
  const abs = isAbsolute(cleaned) ? resolve(cleaned) : resolve(cwd, cleaned);
  if (!existsSync(abs)) {
    throw new Error(`File not found on disk: ${filePath}`);
  }
  const realTarget = canonicalRoot(abs);
  const allowedRoots = [
    canonicalRoot(cwd),
    ...extraDirs.map(dir => canonicalRoot(isAbsolute(dir) ? dir : resolve(cwd, dir))),
  ];
  if (!isWithinAnyRoot(realTarget, allowedRoots)) {
    throw new Error(`Target path must stay inside the active workspace or an allowed --add-dir directory: ${filePath}`);
  }
  if (line !== undefined && Number.isInteger(line) && line > 0) {
    return `${abs}:${line}`;
  }
  return abs;
}

function runTernSubcommand(
  ternPath: string,
  args: string[],
  cwd: string,
  timeoutMessage: string,
  target?: string,
): Promise<TernOpenResult> {
  return new Promise(resolvePromise => {
    const spec = buildSpawnSpec(ternPath, args);
    const child = spawn(spec.command, spec.args, {
      cwd,
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
    });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      resolvePromise({ ok: false, error: timeoutMessage });
    }, 3_000);
    child.stderr.on('data', chunk => {
      if (stderr.length < 2_048) stderr += String(chunk);
    });
    child.once('error', err => {
      clearTimeout(timer);
      resolvePromise({ ok: false, error: err.message });
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) resolvePromise({ ok: true, ...(target ? { target } : {}) });
      else resolvePromise({ ok: false, error: stderr.trim() || `tern exited with code ${code}` });
    });
  });
}

/** Open a workspace file side-by-side inside a Tern split pane without blocking the TUI loop. */
export async function openInTernSplit(
  cwd: string,
  filePath: string,
  options: { line?: number; mode?: 'right' | 'down' | 'tab' | 'preview'; ternBin?: string; extraDirs?: readonly string[] } = {},
): Promise<TernOpenResult> {
  let target: string;
  try {
    target = resolveTernTarget(cwd, filePath, options.line, options.extraDirs);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  const ternPath = options.ternBin ?? Bun.which('tern');
  if (!ternPath) {
    return { ok: false, error: '`tern` CLI not found on PATH.' };
  }
  const mode = options.mode ?? 'right';
  const args = mode === 'tab'
    ? ['open', '--tab', target]
    : mode === 'preview'
      ? ['open', '--preview', target]
      : ['open', '--split', mode, target];
  return runTernSubcommand(ternPath, args, cwd, '`tern open` timed out.', target);
}

/** Execute a shell snippet in a kept-open Tern split pane scoped to the active workspace. */
export async function runCommandInTernSplit(
  cwd: string,
  command: string,
  options: { mode?: 'right' | 'down'; block?: string; ternBin?: string; platform?: NodeJS.Platform } = {},
): Promise<TernOpenResult> {
  const cleaned = command.trim();
  if (!cleaned || cleaned.includes('\0') || cleaned.length > 8_000) {
    return { ok: false, error: 'Command must be non-empty and under 8,000 characters.' };
  }
  const ternPath = options.ternBin ?? Bun.which('tern');
  if (!ternPath) {
    return { ok: false, error: '`tern` CLI not found on PATH.' };
  }
  const mode = options.mode ?? 'right';
  const block = options.block?.trim() || process.env.TERN_PANE?.trim() || '@focused';
  const workdir = resolve(cwd);
  const platform = options.platform ?? process.platform;
  const shellCmd = platform === 'win32'
    ? [Bun.which('pwsh.exe') ?? 'powershell.exe', '-NoLogo', '-Command', cleaned]
    : ['/bin/sh', '-lc', cleaned];
  const args = ['split', block, mode, '--cwd', workdir, '--keep-open', '--', ...shellCmd];
  return runTernSubcommand(ternPath, args, workdir, '`tern split` timed out.', cleaned);
}

/** Launch the official `agy` CLI side-by-side inside a Tern split pane (for `/plugin` OAuth sign-in) without closing agy-tern. */
export async function openOfficialAgyInTernSplit(
  cwd: string,
  options: { executable?: string; mode?: 'right' | 'down'; block?: string; ternBin?: string; accountHint?: string; platform?: NodeJS.Platform } = {},
): Promise<TernOpenResult> {
  const execBin = (options.executable ?? 'agy').trim();
  if (!execBin || execBin.startsWith('-') || /[\0-\u001f\u007f]/.test(execBin)) {
    return { ok: false, error: `Invalid agy executable: ${execBin || '(empty)'}` };
  }
  const ternPath = options.ternBin ?? Bun.which('tern');
  if (!ternPath) {
    return { ok: false, error: '`tern` CLI not found on PATH.' };
  }
  const account = options.accountHint?.trim();
  if (account && (/\s/.test(account) || /[\0-\u001f\u007f]/.test(account) || !account.includes('@'))) {
    return { ok: false, error: `Invalid AGY_ACCOUNT email hint: ${account}` };
  }
  const mode = options.mode ?? 'right';
  const block = options.block?.trim() || process.env.TERN_PANE?.trim() || '@focused';
  const workdir = resolve(cwd);
  const platform = options.platform ?? process.platform;
  let cmdArgs: string[];
  if (platform === 'win32') {
    if (account) {
      const psEscapedExec = execBin.replace(/'/g, "''");
      const psEscapedAccount = account.replace(/'/g, "''");
      cmdArgs = ['powershell.exe', '-NoLogo', '-Command', `$env:AGY_ACCOUNT='${psEscapedAccount}'; & '${psEscapedExec}' --sandbox`];
    } else {
      const spec = buildSpawnSpec(execBin, ['--sandbox'], { platform });
      cmdArgs = [spec.command, ...spec.args];
    }
  } else {
    cmdArgs = account
      ? ['env', `AGY_ACCOUNT=${account}`, execBin, '--sandbox']
      : [execBin, '--sandbox'];
  }
  const args = ['split', block, mode, '--cwd', workdir, '--', ...cmdArgs];
  return runTernSubcommand(ternPath, args, workdir, '`tern split` timed out.', `${execBin} --sandbox`);
}

/** Open a parallel `agy-tern` session in a new Tern tab or split pane pointed at a target directory/worktree. */
export async function openAgyTernInTernPane(
  targetCwd: string,
  options: {
    mode?: 'tab' | 'right' | 'down';
    agyTernBin?: string;
    nativeChat?: boolean;
    block?: string;
    ternBin?: string;
  } = {},
): Promise<TernOpenResult> {
  const workdir = resolve(targetCwd);
  if (!existsSync(workdir)) {
    return { ok: false, error: `Directory not found: ${workdir}` };
  }
  const ternPath = options.ternBin ?? Bun.which('tern');
  if (!ternPath) {
    return { ok: false, error: '`tern` CLI not found on PATH.' };
  }
  const bin = (options.agyTernBin ?? Bun.which('agy-tern') ?? 'agy-tern').trim();
  if (!bin || bin.startsWith('-') || /[\0-\u001f\u007f]/.test(bin)) {
    return { ok: false, error: `Invalid agy-tern binary: ${bin || '(empty)'}` };
  }
  const launchCmd = [bin, ...(options.nativeChat ? ['--native-chat'] : []), '--cwd', workdir];
  const mode = options.mode ?? 'tab';
  const args = mode === 'tab'
    ? ['new', 'tab', '--cwd', workdir, '--', ...launchCmd]
    : ['split', options.block?.trim() || process.env.TERN_PANE?.trim() || '@focused', mode, '--cwd', workdir, '--', ...launchCmd];
  return runTernSubcommand(ternPath, args, workdir, '`tern` launch timed out.', workdir);
}

export interface ManagedMicServe {
  readonly addr: string;
  readonly pid?: number;
  readonly running: boolean;
  stop(): void;
}

/** Start official `agy mic-serve` bound strictly to loopback (`127.0.0.1`). */
export function startAgyMicServe(
  executable: string,
  cwd: string,
  addr = '127.0.0.1:4713',
  onExit?: (code: number | null) => void,
): ManagedMicServe {
  const cleanAddr = addr.trim();
  if (!/^127\.0\.0\.1:\d{2,5}$/.test(cleanAddr)) {
    throw new Error('`agy mic-serve` must bind strictly to loopback 127.0.0.1:<port>.');
  }
  const spec = buildSpawnSpec(executable, ['mic-serve', '--addr', cleanAddr]);
  const child = spawn(spec.command, spec.args, {
    cwd,
    stdio: ['ignore', 'ignore', 'ignore'],
    windowsHide: true,
    windowsVerbatimArguments: spec.windowsVerbatimArguments,
  });
  let alive = true;
  child.once('exit', code => {
    alive = false;
    onExit?.(code);
  });
  child.once('error', () => {
    alive = false;
    onExit?.(1);
  });
  return {
    addr: cleanAddr,
    get pid() { return alive ? child.pid : undefined; },
    get running() { return alive; },
    stop() {
      if (!alive) return;
      alive = false;
      try { child.kill('SIGTERM'); } catch {}
    },
  };
}

function sanitizeOscText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f;]/g, ' ').replace(/\s+/g, ' ').trim();
}

export type ProgramStatusState = 'idle' | 'working' | 'blocked';

/** Build Tern's Program Status OSC 7501 sequence (`idle`, `working`, or `blocked`). */
export function buildProgramStatusSequence(state: ProgramStatusState): string {
  return `\x1b]7501;state=${state}\x07`;
}

/** Build OSC 9;4 progress sequence so Tern's `cx.agents:list()` tracks working / waiting_input / idle natively. */
export function buildProgressSequence(state: ProgramStatusState): string {
  if (state === 'working') return '\x1b]9;4;3;0\x07';
  if (state === 'blocked') return '\x1b]9;4;4;0\x07';
  return '\x1b]9;4;0;0\x07';
}

/** Report live agent busy/blocked/idle state to Tern (tab spinner, inbox, agent deck, and close confirmation). */
export function emitProgramStatus(
  state: ProgramStatusState,
  stream: { isTTY?: boolean; write(data: string): unknown } = process.stdout,
): boolean {
  if (!stream.isTTY) return false;
  stream.write(buildProgramStatusSequence(state) + buildProgressSequence(state));
  return true;
}

/** Emit a standard terminal attention notification (OSC 9 + BEL) when attached to an interactive TTY. */
export function buildAttentionSequence(title: string, body?: string): string {
  const head = sanitizeOscText(title);
  const detail = body ? sanitizeOscText(body) : '';
  const payload = detail ? `${head}: ${detail}` : head;
  if (!payload) return '';
  return `\x1b]9;${payload}\x07\x07`;
}

export function sendTerminalAttention(
  title: string,
  body?: string,
  stream: { isTTY?: boolean; write(data: string): unknown } = process.stdout,
): boolean {
  if (!stream.isTTY) return false;
  const seq = buildAttentionSequence(title, body);
  if (!seq) return false;
  stream.write(seq);
  return true;
}

/** Build an OSC 0 terminal pane/tab title sequence with control characters stripped. */
export function buildPaneTitleSequence(title: string, maxChars = 120): string {
  if (maxChars <= 0) return '';
  const cleaned = title
    .toWellFormed()
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const chars = Array.from(cleaned);
  const bounded = chars.length > maxChars ? chars.slice(0, maxChars).join('').trimEnd() : cleaned;
  return bounded ? `\x1b]0;${bounded}\x07` : '';
}

/** Emit an OSC 0 terminal pane/tab title when attached to an interactive TTY. */
export function emitPaneTitle(
  title: string,
  stream: { isTTY?: boolean; write(data: string): unknown } = process.stdout,
): boolean {
  if (!stream.isTTY) return false;
  const seq = buildPaneTitleSequence(title);
  if (!seq) return false;
  stream.write(seq);
  return true;
}

export type DesktopExecFn = (cmd: string, args: readonly string[]) => Promise<void>;

/** Best-effort OS desktop notification when the terminal pane is unfocused; never throws. */
export async function sendDesktopNotification(
  title: string,
  body?: string,
  options: {
    platform?: NodeJS.Platform;
    hasCommand?: (cmd: string) => boolean;
    exec?: DesktopExecFn;
  } = {},
): Promise<boolean> {
  const cleanTitle = sanitizeOscText(title) || 'agy-tern';
  const cleanBody = sanitizeOscText(body ?? '') || 'Attention requested';
  const platform = options.platform ?? process.platform;
  const hasCmd = options.hasCommand ?? ((cmd: string) => !!Bun.which(cmd));
  const exec = options.exec ?? (async (cmd: string, args: readonly string[]) => {
    await execFileAsync(cmd, [...args], { timeout: 2_000, windowsHide: true });
  });

  try {
    if (platform === 'darwin') {
      if (!hasCmd('osascript')) return false;
      await exec('osascript', [
        '-e',
        'on run argv\ndisplay notification (item 1 of argv) with title (item 2 of argv)\nend run',
        cleanBody,
        cleanTitle,
      ]);
      return true;
    }
    if (!hasCmd('notify-send')) return false;
    await exec('notify-send', ['-a', 'agy-tern', cleanTitle, cleanBody]);
    return true;
  } catch {
    return false;
  }
}

/** Validate that a URL is safe to open externally (`https:` or loopback `http:`). */
export function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\s]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Open a validated external `https:` (or localhost `http:`) URL in the user's default browser without shell execution. */
export async function openExternalUrl(
  rawUrl: string,
  options: {
    platform?: NodeJS.Platform;
    hasCommand?: (cmd: string) => boolean;
    exec?: DesktopExecFn;
  } = {},
): Promise<TernOpenResult> {
  const url = rawUrl.trim();
  if (!isSafeExternalUrl(url)) {
    return { ok: false, error: 'Only https:// or localhost http:// URLs can be opened.' };
  }
  const platform = options.platform ?? process.platform;
  const hasCmd = options.hasCommand ?? ((cmd: string) => !!Bun.which(cmd));
  const exec = options.exec ?? (async (cmd: string, args: readonly string[]) => {
    const child = spawn(cmd, [...args], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  });
  try {
    if (platform === 'darwin') {
      if (!hasCmd('open')) return { ok: false, error: '`open` command not found.' };
      await exec('open', [url]);
      return { ok: true, target: url };
    }
    if (platform === 'win32') {
      await exec('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
      return { ok: true, target: url };
    }
    if (hasCmd('xdg-open')) {
      await exec('xdg-open', [url]);
      return { ok: true, target: url };
    }
    if (hasCmd('gio')) {
      await exec('gio', ['open', url]);
      return { ok: true, target: url };
    }
    return { ok: false, error: 'No browser opener found (install xdg-utils for xdg-open).' };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
