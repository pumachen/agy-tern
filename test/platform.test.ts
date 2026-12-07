import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  buildSpawnSpec,
  defaultAgyTernBinDir,
  defaultAgyTernDataDir,
  defaultAgyTernStateDir,
  defaultTernConfigDir,
  isInteractiveShellName,
  quoteWindowsCmdArg,
  resolveInteractiveShell,
  shouldDropToShellOnQuit,
} from '../src/platform';

describe('platform helpers and shell handoff', () => {
  test('recognizes POSIX and Windows interactive shell executable names', () => {
    for (const shellName of [
      'zsh',
      '-zsh',
      '/bin/bash',
      '/usr/local/bin/fish',
      'nu',
      'pwsh.exe',
      'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      'cmd.exe',
    ]) {
      expect(isInteractiveShellName(shellName)).toBe(true);
    }

    for (const nonShell of ['tern', 'tern-daemon', 'bun', 'node', 'agy-tern', 'init', '', undefined]) {
      expect(isInteractiveShellName(nonShell)).toBe(false);
    }
  });

  test('determines whether quitting should drop to an interactive shell', () => {
    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: 'tern',
      env: {},
    })).toBe(true);

    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: 'zsh',
      env: {},
    })).toBe(false);

    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: 'pwsh.exe',
      platform: 'win32',
      env: {},
    })).toBe(false);

    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: 'tern',
      env: { AGY_TERN_NO_SHELL_FALLBACK: '1' },
    })).toBe(false);

    expect(shouldDropToShellOnQuit({
      stdinTTY: false,
      stdoutTTY: true,
      parentName: 'tern',
      env: {},
    })).toBe(false);

    // Fallback heuristics when parent process name cannot be queried.
    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: undefined,
      platform: 'linux',
      env: { TERN_PANE: '1' },
    })).toBe(true);

    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: undefined,
      platform: 'linux',
      env: { TERN_PANE: '1', SHLVL: '1' },
    })).toBe(false);

    expect(shouldDropToShellOnQuit({
      stdinTTY: true,
      stdoutTTY: true,
      parentName: undefined,
      platform: 'win32',
      env: { TERN_PANE: '4' },
    })).toBe(true);
  });

  test('resolves preferred interactive shells across Windows and POSIX', () => {
    expect(resolveInteractiveShell({
      platform: 'win32',
      which: cmd => (cmd === 'pwsh.exe' ? 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' : null),
      env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    })).toEqual({
      command: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      args: ['-NoLogo'],
    });

    expect(resolveInteractiveShell({
      platform: 'win32',
      which: cmd => (cmd === 'powershell.exe' ? 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' : null),
      env: {},
    })).toEqual({
      command: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      args: ['-NoLogo'],
    });

    expect(resolveInteractiveShell({
      platform: 'win32',
      which: () => null,
      env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    })).toEqual({
      command: 'C:\\Windows\\System32\\cmd.exe',
      args: [],
    });

    expect(resolveInteractiveShell({
      platform: 'linux',
      env: { SHELL: '/usr/bin/zsh' },
      fileExists: path => path === '/usr/bin/zsh',
    })).toEqual({
      command: '/usr/bin/zsh',
      args: [],
    });

    expect(resolveInteractiveShell({
      platform: 'linux',
      env: { SHELL: '/nonexistent/shell' },
      which: () => null,
      fileExists: () => false,
    })).toEqual({
      command: '/bin/sh',
      args: [],
    });
  });

  test('quotes Windows .cmd/.bat spawns without altering native .exe or POSIX spawns', () => {
    expect(quoteWindowsCmdArg('plain-arg')).toBe('plain-arg');
    expect(quoteWindowsCmdArg('hello world & test')).toBe('"hello world & test"');
    expect(quoteWindowsCmdArg('say "hi"')).toBe('"say ""hi"""');
    expect(quoteWindowsCmdArg('x" & calc')).toBe('"x"" & calc"');
    expect(quoteWindowsCmdArg('a\\" & whoami')).toBe('"a\\\\"" & whoami"');
    expect(quoteWindowsCmdArg('%PATH%')).toBe('^%"PATH"^%');
    expect(quoteWindowsCmdArg('50% off')).toBe('"50"^%" off"');

    expect(() => buildSpawnSpec('C:\\evil&calc.cmd', ['acp'], {
      platform: 'win32',
    })).toThrow('Unsafe Windows batch executable path rejected');

    const cmdSpec = buildSpawnSpec('C:\\Users\\alice\\AppData\\Roaming\\npm\\agy.cmd', ['acp', '--sandbox'], {
      platform: 'win32',
      comSpec: 'C:\\Windows\\System32\\cmd.exe',
    });
    expect(cmdSpec.command).toBe('C:\\Windows\\System32\\cmd.exe');
    expect(cmdSpec.windowsVerbatimArguments).toBe(true);
    expect(cmdSpec.args).toEqual([
      '/d',
      '/s',
      '/c',
      '"C:\\Users\\alice\\AppData\\Roaming\\npm\\agy.cmd acp --sandbox"',
    ]);

    const exeSpec = buildSpawnSpec('C:\\Program Files\\Antigravity\\agy.exe', ['acp', '--sandbox'], {
      platform: 'win32',
    });
    expect(exeSpec).toEqual({
      command: 'C:\\Program Files\\Antigravity\\agy.exe',
      args: ['acp', '--sandbox'],
      windowsVerbatimArguments: false,
    });

    const posixSpec = buildSpawnSpec('/usr/local/bin/agy', ['acp', '--sandbox'], {
      platform: 'linux',
    });
    expect(posixSpec).toEqual({
      command: '/usr/local/bin/agy',
      args: ['acp', '--sandbox'],
      windowsVerbatimArguments: false,
    });
  });

  test('resolves Tern config and agy-tern state/data/bin directories across OSes', () => {
    expect(defaultTernConfigDir('linux', {}, '/home/alice')).toBe('/home/alice/.config/tern');
    expect(defaultTernConfigDir('linux', { XDG_CONFIG_HOME: '/tmp/cfg' }, '/home/alice')).toBe('/tmp/cfg/tern');
    expect(defaultTernConfigDir('darwin', {}, '/Users/alice')).toBe('/Users/alice/Library/Application Support/Tern');
    expect(defaultTernConfigDir('win32', { APPDATA: 'C:\\Users\\alice\\AppData\\Roaming' }, 'C:\\Users\\alice'))
      .toBe('C:\\Users\\alice\\AppData\\Roaming\\Tern');
    expect(defaultTernConfigDir('win32', { TERN_CONFIG_DIR: 'C:\\custom\\tern', APPDATA: 'C:\\Users\\alice\\AppData\\Roaming' }, 'C:\\Users\\alice'))
      .toBe('C:\\custom\\tern');

    expect(defaultAgyTernStateDir('linux', {}, '/home/alice')).toBe('/home/alice/.local/state/agy-tern');
    expect(defaultAgyTernStateDir('win32', { LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' }, 'C:\\Users\\alice'))
      .toBe('C:\\Users\\alice\\AppData\\Local\\agy-tern\\state');
    expect(defaultAgyTernStateDir('win32', { XDG_STATE_HOME: 'C:\\xdg-state', LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' }, 'C:\\Users\\alice'))
      .toBe('C:\\xdg-state\\agy-tern');

    expect(defaultAgyTernDataDir('linux', {}, '/home/alice')).toBe('/home/alice/.local/share/agy-tern');
    expect(defaultAgyTernDataDir('win32', { LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' }, 'C:\\Users\\alice'))
      .toBe('C:\\Users\\alice\\AppData\\Local\\agy-tern\\data');

    expect(defaultAgyTernBinDir('linux', {}, '/home/alice')).toBe('/home/alice/.local/bin');
    expect(defaultAgyTernBinDir('win32', { LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' }, 'C:\\Users\\alice'))
      .toBe('C:\\Users\\alice\\AppData\\Local\\agy-tern\\bin');

    if (process.platform === 'win32') {
      const dir = mkdtempSync(join(tmpdir(), 'agy-tern-cmd-'));
      try {
        const cmdPath = join(dir, 'echo-shim.cmd');
        writeFileSync(cmdPath, '@echo off\r\necho ARGS=%*\r\n', 'utf8');
        const spec = buildSpawnSpec(cmdPath, ['acp', 'hello world']);
        const res = spawnSync(spec.command, spec.args, {
          encoding: 'utf8',
          windowsVerbatimArguments: spec.windowsVerbatimArguments,
          windowsHide: true,
        });
        expect(res.status).toBe(0);
        expect(res.stdout).toContain('ARGS=acp "hello world"');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
