import { expect, test } from 'bun:test';
import {
  Conversation,
  extractAutoReviewMeta,
  parseUpdateStepsToolCall,
  summarizePlanProgress,
} from '../src/model';

test('keeps messages and tools in first-observed order, merging partial tool snapshots', () => {
  const chat = new Conversation();
  chat.startPrompt('Inspect the build');
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Checking ' } });
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'now.' } });
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'one', title: 'Read configuration', status: 'pending',
    rawInput: { path: 'package.json' }, content: [{ type: 'content', content: { type: 'text', text: 'initial' } }] });
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'two', title: 'Run build', status: 'in_progress' });
  chat.update({ sessionUpdate: 'tool_call_update', toolCallId: 'one', status: 'in_progress' });
  chat.update({ sessionUpdate: 'tool_call_update', toolCallId: 'one', title: null, status: 'completed',
    content: [{ type: 'content', content: { type: 'text', text: 'final' } }], rawOutput: { ok: true } });
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Build is still running.' } });
  expect(chat.entries.map(entry => entry.type)).toEqual(['message', 'message', 'tool', 'tool', 'message']);
  expect(chat.entries[1]).toMatchObject({ text: 'Checking now.' });
  expect(chat.entries[2]).toMatchObject({ call: { title: 'Read configuration', status: 'completed',
    rawInput: { path: 'package.json' }, rawOutput: { ok: true },
    content: [{ type: 'content', content: { type: 'text', text: 'final' } }] } });
  expect(chat.entries[3]).toMatchObject({ call: { toolCallId: 'two', status: 'in_progress' } });
});

test('accepts an update before a tool announcement without moving or duplicating the tool', () => {
  const chat = new Conversation();
  chat.update({ sessionUpdate: 'tool_call_update', toolCallId: 'early', rawOutput: 'partial' });
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Read done.' } });
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'early', title: 'Read', status: 'completed' });
  expect(chat.entries).toHaveLength(2);
  expect(chat.entries[0]).toMatchObject({ type: 'tool', call: { title: 'Read', rawOutput: 'partial', status: 'completed' } });
  chat.update({ sessionUpdate: 'tool_call_update', toolCallId: 'early', content: [], rawOutput: null });
  expect(chat.entries[0]).toMatchObject({ call: { content: [], rawOutput: null } });
});

test('uses explicit message IDs without joining different messages and keeps thoughts separate', () => {
  const chat = new Conversation();
  chat.update({ sessionUpdate: 'agent_message_chunk', messageId: 'a', content: { type: 'text', text: 'First' } }, 100);
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'read', title: 'Read' }, 110);
  chat.update({ sessionUpdate: 'agent_message_chunk', messageId: 'a', content: { type: 'text', text: ' answer' } }, 120);
  chat.update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'hidden ' } }, 130);
  chat.update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'step' } }, 140);
  chat.update({ sessionUpdate: 'agent_message_chunk', messageId: 'b', content: { type: 'text', text: 'Second answer' } }, 200);
  expect(chat.entries).toHaveLength(4);
  expect(chat.entries[0]).toMatchObject({ type: 'message', text: 'First answer' });
  expect(chat.entries[2]).toMatchObject({ type: 'thought', text: 'hidden step', startedAt: 130, endedAt: 200 });
  expect(chat.entries[3]).toMatchObject({ type: 'message', text: 'Second answer' });
});

test('tracks live tool duration only when observed active and exposes currentPlan', () => {
  const chat = new Conversation();
  chat.startPrompt('Update files');
  expect(chat.currentPlan).toBeUndefined();
  chat.update({ sessionUpdate: 'plan', entries: [{ content: 'Edit file', priority: 'high', status: 'in_progress' }] }, 100);
  expect(chat.currentPlan?.entries).toHaveLength(1);
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'live', title: 'Live tool', status: 'in_progress' }, 200);
  chat.update({ sessionUpdate: 'tool_call_update', toolCallId: 'live', status: 'completed' }, 650);
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'replay', title: 'Replay tool', status: 'completed' }, 700);
  const live = chat.getTool('live');
  const replay = chat.getTool('replay');
  expect(live?.startedAt).toBe(200);
  expect(live?.endedAt).toBe(650);
  expect(replay?.startedAt).toBeUndefined();
  expect(replay?.endedAt).toBeUndefined();
});

test('replaces plan entries in place and starts a distinct plan for the next prompt', () => {
  const chat = new Conversation();
  chat.startPrompt('First task');
  chat.update({ sessionUpdate: 'plan', entries: [{ content: 'Inspect', priority: 'high', status: 'pending' }] });
  chat.update({ sessionUpdate: 'tool_call', toolCallId: 'read', title: 'Read' });
  chat.update({ sessionUpdate: 'plan', entries: [{ content: 'Inspect', priority: 'high', status: 'completed' }] });
  expect(chat.entries.map(entry => entry.type)).toEqual(['message', 'plan', 'tool']);
  expect(chat.entries[1]).toMatchObject({ entries: [{ status: 'completed' }] });
  chat.startPrompt('Second task');
  chat.update({ sessionUpdate: 'plan', entries: [{ content: 'Build', priority: 'medium', status: 'in_progress' }] });
  expect(chat.entries.map(entry => entry.type)).toEqual(['message', 'plan', 'tool', 'message', 'plan']);
});

test('stores inline image blocks on agent messages alongside text chunks', () => {
  const chat = new Conversation();
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Screenshot captured:' } });
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'iVBORw0=', mimeType: 'image/png' } });
  expect(chat.entries).toHaveLength(1);
  expect(chat.entries[0]).toMatchObject({
    type: 'message',
    role: 'agent',
    text: 'Screenshot captured:',
    images: [{ data: 'iVBORw0=', mimeType: 'image/png' }],
  });
});

test('projects ACP notices and context compaction summary updates in order', () => {
  const chat = new Conversation();
  chat.update({ sessionUpdate: 'compaction_update', compactionId: 'c1', status: 'in_progress' });
  chat.update({ sessionUpdate: 'compaction_summary_chunk', compactionId: 'c1', content: { type: 'text', text: 'Part 1. ' } });
  chat.update({ sessionUpdate: 'compaction_summary_chunk', compactionId: 'c1', content: { type: 'text', text: 'Part 2.' } });
  chat.update({ sessionUpdate: 'compaction_update', compactionId: 'c1', status: 'completed' });
  chat.update({ sessionUpdate: 'notice', severity: 'warning', title: 'Rate limit near', description: 'Consider /compact' });
  chat.update({ sessionUpdate: 'notice', severity: 'error', title: 'Sandbox denied' });
  expect(chat.entries).toEqual([
    { type: 'compaction', id: 'entry-1', compactionId: 'c1', status: 'completed', text: 'Part 1. Part 2.' },
    { type: 'notice', id: 'entry-2', text: 'Rate limit near: Consider /compact', error: false },
    { type: 'notice', id: 'entry-3', text: 'Sandbox denied', error: true },
  ]);
});

test('tracks monotonic revision per entry and removes temporary replay notices cleanly', () => {
  const chat = new Conversation();
  expect(chat.revision).toBe(0);
  const placeholder = chat.notice('Loading session history...');
  expect(chat.revision).toBe(1);
  expect(chat.revisionOf(placeholder)).toBe(1);

  chat.startPrompt('Hello');
  const firstPrompt = chat.entries[1]!;
  const revPrompt = chat.revisionOf(firstPrompt);
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Hi ' } });
  const reply = chat.entries[2]!;
  const revReply1 = chat.revisionOf(reply);
  chat.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'there' } });

  expect(chat.revisionOf(firstPrompt)).toBe(revPrompt);
  expect(chat.revisionOf(reply)).toBeGreaterThan(revReply1);
  expect(chat.removeNotice(placeholder.id)).toBe(true);
  expect(chat.removeNotice('missing-id')).toBe(false);
  expect(chat.entries.map(e => e.id)).toEqual([firstPrompt.id, reply.id]);
});

test('settles dangling in-progress tool steps cleanly when a turn finishes or aborts', () => {
  const chat = new Conversation();
  chat.tool({ toolCallId: 't-ok', status: 'in_progress', title: 'Run check' }, 100);
  chat.finishTurn(250, false);
  const stepOk = chat.getTool('t-ok');
  expect(stepOk?.call.status).toBe('completed');
  expect(stepOk?.endedAt).toBe(250);

  chat.tool({ toolCallId: 't-abort', status: 'pending', title: 'Aborted run' }, 300);
  chat.finishTurn(500, true);
  const stepAbort = chat.getTool('t-abort');
  expect(stepAbort?.call.status).toBe('failed');
  expect(stepAbort?.endedAt).toBe(500);
});

test('extracts _meta.antigravity.autoReview metadata and promotes update_steps tool calls into plans', () => {
  expect(extractAutoReviewMeta(undefined)).toBeUndefined();
  expect(extractAutoReviewMeta({
    antigravity: { autoReview: { decision: 'auto_approved' } },
  })).toEqual({
    decision: 'auto_approved',
    autoApproved: true,
    escalated: false,
  });
  expect(extractAutoReviewMeta({
    antigravity: {
      autoReview: {
        decision: 'escalate',
        trigger: 'destructive_shell',
        reason: 'Recursive rm outside tmp',
      },
    },
  })).toEqual({
    decision: 'escalate',
    trigger: 'destructive_shell',
    reason: 'Recursive rm outside tmp',
    autoApproved: false,
    escalated: true,
  });

  const arraySteps = parseUpdateStepsToolCall({
    toolCallId: 'u1',
    name: 'update_steps',
    rawInput: {
      steps: [
        { title: 'Inspect types', status: 'done' },
        { title: 'Wire handlers', status: 'in_progress' },
        { title: 'Optional cleanup', status: 'skipped' },
        { title: 'Failed probe', status: 'failed' },
      ],
    },
  });
  expect(arraySteps).toEqual([
    { content: 'Inspect types', status: 'completed', priority: 'medium' },
    { content: 'Wire handlers', status: 'in_progress', priority: 'medium' },
    { content: 'Optional cleanup', status: 'skipped', priority: 'medium' },
    { content: 'Failed probe', status: 'failed', priority: 'medium' },
  ]);

  const jsonSteps = parseUpdateStepsToolCall({
    toolCallId: 'u2',
    name: 'default_api:update_steps',
    rawInput: {
      steps: JSON.stringify([{ title: 'Run tests', status: 'in_progress' }]),
    },
  });
  expect(jsonSteps).toEqual([{ content: 'Run tests', status: 'in_progress', priority: 'medium' }]);

  const chat = new Conversation();
  chat.update({
    sessionUpdate: 'tool_call',
    toolCallId: 'up1',
    name: 'update_steps',
    title: 'Update steps',
    status: 'completed',
    rawInput: {
      steps: [
        { title: 'Build API', status: 'done' },
        { title: 'Run E2E', status: 'in_progress' },
        { title: 'Skip old step', status: 'skipped' },
      ],
    },
    _meta: { antigravity: { autoReview: { decision: 'auto_approved' } } },
  });
  const toolEntry = chat.getTool('up1');
  expect(toolEntry?.promotedToPlan).toBe(true);
  expect(toolEntry?.autoReview).toMatchObject({ autoApproved: true, escalated: false });
  expect(chat.currentPlan?.entries).toEqual([
    { content: 'Build API', status: 'completed', priority: 'medium' },
    { content: 'Run E2E', status: 'in_progress', priority: 'medium' },
    { content: 'Skip old step', status: 'skipped', priority: 'medium' },
  ]);
  expect(summarizePlanProgress(chat.currentPlan)).toEqual({
    done: 1,
    active: 1,
    failed: 0,
    skipped: 1,
    total: 3,
  });
});
