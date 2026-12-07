import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createIsolatedEnv, type IsolatedEnv } from './harness/cli-runner';
import { TspHarness } from './harness/tsp-emulator';

const E2E_AGENT_PATH = resolve(import.meta.dir, 'fixtures/e2e-agent.ts');
const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) {
    await fn().catch(() => {});
  }
});

describe('agy-tern native Tern E2E smoke', () => {
  test('renders composer bar, starburst spinner, settle ops, server permission filtering, and /settings controls', async () => {
    const iso: IsolatedEnv = await createIsolatedEnv({
      prefix: 'agy-e2e-smoke-',
      seedFiles: {
        'src/app.ts': 'export const ok = true;\n',
        'README.md': '# Demo\n',
      },
    });
    cleanups.push(() => iso.cleanup());

    const harness = await TspHarness.launch({
      agyPath: E2E_AGENT_PATH,
      isolatedEnv: iso,
      cols: 120,
      rows: 40,
      args: ['--max-fps', '40'],
      env: {
        AGY_E2E_STREAM_DELAY_MS: '60',
        AGY_E2E_THOUGHT_CHUNKS: '2',
        AGY_E2E_STREAM_CHUNKS: '3',
      },
    });
    cleanups.push(async () => { await harness.close(); });

    await harness.waitForReady({ timeoutMs: 8_000 });
    harness.assertWireInvariants();

    // Verify Antigravity logo PNG blob renders on welcome screen and carries through to assistant message avatars.
    const brandAvatar = harness.findById('main.conversation.empty-wrap.agy-brand');
    expect(brandAvatar?.k).toBe('avatar');
    expect(harness.findById('main.conversation')?.p['role']).toBe('agy.conversation');
    const brandBlob = String(brandAvatar?.p['blob'] ?? '');
    expect(brandBlob.length).toBeGreaterThan(0);
    expect(harness.getBlobs().get(brandBlob)?.mime).toBe('image/png');

    // Verify centered rounded composer card, composer control bar, and effort indicator render on idle screen.
    const composerShell = harness.findById('dock.shell');
    expect(composerShell).toBeDefined();
    expect(composerShell?.p['role']).toBe('agy.dock.center');
    expect(composerShell?.p['max']).toEqual({ w: '92ch' });
    const composerCard = harness.findById('dock.shell.composer');
    expect(composerCard?.p['role']).toBe('omp.editor');
    const draftNode = harness.findById('dock.shell.composer.line.draft');
    expect(draftNode?.p['variant']).toBe('well');
    const composerBar = harness.findById('dock.shell.composer.composer-bar');
    expect(composerBar).toBeDefined();
    expect(harness.findById('dock.shell.dock-lift')?.p['role']).toBe('agy.dock.lift');
    const usageButton = harness.findByKind('button', 'dock').find(node => node.id.endsWith('.usage'));
    expect(usageButton).toBeDefined();
    expect(String(usageButton?.p['text'])).toContain('Usage');
    harness.sendAction(usageButton!.id, 'click');
    await harness.waitForText('Usage & Quota', 'layer', 5_000);
    harness.sendKey('esc');
    const panelDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < panelDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();
    expect(harness.findByKind('effort', 'dock').length).toBeGreaterThanOrEqual(1);

    // Run a streaming turn and verify centered composer glides down to dock floor once typing begins, plus starburst HUD and live thought.
    harness.sendText('stream');
    await harness.waitForNode(
      node => node.id === 'dock.shell.dock-lift' && node.p['role'] === 'agy.dock.floor',
      4_000,
    );
    harness.sendKey('enter');

    const starburst = await harness.waitForNode(
      node => node.k === 'spinner' && node.p['style'] === 'starburst',
      5_000,
    );
    expect(starburst.p['style']).toBe('starburst');
    const kittShimmer = harness.findByKind('shimmer', 'dock').find(node => node.p['mode'] === 'kitt');
    expect(kittShimmer).toBeDefined();

    const liveThought = await harness.waitForNode(
      node => node.k === 'trace' && node.p['variant'] === 'card' && node.p['open'] === true && node.p['status'] === 'running',
      5_000,
    );
    expect(liveThought.p['open']).toBe(true);

    // Queue a follow-up prompt while streaming and verify non-overlapping working + queued dock containers.
    harness.sendText('queued check');
    const queueBtn = await harness.waitForNode(
      node => node.k === 'button' && String(node.p['text'] ?? '').includes('Queue') && !node.p['disabled'],
      4_000,
    );
    harness.sendAction(queueBtn.id, 'click');
    const [hudNode, queueNode] = await Promise.all([
      harness.waitForNode(node => node.id === 'dock.shell.hud' && node.p['role'] === 'agy.dock.working', 4_000),
      harness.waitForNode(node => node.id === 'dock.shell.queue' && node.p['role'] === 'agy.dock.queue', 4_000),
    ]);
    expect(hudNode.p['chatPart']).toBeUndefined();
    expect(queueNode.p['chatPart']).toBeUndefined();
    expect(JSON.stringify(queueNode)).toContain('queued check');

    await harness.waitForText('Stream chunk 3/3.', 'main', 8_000);
    await harness.waitForText('queued check', 'main', 6_000);
    await harness.waitForNode(
      node => node.k === 'seg' && String(node.p['text'] ?? '') === 'Ready',
      8_000,
    );
    await harness.waitForSettled(liveThought.id, 5_000);
    const settledThought = harness.findByKind('trace', 'main').find(node => node.id === liveThought.id);
    expect(settledThought?.p['open']).toBe(false);
    expect(settledThought?.p['status']).toBe('done');
    const agentMessage = harness.findByKind('message', 'main').find(node => node.p['author'] === 'Antigravity');
    expect(JSON.stringify(agentMessage)).toContain(brandBlob);
    expect(harness.getSettledIds().length).toBeGreaterThanOrEqual(2);
    harness.assertWireInvariants();

    // Verify /settings navigation, ACP config (Thinking level, Model picker, boolean toggle), and sub-panel Esc return BEFORE /fixture-refresh shrinks options.
    harness.sendText('/settings');
    harness.sendKey('enter');
    const prefsNode = await harness.waitForNode(node => node.k === 'prefs', 5_000);
    const prefsJson = JSON.stringify(prefsNode.p);
    expect(prefsJson).toContain('"id":"maxFps"');
    expect(prefsJson).toContain('"id":"motion"');
    expect(prefsNode.p['page']).toBe('appearance');
    expect(prefsNode.p['focus']).toBe('diffMode');

    // Keyboard: Right changes diffMode (auto -> unified); Down+Down+Enter flips thoughtExpanded switch.
    harness.sendKey('right');
    await harness.waitForNode(node => node.k === 'prefs' && JSON.stringify(node.p).includes('"value":"unified"'), 4_000);
    harness.sendKey('down');
    harness.sendKey('down');
    harness.sendKey('enter');
    await harness.waitForNode(
      node => node.k === 'prefs' && /"id":"thoughtExpanded"[^}]*"on":true/.test(JSON.stringify(node.p)),
      4_000,
    );

    // Click navigation & ACP config updates via Tern wire events (`change` with `value` / `on`).
    harness.sendChange('layer.prefs', { value: 'session' });
    await harness.waitForNode(node => node.k === 'prefs' && node.p['page'] === 'session', 4_000);

    // Changing Thinking level & boolean ACP switch via `<prefs>` onChange updates ACP config cleanly.
    harness.sendChange('layer.prefs', { item: 'cfg-thought_level', value: 'low' });
    await harness.waitForText('Thinking level updated', 'layer', 4_000);
    await harness.waitForNode(
      node => node.k === 'prefs' && /"id":"cfg-thought_level"[^]*?"value":"low"/.test(JSON.stringify(node.p)),
      4_000,
    );
    harness.sendChange('layer.prefs', { item: 'cfg-reports', on: true });
    await harness.waitForText('Synthetic reports updated', 'layer', 4_000);
    await harness.waitForNode(
      node => node.k === 'prefs' && /"id":"cfg-reports"[^}]*"on":true/.test(JSON.stringify(node.p)),
      4_000,
    );

    // Clicking Model action in /settings opens the Model picker; selecting fixture-large updates Model & returns to /settings.
    harness.sendAction('layer.prefs', 'open-config:model');
    const modelPicker = await harness.waitForNode(node => node.k === 'picker' && node.p['title'] === 'Model', 4_000);
    expect(modelPicker.p['title']).toBe('Model');
    harness.sendActivate(modelPicker.id, 'fixture-large');
    await harness.waitForNode(
      node => node.k === 'prefs' && JSON.stringify(node.p).includes('Large synthetic model'),
      4_000,
    );

    harness.sendAction('layer.prefs', 'page', { value: 'permissions' });
    await harness.waitForNode(node => node.k === 'prefs' && node.p['page'] === 'permissions', 4_000);
    harness.sendChange('layer.prefs', { item: 'showTimestamps', on: false });
    await harness.waitForNode(
      node => node.k === 'prefs' && /"id":"showTimestamps"[^}]*"on":false/.test(JSON.stringify(node.p)),
      4_000,
    );

    // Trigger View details on permissions page -> Esc returns back to /settings instead of closing modal.
    harness.sendAction('layer.prefs', 'open-permissions');
    await harness.waitForText('Permissions & Sandbox', 'layer', 4_000);
    harness.sendKey('esc');
    await harness.waitForNode(node => node.k === 'prefs' && node.p['page'] === 'permissions', 4_000);
    harness.assertWireInvariants();

    harness.sendKey('esc');
    const deadline = Date.now() + 4_000;
    while (harness.findById('layer.prefs') && Date.now() < deadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.prefs')).toBeUndefined();

    // Verify usage + cost meter renders after /fixture-refresh.
    harness.sendText('/fixture-refresh');
    harness.sendKey('enter');
    await harness.waitForText('Local fixture metadata refreshed.', 'main', 6_000);
    await harness.waitForNode(node => node.k === 'meter' && node.id.includes('context'), 5_000);
    expect(harness.extractText('dock')).toContain('0.2500 fixture-credits');

    // Verify permission panel offers only allow_once/reject_once (never allow_always) and answers server optionId.
    harness.sendText('permission-rich');
    harness.sendKey('enter');
    await harness.waitForText('Approval required', 'dock', 6_000);
    const dockApprovalText = harness.extractText('dock');
    expect(dockApprovalText).toContain('Allow once (srv)');
    expect(dockApprovalText).toContain('Reject once (srv)');
    expect(dockApprovalText).not.toContain('Always allow');

    harness.sendKey('ctrl+y');
    await harness.waitForText('"optionId":"srv-allow-1"', 'main', 6_000);
    harness.assertWireInvariants();

    // Verify ACP follow-up question (elicitation/create) opens centered modal, focuses clicked free-form <input>, edits text, and submits response cleanly.
    harness.sendText('ask-followup');
    harness.sendKey('enter');
    await harness.waitForText('Release channel', 'layer', 6_000);
    expect(harness.extractText('layer')).toContain('Choose target release channel before tagging.');
    const otherInputId = 'layer.panel.overlay-scroll.form.field-other.input-other';
    expect(harness.findById(otherInputId)).toBeDefined();
    harness.sendFocus(otherInputId);
    const focusDeadline = Date.now() + 4_000;
    while (harness.getFocusedId() !== otherInputId && Date.now() < focusDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.getFocusedId()).toBe(otherInputId);
    harness.sendEdit(otherInputId, 0, 0, 'custom note', 11);
    await harness.waitForNode(
      node => node.id === otherInputId && node.p['text'] === 'custom note' && node.p['cursor'] === 11,
      4_000,
    );
    harness.sendKey('enter');
    await harness.waitForText('"channel":"stable","other":"custom note"', 'main', 6_000);
    harness.assertWireInvariants();

    // Verify markdown follow-up auto-opens modal on turn end and clicking button re-opens cleanly without focus errors.
    harness.sendText('markdown-followup');
    harness.sendKey('enter');
    await harness.waitForText('Ready to test or release?', 'layer', 6_000);
    harness.assertWireInvariants();
    expect(harness.findById('layer.panel.overlay-scroll.form.field-q1.input-q1')).toBeDefined();
    expect(harness.extractText('main')).not.toContain('Request failed');
    harness.sendKey('esc');
    const followUpDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < followUpDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Re-open via message button too.
    const followUpBtn = harness.findByKind('button', 'main').find(node => String(node.p['text']).includes('Answer follow-up'));
    expect(followUpBtn).toBeDefined();
    harness.sendAction(followUpBtn!.id, 'click');
    await harness.waitForText('Ready to test or release?', 'layer', 6_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const reopenDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < reopenDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Verify markdown multiple-choice reply auto-opens modal with selectable option buttons.
    harness.sendText('markdown-choice');
    harness.sendKey('enter');
    await harness.waitForText('Which step should we take next?', 'layer', 6_000);
    expect(harness.extractText('layer')).toContain('Run locally');
    expect(harness.extractText('layer')).toContain('Release v0.2.2');
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const choiceDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < choiceDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Verify Ctrl+K opens command palette and /keys opens keyboard shortcuts overlay.
    harness.sendKey('ctrl+k');
    await harness.waitForText('Commands & skills', 'layer', 5_000);
    harness.sendKey('esc');
    const kDeadline = Date.now() + 4_000;
    while (harness.findById('layer.picker') && Date.now() < kDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.picker')).toBeUndefined();

    harness.sendText('/keys');
    harness.sendKey('enter');
    await harness.waitForText('Keyboard shortcuts', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const keysDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < keysDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Verify /turns Turn Outline Navigator and /queue manager overlays render cleanly.
    harness.sendText('/turns');
    harness.sendKey('enter');
    await harness.waitForText('Turn outline', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const turnsDeadline = Date.now() + 4_000;
    while (harness.findById('layer.picker') && Date.now() < turnsDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.picker')).toBeUndefined();

    harness.sendText('/queue');
    harness.sendKey('enter');
    await harness.waitForText('Prompt queue', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const queueDeadline = Date.now() + 4_000;
    while (harness.findById('layer.picker') && Date.now() < queueDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.picker')).toBeUndefined();

    // Verify /tasks opens live process & tool picker, and Enter opens live output overlay cleanly.
    harness.sendText('/tasks');
    harness.sendKey('enter');
    await harness.waitForText('Tasks & live processes', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('enter');
    await harness.waitForText('Copy output', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    await harness.waitForText('Tasks & live processes', 'layer', 4_000);
    harness.sendKey('esc');
    const tasksDeadline = Date.now() + 4_000;
    while (harness.findById('layer.picker') && Date.now() < tasksDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.picker')).toBeUndefined();

    // Verify chatbox shows workspace directory and active session context right inside omp.editor.
    const ctxRow = harness.findById('dock.shell.composer.ctx');
    expect(ctxRow).toBeDefined();
    expect(harness.extractText('dock')).toContain(basename(iso.workspace));

    // Verify /usage renders official quota + Antigravity usage activity heatmap inside /usage Overview.
    harness.sendText('/usage');
    harness.sendKey('enter');
    await harness.waitForText('Usage & Quota', 'layer', 5_000);
    await harness.waitForText('Antigravity usage activity', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const usageDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < usageDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Verify /commits renders GitHub-style commit contribution heatmap overlay cleanly.
    harness.sendText('/commits');
    harness.sendKey('enter');
    await harness.waitForText('Contribution heatmap', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    const commitsDeadline = Date.now() + 4_000;
    while (harness.findById('layer.panel') && Date.now() < commitsDeadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    }
    expect(harness.findById('layer.panel')).toBeUndefined();

    // Verify multiline @file popup keeps mode="insert", allows Up/Down navigation without cursor escaping, and inserts inline @path + decor.
    harness.sendText('line one');
    harness.sendKey('shift+enter');
    harness.sendText('check @');
    const filePopup = await harness.waitForNode(node => node.id === 'dock.shell.files', 5_000);
    expect(filePopup).toBeDefined();
    expect(harness.findById('dock.shell.composer.line.draft')?.p['mode']).toBe('insert');
    const initialSelected = String(filePopup.p['selected'] ?? '');
    harness.sendKey('down');
    await harness.waitForNode(
      node => node.id === 'dock.shell.files' && node.p['selected'] !== initialSelected,
      4_000,
    );
    harness.sendKey('up');
    await harness.waitForNode(
      node => node.id === 'dock.shell.files' && node.p['selected'] === initialSelected,
      4_000,
    );
    harness.sendKey('enter');
    await harness.waitForNode(
      node => {
        if (node.id !== 'dock.shell.composer.line.draft') return false;
        const text = String(node.p['text'] ?? '');
        return text.includes('line one') && /@\S+/.test(text) && Array.isArray(node.p['decor']) && node.p['decor'].length > 0;
      },
      4_000,
    );
    // Pre-send context budget indicator renders cleanly beside attachment chips.
    await harness.waitForText('Est. ~', 'dock', 4_000);
    harness.assertWireInvariants();

    // Quit cleanly with Ctrl+Q.
    harness.sendKey('ctrl+q');
    const closed = await harness.waitForExit(5_000);
    expect(closed.exitCode).toBe(0);
  }, 30_000);

  test('supports /model Orchestrator config, update_steps checklist, autoReview, SubagentGroupCard, /skills, /hooks, /artifact, /codesearch, /thinking, Shift+Tab, and /fork', async () => {
    const iso: IsolatedEnv = await createIsolatedEnv({
      prefix: 'agy-e2e-v3-parity-',
      seedFiles: {
        'src/target.ts': 'export const parityTargetToken = 99;\n',
        'README.md': '# Demo\n',
        '.agents/skills/e2e-skill/SKILL.md': '---\nname: e2e-skill\ndescription: Isolated E2E skill check\n---\n',
        '.agents/hooks.json': JSON.stringify({
          hooks: { PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: 'echo ok' }] }] },
        }),
      },
    });
    cleanups.push(() => iso.cleanup());

    // Pre-seed a brain artifact inside isolated HOME for session "e2e-session-active".
    const brainArtifactDir = join(iso.home, '.gemini', 'antigravity-cli', 'brain', 'e2e-session-active');
    mkdirSync(brainArtifactDir, { recursive: true });
    writeFileSync(join(brainArtifactDir, 'implementation_plan.md'), '# E2E Plan\nVerified.', 'utf8');

    const harness = await TspHarness.launch({
      agyPath: E2E_AGENT_PATH,
      isolatedEnv: iso,
      cols: 120,
      rows: 40,
      env: {
        AGY_E2E_SCENARIO: 'fork-and-models',
        AGY_E2E_STREAM_DELAY_MS: '15',
      },
    });
    cleanups.push(async () => { await harness.close(); });

    await harness.waitForReady({ timeoutMs: 8_000 });
    harness.assertWireInvariants();

    const waitLayerClosed = async (): Promise<void> => {
      const deadline = Date.now() + 4_000;
      while ((harness.findById('layer.picker') || harness.findById('layer.panel')) && Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 25));
      }
      expect(harness.findById('layer.picker')).toBeUndefined();
      expect(harness.findById('layer.panel')).toBeUndefined();
    };

    // 1. /skills modal finds workspace skill
    harness.sendText('/skills');
    harness.sendKey('enter');
    await harness.waitForText('e2e-skill', 'layer', 5_000);
    harness.assertWireInvariants();
    harness.sendKey('esc');
    await waitLayerClosed();

    // 2. /hooks modal finds workspace hook
    harness.sendText('/hooks');
    harness.sendKey('enter');
    await harness.waitForText('PreToolUse', 'layer', 5_000);
    harness.sendKey('esc');
    await waitLayerClosed();

    // 3. /artifact modal lists brain artifact
    harness.sendText('/artifact');
    harness.sendKey('enter');
    await harness.waitForText('implementation_plan.md', 'layer', 5_000);
    harness.sendKey('esc');
    await waitLayerClosed();

    // 4. /codesearch modal locates parityTargetToken
    harness.sendText('/codesearch parityTargetToken');
    harness.sendKey('enter');
    await harness.waitForText('src/target.ts', 'layer', 5_000);
    harness.sendKey('esc');
    await waitLayerClosed();

    // 5. /model -> Alt+O opens Orchestrator Planner/Executor modal and persists official JSON schema
    harness.sendText('/model');
    harness.sendKey('enter');
    await harness.waitForText('Small synthetic model', 'layer', 5_000);
    harness.sendKey('alt+o');
    await harness.waitForText('Orchestrator Planner & Executor', 'layer', 5_000);
    harness.sendKey('right');
    const settingsPath = join(iso.home, '.gemini', 'antigravity-cli', 'settings.json');
    const settingsDeadline = Date.now() + 4_000;
    while (!existsSync(settingsPath) && Date.now() < settingsDeadline) {
      await new Promise(r => setTimeout(r, 25));
    }
    expect(existsSync(settingsPath)).toBe(true);
    const savedSettings = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
      orchestrator?: { planner?: string; executor?: string };
    };
    expect(typeof savedSettings.orchestrator?.planner).toBe('string');
    expect(typeof savedSettings.orchestrator?.executor).toBe('string');
    harness.sendKey('esc');
    await harness.waitForText('Small synthetic model', 'layer', 4_000);
    harness.sendKey('esc');
    await waitLayerClosed();

    // 6. demo-update-steps renders <checklist> in transcript AND pins collapsible plan progress in dock (expand/collapse + Alt+P)
    harness.sendText('demo-update-steps');
    harness.sendKey('enter');
    await harness.waitForText('Updated steps and delegated 2 subagents.', 'main', 6_000);
    await harness.waitForNode(n => n.k === 'checklist' && JSON.stringify(n.p).includes('Apply parity patch'), 5_000);
    await harness.waitForNode(n => n.k === 'trace' && JSON.stringify(n.p).includes('Started 2 subagents'), 5_000);
    const pinnedPlan = await harness.waitForNode(
      n => n.id === 'dock.shell.plan-dock' && n.p['role'] === 'agy.dock.plan' && n.p['collapsible'] === true,
      5_000,
    );
    expect(pinnedPlan.p['collapsed']).toBe(false);
    expect(JSON.stringify(pinnedPlan)).toContain('Apply parity patch');
    harness.sendKey('alt+p');
    const collapsedPlan = await harness.waitForNode(
      n => n.id === 'dock.shell.plan-dock' && n.p['collapsed'] === true,
      4_000,
    );
    expect(collapsedPlan.p['collapsed']).toBe(true);
    harness.sendKey('alt+p');
    await harness.waitForNode(
      n => n.id === 'dock.shell.plan-dock' && n.p['collapsed'] === false,
      4_000,
    );
    expect(harness.extractText('main')).toContain('Auto-approved');
    harness.assertWireInvariants();

    // 7. Shift+Tab cycles mode (Default -> Plan)
    harness.sendKey('shift+tab');
    await harness.waitForText('Plan', 'dock', 4_000);

    // 8. Ctrl+O toggles fold and /thinking off toggles live thinking setting
    harness.sendKey('ctrl+o');
    await harness.waitForText('reasoning & tool cards', undefined, 4_000);
    harness.sendText('/thinking off');
    harness.sendKey('enter');
    await harness.waitForText('Live thinking display: OFF', undefined, 4_000);

    // 9. /fork invokes session/fork
    harness.sendText('/fork');
    harness.sendKey('enter');
    await harness.waitForText('Forked', undefined, 6_000);
    harness.assertWireInvariants();

    harness.sendKey('ctrl+q');
    const closed = await harness.waitForExit(5_000);
    expect(closed.exitCode).toBe(0);
  }, 30_000);

  test('exits cleanly with code 0 on Ctrl+C when AGY_TERN_NO_SHELL_FALLBACK=1', async () => {
    const iso: IsolatedEnv = await createIsolatedEnv({
      prefix: 'agy-e2e-ctrlc-',
    });
    cleanups.push(() => iso.cleanup());

    const harness = await TspHarness.launch({
      agyPath: E2E_AGENT_PATH,
      isolatedEnv: iso,
      cols: 100,
      rows: 30,
    });
    cleanups.push(async () => { await harness.close(); });

    await harness.waitForReady({ timeoutMs: 8_000 });
    harness.sendKey('ctrl+c');
    const closed = await harness.waitForExit(5_000);
    expect(closed.exitCode).toBe(0);
  }, 20_000);

  test('drops into SHELL on Ctrl+C and Quit click when launched without a parent shell', async () => {
    const iso: IsolatedEnv = await createIsolatedEnv({
      prefix: 'agy-e2e-handoff-',
    });
    cleanups.push(() => iso.cleanup());

    const shellScript = join(iso.root, 'mock-shell.sh');
    const ctrlCMarker = join(iso.root, 'handoff-ctrlc.txt');
    const quitMarker = join(iso.root, 'handoff-quit.txt');
    writeFileSync(
      shellScript,
      '#!/bin/sh\npwd > "$AGY_TEST_HANDOFF_MARKER"\nexit 0\n',
      'utf8',
    );
    chmodSync(shellScript, 0o755);

    const h1 = await TspHarness.launch({
      agyPath: E2E_AGENT_PATH,
      isolatedEnv: iso,
      cols: 100,
      rows: 30,
      env: {
        AGY_TERN_NO_SHELL_FALLBACK: undefined,
        SHELL: shellScript,
        AGY_TEST_HANDOFF_MARKER: ctrlCMarker,
      },
    });
    cleanups.push(async () => { await h1.close(); });
    await h1.waitForReady({ timeoutMs: 8_000 });
    h1.sendKey('ctrl+c');
    const closed1 = await h1.waitForExit(5_000);
    expect(closed1.exitCode).toBe(0);
    expect(existsSync(ctrlCMarker)).toBe(true);
    expect(readFileSync(ctrlCMarker, 'utf8').trim()).toBe(iso.cwd);

    const h2 = await TspHarness.launch({
      agyPath: E2E_AGENT_PATH,
      isolatedEnv: iso,
      cols: 100,
      rows: 30,
      env: {
        AGY_TERN_NO_SHELL_FALLBACK: undefined,
        SHELL: shellScript,
        AGY_TEST_HANDOFF_MARKER: quitMarker,
      },
    });
    cleanups.push(async () => { await h2.close(); });
    await h2.waitForReady({ timeoutMs: 8_000 });
    const quitSeg = h2.findByKind('seg', 'dock').find(node => node.id.endsWith('.quit'));
    expect(quitSeg).toBeDefined();
    h2.sendAction(quitSeg!.id, 'click');
    const closed2 = await h2.waitForExit(5_000);
    expect(closed2.exitCode).toBe(0);
    expect(existsSync(quitMarker)).toBe(true);
    expect(readFileSync(quitMarker, 'utf8').trim()).toBe(iso.cwd);
  }, 25_000);
});
