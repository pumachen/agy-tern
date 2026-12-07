import type { AvailableCommand, SessionConfigOption, SessionConfigSelectOption } from '@agentclientprotocol/sdk';

export type LocalCommand = 'help' | 'keys' | 'update' | 'model' | 'effort' | 'thinking' | 'mode' | 'settings' | 'statusline' | 'usage' | 'context' | 'credits' | 'changelog' | 'permissions' | 'sessions' | 'fork' | 'turns' | 'queue' | 'new' | 'rename' | 'title' | 'account' | 'switch-account' | 'login' | 'logout' | 'changes' | 'commits' | 'tasks' | 'paste-image' | 'copy' | 'find' | 'codesearch' | 'export' | 'expand' | 'collapse' | 'mcp' | 'plugins' | 'skills' | 'hooks' | 'artifact' | 'templates' | 'agents' | 'add-dir' | 'open' | 'btw' | 'remote-control' | 'follow' | 'profile' | 'doc' | 'worktree' | 'rewind' | 'pin-file' | 'mic' | 'agy' | 'exit';
export type CommandCategory = 'frontend' | 'workflow' | 'skill';

const CORE_WORKFLOWS = new Set([
  'goal', 'compact', 'schedule', 'browser', 'plan', 'grill-me', 'teamwork', 'learn', 'boost', 'swarm', 'review', 'init',
]);
export interface Command {
  name: string;
  description: string;
  local?: LocalCommand;
  hint?: string;
}

const LOCAL: readonly Command[] = [
  { name: 'model', local: 'model', description: 'Choose a model, configure Orchestrator, or run `/model <model> <prompt>`', hint: 'model [prompt]' },
  { name: 'effort', local: 'effort', description: 'Choose reasoning effort level for this session', hint: 'low|medium|high|xhigh|max' },
  { name: 'thinking', local: 'thinking', description: 'Toggle live thinking display in transcript (synced with showThinking)', hint: 'on|off' },
  { name: 'mode', local: 'mode', description: 'Switch execution mode (default, accept-edits, plan) or press Shift+Tab', hint: 'mode' },
  { name: 'fork', local: 'fork', description: 'Clone current conversation thread into a parallel ACP session', hint: '[name]' },
  { name: 'context', local: 'context', description: 'Inspect context window capacity, attachments, and auto-compaction' },
  { name: 'usage', local: 'usage', description: 'View session usage, activity heatmap, and official account quota' },
  { name: 'account', local: 'account', description: 'Sign in, switch accounts through official login, or check quota' },
  { name: 'switch-account', local: 'switch-account', description: 'Confirm logout and switch account via official login' },
  { name: 'login', local: 'login', description: 'Open official sign-in options, including while disconnected' },
  { name: 'logout', local: 'logout', description: 'Disconnect profile and sign out of shared Antigravity auth' },
  { name: 'changes', local: 'changes', description: 'Review session file edits and git working tree status' },
  { name: 'commits', local: 'commits', description: 'View GitHub-style commit contribution heatmap and recent git history' },
  { name: 'tasks', local: 'tasks', description: 'Inspect live child processes, view live command output, or kill running tasks' },
  { name: 'paste-image', local: 'paste-image', description: 'Attach a screenshot or image directly from system clipboard' },
  { name: 'copy', local: 'copy', description: 'Copy the latest assistant response, n-th reply, or latest /btw answer', hint: 'n|btw' },
  { name: 'find', local: 'find', description: 'Search messages, tools, thoughts, and diffs in this conversation', hint: 'query' },
  { name: 'codesearch', local: 'codesearch', description: 'Search code across the active workspace with ripgrep', hint: 'query' },
  { name: 'turns', local: 'turns', description: 'Browse conversation turns, jump to any prompt, or view pinned turns', hint: 'query' },
  { name: 'queue', local: 'queue', description: 'Inspect, reorder, edit, or drop queued follow-up prompts' },
  { name: 'export', local: 'export', description: 'Save current conversation transcript to Markdown or JSON in workspace', hint: 'file.md|json' },
  { name: 'templates', local: 'templates', description: 'Save, browse, and insert reusable prompt templates for this workspace' },
  { name: 'expand', local: 'expand', description: 'Expand all thought and tool cards (or press Ctrl+O)' },
  { name: 'collapse', local: 'collapse', description: 'Collapse all thought and tool cards (or press Ctrl+O)' },
  { name: 'mcp', local: 'mcp', description: 'Inspect, toggle, add, remove, or reload official agy MCP servers' },
  { name: 'plugins', local: 'plugins', description: 'Browse, toggle, install, import, validate, or sign in to official plugins' },
  { name: 'skills', local: 'skills', description: 'Browse loaded workspace, global, plugin, and built-in Agent Skills', hint: 'query|reload' },
  { name: 'hooks', local: 'hooks', description: 'Inspect configured workspace, global, and plugin lifecycle hooks' },
  { name: 'artifact', local: 'artifact', description: 'Browse and review conversation artifacts (or press Ctrl+R)', hint: 'name' },
  { name: 'agents', local: 'agents', description: 'Inspect configured agents and active workspace roots' },
  { name: 'add-dir', local: 'add-dir', description: 'Inspect or add an extra directory root to the active workspace', hint: 'path' },
  { name: 'open', local: 'open', description: 'Open a workspace file in the viewer (or pass `--split`)', hint: 'path' },
  { name: 'btw', local: 'btw', description: 'Ask a quick side question without interrupting the main conversation', hint: 'question' },
  { name: 'remote-control', local: 'remote-control', description: 'Check, start, or stop the official agy remote-control daemon' },
  { name: 'follow', local: 'follow', description: 'Toggle automatic live preview of edited files and artifacts in a Tern split', hint: 'on|off' },
  { name: 'profile', local: 'profile', description: 'Inspect, save, or clear workspace preset (model, effort, mode, dirs, account hint)', hint: 'save|clear|account <email>' },
  { name: 'doc', local: 'doc', description: 'Open a Markdown file or the latest assistant reply in interactive doc review with margin comments', hint: '[path]' },
  { name: 'worktree', local: 'worktree', description: 'Manage isolated git worktrees and launch parallel agy-tern panes per branch', hint: '[new <branch>|remove <path>]' },
  { name: 'rewind', local: 'rewind', description: 'Inspect per-turn git checkpoints and roll back tracked workspace changes safely' },
  { name: 'pin-file', local: 'pin-file', description: 'Pin or unpin a sticky workspace file that stays attached across turns', hint: '[path|clear]' },
  { name: 'mic', local: 'mic', description: 'Start, stop, or inspect official agy mic-serve loopback microphone daemon', hint: 'start|stop|status' },
  { name: 'agy', local: 'agy', description: 'Hand off temporarily to official agy CLI (for /plugin sign-in or /permissions rules) and return' },
  { name: 'settings', local: 'settings', description: 'Change model, reasoning, appearance, and session options' },
  { name: 'statusline', local: 'statusline', description: 'Configure status bar, legend, and composer dock layout' },
  { name: 'permissions', local: 'permissions', description: 'Inspect mode, approval policy and sandbox visibility' },
  { name: 'sessions', local: 'sessions', description: 'Browse and resume conversations in this workspace' },
  { name: 'new', local: 'new', description: 'Start a separate conversation through official ACP' },
  { name: 'rename', local: 'rename', description: 'Set a local name for this conversation' },
  { name: 'title', local: 'title', description: 'Set local conversation name or inspect terminal title behavior', hint: 'on|off|name' },
  { name: 'credits', local: 'credits', description: 'Read the official CLI account credits report' },
  { name: 'changelog', local: 'changelog', description: 'Read the official CLI release notes' },
  { name: 'update', local: 'update', description: 'Check for or install the latest agy-tern GitHub release' },
  { name: 'keys', local: 'keys', description: 'Browse keyboard shortcuts and composer controls' },
  { name: 'help', local: 'help', description: 'Browse all commands available in this session' },
  { name: 'exit', local: 'exit', description: 'Close this frontend and its agy session' },
];
const ALIASES: Readonly<Record<string, string>> = {
  quota: 'usage',
  config: 'settings',
  preferences: 'settings',
  prefs: 'settings',
  theme: 'settings',
  quit: 'exit',
  commands: 'help',
  palette: 'help',
  shortcuts: 'keys',
  hotkeys: 'keys',
  keybindings: 'keys',
  upgrade: 'update',
  resume: 'sessions',
  conversation: 'sessions',
  conversations: 'sessions',
  conv: 'sessions',
  'conv-switch': 'sessions',
  switch: 'sessions',
  branch: 'fork',
  name: 'rename',
  reauth: 'switch-account',
  diff: 'changes',
  heatmap: 'commits',
  contributions: 'commits',
  search: 'find',
  cs: 'codesearch',
  outline: 'turns',
  jump: 'turns',
  queued: 'queue',
  plugin: 'plugins',
  artifacts: 'artifact',
  mcps: 'mcp',
  agent: 'agents',
  models: 'model',
  ctx: 'context',
  status: 'context',
  clear: 'new',
  rc: 'remote-control',
  remote: 'remote-control',
  official: 'agy',
  snippets: 'templates',
  running: 'tasks',
  ps: 'tasks',
  clip: 'paste-image',
  preset: 'profile',
  wt: 'worktree',
  checkpoint: 'rewind',
  checkpoints: 'rewind',
  undo: 'rewind',
  pin: 'pin-file',
  unpin: 'pin-file',
  voice: 'mic',
  record: 'mic',
};
const ALIAS_PATTERN = new RegExp(`^\\/(${Object.keys(ALIASES).join('|')})(?=\\s|$)`);

export function commandCategory(command: Command): CommandCategory {
  if (command.local) return 'frontend';
  return CORE_WORKFLOWS.has(command.name.toLowerCase()) ? 'workflow' : 'skill';
}

export function commandCatalog(advertised: readonly AvailableCommand[]): Command[] {
  const commands = new Map(LOCAL.map(command => [command.name, command]));
  for (const command of advertised) {
    const name = command.name.replace(/^\//, '');
    if (!commands.has(name)) commands.set(name, {
      name, description: command.description, hint: command.input?.hint,
    });
  }
  return [...commands.values()];
}

export function commandQuery(text: string): string | undefined {
  return /^\/[^\s]*$/.test(text) ? text.slice(1) : undefined;
}

export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const needle = query.toLowerCase().replace(/^\//, '');
  if (!needle) {
    return [...commands].sort((a, b) => {
      const catRank = (cmd: Command): number => {
        const cat = commandCategory(cmd);
        return cat === 'frontend' ? 0 : cat === 'workflow' ? 1 : 2;
      };
      return catRank(a) - catRank(b);
    });
  }
  const scored: Array<{ command: Command; rank: number; catRank: number; index: number }> = [];
  for (const [index, command] of commands.entries()) {
    const name = command.name.toLowerCase();
    const desc = command.description.toLowerCase();
    const rank = name === needle ? 0 : name.startsWith(needle) ? 1 : name.includes(needle) ? 2 : desc.includes(needle) ? 3 : -1;
    if (rank >= 0) {
      const cat = commandCategory(command);
      const catRank = cat === 'frontend' ? 0 : cat === 'workflow' ? 1 : 2;
      scored.push({ command, rank, catRank, index });
    }
  }
  scored.sort((a, b) => a.rank - b.rank || a.catRank - b.catRank || a.index - b.index);
  return scored.map(entry => entry.command);
}

export function resolveCommand(text: string, commands: readonly Command[]): { command: Command; args: string } | undefined {
  const input = text.trim().replace(ALIAS_PATTERN, (_match, name: string) =>
    `/${ALIASES[name]}`);
  let matched: Command | undefined;
  for (const command of commands) {
    const prefix = `/${command.name}`;
    if ((input === prefix || input.startsWith(`${prefix} `) || input.startsWith(`${prefix}\n`)) &&
      (!matched || command.name.length > matched.name.length)) matched = command;
  }
  return matched ? { command: matched, args: input.slice(matched.name.length + 1).trim() } : undefined;
}

export function configValues(option: SessionConfigOption): SessionConfigSelectOption[] {
  if (option.type !== 'select') return [];
  return option.options.flatMap(entry => 'group' in entry ? entry.options : [entry]);
}

export function modelOption(options: readonly SessionConfigOption[]): SessionConfigOption | undefined {
  return options.find(option => option.category === 'model') ?? options.find(option => option.id === 'model');
}

export function configLabel(option: SessionConfigOption): string {
  return option.type === 'boolean' ? (option.currentValue ? 'On' : 'Off') :
    configValues(option).find(value => value.value === option.currentValue)?.name ?? option.currentValue;
}
