import { afterEach, describe, expect, test } from 'bun:test';
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  CURRENT_VERSION,
  checkForUpdatePassive,
  compareSemver,
  detectInstallLocation,
  extractTagFromReleaseUrl,
  linkLauncher,
  normalizeTag,
  parseSha256Sums,
  resolveLatestTag,
  runSelfUpdate,
  sha256Hex,
  validateGithubRepo,
  validateTarPaths,
  validateTarVerboseListing,
  type FetchLike,
} from '../src/updater';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'agy-tern-updater-')));
  tempDirs.push(dir);
  return dir;
}

async function makeReleaseTarball(versionTag: string): Promise<{ archiveBytes: Uint8Array; sumsText: string; archiveName: string }> {
  const root = makeTempDir();
  const folderName = `agy-tern-${versionTag}`;
  const pkgDir = join(root, folderName);
  mkdirSync(join(pkgDir, 'dist'), { recursive: true });
  mkdirSync(join(pkgDir, 'tern-plugin', 'agy-tern-bridge'), { recursive: true });
  writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: 'agy-tern', version: versionTag.replace(/^v/, '') }));
  writeFileSync(join(pkgDir, 'dist', 'cli.js'), `#!/usr/bin/env bun\nconsole.log('${versionTag}');\n`);
  writeFileSync(join(pkgDir, 'tern-plugin', 'agy-tern-bridge', 'plugin.toml'), `version = "${versionTag.replace(/^v/, '')}"\n`);
  writeFileSync(join(pkgDir, 'tern-plugin', 'agy-tern-bridge', 'window.luau'), '-- updated window bridge\n');
  writeFileSync(join(pkgDir, 'tern-plugin', 'agy-tern-bridge', 'host.luau'), '-- updated host bridge\n');

  const archiveName = `agy-tern-${versionTag}.tar.gz`;
  const archivePath = join(root, archiveName);
  await execFileAsync('tar', ['-czf', archivePath, '-C', root, folderName], { windowsHide: true });
  const archiveBytes = new Uint8Array(readFileSync(archivePath));
  const digest = sha256Hex(archiveBytes);
  return { archiveBytes, sumsText: `${digest}  ${archiveName}\n`, archiveName };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('updater', () => {
  test('normalizes and compares semver tags including prereleases', () => {
    expect(normalizeTag('0.2.0')).toBe('v0.2.0');
    expect(normalizeTag('v0.2.1-rc.1')).toBe('v0.2.1-rc.1');
    expect(() => normalizeTag('not-a-version')).toThrow('Invalid release version/tag');

    expect(compareSemver('0.1.0', 'v0.1.0')).toBe(0);
    expect(compareSemver('v0.2.0', 'v0.1.9')).toBe(1);
    expect(compareSemver('v0.1.0', 'v0.2.0')).toBe(-1);
    expect(compareSemver('v0.2.0-rc.1', 'v0.2.0')).toBe(-1);
    expect(compareSemver('v0.2.0', 'v0.2.0-rc.1')).toBe(1);
  });

  test('extracts release tags and parses sha256 checksum manifests', () => {
    expect(extractTagFromReleaseUrl('https://github.com/pumachen/agy-tern/releases/tag/v0.2.0')).toBe('v0.2.0');
    expect(extractTagFromReleaseUrl('https://github.com/pumachen/agy-tern/releases/tag/0.3.1?foo=bar')).toBe('v0.3.1');
    expect(extractTagFromReleaseUrl('https://github.com/pumachen/agy-tern/releases')).toBeUndefined();

    const manifest = [
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  other.tar.gz',
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb *dist/agy-tern-v0.2.0.tar.gz',
    ].join('\n');
    expect(parseSha256Sums(manifest, 'agy-tern-v0.2.0.tar.gz')).toBe('b'.repeat(64));
    expect(parseSha256Sums(manifest, 'missing.tar.gz')).toBeUndefined();
  });

  test('detects git vs standalone release installs even across symlinks', () => {
    const base = makeTempDir();
    const gitRoot = join(base, 'repo');
    mkdirSync(join(gitRoot, '.git'), { recursive: true });
    mkdirSync(join(gitRoot, 'dist'), { recursive: true });
    writeFileSync(join(gitRoot, 'package.json'), '{"name":"agy-tern"}');
    writeFileSync(join(gitRoot, 'dist', 'cli.js'), '');
    expect(detectInstallLocation(join(gitRoot, 'dist', 'cli.js'), join(base, 'data'))).toEqual({ kind: 'git', rootDir: gitRoot });

    const relRoot = join(base, 'data', 'current');
    mkdirSync(join(relRoot, 'dist'), { recursive: true });
    writeFileSync(join(relRoot, 'package.json'), '{"name":"agy-tern"}');
    writeFileSync(join(relRoot, 'dist', 'cli.js'), '');
    expect(detectInstallLocation(join(relRoot, 'dist', 'cli.js'), join(base, 'data'))).toEqual({
      kind: 'release',
      rootDir: relRoot,
      dataDir: join(base, 'data'),
    });

    if (process.platform !== 'win32') {
      const gitLink = join(base, 'bin-git');
      symlinkSync(join(gitRoot, 'dist', 'cli.js'), gitLink);
      expect(detectInstallLocation(gitLink, join(base, 'data'))).toEqual({ kind: 'git', rootDir: gitRoot });

      const relLink = join(base, 'bin-rel');
      symlinkSync(join(relRoot, 'dist', 'cli.js'), relLink);
      expect(detectInstallLocation(relLink, join(base, 'data'))).toEqual({
        kind: 'release',
        rootDir: relRoot,
        dataDir: join(base, 'data'),
      });
    }
  });

  test('resolves latest release tag via redirect URL and falls back to REST API', async () => {
    const redirectFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      expect(url).toContain('/releases/latest');
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        url: 'https://github.com/pumachen/agy-tern/releases/tag/v0.2.5',
      } as Response;
    }) as FetchLike;

    expect(await resolveLatestTag({ fetchFn: redirectFetch })).toBe('v0.2.5');

    let calls = 0;
    const apiFallbackFetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url: 'https://github.com/pumachen/agy-tern/releases',
        } as Response;
      }
      return new Response(JSON.stringify({ tag_name: 'v0.3.0' }), { status: 200 });
    }) as FetchLike;

    expect(await resolveLatestTag({ fetchFn: apiFallbackFetch })).toBe('v0.3.0');
  });

  test('runs release self-update with SHA-256 check, atomic swap, and rejects bad digests', async () => {
    const base = makeTempDir();
    const dataDir = join(base, 'share', 'agy-tern');
    const binDir = join(base, 'bin');
    const currentDir = join(dataDir, 'current');
    mkdirSync(join(currentDir, 'dist'), { recursive: true });
    writeFileSync(join(currentDir, 'package.json'), JSON.stringify({ name: 'agy-tern', version: CURRENT_VERSION }));
    writeFileSync(join(currentDir, 'dist', 'cli.js'), 'console.log("old");\n');

    const { archiveBytes, sumsText, archiveName } = await makeReleaseTarball('v9.9.9');
    const goodFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'HEAD' || url.endsWith('/releases/latest')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url: 'https://github.com/pumachen/agy-tern/releases/tag/v9.9.9',
        } as Response;
      }
      if (url.endsWith(`/${archiveName}`)) {
        return new Response(Buffer.from(archiveBytes), { status: 200 });
      }
      if (url.endsWith('/SHA256SUMS.txt')) {
        return new Response(sumsText, { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }) as FetchLike;

    const logs: string[] = [];
    const checkResult = await runSelfUpdate({
      checkOnly: true,
      entryPath: join(currentDir, 'dist', 'cli.js'),
      dataDir,
      binDir,
      fetchFn: goodFetch,
      log: line => logs.push(line),
    });
    expect(checkResult).toEqual({
      updated: false,
      fromVersion: normalizeTag(CURRENT_VERSION),
      toVersion: 'v9.9.9',
      mode: 'release',
    });
    expect(logs.some(line => line.includes('Update available'))).toBe(true);

    const badFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/SHA256SUMS.txt')) {
        return new Response(`${'0'.repeat(64)}  ${archiveName}\n`, { status: 200 });
      }
      return goodFetch(input, init);
    }) as FetchLike;

    await expect(runSelfUpdate({
      entryPath: join(currentDir, 'dist', 'cli.js'),
      dataDir,
      binDir,
      fetchFn: badFetch,
      log: () => {},
    })).rejects.toThrow('Checksum verification failed');
    // Failed checksum leaves existing installation untouched.
    expect(readFileSync(join(currentDir, 'dist', 'cli.js'), 'utf8')).toContain('old');

    const ternConfigDir = join(base, 'tern-cfg');
    const pluginDir = join(ternConfigDir, 'plugins', 'agy-tern-bridge');
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(join(pluginDir, 'plugin.toml'), 'version = "0.0.1"\n');

    const updateLogs: string[] = [];
    const updateResult = await runSelfUpdate({
      entryPath: join(currentDir, 'dist', 'cli.js'),
      dataDir,
      binDir,
      ternConfigDir,
      fetchFn: goodFetch,
      log: line => updateLogs.push(line),
    });
    expect(updateResult).toEqual({
      updated: true,
      fromVersion: normalizeTag(CURRENT_VERSION),
      toVersion: 'v9.9.9',
      mode: 'release',
    });
    expect(readFileSync(join(currentDir, 'dist', 'cli.js'), 'utf8')).toContain('v9.9.9');
    expect(readFileSync(join(pluginDir, 'plugin.toml'), 'utf8')).toContain('9.9.9');
    expect(existsSync(join(pluginDir, 'window.luau'))).toBe(true);
    expect(existsSync(join(pluginDir, 'host.luau'))).toBe(true);
    if (process.platform === 'win32') {
      const shim = join(binDir, 'agy-tern.cmd');
      expect(existsSync(shim)).toBe(true);
      expect(readFileSync(shim, 'utf8')).toContain(`bun "${join(currentDir, 'dist', 'cli.js')}" %*`);
    } else {
      const launcher = join(binDir, 'agy-tern');
      expect(lstatSync(launcher).isSymbolicLink()).toBe(true);
      expect(readlinkSync(launcher)).toBe(join(currentDir, 'dist', 'cli.js'));
    }
    expect(existsSync(join(dataDir, 'current', 'package.json'))).toBe(true);
  });

  test('caches passive startup update checks for 24h and respects opt-out env vars', async () => {
    const dir = makeTempDir();
    const cachePath = join(dir, 'state', 'update-check.json');
    const prevCi = process.env.CI;
    const prevNoCheck = process.env.AGY_TERN_NO_UPDATE_CHECK;
    delete process.env.CI;
    delete process.env.AGY_TERN_NO_UPDATE_CHECK;

    try {
      let fetchCalls = 0;
      const mockFetch: FetchLike = async () => {
        fetchCalls += 1;
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          url: 'https://github.com/pumachen/agy-tern/releases/tag/v9.9.9',
        } as Response;
      };

      const t0 = 1_700_000_000_000;
      const first = await checkForUpdatePassive({ cachePath, now: t0, fetchFn: mockFetch });
      expect(first).toEqual({
        currentVersion: normalizeTag(CURRENT_VERSION),
        latestTag: 'v9.9.9',
        updateAvailable: true,
      });
      expect(fetchCalls).toBe(1);

      // Within 24h TTL uses cache and avoids remote request.
      const cached = await checkForUpdatePassive({ cachePath, now: t0 + 60_000, fetchFn: mockFetch });
      expect(cached?.latestTag).toBe('v9.9.9');
      expect(fetchCalls).toBe(1);

      // Past 24h TTL refreshes remote check.
      const refreshed = await checkForUpdatePassive({ cachePath, now: t0 + 25 * 60 * 60 * 1000, fetchFn: mockFetch });
      expect(refreshed?.latestTag).toBe('v9.9.9');
      expect(fetchCalls).toBe(2);

      process.env.AGY_TERN_NO_UPDATE_CHECK = '1';
      expect(await checkForUpdatePassive({ cachePath, now: t0 + 50 * 60 * 60 * 1000, fetchFn: mockFetch })).toBeUndefined();
      expect(fetchCalls).toBe(2);
    } finally {
      if (prevCi === undefined) delete process.env.CI;
      else process.env.CI = prevCi;
      if (prevNoCheck === undefined) delete process.env.AGY_TERN_NO_UPDATE_CHECK;
      else process.env.AGY_TERN_NO_UPDATE_CHECK = prevNoCheck;
    }
  });

  test('validates GitHub repo identifiers and rejects unsafe tar archives (Tar Slip / symlinks)', async () => {
    expect(validateGithubRepo('pumachen/agy-tern')).toBe('pumachen/agy-tern');
    expect(() => validateGithubRepo('../evil/repo')).toThrow('Invalid GitHub repository');
    expect(() => validateGithubRepo('owner/repo/extra')).toThrow('Invalid GitHub repository');
    expect(() => validateGithubRepo('owner/..')).toThrow('Invalid GitHub repository');
    await expect(resolveLatestTag({ repo: 'bad repo/name' })).rejects.toThrow('Invalid GitHub repository');

    expect(() => validateTarPaths('agy-tern-v1.0.0/dist/cli.js\n')).not.toThrow();
    expect(() => validateTarPaths('/etc/passwd\n')).toThrow('Unsafe archive entry path');
    expect(() => validateTarPaths('C:/Windows/evil.js\n')).toThrow('Unsafe archive entry path');
    expect(() => validateTarPaths('agy-tern/../../outside.js\n')).toThrow('Unsafe archive path traversal');
    expect(() => validateTarVerboseListing('drwxr-xr-x 0 user staff 0 Jan 1 00:00 agy-tern/\n-rw-r--r-- 0 user staff 10 Jan 1 00:00 agy-tern/cli.js\n')).not.toThrow();
    expect(() => validateTarVerboseListing('lrwxr-xr-x 0 user staff 0 Jan 1 00:00 agy-tern/link -> /etc/passwd\n')).toThrow('Unsafe archive entry type');

    // End-to-end check: archive containing a symlink is rejected before extraction.
    if (process.platform !== 'win32') {
      const base = makeTempDir();
      const dataDir = join(base, 'share', 'agy-tern');
      const binDir = join(base, 'bin');
      const currentDir = join(dataDir, 'current');
      mkdirSync(join(currentDir, 'dist'), { recursive: true });
      writeFileSync(join(currentDir, 'package.json'), JSON.stringify({ name: 'agy-tern', version: CURRENT_VERSION }));
      writeFileSync(join(currentDir, 'dist', 'cli.js'), 'console.log("old");\n');

      const srcRoot = makeTempDir();
      const pkgDir = join(srcRoot, 'agy-tern-v9.9.8');
      mkdirSync(join(pkgDir, 'dist'), { recursive: true });
      writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: 'agy-tern', version: '9.9.8' }));
      writeFileSync(join(pkgDir, 'dist', 'cli.js'), 'console.log("evil");\n');
      symlinkSync('/etc/passwd', join(pkgDir, 'escape-link'));
      const archiveName = 'agy-tern-v9.9.8.tar.gz';
      const archivePath = join(srcRoot, archiveName);
      await execFileAsync('tar', ['-czf', archivePath, '-C', srcRoot, 'agy-tern-v9.9.8']);
      const archiveBytes = new Uint8Array(readFileSync(archivePath));
      const sumsText = `${sha256Hex(archiveBytes)}  ${archiveName}\n`;

      const symlinkFetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith(`/${archiveName}`)) return new Response(Buffer.from(archiveBytes), { status: 200 });
        if (url.endsWith('/SHA256SUMS.txt')) return new Response(sumsText, { status: 200 });
        return new Response('Not Found', { status: 404 });
      }) as FetchLike;

      await expect(runSelfUpdate({
        targetVersion: 'v9.9.8',
        entryPath: join(currentDir, 'dist', 'cli.js'),
        dataDir,
        binDir,
        fetchFn: symlinkFetch,
        log: () => {},
      })).rejects.toThrow('Unsafe archive entry type');
      expect(readFileSync(join(currentDir, 'dist', 'cli.js'), 'utf8')).toContain('old');
    }
  });

  test('writes and updates Windows .cmd launcher shims safely with --force checks', () => {
    const base = makeTempDir();
    const binDir = join(base, 'bin');
    const targetCli = 'C:\\Users\\alice\\AppData\\Local\\agy-tern\\data\\current\\dist\\cli.js';
    const shimPath = linkLauncher(targetCli, binDir, false, 'win32');
    expect(shimPath).toBe(join(binDir, 'agy-tern.cmd'));
    expect(readFileSync(shimPath, 'utf8')).toBe(`@echo off\r\nbun "${targetCli}" %*\r\n`);

    // Idempotent repeat call.
    expect(linkLauncher(targetCli, binDir, false, 'win32')).toBe(shimPath);

    // Unrelated batch file refuses overwrite without force.
    writeFileSync(shimPath, '@echo off\r\necho custom-tool\r\n', 'utf8');
    expect(() => linkLauncher(targetCli, binDir, false, 'win32')).toThrow('--force');

    // Overwrites when force is true.
    linkLauncher(targetCli, binDir, true, 'win32');
    expect(readFileSync(shimPath, 'utf8')).toBe(`@echo off\r\nbun "${targetCli}" %*\r\n`);

    // Escapes '%' in Windows .cmd shims and rejects CR/LF injection.
    const pctTarget = 'C:\\Users\\alice%OS%\\dist\\cli.js';
    linkLauncher(pctTarget, binDir, true, 'win32');
    expect(readFileSync(shimPath, 'utf8')).toBe('@echo off\r\nbun "C:\\Users\\alice%%OS%%\\dist\\cli.js" %*\r\n');
    expect(() => linkLauncher('C:\\bad\r\ncalc\\cli.js', binDir, true, 'win32')).toThrow('Unsafe newline');
  });
});
