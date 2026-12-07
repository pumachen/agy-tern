import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, posix, resolve, win32 } from 'node:path';

function pathOpsFor(platform: NodeJS.Platform): typeof posix {
  return platform === 'win32' ? win32 : posix;
}

const INTERACTIVE_SHELL_NAMES = new Set([
  'sh',
  'bash',
  'zsh',
  'fish',
  'dash',
  'ash',
  'ksh',
  'mksh',
  'tcsh',
  'csh',
  'nu',
  'nushell',
  'elvish',
  'xonsh',
  'ion',
  'pwsh',
  'powershell',
  'cmd',
]);

/** Normalize a process binary/comm name and check whether it is an interactive shell. */
export function isInteractiveShellName(rawName: string | undefined): boolean {
  if (!rawName) return false;
  const trimmed = rawName.trim();
  if (!trimmed) return false;
  const leaf = trimmed.split(/[\\/]/).pop() ?? trimmed;
  const withoutLoginDash = leaf.startsWith('-') ? leaf.slice(1) : leaf;
  const normalized = withoutLoginDash.toLowerCase().replace(/\.(exe|com)$/i, '');
  return INTERACTIVE_SHELL_NAMES.has(normalized);
}

/** Synchronously resolve the current parent process name when supported by the OS. */
export function detectParentProcessName(
  ppid = process.ppid,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (!Number.isInteger(ppid) || ppid <= 1) return undefined;
  try {
    if (platform === 'linux') {
      const comm = readFileSync(`/proc/${ppid}/comm`, 'utf8').trim();
      return comm || undefined;
    }
    if (platform === 'win32') {
      const psBin = Bun.which('pwsh.exe') ?? Bun.which('powershell.exe') ?? 'powershell.exe';
      const out = spawnSync(
        psBin,
        ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${ppid}').Name`],
        { encoding: 'utf8', timeout: 1_500, windowsHide: true },
      );
      if (out.status !== 0 || out.error) return undefined;
      const name = out.stdout.trim();
      return name || undefined;
    }
    const out = spawnSync('ps', ['-o', 'comm=', '-p', String(ppid)], { encoding: 'utf8', timeout: 500 });
    if (out.status !== 0 || out.error) return undefined;
    const comm = out.stdout.trim();
    return comm || undefined;
  } catch {
    return undefined;
  }
}

export interface ShellFallbackCheckOptions {
  stdinTTY?: boolean;
  stdoutTTY?: boolean;
  env?: Readonly<Record<string, string | undefined>>;
  platform?: NodeJS.Platform;
  ppid?: number;
  parentName?: string;
}

/**
 * Determine whether quitting agy-tern should drop into an interactive shell rather than
 * ending the sole foreground process and closing the Tern pane.
 */
export function shouldDropToShellOnQuit(opts: ShellFallbackCheckOptions = {}): boolean {
  const stdinTTY = opts.stdinTTY ?? Boolean(process.stdin.isTTY);
  const stdoutTTY = opts.stdoutTTY ?? Boolean(process.stdout.isTTY);
  if (!stdinTTY || !stdoutTTY) return false;

  const env = opts.env ?? process.env;
  if (env.AGY_TERN_NO_SHELL_FALLBACK === '1') return false;

  const platform = opts.platform ?? process.platform;
  const ppid = opts.ppid ?? process.ppid;
  const parentName = 'parentName' in opts ? opts.parentName : detectParentProcessName(ppid, platform);
  if (parentName) {
    return !isInteractiveShellName(parentName);
  }

  const ternPane = Boolean(env.TERN_PANE?.trim());
  if (platform === 'win32') return ternPane;
  const shlvl = Number.parseInt(env.SHLVL ?? '', 10);
  if (Number.isInteger(shlvl) && shlvl > 0) return false;
  return ternPane;
}

export interface ShellLaunchSpec {
  command: string;
  args: string[];
}

export interface ResolveShellOptions {
  platform?: NodeJS.Platform;
  env?: Readonly<Record<string, string | undefined>>;
  which?: (cmd: string) => string | null;
  fileExists?: (targetPath: string) => boolean;
}

/** Resolve the user's preferred interactive shell across Windows, macOS, and Linux. */
export function resolveInteractiveShell(opts: ResolveShellOptions = {}): ShellLaunchSpec {
  const platform = opts.platform ?? process.platform;
  const env = opts.env ?? process.env;
  const whichFn = opts.which ?? (cmd => Bun.which(cmd));
  const existsFn = opts.fileExists ?? existsSync;

  if (platform === 'win32') {
    const pwsh = whichFn('pwsh.exe') ?? whichFn('pwsh');
    if (pwsh) return { command: pwsh, args: ['-NoLogo'] };
    const winPs = whichFn('powershell.exe');
    if (winPs) return { command: winPs, args: ['-NoLogo'] };
    const comSpec = env.ComSpec?.trim() || env.COMSPEC?.trim();
    return { command: comSpec || 'cmd.exe', args: [] };
  }

  const configured = env.SHELL?.trim();
  if (configured) {
    if (isAbsolute(configured) ? existsFn(configured) : Boolean(whichFn(configured))) {
      return { command: configured, args: [] };
    }
  }
  for (const candidate of ['/bin/zsh', '/usr/bin/zsh', '/bin/bash', '/usr/bin/bash', '/bin/sh']) {
    if (existsFn(candidate)) return { command: candidate, args: [] };
  }
  return { command: '/bin/sh', args: [] };
}

/**
 * Hand the interactive TTY cleanly to a fresh login/interactive shell in `cwd` so the
 * Tern tab or split remains open when quitting agy-tern from `agent_command` or direct launch.
 */
export async function spawnInteractiveShell(cwd: string, opts: ResolveShellOptions = {}): Promise<number> {
  const shell = resolveInteractiveShell(opts);
  const child = spawn(shell.command, shell.args, { cwd, stdio: 'inherit' });
  const ignoreInterrupt = (): void => {};
  const forwardTerminate = (): void => {
    try { child.kill('SIGTERM'); } catch {}
  };
  const forwardHangup = (): void => {
    try { child.kill('SIGHUP'); } catch {}
  };
  process.on('SIGINT', ignoreInterrupt);
  process.on('SIGTERM', forwardTerminate);
  registerHangupHandler(forwardHangup, opts.platform);
  try {
    const done = Promise.withResolvers<number>();
    child.once('error', done.reject);
    child.once('exit', code => done.resolve(code ?? 0));
    return await done.promise;
  } finally {
    process.off('SIGINT', ignoreInterrupt);
    process.off('SIGTERM', forwardTerminate);
    unregisterHangupHandler(forwardHangup, opts.platform);
  }
}

/** Quote a single argument safely for `cmd.exe /d /s /c` and Windows `CommandLineToArgvW`. */
export function quoteWindowsCmdArg(arg: string): string {
  if (!arg) return '""';
  const safe = arg.replace(/[\0\r\n]/g, ' ');
  if (!/[\s"&|()<>^%;,=!]/.test(safe)) return safe;
  const quoteSegment = (seg: string): string =>
    `"${seg.replace(/(\\*)"/g, '$1$1""').replace(/(\\+)$/, '$1$1')}"`;
  return safe
    .split('%')
    .map(seg => (seg.length ? quoteSegment(seg) : ''))
    .join('^%');
}

export interface SpawnSpec {
  command: string;
  args: string[];
  windowsVerbatimArguments: boolean;
}

/**
 * Wrap `.cmd`/`.bat` shims with `cmd.exe /d /s /c` on Windows to avoid `EINVAL` on direct spawn
 * while keeping POSIX and native `.exe` executables completely un-shelled.
 */
export function buildSpawnSpec(
  executable: string,
  args: readonly string[],
  opts: { platform?: NodeJS.Platform; comSpec?: string } = {},
): SpawnSpec {
  const platform = opts.platform ?? process.platform;
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(executable.trim())) {
    if (/[\0\r\n"&|()<>^%!]/.test(executable)) {
      throw new Error('Unsafe Windows batch executable path rejected.');
    }
    const commandLine = [quoteWindowsCmdArg(executable), ...args.map(quoteWindowsCmdArg)].join(' ');
    return {
      command: opts.comSpec?.trim() || process.env.ComSpec?.trim() || 'cmd.exe',
      args: ['/d', '/s', '/c', `"${commandLine}"`],
      windowsVerbatimArguments: true,
    };
  }
  return {
    command: executable,
    args: [...args],
    windowsVerbatimArguments: false,
  };
}

/** Register a `SIGHUP` handler on POSIX platforms (Windows does not emit POSIX SIGHUP). */
export function registerHangupHandler(fn: () => void, platform: NodeJS.Platform = process.platform): void {
  if (platform !== 'win32') process.on('SIGHUP', fn);
}

/** Unregister a `SIGHUP` handler on POSIX platforms. */
export function unregisterHangupHandler(fn: () => void, platform: NodeJS.Platform = process.platform): void {
  if (platform !== 'win32') process.off('SIGHUP', fn);
}

/** Resolve Tern's configuration directory (`%APPDATA%\Tern`, `~/Library/Application Support/Tern`, or `~/.config/tern`). */
export function defaultTernConfigDir(
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home = homedir(),
): string {
  const p = pathOpsFor(platform);
  const override = env.TERN_CONFIG_DIR?.trim();
  if (override && p.isAbsolute(override)) return p.resolve(override);
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim();
    const base = appData && p.isAbsolute(appData) ? appData : p.join(home, 'AppData', 'Roaming');
    return p.resolve(p.join(base, 'Tern'));
  }
  if (platform === 'darwin') {
    return p.resolve(p.join(home, 'Library', 'Application Support', 'Tern'));
  }
  const xdgConfig = env.XDG_CONFIG_HOME?.trim();
  const base = xdgConfig && p.isAbsolute(xdgConfig) ? xdgConfig : p.join(home, '.config');
  return p.resolve(p.join(base, 'tern'));
}

/** Resolve `agy-tern`'s state root while honoring `XDG_STATE_HOME` overrides across platforms. */
export function defaultAgyTernStateDir(
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home = homedir(),
): string {
  const p = pathOpsFor(platform);
  const xdgState = env.XDG_STATE_HOME?.trim();
  if (xdgState && p.isAbsolute(xdgState)) return p.resolve(p.join(xdgState, 'agy-tern'));
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA?.trim();
    const base = localAppData && p.isAbsolute(localAppData) ? localAppData : p.join(home, 'AppData', 'Local');
    return p.resolve(p.join(base, 'agy-tern', 'state'));
  }
  return p.resolve(p.join(home, '.local', 'state', 'agy-tern'));
}

/** Resolve `agy-tern`'s data root while honoring `XDG_DATA_HOME` overrides across platforms. */
export function defaultAgyTernDataDir(
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home = homedir(),
): string {
  const p = pathOpsFor(platform);
  const xdgData = env.XDG_DATA_HOME?.trim();
  if (xdgData && p.isAbsolute(xdgData)) return p.resolve(p.join(xdgData, 'agy-tern'));
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA?.trim();
    const base = localAppData && p.isAbsolute(localAppData) ? localAppData : p.join(home, 'AppData', 'Local');
    return p.resolve(p.join(base, 'agy-tern', 'data'));
  }
  return p.resolve(p.join(home, '.local', 'share', 'agy-tern'));
}

/** Resolve `agy-tern`'s executable bin directory (`XDG_BIN_HOME`, `%LOCALAPPDATA%\agy-tern\bin`, or `~/.local/bin`). */
export function defaultAgyTernBinDir(
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home = homedir(),
): string {
  const p = pathOpsFor(platform);
  const xdgBin = env.XDG_BIN_HOME?.trim();
  if (xdgBin && p.isAbsolute(xdgBin)) return p.resolve(xdgBin);
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA?.trim();
    const base = localAppData && p.isAbsolute(localAppData) ? localAppData : p.join(home, 'AppData', 'Local');
    return p.resolve(p.join(base, 'agy-tern', 'bin'));
  }
  return p.resolve(p.join(home, '.local', 'bin'));
}

/** Set POSIX file mode bits on Unix platforms (safe no-op on Windows). */
export async function chmodBestEffort(
  targetPath: string,
  mode: number,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  if (platform === 'win32') return;
  await chmod(targetPath, mode);
}

/** Synchronously set POSIX file mode bits on Unix platforms (safe no-op on Windows). */
export function chmodSyncBestEffort(
  targetPath: string,
  mode: number,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform === 'win32') return;
  chmodSync(targetPath, mode);
}
