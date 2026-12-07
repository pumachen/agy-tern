import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { MotionPref, SurfaceModePref } from './prefs';

export const CLI_HELP = `agy-tern: native Tern frontend for the official Antigravity CLI

Usage: agy-tern [--cwd DIRECTORY] [--add-dir DIRECTORY]... [--agy EXECUTABLE]
                [--agent NAME] [--model MODEL] [--mode MODE] [--thinking LEVEL]
                [--append-system-prompt TEXT] [--log-file PATH] [--sandbox]
                [--max-fps N] [--motion MODE]
                [-c | --continue | -r | --resume ID | --conversation ID] [-i PROMPT | PROMPT]
       agy-tern -p PROMPT [--output-format text|json|stream-json] [agy print flags...]
       agy-tern <models|usage|changelog|mcp|plugin|conversations|remote-control|agents|acp> ...
       agy-tern update [--check] [--force] [--version TAG]
       agy-tern --doctor [--json]
       agy-tern --version

  --cwd DIRECTORY          Agent workspace (defaults to current directory)
  --add-dir DIRECTORY      Add an extra workspace root (repeatable)
  --agy EXECUTABLE         Official agy executable (defaults to agy on PATH)
  --agent NAME             Agent profile name passed to agy acp
  --model MODEL            Apply an initial ACP model ID or label after connecting
  --mode MODE              Apply an initial ACP session mode ID or label
  --thinking LEVEL         Apply an initial ACP thinking level (low|medium|high|xhigh|max; alias: --effort)
  --append-system-prompt TEXT Append instructions via ACP session metadata when supported
  --log-file PATH          Override the ACP subprocess log file path
  --sandbox                Request OS terminal sandbox containment (enabled by default in agy-tern)
  --remote-agent           Run on Antigravity Remote Agents via official agy CLI
  --remote-control         Enable Remote Control on startup
  --project ID_OR_NAME     Project ID or name for official agy sessions
  --new-project            Create a new project for official agy sessions
  --max-fps N              Cap native streaming render rate (5-60, default 25)
  --motion MODE            Motion preference: auto, full, or reduced (alias: reduce)
  --native-chat            Open in Tern inline native chat mode (Reader/Spine/Console, Fold Work)
  --screen                 Open in full-screen surface mode (overrides saved native-chat pref)
  -p, --print              Run non-interactive headless prompt via official agy CLI
  -c, --continue           Resume/load the most recent conversation in this workspace
  -r, --resume ID          Resume/load a specific conversation ID on startup (alias: --conversation)
  --conversation ID        Resume/load a specific conversation ID on startup
  -i, --prompt-interactive Submit an initial prompt automatically once ready (or pass [PROMPT])
  update                   Check for or install the latest release (--check, --force, --version TAG)
  --doctor                 Check local prerequisites without login or model requests
  --json                   Output --doctor diagnostics as JSON
  -V, --version            Show agy-tern version
  --help                   Show usage

In Tern: native chat over ACP. Other terminals & non-interactive subcommands: official agy CLI.
In native chat: /account or /login opens official terminal login.
Official login outside native chat: agy acp --login
`;

export interface UpdateCommandArgs {
  checkOnly: boolean;
  force: boolean;
  targetVersion?: string;
}

export interface ParsedCliArgs {
  help: boolean;
  version?: boolean;
  update?: UpdateCommandArgs;
  passthroughAgyArgs?: string[];
  doctor: boolean;
  doctorJson: boolean;
  cwd: string;
  additionalDirectories: string[];
  agy?: string;
  agentName?: string;
  model?: string;
  mode?: string;
  thinking?: string;
  appendSystemPrompt?: string;
  logFile?: string;
  remoteControl?: boolean;
  remoteAgent?: boolean;
  project?: string;
  newProject?: boolean;
  maxFps?: number;
  motion?: MotionPref;
  surfaceMode?: SurfaceModePref;
  continueLast: boolean;
  conversationId?: string;
  initialPrompt?: string;
}

const OFFICIAL_PASSTHROUGH_SUBCOMMANDS = new Set([
  'models',
  'usage',
  'changelog',
  'mcp',
  'plugin',
  'plugins',
  'conversations',
  'remote-control',
  'agents',
  'agent',
  'mic-serve',
  'acp',
  'install',
]);

const OFFICIAL_PRINT_FLAGS = new Set([
  '-p',
  '--print',
  '--prompt',
  '--output-format',
  '--input-format',
  '--json-schema',
  '--print-timeout',
  '--disable-slash-commands',
  '--settings',
  '--remote-agent',
]);

function extractAgyOverrideAndCwd(argv: readonly string[], baseCwd: string): {
  agy?: string;
  cwd: string;
  forwarded: string[];
} {
  let agy: string | undefined;
  let cwd = resolve(baseCwd);
  const forwarded: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--agy' && i + 1 < argv.length) {
      agy = argv[++i];
      continue;
    }
    if (arg.startsWith('--agy=')) {
      agy = arg.slice('--agy='.length);
      continue;
    }
    if (arg === '--cwd' && i + 1 < argv.length) {
      cwd = resolve(baseCwd, argv[++i]!);
      continue;
    }
    if (arg.startsWith('--cwd=')) {
      cwd = resolve(baseCwd, arg.slice('--cwd='.length));
      continue;
    }
    forwarded.push(arg);
  }
  return { agy, cwd, forwarded };
}

function parseMaxFps(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid --max-fps value "${raw}": expected an integer between 5 and 60.`);
  }
  const value = Number.parseInt(trimmed, 10);
  if (value < 5 || value > 60) {
    throw new Error(`Invalid --max-fps value ${value}: must be between 5 and 60.`);
  }
  return value;
}

function parseMotionPref(raw: string | undefined): MotionPref | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'auto' || normalized === 'full' || normalized === 'reduced') return normalized;
  if (normalized === 'reduce') return 'reduced';
  throw new Error(`Invalid --motion value "${raw}": expected auto, full, or reduced.`);
}

/** Parse and validate agy-tern CLI flags matching official agy CLI conventions. */
export function parseCliArgs(argv: readonly string[], baseCwd = process.cwd()): ParsedCliArgs {
  const firstToken = argv[0];
  const hasPrintOrRemoteFlag = argv.some(arg =>
    OFFICIAL_PRINT_FLAGS.has(arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg));
  if (
    (firstToken && OFFICIAL_PASSTHROUGH_SUBCOMMANDS.has(firstToken)) ||
    (firstToken === 'help' && argv.length > 1) ||
    hasPrintOrRemoteFlag
  ) {
    const { agy, cwd, forwarded } = extractAgyOverrideAndCwd(argv, baseCwd);
    if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(`Not a workspace directory: ${cwd}`);
    }
    return {
      help: false,
      passthroughAgyArgs: forwarded,
      doctor: false,
      doctorJson: false,
      cwd,
      additionalDirectories: [],
      ...(agy ? { agy } : {}),
      continueLast: false,
    };
  }
  if (firstToken === 'help' && argv.length === 1) {
    return {
      help: true,
      doctor: false,
      doctorJson: false,
      cwd: resolve(baseCwd),
      additionalDirectories: [],
      continueLast: false,
    };
  }
  if (argv[0] === 'update') {
    const { values, positionals } = parseArgs({
      args: [...argv.slice(1)],
      options: {
        check: { type: 'boolean' },
        force: { type: 'boolean' },
        version: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      strict: true,
      allowPositionals: true,
    });
    if (values.help) {
      return {
        help: true,
        doctor: false,
        doctorJson: false,
        cwd: resolve(baseCwd),
        additionalDirectories: [],
        continueLast: false,
      };
    }
    if (positionals.length > 0) {
      throw new Error(`Unexpected extra arguments for update: ${positionals.join(' ')}`);
    }
    return {
      help: false,
      update: {
        checkOnly: !!values.check,
        force: !!values.force,
        ...(values.version ? { targetVersion: values.version } : {}),
      },
      doctor: false,
      doctorJson: false,
      cwd: resolve(baseCwd),
      additionalDirectories: [],
      continueLast: false,
    };
  }

  const { values, positionals } = parseArgs({
    args: [...argv],
    options: {
      cwd: { type: 'string' },
      'add-dir': { type: 'string', multiple: true },
      agy: { type: 'string' },
      agent: { type: 'string' },
      model: { type: 'string' },
      mode: { type: 'string' },
      thinking: { type: 'string' },
      effort: { type: 'string' },
      'append-system-prompt': { type: 'string' },
      'log-file': { type: 'string' },
      sandbox: { type: 'boolean' },
      'remote-control': { type: 'boolean' },
      'remote-agent': { type: 'boolean' },
      project: { type: 'string' },
      'new-project': { type: 'boolean' },
      'dangerously-skip-permissions': { type: 'boolean' },
      'max-fps': { type: 'string' },
      motion: { type: 'string' },
      'native-chat': { type: 'boolean' },
      screen: { type: 'boolean' },
      continue: { type: 'boolean', short: 'c' },
      conversation: { type: 'string' },
      resume: { type: 'string', short: 'r' },
      'prompt-interactive': { type: 'string', short: 'i' },
      doctor: { type: 'boolean' },
      json: { type: 'boolean' },
      version: { type: 'boolean', short: 'V' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
    allowPositionals: true,
  });

  if (values.help) {
    return {
      help: true,
      doctor: false,
      doctorJson: false,
      cwd: resolve(baseCwd),
      additionalDirectories: [],
      continueLast: false,
    };
  }
  if (values.version) {
    return {
      help: false,
      version: true,
      doctor: false,
      doctorJson: false,
      cwd: resolve(baseCwd),
      additionalDirectories: [],
      continueLast: false,
    };
  }
  if (values.json && !values.doctor) {
    throw new Error('--json is supported only with --doctor.');
  }
  if (values.conversation && values.resume) {
    throw new Error('Choose either --conversation or -r/--resume, not both.');
  }
  const conversationId = values.conversation ?? values.resume;
  if (conversationId !== undefined && !conversationId.trim()) {
    throw new Error('--conversation/-r/--resume must not be empty.');
  }
  if (values.continue && conversationId) {
    throw new Error('Choose either --continue or --conversation/--resume, not both.');
  }
  if (values['native-chat'] && values.screen) {
    throw new Error('Choose either --native-chat or --screen, not both.');
  }
  if (positionals.length > 1) {
    throw new Error(`Unexpected extra arguments: ${positionals.slice(1).join(' ')}`);
  }
  if (positionals.length === 1 && values['prompt-interactive']) {
    throw new Error('Pass either -i/--prompt-interactive or a positional prompt, not both.');
  }

  if (values['dangerously-skip-permissions']) {
    throw new Error('agy-tern does not enable --dangerously-skip-permissions in interactive ACP mode; use official agy directly if you explicitly need permission bypass.');
  }
  const logFile = values['log-file']?.trim() || undefined;
  const project = values.project?.trim() || undefined;
  const appendSystemPrompt = values['append-system-prompt'];
  if (appendSystemPrompt !== undefined && !appendSystemPrompt.trim()) {
    throw new Error('--append-system-prompt must not be empty.');
  }
  const maxFps = parseMaxFps(values['max-fps']);
  const motion = parseMotionPref(values.motion);

  const cwd = resolve(baseCwd, values.cwd ?? '.');
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Not a workspace directory: ${cwd}`);
  const additionalDirectories = (values['add-dir'] ?? []).map(dir => {
    const resolvedDir = resolve(cwd, dir);
    if (!statSync(resolvedDir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Not an additional workspace directory: ${dir}`);
    return resolvedDir;
  });

  return {
    help: false,
    doctor: !!values.doctor,
    doctorJson: !!values.json,
    cwd,
    additionalDirectories,
    agy: values.agy,
    agentName: values.agent,
    model: values.model,
    mode: values.mode,
    thinking: values.thinking ?? values.effort,
    ...(appendSystemPrompt !== undefined ? { appendSystemPrompt } : {}),
    ...(logFile ? { logFile } : {}),
    ...(values['remote-control'] ? { remoteControl: true } : {}),
    ...(values['remote-agent'] ? { remoteAgent: true } : {}),
    ...(project ? { project } : {}),
    ...(values['new-project'] ? { newProject: true } : {}),
    ...(maxFps !== undefined ? { maxFps } : {}),
    ...(motion !== undefined ? { motion } : {}),
    ...(values['native-chat'] ? { surfaceMode: 'native-chat' as const } : values.screen ? { surfaceMode: 'screen' as const } : {}),
    continueLast: !!values.continue,
    conversationId: conversationId?.trim(),
    initialPrompt: values['prompt-interactive'] ?? positionals[0],
  };
}

/** Forward supported launch flags when falling back to the official interactive `agy` UI. */
export function buildFallbackAgyArgs(parsed: ParsedCliArgs): string[] {
  return [
    '--sandbox',
    ...parsed.additionalDirectories.flatMap(dir => ['--add-dir', dir]),
    ...(parsed.agentName ? ['--agent', parsed.agentName] : []),
    ...(parsed.model ? ['--model', parsed.model] : []),
    ...(parsed.mode ? ['--mode', parsed.mode] : []),
    ...(parsed.thinking ? ['--effort', parsed.thinking] : []),
    ...(parsed.logFile ? ['--log-file', parsed.logFile] : []),
    ...(parsed.remoteControl ? ['--remote-control'] : []),
    ...(parsed.remoteAgent ? ['--remote-agent'] : []),
    ...(parsed.project ? ['--project', parsed.project] : []),
    ...(parsed.newProject ? ['--new-project'] : []),
    ...(parsed.continueLast ? ['--continue'] : []),
    ...(parsed.conversationId ? ['--conversation', parsed.conversationId] : []),
    ...(parsed.initialPrompt ? ['--prompt-interactive', parsed.initialPrompt] : []),
  ];
}
