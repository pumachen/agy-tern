import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildPickerModel,
  filterArtifactsList,
  filterCodeSearchMatches,
  filterCommandsForTab,
  filterHooksList,
  filterMcpServers,
  filterPluginsList,
  filterSessionRows,
  filterSkillsList,
  groupSelectConfigOptions,
  normalizeWorkspacePath,
  sessionRowMatchesQuery,
  stepPickerKey,
} from '../src/picker-nav';

describe('picker navigation and filters', () => {
  test('cycles tabs, wraps selection up/down, activates highlighted item, and updates filter query', () => {
    const base = { tab: 'all', selected: 'two', draft: { text: '', cursor: 0 } };
    const nextTab = stepPickerKey(base, { name: 'tab' }, ['all', 'enabled', 'disabled'], ['one', 'two']);
    expect(nextTab).toEqual({ tab: 'enabled', selected: '', draft: { text: '', cursor: 0 } });

    const prevTab = stepPickerKey(base, { name: 'tab', shift: true }, ['all', 'enabled', 'disabled'], ['one', 'two']);
    expect(prevTab.tab).toBe('disabled');

    const wrappedUp = stepPickerKey({ ...base, selected: 'one' }, { name: 'up' }, ['all'], ['one', 'two', 'three']);
    expect(wrappedUp.selected).toBe('three');

    const movedDown = stepPickerKey({ ...base, selected: 'two' }, { name: 'down' }, ['all'], ['one', 'two', 'three']);
    expect(movedDown.selected).toBe('three');

    const activated = stepPickerKey(base, { name: 'enter' }, ['all'], ['one', 'two', 'three']);
    expect(activated.activateId).toBe('two');

    const fallbackActivate = stepPickerKey({ ...base, selected: 'stale' }, { name: 'enter' }, ['all'], ['one', 'two']);
    expect(fallbackActivate.activateId).toBe('one');

    const typed = stepPickerKey(base, { name: 'a', text: 'a' }, ['all'], ['one']);
    expect(typed.draft.text).toBe('a');
    expect(typed.selected).toBe('');
  });

  test('filters commands, MCP servers, plugins, and sessions consistently', () => {
    expect(filterCommandsForTab([
      { name: 'mcp', local: 'mcp', description: 'MCP' },
      { name: 'goal', description: 'Goal workflow' },
      { name: 'antislop', description: 'Anti slop skill' },
    ], 'workflow', '').map(c => c.name)).toEqual(['goal']);

    expect(filterMcpServers([
      { name: 'fetch', type: 'stdio', status: 'enabled', target: 'uvx mcp-server-fetch' },
      { name: 'old', type: 'stdio', status: 'disabled', target: 'npx old' },
    ], 'disabled', 'old').map(s => s.name)).toEqual(['old']);

    expect(filterPluginsList([
      { name: 'antislop', enabled: true, path: '/p', skills: ['antislop-ui'], rules: [] },
      { name: 'android', enabled: false, path: '/a', skills: ['android-cli'], rules: [] },
    ], 'enabled', 'antislop-ui').map(p => p.name)).toEqual(['antislop']);

    const sessions = filterSessionRows([
      { sessionId: 's1', cwd: '/repo', title: 'Old', updatedAt: '2026-11-15T10:00:00Z' },
      { sessionId: 's2', cwd: '/repo', title: 'Active', updatedAt: '2026-11-14T10:00:00Z' },
      { sessionId: 's3', cwd: '/repo', title: 'Named', updatedAt: '2026-11-16T10:00:00Z' },
    ], new Map([['s3', 'Custom']]), 's2', id => (id === 's3' ? 'Custom' : id), 'all', '');
    expect(sessions.map(s => s.sessionId)).toEqual(['s2', 's3', 's1']);

    const previews = new Map([
      ['s4', {
        source: 'brain' as const,
        entryCount: 4,
        messageCount: 2,
        toolCount: 0,
        lastUser: 'Fix PostgreSQL migration lock',
        lastAgent: 'Added advisory transaction lock cleanly.',
        searchText: 'fix postgresql migration lock added advisory transaction lock cleanly',
        truncated: false,
      }],
    ]);
    const crossRows = [
      { sessionId: 's1', cwd: '/repo', title: 'Local task', updatedAt: '2026-11-15T10:00:00Z' },
      { sessionId: 's4', cwd: '/other-project', title: 'Backend refactor', updatedAt: '2026-11-16T10:00:00Z' },
    ];
    expect(filterSessionRows(crossRows, new Map(), 's1', id => id, 'workspace', '', {
      currentCwd: '/repo',
      previews,
    }).map(r => r.sessionId)).toEqual(['s1']);

    const byChat = filterSessionRows(crossRows, new Map(), 's1', id => id, 'all', 'advisory transaction', {
      currentCwd: '/repo',
      previews,
    });
    expect(byChat.map(r => r.sessionId)).toEqual(['s4']);
    expect(sessionRowMatchesQuery(crossRows[1]!, new Map(), id => id, 'advisory transaction', { previews }))
      .toEqual({ matched: true, chatOnlyMatch: true });
    expect(filterSessionRows(crossRows, new Map(), 's1', id => id, 'all', 'other-project', {
      currentCwd: '/repo',
      previews,
    }).map(r => r.sessionId)).toEqual(['s4']);
  });

  test('matches workspace sessions across symlinks, Unicode NFC/NFD paths, and reports accurate folder tab count', () => {
    const base = mkdtempSync(join(tmpdir(), 'agy-tern-picker-nav-'));
    try {
      const realDir = join(base, 'real-project');
      const linkDir = join(base, 'link-project');
      mkdirSync(realDir, { recursive: true });
      symlinkSync(realDir, linkDir);

      expect(normalizeWorkspacePath(linkDir)).toBe(normalizeWorkspacePath(realDir));
      expect(normalizeWorkspacePath(join(base, 'caf\u00e9'))).toBe(normalizeWorkspacePath(join(base, 'cafe\u0301')));

      const rows = [
        { sessionId: 's-link', cwd: linkDir, title: 'Symlink session', updatedAt: '2026-12-05T01:00:00Z' },
        { sessionId: 's-other', cwd: join(base, 'other'), title: 'Other workspace', updatedAt: '2026-12-05T02:00:00Z' },
      ];
      expect(filterSessionRows(rows, new Map(), 's-active', id => id, 'workspace', '', {
        currentCwd: realDir,
      }).map(r => r.sessionId)).toEqual(['s-link']);

      const unicodeRows = [
        { sessionId: 's-nfc', cwd: join(base, 'caf\u00e9'), title: 'NFC', updatedAt: '2026-12-05T01:00:00Z' },
        { sessionId: 's-nfd', cwd: join(base, 'cafe\u0301'), title: 'NFD', updatedAt: '2026-12-05T02:00:00Z' },
      ];
      expect(filterSessionRows(unicodeRows, new Map(), 's-active', id => id, 'workspace', '', {
        currentCwd: join(base, 'caf\u00e9'),
      }).map(r => r.sessionId)).toEqual(['s-nfd', 's-nfc']);

      const model = buildPickerModel(
        {
          panel: { kind: 'sessions' },
          cwd: realDir,
          query: '',
          pickerTab: 'workspace',
          pickerSelected: '',
          commands: [],
          mcpServers: [],
          pluginsList: [],
          agentsList: [],
          templatesList: [],
          entries: [],
          entriesRevision: 0,
          sessionDiffs: [],
          gitChanges: [],
          listedSessions: rows,
          allListedSessions: rows,
          activeSessionId: '',
          sessionInfo: new Map(),
          localNames: new Map(),
          sessionTitle: id => id,
        },
      );
      expect(model?.kind).toBe('sessions');
      if (model?.kind === 'sessions') {
        expect(model.tabs.find(t => t.id === 'workspace')?.count).toBe(1);
        expect(model.tabs.find(t => t.id === 'all')?.count).toBe(2);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test('groups flat model config options into Orchestrator, Gemini, and Claude groups and filters skills/hooks/artifacts/codesearch', () => {
    const grouped = groupSelectConfigOptions({
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: 'gemini-4-neon',
      options: [
        { value: 'gemini-4-neon', name: 'Gemini 4 Neon (High)' },
        { value: 'orchestrator-neon', name: 'Orchestrator (Gemini 4 Neon)' },
        { value: 'claude-opus-5-5', name: 'Claude Opus 5.5 (High)' },
        { value: 'custom-local', name: 'Custom Local Model' },
      ],
    });
    expect(grouped.map(g => g.label)).toEqual(['Gemini', 'Orchestrator', 'Claude', 'Other']);

    expect(filterSkillsList([
      { name: 'code-review', description: 'Review diff', scope: 'workspace', filePath: '/w/.agents/skills/code-review/SKILL.md' },
      { name: 'tdd', description: 'Test first', scope: 'builtin', filePath: '/b/tdd/SKILL.md' },
    ], 'workspace', 'diff').map(s => s.name)).toEqual(['code-review']);

    expect(filterHooksList([
      { id: 'h1', event: 'PreToolUse', matcher: 'Write', command: 'lint', scope: 'workspace', sourcePath: '/w/.agents/hooks.json' },
      { id: 'h2', event: 'Stop', matcher: '*', command: 'notify', scope: 'plugin', sourcePath: '/p/hooks.json', pluginName: 'antislop' },
    ], 'plugin', 'antislop').map(h => h.id)).toEqual(['h2']);

    expect(filterArtifactsList([
      { name: 'plan.md', path: '/b/plan.md', kind: 'markdown', sizeBytes: 120, updatedAtMs: 200 },
      { name: 'shot.png', path: '/b/shot.png', kind: 'image', sizeBytes: 400, updatedAtMs: 100 },
    ], 'docs', '').map(a => a.name)).toEqual(['plan.md']);

    expect(filterCodeSearchMatches([
      { id: 'a:1:1', path: 'src/a.ts', line: 1, col: 1, preview: 'export const alpha = 1;' },
      { id: 'b:2:1', path: 'src/b.ts', line: 2, col: 1, preview: 'export const beta = 2;' },
    ], 'alpha').map(m => m.path)).toEqual(['src/a.ts']);
  });
});
