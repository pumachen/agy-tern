<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/antigravity-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/antigravity-lockup.svg" />
    <img alt="Google Antigravity" src="assets/antigravity-lockup.svg" height="44" />
  </picture>
</p>

# agy-tern

[![CI](https://github.com/oktavsm/agy-tern/actions/workflows/ci.yml/badge.svg)](https://github.com/oktavsm/agy-tern/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/oktavsm/agy-tern?include_prereleases&sort=semver)](https://github.com/oktavsm/agy-tern/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Bun >= 1.2.22](https://img.shields.io/badge/Bun-%3E%3D1.2.22-black)](https://bun.sh/)

Native [Tern](https://docs.stencil.so/tern/protocol/index.md) terminal frontend built for the official Antigravity CLI (`agy`) over the [Agent Client Protocol (ACP)](https://agentclientprotocol.com/).

`agy-tern` spawns `agy acp --sandbox` as a subprocess and renders streaming replies, collapsible reasoning traces, task plans, diffs, clickable tool outputs, media inspection, interactive follow-up modals, and explicit one-time approvals natively through the Tern Surface Protocol (TSP).

> **Third-party notice**: `agy-tern` is an independent open-source frontend, not an official Google or Stencil product. Authentication, credentials, model routing, tool execution, and Google API communication remain inside the official `agy` binary. Using the official CLI does not bypass account limits or quotas.

---

## Install (No `git clone` Needed)

Install the latest verified GitHub Release directly into `~/.local/share/agy-tern` and link `~/.local/bin/agy-tern` in one command:

```sh
curl -fsSL https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.sh | bash
```

Prerequisites:
- [Bun](https://bun.sh/) `>= 1.2.22` (pass `AGY_TERN_INSTALL_BUN=1` before `curl` if you want the installer to set up Bun automatically)
- Official Antigravity CLI (`agy`) with `agy acp` support
- [Tern](https://docs.stencil.so/tern/protocol/index.md) terminal with Surface Protocol support (non-Tern terminals automatically fall back to `agy --sandbox`)

Sign in once through `agy` (`agy acp --login`, or inside `/account` on first launch), then start inside any project directory:

```sh
agy-tern
```

<details>
<summary>Alternative install, uninstall, and troubleshooting</summary>

- **Install a specific release tag**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/oktavsm/agy-tern/main/scripts/install.sh | bash -s -- --version v0.2.0
  ```
- **Install from a local git clone**:
  ```sh
  git clone https://github.com/oktavsm/agy-tern.git
  cd agy-tern
  ./scripts/install.sh
  ```
- **Uninstall**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/oktavsm/agy-tern/main/scripts/install.sh | bash -s -- --uninstall
  ```
- **`agy-tern: command not found`**: Add `~/.local/bin` to your shell `PATH`:
  ```sh
  export PATH="$HOME/.local/bin:$PATH"
  ```
- **Not authenticated**: Run `agy acp --login` in your shell or open `/account` inside `agy-tern`.
- **macOS clipboard image paste**: Works out of the box via built-in `osascript` (or `pngpaste` if installed) for `Ctrl+V` / `Alt+V` / `/paste-image` (`pbcopy` handles text copy).
- **Linux clipboard copy/paste**: `scripts/install.sh` automatically installs `wl-clipboard` (Wayland) or `xclip` (X11) via `dnf`, `apt-get`, `pacman`, `zypper`, `apk`, or `xbps-install` when missing (pass `--no-clipboard-deps` to skip). Use `Ctrl+V` or `Alt+V` (or `/paste-image`) for screenshots and copied image files; `Ctrl+Shift+V` performs terminal paste (image paths auto-attach).
- **Optional Tern companion bridge plugin (`agy-tern-bridge`)**: When Tern is detected, `scripts/install.sh` installs `tern-plugin/agy-tern-bridge` (`plugin.toml`, `window.luau`, `host.luau`) into `~/.config/tern/plugins/agy-tern-bridge` (pass `--no-tern-plugin` to skip). It provides the persistent **Antigravity Mission Control** block (`[[blocks]]`, Desktop/Web/Mobile), the `agy-cli` command lens (`[[lenses]]` for `agy usage|conversations|mcp|plugin`), Carly orchestrator exports (`list_panes`, `focus_waiting`, `dispatch`, `open_worktree`), the **Antigravity Deck** (`agy-deck`) widget bar item + hover card, the **Jump to waiting agy-tern pane** command, and shortcut bridges (`Ctrl+V` image paste on Wayland/X11/macOS, `Ctrl+Home`/`Ctrl+End` scroll, overlay-aware `Ctrl+A`) without modifying Tern themes or patching JS bundles. Pass `--configure-tern` to also register `Antigravity (ACP)` under `agents.custom` and merge `agent_command: "agy-tern"` + `ctrl+a` into `~/.config/tern/settings.json` (creates `settings.json.bak`).

</details>

---

## Updating

`agy-tern` checks for new releases passively once every 24 hours on startup (showing a toast notification when an upgrade is published) and provides a built-in self-updater with SHA-256 checksum verification:

```sh
agy-tern update          # Download & install the latest verified release
agy-tern update --check  # Check if a newer release is available without modifying files
```

If you run `agy-tern` from a clean local git clone instead of a release archive, `agy-tern update` pulls fast-forward commits and rebuilds `dist/cli.js` automatically. Set `AGY_TERN_NO_UPDATE_CHECK=1` to silence the passive 24h startup check.

---

## Preview

![Conversation transcript, clickable tasks, inline diffs, and centered rounded composer](assets/preview-conversation.png)

<details>
<summary>More screenshots: Interactive follow-up modal & ready screen with chatbox Usage bar</summary>

**ACP Follow-Up Question Modal (`elicitation/create`)**

![Interactive follow-up question modal](assets/preview-followup-modal.png)

**Ready View & Clickable Usage Control Bar**

![Ready view with centered rounded chatbox and clickable Usage button](assets/preview-ready.png)

</details>

---

## Everyday Usage

Launch inside any workspace in Tern:

```sh
agy-tern                                          # Start a new interactive session in the current folder
agy-tern -c                                       # Resume the latest session in this workspace
agy-tern --cwd /path/to/repo --add-dir ../shared  # Workspace + extra context directories
agy-tern --model gemini-4-hydrogen --thinking high --mode plan
agy-tern --doctor                                 # Verify agy, tern, Bun, and clipboard setup
```

### Core Workflows

> Looking for the complete catalog of every capability from `v0.1.0` through `v2.0.0`? Read [FEATURES.md](FEATURES.md), or see the `v0.5.0` to `v2.0.0` release highlights in [WHATS_NEW.md](WHATS_NEW.md).

- **Startup & Turn Visibility**: Multi-stage connection progress (`Starting agy process (1/4)` through `Ready`), live `starburst` task indicator with elapsed time, and scrollable transcript with persistent draggable scrollbar.
- **Centered Rounded Composer**: Type messages normally, press `/` for slash commands, press `@` to attach tracked, untracked, or `[gitignored]` files and `@dir/` folders, and click **Usage** or model/effort/mode buttons directly inside the composer bar.
- **Clickable Tasks & Media**: Click any file-read task in the transcript to inspect the file in a centered modal; use inline pill actions (`Open file`, `Inspect`, `Inspect diff`, `Split`, `Copy`) on any tool step; paste screenshots with `Alt+V` or `/paste-image`.
- **Interactive Follow-Up Questions**: ACP `elicitation/create` prompts and `ask_question` follow-ups open in a centered interactive modal supporting single-select, multi-select, text/number/boolean inputs, and URL prompts.
- **Cross-Workspace Sessions, Storage & Chat Search (`/sessions`, `/conversations`)**: Switch between **`This folder`**, **`All workspaces`** (sessions from any folder reported by `agy`, showing each session's origin workspace), and **`Local named`**. Search matches **titles, local labels, folder names, session IDs, and cached chat message content** (`Chat match`), and inspect disk usage or compact idle conversations via official `agy conversations list|compact`.
- **Smart Tool Output Rendering & Live Previews**: Automatically renders error outputs as interactive `<stacktrace>` frames (JS/TS/Bun/Node, Python, Go, Rust, Java/Kotlin) with local code excerpts, double-click jump to Tern split, and **Fix this error**; renders structured JSON tool outputs as foldable `<json>` trees; preserves test runner colors via native `<ansi>`; and offers 1-click embedded `<web>` previews for `localhost` / `127.0.0.1` dev server URLs.
- **Interactive `<doc>` Plan Review & Right-Side Sheet**: Open any assistant reply or Markdown file in `/doc` (or click **Review doc**) to annotate prose with native Tern margin comments and send structured revision feedback back to Antigravity. Toggle **Dock right** / **Center modal** on Inspect, Doc Review, Task Inspect, and Context panels (or set `Inspector & doc review dock layout` in `/settings`) to work beside the live conversation.
- **Git Turn Checkpoints, Sticky Context Pins & Telemetry**: Automatically snapshots tracked files via lightweight `git write-tree` before each turn (without touching `git stash` or your git index) so `/rewind` previews diffs and safely rolls back a turn; pin recurring files across turns with `/pin-file`; answer choice-based follow-ups inline via `<questions>`; and view turn latency + context growth `<chart>` graphs inside `/context`.
- **Parallel Git Worktrees, Mission Control Block, CLI Lenses & Carly**: Run `/worktree` to launch isolated parallel `agy-tern` agents in new Tern tabs or splits per branch; monitor every running or waiting pane from the persistent **Antigravity Mission Control** block (Desktop/Web/Mobile) or `agy-deck` widget; inspect `agy usage|conversations|mcp|plugin` via native Tern command lenses in regular shells; and orchestrate panes from Carly via `tern.carly.export`.
- **Deep Tern Integration & Native Chat Mode**: Emits native Tern `chatPart`/`composerPart` semantic tags, `tool` metadata (`command` hover-copy, `access`, `intent`), `<agent>` cards for live subagents/swarms, `<tool status="ask">` approval styling, `send`/`sendable` atomic prompt submission (for Tern **Send Selection to Agent**, **Reply with Selection**, Carly, and Workplane), and `lightDismiss` on info modals. Opt into Tern's inline native chat mode (`--native-chat` or `/settings`) for live **Reader / Spine / Console** styles and **Fold Work**.
- **Workspace Cockpit & Profiles**: Toggle `/follow` to auto-preview edited files and generated image artifacts in a Tern preview split, manage per-folder presets (model, effort, mode, `--add-dir`, and `AGY_ACCOUNT` hint) via `/profile`, fork any conversation from `/turns`, copy portable resume commands in `/sessions`, get 1-click **Compact** advice above 75% context usage, and toggle loopback `agy mic-serve` with `/mic`.
- **Usage & Account Details (`/usage`, `/account`)**: View quota meters, reset countdowns, daily **Antigravity usage activity heatmap**, ACP context token metrics, and the **`Details`** tab (tier, auth boundary, sign-in method, active session runtime, model/thinking/mode, capabilities, and remaining context tokens).
- **One-Time Safety Approvals**: Tool permission requests show diffs and commands inline. Use `Tab`, `Ctrl+Y` (allow once), and `Ctrl+N` (deny); `Enter` never approves a tool call.

<details>
<summary>CLI Flags Reference</summary>

| Flag / Command | Description |
| --- | --- |
| `update [--check] [--force] [--version TAG]` | Check or install the latest verified release from GitHub Releases |
| `--cwd <dir>` | Set primary workspace directory |
| `--add-dir <dir>` | Attach an additional workspace root (repeatable; forwarded to `agy` and indexed for `@file`) |
| `--agent <name>` | Select configured custom `agy` agent profile |
| `--model <id\|name>` | Apply initial ACP `model` session option once connected |
| `--mode <id\|name>` | Apply initial ACP `mode` session option once connected |
| `--thinking`, `--effort <level>` | Apply initial ACP reasoning effort option |
| `--append-system-prompt <text>` | Append instructions via ACP session metadata when advertised |
| `--max-fps <5-60>` | Cap streaming frame rate (default `25`; lower values like `15` save CPU/battery) |
| `--motion <auto\|full\|reduced>` | Override animation preference (`reduced` limits cadence to <=12 FPS) |
| `--native-chat` / `--screen` | Launch in Tern inline native chat mode (Reader/Spine/Console, Fold Work) or dedicated full-screen mode |
| `-c`, `--continue` | Resume the most recent ACP session in this workspace |
| `-r`, `--resume`, `--conversation <id>` | Load a specific saved ACP session ID |
| `-i`, `--prompt-interactive`, `[PROMPT]` | Start interactively with an initial prompt |
| `--agy <path>` | Override the `agy` executable path (absolute or `PATH`-resolved) |
| `--doctor [--json]` | Verify `agy`, `tern`, clipboard tools, and launcher symlink |
| `-V`, `--version` | Print installed `agy-tern` version |
| `-h`, `--help` | Show CLI usage help |

</details>

<details>
<summary>Keyboard Controls & Slash Commands</summary>

**Keyboard Controls**:
- **Send / Queue / `@` Attachments**: `Enter` sends (or queues follow-up prompts while busy); `Shift+Enter` inserts a newline; in `@` autocomplete press `Tab` on a directory to drill into its contents (auto-quoting folders with spaces as `@"..."`), `Enter` to attach, and search case-insensitively by middle words, multi-word tokens, or fuzzy subsequences.
- **Composer Editing**: `Ctrl+A` / `Ctrl+E` (line start/end, or toggle `Ctrl+A` select-all in `/settings`; `Meta+A` always selects all), `Ctrl+Left`/`Right` or `Alt+B`/`F` (word jump), `Up`/`Down` (wrapped lines or prompt history `History i/N`), `Ctrl+W`/`U`/`K`, `Ctrl+Z` (undo).
- **Quick Panels & Session Tabs**: `Ctrl+K` opens the command palette, `Ctrl+Tab` / `Alt+1..6` switch between open session tabs (tab strip toggleable in `/settings`), and `/keys` shows the full shortcut reference.
- **Modals & Turns**: `Esc` closes overlays without cancelling a running turn; during an active turn with no modal open, `Esc` cancels the turn; pressing `Esc` twice on an empty idle draft opens `/turns`. `Ctrl+Q` quits cleanly.
- **Transcript & Inspector**: `PgUp` / `PgDn`, `Ctrl+Home` / `Ctrl+End` (top/bottom), `Ctrl+Shift+Z` / `Alt+Up` (jump to start of latest reply), `Ctrl+Up`/`Ctrl+Down` (jump user turns), or mouse wheel / scrollbar drag scroll history; inside `InspectOverlay`, use `Up`/`Down`/`PgUp`/`PgDn`/`Home`/`End` to scroll, `c` to copy, `l` to toggle diff layout, `a` to attach, `s` to open in Tern split, and `u`/`Backspace` to go up a directory.

**Slash Commands**:

| Command | Behavior |
| --- | --- |
| `/sessions`, `/conversations`, `/resume`, `/switch` | Browse `This folder`, `All workspaces`, and `Local named` sessions; search chat text; load, fast-resume, rename, close, copy resume cmd, or check/compact storage |
| `/turns`, `/outline` | Browse conversation turns, filter pinned turns, reuse prompts, fork a new session from any turn, or jump directly |
| `/doc [path]` | Open a Markdown file or the latest assistant reply in interactive `<doc>` review with margin comments |
| `/worktree [new <branch>\|remove <path>]` | Manage sibling git worktrees and launch parallel `agy-tern` panes in new Tern tabs or splits |
| `/rewind`, `/checkpoint` | Inspect lightweight `git write-tree` per-turn snapshots, preview diffs, and safely roll back tracked changes |
| `/pin-file [path\|clear]`, `/pin` | Pin or unpin sticky workspace files that remain attached automatically across turns |
| `/profile [save\|clear\|account <email>]` | Save or clear per-workspace presets (model, effort, mode, `--add-dir`, `AGY_ACCOUNT` hint) applied automatically on startup |
| `/follow [on\|off]` | Toggle live auto-preview of edited files and generated image artifacts in a Tern preview split |
| `/mic [start\|stop\|status]` | Manage loopback-only official `agy mic-serve` daemon (`127.0.0.1:4713`) |
| `/queue` | Inspect, reorder (`Move up`/`Move down`), edit in draft, or drop queued follow-up prompts |
| `/usage`, `/quota` | Official `/usage` quota table, ACP context telemetry, and **`Details`** account/runtime view |
| `/model [id\|name]` | Switch active ACP model |
| `/settings`, `/config` | Open 4-page `<prefs>` modal persisted in `$XDG_STATE_HOME/agy-tern/prefs.json` |
| `/find [query]`, `/search [query]` | Search transcript messages, thoughts, tools, diffs, plans, and notices |
| `/changes`, `/diff` | Inspect session edits and workspace `git status` diffs; stage, unstage, discard (confirmed), copy diff, or open in `Tern split` |
| `/commits`, `/heatmap` | View GitHub-style daily commit contribution heatmap, streak stats, and inspect recent commit patches |
| `/tasks`, `/running`, `/ps` | Inspect live child processes and tool activity, view live streaming command output (`Enter`), or kill running processes |
| `/templates [query]` | Save, search, insert, or delete workspace prompt templates |
| `/mcp`, `/plugins` (`/plugin`), `/agents` | Manage `agy` MCP servers (with `Reload MCP` + `--env`/`--header`), plugins/skills (`Import`, `Validate`, OAuth account handoff), and agents |
| `/context` (`/ctx`, `/status`), `/effort`, `/mode` | Inspect context window & `AGY_CLI_AUTO_COMPACT_OVERRIDE` breakdown, or switch thinking effort and execution mode directly |
| `/remote-control` (`/rc`), `/agy` (`/official`) | Manage the official `agy remote-control` daemon or hand off temporarily to the official `agy` CLI (and auto-return on exit) |
| `/new` (`/clear`), `/rename [name]` | Start a new session or set a local display label |
| `/export [file.md\|json]` | Export transcript as Markdown or JSON inside the workspace |
| `/expand`, `/collapse` | Expand or collapse all thought and tool cards |
| `/paste-image`, `/clip` | Attach clipboard image (`Ctrl+V` / `Alt+V`) |
| `/credits`, `/changelog`, `/account`, `/permissions`, `/help`, `/quit` | Official reports, sign-in/switch flow, capability audit, command catalog, exit |

</details>

---

## Platform Support Matrix

| Platform | Status | Notes |
| --- | --- | --- |
| Linux (`x86_64` / `arm64`) | Verified | Primary development target; full unit + PTY Tern E2E CI suite (`wl-copy`/`wl-paste` or `xclip`) |
| macOS (`darwin`) | Experimental | Unit tests & production build verified on `macos-latest` CI; uses `pbcopy` and `pngpaste`; interactive Tern checks unverified in CI |
| Windows (via WSL2) | Supported | Run inside WSL2 Linux with Bun, `agy`, and Tern |
| Windows (native) | Unsupported | Relies on POSIX PTYs, POSIX `/bin/sh -lc` splits, and Unix terminal utilities |

---

## Trust Boundary & Local State

- **Subprocess isolation boundary**: `agy-tern` passes `--sandbox` to `agy acp --sandbox`, does not implement its own filesystem or terminal RPC servers, and never passes permission-bypass flags. Requesting `--sandbox` does not verify OS-level kernel containment unless enforced by `agy` on your host.
- **Zero credential storage**: No tokens, OAuth state, or account pools are stored by `agy-tern`. Official login/logout modifies `agy`'s shared authentication across CLI, Desktop App, and IDE extensions.
- **Explicit approvals**: Tool permission prompts allow only `allow_once` or `reject_once` choices using server-provided option IDs. Pre-existing `agy` allow rules still apply inside the backend subprocess.
- **Local XDG state (`0700` dir / `0600` file)**: UI preferences (`prefs.json`), private session labels (`session-names/`), prompt history (`prompt-history/`), sanitized UI transcript snapshots (`transcripts/`), prompt templates (`templates/`), and passive update check cache (`update-check.json`) live under `$XDG_STATE_HOME/agy-tern/` (default `~/.local/state/agy-tern/`). Standalone releases install under `$XDG_DATA_HOME/agy-tern/` (default `~/.local/share/agy-tern/`).

---

## Development & Verification

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build
bun run dist/cli.js --doctor
```

Core module map:
- `src/contracts.ts`, `src/agent.ts`, `src/auth.ts`, `src/reports.ts`: Official ACP stdio boundary, login lifecycle, and CLI reports.
- `src/model.ts`, `src/history.ts`, `src/session-state.ts`, `src/draft.ts`, `src/files.ts`, `src/prefs.ts`, `src/session-names.ts`, `src/templates.ts`: Transcript hydration, local XDG stores, composer input, and `@file` indexing.
- `src/cli-args.ts`, `src/cli.tsx`, `src/updater.ts`, `src/commands.ts`, `src/extensions.ts`, `src/heatmap.ts`, `src/usage-heatmap.ts`, `src/git-history.ts`, `src/task-monitor.ts`, `src/tern-window.ts`: CLI flag parsing, `update` & passive check, extension managers, shared calendar heatmap grid, Antigravity usage activity & commit heatmap builders, live child process monitor, `tern open` splits, and OSC 9 attention alerts.
- `src/tern-render.ts`, `src/ui-format.ts`, `src/context-budget.ts`, `src/turn-outline.ts`, `src/ui-session-helpers.ts`, `src/picker-nav.ts`, `src/transcript-view.tsx`, `src/panels.tsx`, `src/ui.tsx`: Adaptive Tern render controller, pre-send context estimator, turn outline, modal pickers, inspector overlays, composer card, and keyboard/pointer orchestration.

---

## Contributing & License

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [AGENTS.md](AGENTS.md), and [SECURITY.md](SECURITY.md) before opening a pull request or reporting security issues. See [CHANGELOG.md](CHANGELOG.md) for release notes.

Licensed under the [MIT License](LICENSE).
