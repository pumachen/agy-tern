#!/usr/bin/env bun
import { existsSync, lstatSync, readFileSync, readlinkSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { buildFallbackAgyArgs, CLI_HELP, parseCliArgs } from './cli-args';
import { buildSpawnSpec, defaultTernConfigDir, shouldDropToShellOnQuit, spawnInteractiveShell } from './platform';
import type { ChatLaunchState } from './ui';
import { mergeLaunchWithWorkspaceProfile, WorkspaceProfilesStore } from './workspace-profiles';

interface ProbeOutput {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

async function runProbe(bin: string, args: readonly string[], cwd: string, timeoutMs: number): Promise<ProbeOutput> {
  const spec = buildSpawnSpec(bin, args);
  return await new Promise<ProbeOutput>(resolvePromise => {
    let settled = false;
    const finish = (output: ProbeOutput): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(output);
    };

    let proc: ReturnType<typeof spawn>;
    try {
      proc = spawn(spec.command, [...spec.args], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsVerbatimArguments: spec.windowsVerbatimArguments,
        windowsHide: true,
      });
    } catch (error) {
      finish({
        status: null,
        stdout: '',
        stderr: '',
        error: error instanceof Error ? error : new Error(String(error)),
      });
      return;
    }

    let stdout = '';
    let stderr = '';
    proc.stdout?.setEncoding('utf8');
    proc.stderr?.setEncoding('utf8');
    proc.stdout?.on('data', chunk => { stdout += chunk; });
    proc.stderr?.on('data', chunk => { stderr += chunk; });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGTERM'); } catch {}
    }, timeoutMs);
    timer.unref?.();

    proc.once('error', error => {
      finish({ status: null, stdout, stderr, error });
    });
    proc.once('close', status => {
      if (timedOut) {
        finish({
          status: null,
          stdout,
          stderr,
          error: new Error(`Command timed out after ${timeoutMs}ms: ${bin} ${args.join(' ')}`),
        });
        return;
      }
      finish({ status, stdout, stderr });
    });
  });
}

async function probeVersionLine(bin: string, args: readonly string[], cwd: string): Promise<string | undefined> {
  const res = await runProbe(bin, args, cwd, 3_000);
  if (res.error || res.status !== 0) return undefined;
  return `${res.stdout}\n${res.stderr}`.split(/\r?\n/).map(s => s.trim()).find(Boolean);
}

function detectClipboardCommand(): string | undefined {
  const candidates = process.platform === 'win32'
    ? ['powershell.exe', 'pwsh.exe', 'clip.exe']
    : process.platform === 'darwin'
      ? ['pbcopy']
      : ['wl-copy', 'xclip', 'xsel'];
  for (const cmd of candidates) {
    const found = Bun.which(cmd);
    if (found) return found;
  }
  return undefined;
}

function detectClipboardPasteCommand(): string | undefined {
  const candidates = process.platform === 'win32'
    ? ['powershell.exe', 'pwsh.exe']
    : process.platform === 'darwin'
      ? ['pngpaste', 'osascript']
      : process.env.WAYLAND_DISPLAY
        ? ['wl-paste', 'xclip', 'powershell.exe']
        : ['xclip', 'wl-paste', 'powershell.exe'];
  for (const cmd of candidates) {
    const found = Bun.which(cmd);
    if (found) return found;
  }
  return undefined;
}

function inspectEntrypointLink(): { path: string; target?: string; valid: boolean } | undefined {
  const entry = process.argv[1];
  if (!entry) return undefined;
  try {
    const st = lstatSync(entry);
    if (!st.isSymbolicLink()) return undefined;
    const rawTarget = readlinkSync(entry);
    const resolved = isAbsolute(rawTarget) ? rawTarget : resolve(dirname(entry), rawTarget);
    return { path: entry, target: resolved, valid: existsSync(resolved) };
  } catch {
    return undefined;
  }
}

function inspectTernIntegration(): {
  configDir: string;
  bridgePluginInstalled: boolean;
  bridgePluginPath: string;
  agentCommand?: string;
} {
  const configDir = defaultTernConfigDir();
  const bridgePluginPath = join(configDir, 'plugins', 'agy-tern-bridge', 'plugin.toml');
  const bridgePluginInstalled = existsSync(bridgePluginPath);
  let agentCommand: string | undefined;
  try {
    const settingsPath = join(configDir, 'settings.json');
    if (existsSync(settingsPath)) {
      const parsed = JSON.parse(readFileSync(settingsPath, 'utf8')) as Record<string, unknown>;
      if (typeof parsed.agent_command === 'string' && parsed.agent_command.trim()) {
        agentCommand = parsed.agent_command.trim();
      }
    }
  } catch {
    // Ignore malformed Tern settings safely.
  }
  return {
    configDir,
    bridgePluginInstalled,
    bridgePluginPath,
    ...(agentCommand ? { agentCommand } : {}),
  };
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(CLI_HELP);
    return;
  }
  if (parsed.version) {
    const { CURRENT_VERSION } = await import('./updater');
    console.log(`agy-tern ${CURRENT_VERSION}`);
    return;
  }
  if (parsed.update) {
    const { runSelfUpdate } = await import('./updater');
    await runSelfUpdate(parsed.update);
    return;
  }

  const executable = Bun.which(parsed.agy ?? 'agy');
  if (!executable) throw new Error('Official agy executable not found. Install Antigravity CLI or pass --agy /path/to/agy.');

  const runOfficialAgyInteractive = async (args: readonly string[]): Promise<number> => {
    const spec = buildSpawnSpec(executable, args);
    const child = spawn(spec.command, spec.args, {
      cwd: parsed.cwd,
      stdio: 'inherit',
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
    });
    const forwardInterrupt = (): void => { child.kill('SIGINT'); };
    const forwardTerminate = (): void => { child.kill('SIGTERM'); };
    process.on('SIGINT', forwardInterrupt);
    process.on('SIGTERM', forwardTerminate);
    try {
      const done = Promise.withResolvers<number>();
      child.once('error', done.reject);
      child.once('exit', (code, signal) => done.resolve(code ?? (signal === 'SIGINT' ? 130 : 1)));
      return await done.promise;
    } finally {
      process.off('SIGINT', forwardInterrupt);
      process.off('SIGTERM', forwardTerminate);
    }
  };

  if (parsed.passthroughAgyArgs) {
    process.exitCode = await runOfficialAgyInteractive(parsed.passthroughAgyArgs);
    return;
  }

  if (parsed.doctor) {
    const ternPath = Bun.which('tern');
    const [result, agyVersion, ternVersion] = await Promise.all([
      runProbe(executable, ['help', 'acp'], parsed.cwd, 10_000),
      probeVersionLine(executable, ['--version'], parsed.cwd),
      ternPath ? probeVersionLine(ternPath, ['--version'], parsed.cwd) : Promise.resolve(undefined),
    ]);
    if (result.error) throw result.error;
    const help = result.stdout + result.stderr;
    if (result.status !== 0 || !help.includes('--sandbox') || !help.includes('--stdio')) {
      throw new Error('This agy does not advertise the required ACP stdio and sandbox options. Update the official Antigravity CLI.');
    }
    const clipboard = detectClipboardCommand();
    const clipboardPaste = detectClipboardPasteCommand();
    const symlink = inspectEntrypointLink();
    const ternIntegration = inspectTernIntegration();
    const report = {
      bun: Bun.version,
      agy: executable,
      ...(agyVersion ? { agyVersion } : {}),
      acpOptions: ['--stdio', '--sandbox'],
      tern: ternPath ?? null,
      ...(ternVersion ? { ternVersion } : {}),
      ternBridgePlugin: ternIntegration.bridgePluginInstalled ? ternIntegration.bridgePluginPath : null,
      ...(ternIntegration.agentCommand ? { ternAgentCommand: ternIntegration.agentCommand } : {}),
      clipboard: clipboard ?? null,
      clipboardPaste: clipboardPaste ?? null,
      ...(symlink ? { launcherSymlink: symlink } : {}),
      workspace: parsed.cwd,
      unverified: ['authentication', 'os_sandbox_enforcement'],
    };
    if (parsed.doctorJson) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log([
      `Bun: ${report.bun}`,
      `agy: ${report.agy}${agyVersion ? ` (${agyVersion})` : ''}`,
      'ACP: stdio and sandbox options available',
      `Tern: ${ternPath ? `${ternPath}${ternVersion ? ` (${ternVersion})` : ''}` : 'not on PATH (official agy fallback available)'}`,
      `Tern bridge plugin: ${ternIntegration.bridgePluginInstalled ? `installed (${ternIntegration.bridgePluginPath})` : `not installed (optional; install via ${process.platform === 'win32' ? 'scripts/install.ps1' : './scripts/install.sh'})`}`,
      ...(ternIntegration.agentCommand ? [`Tern agent_command: ${ternIntegration.agentCommand}`] : []),
      `Clipboard copy: ${clipboard ?? (process.platform === 'win32' ? 'not found (powershell.exe or clip.exe required)' : 'not found (install wl-copy, xclip, or xsel)')}`,
      `Clipboard image paste: ${clipboardPaste ?? (process.platform === 'win32' ? 'not found (powershell.exe or pwsh.exe required)' : process.platform === 'darwin' ? 'not found (install pngpaste or ensure osascript is available)' : process.env.WAYLAND_DISPLAY ? 'not found (install wl-clipboard: sudo dnf install wl-clipboard / sudo apt install wl-clipboard)' : 'not found (install xclip: sudo dnf install xclip / sudo apt install xclip)')}`,
      ...(symlink ? [`Launcher: ${symlink.path} -> ${symlink.target} (${symlink.valid ? 'ok' : 'broken'})`] : []),
      `Workspace: ${report.workspace}`,
      'Authentication and OS sandbox enforcement: not checked',
    ].join('\n'));
    return;
  }

  const profileStore = new WorkspaceProfilesStore();
  const savedWorkspaceProfile = profileStore.getSync(parsed.cwd);
  const effectiveParsed = mergeLaunchWithWorkspaceProfile(
    parsed,
    savedWorkspaceProfile,
    dir => statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false,
  );

  const initialConfig = {
    ...(effectiveParsed.model ? { model: effectiveParsed.model } : {}),
    ...(effectiveParsed.mode ? { mode: effectiveParsed.mode } : {}),
    ...(effectiveParsed.thinking ? { thinking: effectiveParsed.thinking } : {}),
  };
  let launch: ChatLaunchState | undefined = (
    effectiveParsed.continueLast || effectiveParsed.conversationId || effectiveParsed.initialPrompt || effectiveParsed.maxFps !== undefined || effectiveParsed.motion !== undefined || effectiveParsed.surfaceMode !== undefined
  ) ? {
    ...(effectiveParsed.continueLast ? { continueLast: true } : {}),
    ...(effectiveParsed.conversationId ? { conversationId: effectiveParsed.conversationId } : {}),
    ...(effectiveParsed.initialPrompt ? { initialPrompt: effectiveParsed.initialPrompt } : {}),
    ...(effectiveParsed.maxFps !== undefined ? { maxFps: effectiveParsed.maxFps } : {}),
    ...(effectiveParsed.motion !== undefined ? { motion: effectiveParsed.motion } : {}),
    ...(effectiveParsed.surfaceMode !== undefined ? { surfaceMode: effectiveParsed.surfaceMode } : {}),
  } : undefined;
  const { runNativeChat } = await import('./ui');
  while (true) {
    const result = await runNativeChat({
      cwd: effectiveParsed.cwd,
      executable,
      ...(effectiveParsed.additionalDirectories.length ? { additionalDirectories: effectiveParsed.additionalDirectories } : {}),
      ...(effectiveParsed.agentName ? { agentName: effectiveParsed.agentName } : {}),
      ...(effectiveParsed.appendSystemPrompt !== undefined ? { appendSystemPrompt: effectiveParsed.appendSystemPrompt } : {}),
      ...(effectiveParsed.logFile ? { logFile: effectiveParsed.logFile } : {}),
      ...(Object.keys(initialConfig).length ? { initialConfig } : {}),
    }, launch);
    if (result.kind === 'unavailable') break;
    if (result.kind === 'quit') {
      if (result.returnToShell && shouldDropToShellOnQuit()) {
        process.exitCode = undefined;
        process.exitCode = await spawnInteractiveShell(effectiveParsed.cwd);
      }
      return;
    }
    if (result.kind === 'handoff') {
      const handoffArgs = [
        '--sandbox',
        ...parsed.additionalDirectories.flatMap(dir => ['--add-dir', dir]),
        ...(parsed.agentName ? ['--agent', parsed.agentName] : []),
        ...(result.previousSessionId ? ['--conversation', result.previousSessionId] : []),
      ];
      console.error(`\n[agy-tern] ${result.reason}. Exit official agy (/exit or Ctrl+C) to return to agy-tern.\n`);
      await runOfficialAgyInteractive(handoffArgs);
      process.exitCode = undefined;
      launch = {
        draft: result.draft,
        ...(result.previousSessionId ? { previousSessionId: result.previousSessionId, conversationId: result.previousSessionId } : {}),
        ...(result.returnPanel ? { openPanel: result.returnPanel } : {}),
        ...(parsed.maxFps !== undefined ? { maxFps: parsed.maxFps } : {}),
        ...(parsed.motion !== undefined ? { motion: parsed.motion } : {}),
        notice: { text: 'Returned from official agy CLI; refreshed session.', error: false },
      };
      continue;
    }
    const { runTerminalLogin } = await import('./auth');
    const login = await runTerminalLogin({ cwd: parsed.cwd, executable }, result.method);
    if (login.status === 'terminated') {
      process.exitCode = login.signal === 'SIGTERM' ? 143 : 129;
      return;
    }
    process.exitCode = undefined;
    launch = {
      draft: result.draft,
      ...(result.previousSessionId ? { previousSessionId: result.previousSessionId } : {}),
      ...(parsed.maxFps !== undefined ? { maxFps: parsed.maxFps } : {}),
      ...(parsed.motion !== undefined ? { motion: parsed.motion } : {}),
      notice: {
        text: login.status === 'success'
          ? 'Official terminal login exited successfully. Starting a fresh connection; account identity and access are not verified.'
          : login.status === 'cancelled' ? 'Terminal login cancelled.' : `Terminal login failed: ${login.message}`,
        error: login.status !== 'success',
      },
      openAccount: login.status !== 'success',
    };
  }

  console.error('Tern Surface Protocol unavailable; opening the official agy UI.');
  process.exitCode = await runOfficialAgyInteractive(buildFallbackAgyArgs(parsed));
}

main().catch(error => {
  console.error(`agy-tern: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
