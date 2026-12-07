import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildOrchestratorChoices,
  discoverAgyHooks,
  discoverAgySkills,
  formatOrchestratorModelLabel,
  formatOrchestratorSummary,
  isOrchestratorModelId,
  listSessionArtifacts,
  parseModelLabelAndEffort,
  readAgySettings,
  resolveSafeArtifactPath,
  resolveSafeSessionBrainDir,
  searchWorkspaceCode,
  updateAgySettings,
} from '../src/agy-settings';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'agy-settings-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('agy settings, orchestrator, skills, hooks, artifacts, and code search', () => {
  test('reads and atomically updates settings.json with 0600 permissions while preserving unknown keys', () => {
    const home = makeTempDir();
    const settingsPath = join(home, '.gemini', 'antigravity-cli', 'settings.json');
    expect(readAgySettings(settingsPath)).toEqual({});

    mkdirSync(join(home, '.gemini', 'antigravity-cli'), { recursive: true });
    writeFileSync(settingsPath, JSON.stringify({
      security: { folderTrust: { enabled: true } },
      customNote: 'keep-me',
      agentMode: 'plan',
    }), 'utf8');
    chmodSync(settingsPath, 0o644);

    const updated = updateAgySettings({
      orchestrator: {
        planner: 'Gemini 4 Neon (High)',
        executor: 'Claude Sonnet 5.5 (Medium)',
      },
      showThinking: true,
      colorScheme: 'dark',
    }, settingsPath);

    expect(updated).toEqual({
      orchestrator: {
        planner: 'Gemini 4 Neon (High)',
        executor: 'Claude Sonnet 5.5 (Medium)',
      },
      showThinking: true,
      colorScheme: 'dark',
      agentMode: 'plan',
    });

    const raw = JSON.parse(readFileSync(settingsPath, 'utf8')) as Record<string, unknown>;
    expect(raw.orchestrator).toEqual({
      planner: 'Gemini 4 Neon (High)',
      executor: 'Claude Sonnet 5.5 (Medium)',
    });
    expect(raw.security).toEqual({ folderTrust: { enabled: true } });
    expect(raw.customNote).toBe('keep-me');
    expect(statSync(settingsPath).mode & 0o777).toBe(0o600);

    const toggledOff = updateAgySettings({ showThinking: false, colorScheme: '' }, settingsPath);
    expect(toggledOff.showThinking).toBeUndefined();
    expect(toggledOff.colorScheme).toBeUndefined();
    expect(toggledOff.orchestrator).toEqual({
      planner: 'Gemini 4 Neon (High)',
      executor: 'Claude Sonnet 5.5 (Medium)',
    });
  });

  test('builds orchestrator choices from availableModels and formats concise summaries', () => {
    expect(isOrchestratorModelId('orchestrator-neon')).toBe(true);
    expect(isOrchestratorModelId('gemini-4-neon')).toBe(false);
    expect(parseModelLabelAndEffort('Gemini 4 Neon (xhigh)')).toEqual({ base: 'Gemini 4 Neon', effort: 'XHigh' });
    expect(formatOrchestratorModelLabel('Claude Sonnet 5.5', 'high')).toBe('Claude Sonnet 5.5 (High)');

    const choices = buildOrchestratorChoices([
      { modelId: 'orch-neon', name: 'Orchestrator (Gemini 4 Neon)' },
      { modelId: 'neon-low', name: 'Gemini 4 Neon (Low)' },
      { modelId: 'neon-high', name: 'Gemini 4 Neon (High)' },
      { modelId: 'hydrogen-med', name: 'Gemini 4 Hydrogen (Medium)' },
      { modelId: 'hydrogen-high', name: 'Gemini 4 Hydrogen (High)' },
    ]);
    expect(choices.planners.map(f => f.base)).toEqual(['Gemini 4 Neon']);
    expect(choices.planners[0]?.efforts).toEqual(['Low', 'High']);
    expect(choices.executors.map(f => f.base)).toEqual(['Gemini 4 Hydrogen', 'Gemini 4 Neon']);

    expect(formatOrchestratorSummary({
      planner: 'Gemini 4 Carbon (High)',
      executor: 'Claude Sonnet 5.5 (Medium)',
    })).toBe('Carbon (High) -> Sonnet 5.5 (Medium)');
  });

  test('discovers skills by precedence (workspace > global > plugin > builtin) and parses frontmatter', async () => {
    const home = makeTempDir();
    const repo = makeTempDir('agy-skill-repo-');
    const nested = join(repo, 'packages', 'web');
    mkdirSync(join(repo, '.git'), { recursive: true });
    mkdirSync(nested, { recursive: true });

    const writeSkill = (base: string, dirName: string, content: string) => {
      const dir = join(base, dirName);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'SKILL.md'), content, 'utf8');
    };

    writeSkill(join(repo, '.agents', 'skills'), 'code-review', '---\nname: code-review\ndescription: Workspace override review\n---\n');
    writeSkill(join(home, '.gemini', 'antigravity-cli', 'skills'), 'code-review', '---\nname: code-review\ndescription: Global shadowed review\n---\n');
    writeSkill(join(home, '.gemini', 'antigravity-cli', 'skills'), 'local-global', '---\nname: local-global\ndescription: |\n  Multi line\n  description text\n---\n');
    writeSkill(join(home, '.gemini', 'config', 'plugins', 'ux-ui', 'skills'), 'a11y-audit', '---\nname: a11y-audit\ndescription: WCAG audit\n---\n');
    writeSkill(join(home, '.gemini', 'antigravity-cli', 'builtin', 'skills'), 'run-workflow', '---\nname: run-workflow\ndescription: Workflow runner\n---\n');

    const skills = await discoverAgySkills(nested, [], home);
    const byName = new Map(skills.map(s => [s.name, s]));
    expect(byName.get('code-review')).toMatchObject({
      scope: 'workspace',
      description: 'Workspace override review',
    });
    expect(byName.get('local-global')).toMatchObject({
      scope: 'global',
      description: 'Multi line description text',
    });
    expect(byName.get('a11y-audit')).toMatchObject({
      scope: 'plugin',
      pluginName: 'ux-ui',
    });
    expect(byName.get('run-workflow')?.scope).toBe('builtin');
  });

  test('discovers workspace, global, and plugin hooks.json arrays accurately', async () => {
    const home = makeTempDir();
    const workspace = makeTempDir('agy-hooks-ws-');
    mkdirSync(join(workspace, '.git'), { recursive: true });
    mkdirSync(join(workspace, '.agents'), { recursive: true });
    mkdirSync(join(home, '.gemini', 'config', 'plugins', 'antislop', 'hooks'), { recursive: true });

    writeFileSync(join(workspace, '.agents', 'hooks.json'), JSON.stringify({
      hooks: {
        PreToolUse: [
          { matcher: 'Write|Edit', hooks: [{ type: 'command', command: 'bun run lint', timeout: 5 }] },
        ],
      },
    }), 'utf8');

    writeFileSync(join(home, '.gemini', 'config', 'plugins', 'antislop', 'hooks', 'hooks.json'), JSON.stringify({
      hooks: {
        Stop: [
          { hooks: [{ type: 'command', command: 'node check.js' }] },
        ],
      },
    }), 'utf8');

    const hooks = await discoverAgyHooks(workspace, [], home);
    expect(hooks).toHaveLength(2);
    expect(hooks[0]).toMatchObject({
      event: 'PreToolUse',
      matcher: 'Write|Edit',
      command: 'bun run lint',
      scope: 'workspace',
      timeout: 5,
    });
    expect(hooks[1]).toMatchObject({
      event: 'Stop',
      matcher: '*',
      command: 'node check.js',
      scope: 'plugin',
      pluginName: 'antislop',
    });
  });

  test('lists non-internal session artifacts sorted by mtime and classifies kinds', async () => {
    const brainRoot = makeTempDir('agy-brain-');
    const sessionDir = join(brainRoot, 'sess-xyz');
    mkdirSync(join(sessionDir, '.system_generated', 'logs'), { recursive: true });
    mkdirSync(join(sessionDir, 'scratch'), { recursive: true });

    writeFileSync(join(sessionDir, '.system_generated', 'logs', 'transcript.jsonl'), '{}\n', 'utf8');
    writeFileSync(join(sessionDir, 'implementation_plan.md'), '# Plan\n', 'utf8');
    writeFileSync(join(sessionDir, 'scratch', 'shot.png'), 'png', 'utf8');
    writeFileSync(join(sessionDir, 'notes.txt'), 'note', 'utf8');

    const artifacts = await listSessionArtifacts('sess-xyz', brainRoot);
    expect(artifacts.map(a => a.name).sort()).toEqual(['implementation_plan.md', 'notes.txt', 'scratch/shot.png']);
    expect(artifacts.find(a => a.name === 'implementation_plan.md')?.kind).toBe('markdown');
    expect(artifacts.find(a => a.name === 'scratch/shot.png')?.kind).toBe('image');
    expect(artifacts.find(a => a.name === 'notes.txt')?.kind).toBe('text');

    expect(resolveSafeSessionBrainDir('../escape', brainRoot)).toBeUndefined();
    expect(resolveSafeSessionBrainDir('a/b', brainRoot)).toBeUndefined();
    expect(resolveSafeSessionBrainDir('a\\b', brainRoot)).toBeUndefined();
    expect(await listSessionArtifacts('../escape', brainRoot)).toEqual([]);

    writeFileSync(join(sessionDir, 'oauth-token.json'), '{"secret":1}', 'utf8');
    writeFileSync(join(sessionDir, '.env.local'), 'KEY=1', 'utf8');
    const outsideDir = makeTempDir('agy-brain-outside-');
    writeFileSync(join(outsideDir, 'secret.md'), '# Secret\n', 'utf8');
    if (process.platform !== 'win32') {
      symlinkSync(outsideDir, join(brainRoot, 'sym-session'));
      expect(resolveSafeSessionBrainDir('sym-session', brainRoot)).toBeUndefined();
      expect(await listSessionArtifacts('sym-session', brainRoot)).toEqual([]);
      expect(resolveSafeArtifactPath('sess-xyz', join(outsideDir, 'secret.md'), brainRoot)).toBeUndefined();
    }
    expect(resolveSafeArtifactPath('sess-xyz', 'implementation_plan.md', brainRoot)).toBeTruthy();
    expect(resolveSafeArtifactPath('sess-xyz', '../outside.md', brainRoot)).toBeUndefined();
    expect(resolveSafeArtifactPath('sess-xyz', 'oauth-token.json', brainRoot)).toBeUndefined();
    expect(resolveSafeArtifactPath('sess-xyz', '.env.local', brainRoot)).toBeUndefined();
  });

  test('searches workspace code across root and additional directories with JS fallback support', async () => {
    const workspace = makeTempDir('agy-cs-ws-');
    const extraDir = makeTempDir('agy-cs-extra-');
    mkdirSync(join(workspace, 'src'), { recursive: true });
    mkdirSync(join(workspace, 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(join(workspace, 'src', 'index.ts'), 'export const targetToken = 42;\n', 'utf8');
    writeFileSync(join(workspace, 'node_modules', 'pkg', 'ignored.js'), 'const targetToken = 0;\n', 'utf8');
    writeFileSync(join(extraDir, 'shared.ts'), 'export function useTargetToken() {}\n', 'utf8');

    expect(await searchWorkspaceCode(workspace, 'a')).toEqual([]);
    const matches = await searchWorkspaceCode(workspace, 'targetToken', undefined, [extraDir]);
    expect(matches.some(m => m.path === 'src/index.ts' && m.line === 1)).toBe(true);
    expect(matches.some(m => m.path.endsWith('shared.ts'))).toBe(true);
    expect(matches.some(m => m.path.includes('node_modules'))).toBe(false);
    expect(existsSync(workspace)).toBe(true);
  });
});
