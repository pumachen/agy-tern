import { describe, expect, test } from 'bun:test';
import type { AgentPlan, ChatMessage, ToolStep } from '../src/model';
import { countActiveSubagents, groupTranscriptEntries, parseSubagentToolStep } from '../src/subagents';

describe('subagent tool detection', () => {
  test('identifies invoke_subagent, swarm add, and run_workflow steps while ignoring regular tools', () => {
    const regularRead: ToolStep = {
      id: 't1',
      type: 'tool',
      call: { toolCallId: 'c1', name: 'read_file', kind: 'read', title: 'Read file', status: 'completed' },
    };
    expect(parseSubagentToolStep(regularRead)).toBeUndefined();

    const subagent: ToolStep = {
      id: 't2',
      type: 'tool',
      call: {
        toolCallId: 'c2',
        name: 'invoke_subagent',
        title: 'Invoke subagent',
        status: 'in_progress',
        rawInput: {
          Role: 'Codebase Researcher',
          TypeName: 'research',
          Model: 'pro',
          Workspace: 'branch',
          Prompt: 'Audit all ACP request timeout handlers across src/.',
        },
      },
    };
    expect(parseSubagentToolStep(subagent)).toEqual({
      name: 'Codebase Researcher',
      agentType: 'research',
      task: 'Audit all ACP request timeout handlers across src/.',
      status: 'running',
      model: 'pro',
      badges: [{ text: 'branch', tone: 'info' }],
      depth: 1,
      workspaceMode: 'branch',
    });

    const swarmAdd: ToolStep = {
      id: 't3',
      type: 'tool',
      call: {
        toolCallId: 'c3',
        name: 'swarm',
        title: 'Swarm worker',
        status: 'completed',
        rawInput: { action: 'add', name: 'tester-1', brief: 'Run E2E verification suite' },
      },
    };
    expect(parseSubagentToolStep(swarmAdd)).toMatchObject({
      name: 'tester-1',
      agentType: 'swarm',
      status: 'done',
      badges: [{ text: 'swarm', tone: 'accent' }],
    });

    const swarmStatus: ToolStep = {
      id: 't4',
      type: 'tool',
      call: { toolCallId: 'c4', name: 'swarm', status: 'completed', rawInput: { action: 'status' } },
    };
    expect(parseSubagentToolStep(swarmStatus)).toBeUndefined();

    expect(countActiveSubagents([regularRead, subagent, swarmAdd])).toBe(1);
  });

  test('recognizes define_subagent, manage_subagents, send_message, schedule and groups consecutive subagents', () => {
    const defStep: ToolStep = {
      id: 'd1',
      type: 'tool',
      call: { toolCallId: 'cd1', name: 'define_subagent', status: 'completed', rawInput: { Name: 'auditor', Description: 'Audit security' } },
    };
    const msgStep: ToolStep = {
      id: 'm1',
      type: 'tool',
      call: { toolCallId: 'cm1', name: 'send_message', status: 'completed', rawInput: { Recipient: 'conv-1', Message: 'Status update' } },
    };
    const schedStep: ToolStep = {
      id: 's1',
      type: 'tool',
      call: { toolCallId: 'cs1', name: 'schedule', status: 'in_progress', rawInput: { Prompt: 'Check CI every 5m', CronExpression: '*/5 * * * *' } },
    };
    expect(parseSubagentToolStep(defStep)).toMatchObject({ agentType: 'define', badges: [{ text: 'define', tone: 'info' }] });
    expect(parseSubagentToolStep(msgStep)).toMatchObject({ agentType: 'message', badges: [{ text: 'message', tone: 'info' }] });
    expect(parseSubagentToolStep(schedStep)).toMatchObject({ agentType: 'schedule', status: 'running', badges: [{ text: 'schedule', tone: 'info' }] });

    const userMsg: ChatMessage = { id: 'u1', type: 'message', role: 'user', text: 'Go' };
    const promotedPlanTool: ToolStep = {
      id: 'p-tool',
      type: 'tool',
      promotedToPlan: true,
      call: { toolCallId: 'cp1', name: 'update_steps', status: 'completed' },
    };
    const planEntry: AgentPlan = {
      id: 'plan-1',
      type: 'plan',
      entries: [{ content: 'Audit', status: 'in_progress', priority: 'medium' }],
    };
    const soloSub: ToolStep = {
      id: 'solo',
      type: 'tool',
      call: { toolCallId: 'c-solo', name: 'invoke_subagent', status: 'completed', rawInput: { Role: 'Solo' } },
    };

    const grouped = groupTranscriptEntries([userMsg, defStep, msgStep, promotedPlanTool, planEntry, soloSub]);
    expect(grouped.map(g => g.kind)).toEqual(['single', 'subagent-group', 'single', 'single']);
    expect(grouped[1]).toMatchObject({
      kind: 'subagent-group',
      id: 'subgrp:d1',
      steps: [defStep, msgStep],
      indices: [1, 2],
    });
    expect(grouped.find(g => g.kind === 'single' && g.entry.id === 'p-tool')).toBeUndefined();
    expect(grouped[3]).toMatchObject({ kind: 'single', entry: soloSub, index: 5 });
  });
});
