<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/antigravity-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/antigravity-lockup.svg" />
    <img alt="Google Antigravity" src="assets/antigravity-lockup.svg" height="46" />
  </picture>

  <h1>agy-tern</h1>

  <p>
    Native <a href="https://docs.stencil.so/tern/protocol/index.md">Tern</a> terminal frontend for the official Antigravity CLI (<code>agy</code>) over the <a href="https://agentclientprotocol.com/">Agent Client Protocol (ACP)</a>.
  </p>

  <p>
    <a href="https://github.com/oktavsm/agy-tern/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/oktavsm/agy-tern/ci.yml?branch=main&style=flat-square&label=ci" /></a>
    <a href="https://github.com/oktavsm/agy-tern/releases"><img alt="Release" src="https://img.shields.io/github/v/release/oktavsm/agy-tern?include_prereleases&sort=semver&style=flat-square&color=1f6feb" /></a>
    <a href="https://github.com/oktavsm/agy-tern/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/oktavsm/agy-tern?style=flat-square&color=2da44e" /></a>
    <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-444d56?style=flat-square" /></a>
    <a href="https://bun.sh/"><img alt="Bun >= 1.2.22" src="https://img.shields.io/badge/bun-%3E%3D1.2.22-18181b?style=flat-square" /></a>
    <img alt="Platforms: Linux, macOS, Windows 11" src="https://img.shields.io/badge/platform-linux%20%7C%20macos%20%7C%20windows%2011-0f766e?style=flat-square" />
  </p>

  <p>
    <a href="https://agy-tern.oktaavsm.xyz">Website</a> ·
    <a href="https://agy-tern.oktaavsm.xyz/#film">Video</a> ·
    <a href="#install">Install</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#features">Features</a> ·
    <a href="#usage">Usage</a> ·
    <a href="#updating">Updating</a> ·
    <a href="#platform-support">Platforms</a> ·
    <a href="#trust-boundary">Security</a> ·
    <a href="#star-history">Stars</a>
  </p>
</div>

> **Third-party notice:** `agy-tern` is an independent open-source frontend, not an official Google or Stencil product. Authentication, credentials, model routing, tool execution, and Google API traffic remain inside the official `agy` CLI (`agy acp --sandbox`).

<br />

<p align="center">
  <a href="https://agy-tern.oktaavsm.xyz/#film">
    <img src="assets/intro-poster.png" alt="Watch the 45-second agy-tern introduction video with English voice-over" width="100%" />
  </a>
  <br />
  <sub><strong>45-second narrated overview (English VO)</strong>: <a href="https://agy-tern.oktaavsm.xyz/#film">Watch on the landing page</a> · <a href="https://agy-tern.oktaavsm.xyz/assets/agy-tern-intro.mp4">Direct MP4 (1080p)</a></sub>
</p>

<p align="center">
  <img src="assets/preview-conversation.png" alt="agy-tern conversation transcript with clickable tasks, inline diffs, and centered rounded composer" width="100%" />
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/preview-ready.png" alt="Centered startup composer and clickable usage control bar in Tern" />
      <br />
      <sub><strong>Startup Composer &amp; Usage Bar</strong>: centered editor with model, effort, mode, and quota controls.</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/preview-followup-modal.png" alt="Interactive ACP follow-up question modal rendered over Tern surface" />
      <br />
      <sub><strong>ACP Follow-Up Modals</strong>: schema-validated <code>elicitation/create</code> forms and explicit approvals.</sub>
    </td>
  </tr>
</table>

---

## Architecture

`agy-tern` sits strictly at the presentation boundary. Every prompt, permission prompt, tool invocation, and file operation travels over standard stdio ACP JSON-RPC into the official `agy` binary, while UI updates render natively via the Tern Surface Protocol (TSP) over APC (Linux/macOS) or ConPTY `OSC 877` (Windows 11).

```mermaid
flowchart LR
  Tern["Tern Terminal (Desktop / Web / Mobile)"]
  Frontend["agy-tern (Bun + TypeScript)"]
  CLI["agy acp --sandbox (Official CLI)"]
  Google["Auth, Tools & Google APIs"]
  Bridge["agy-tern-bridge (Optional Luau Plugin)"]

  Tern <-- "TSP (APC on POSIX / OSC 877 on Windows ConPTY)" --> Frontend
  Frontend <-- "ACP v1 JSON-RPC (stdio)" --> CLI
  CLI --> Google
  Bridge -. "Mission Control, CLI Lenses, Carly, Clipboard" .-> Tern
```

---

## Install

Install the latest SHA-256 verified GitHub Release directly without cloning the repository. Both installers auto-detect OS/architecture and install [Bun](https://bun.sh/) (`>= 1.2.22`) automatically if missing:

**macOS, Linux & WSL:**
```sh
curl -fsSL https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.sh | bash
```

**Windows 11 (PowerShell, no WSL required):**
```powershell
irm https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.ps1 | iex
```

**Prerequisites:**
- [Bun](https://bun.sh/) `>= 1.2.22` (auto-installed if missing or outdated; pass `--no-auto-bun` / `-NoAutoBun` or set `AGY_TERN_AUTO_INSTALL_BUN=0` to skip)
- Official Antigravity CLI (`agy`) with `agy acp` support
- [Tern](https://docs.stencil.so/tern/protocol/index.md) terminal with Surface Protocol support (other terminals automatically delegate to `agy --sandbox`; Windows uses Tern's bundled ConPTY)

Sign in once via `agy acp --login` (or `/account` on first launch), then run inside any workspace:

```sh
agy-tern
```

<details>
<summary>Alternative install, raw GitHub URLs, uninstall, bridge plugin, and troubleshooting</summary>

- **Install a specific release tag**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.sh | bash -s -- --version v3.1.3
  ```
  On Windows PowerShell: `.\scripts\install.ps1 -Version v3.1.3` (from a local checkout or downloaded script).
- **Direct GitHub raw installer URLs**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.sh | bash
  ```
  ```powershell
  irm https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.ps1 | iex
  ```
- **Install from a local git clone**:
  ```sh
  git clone https://github.com/pumachen/agy-tern.git
  cd agy-tern
  ./scripts/install.sh
  ```
  On Windows PowerShell inside a clone: `.\scripts\install.ps1 [-ConfigureTern] [-Force]`
- **Uninstall**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.sh | bash -s -- --uninstall
  ```
  On Windows PowerShell: `.\scripts\install.ps1 -Uninstall`
- **`agy-tern: command not found`**:
  - Linux / macOS: `export PATH="$HOME/.local/bin:$PATH"`
  - Windows 11: open a new terminal after `install.ps1` adds `%LOCALAPPDATA%\agy-tern\bin` to your User `Path` (run `agy-tern.cmd` cleanly from PowerShell or `cmd.exe`).
- **Returning to a terminal on `Ctrl+C` or `Quit`**: When Tern launches `agy-tern` directly via `agent_command` or `tern new tab` (without a parent shell), pressing `Ctrl+C`, clicking **Quit**, or running `/quit` closes the surface and hands the pane to your interactive shell (`$SHELL` on Linux/macOS; `pwsh.exe`, `powershell.exe`, or `cmd.exe` on Windows) instead of closing the pane. Set `AGY_TERN_NO_SHELL_FALLBACK=1` to exit directly without spawning a shell. (If Tern maps `ctrl+q` to `close_session` in `settings.json`, Tern handles that shortcut at window level before reaching `agy-tern`.)
- **Clipboard image & text support**:
  - **macOS**: built-in `osascript` (or `pngpaste` if installed) for `Ctrl+V` / `Alt+V` / `/paste-image`, and `pbcopy` for text copy.
  - **Linux**: `scripts/install.sh` installs `wl-clipboard` (Wayland) or `xclip` (X11) when missing (pass `--no-clipboard-deps` to skip). `Ctrl+Shift+V` performs terminal paste (image paths auto-attach).
  - **Windows 11**: uses built-in PowerShell (`Set-Clipboard`, `Get-Clipboard`, `System.Windows.Forms.Clipboard`) and `clip.exe` without extra dependencies.
- **Optional Tern companion bridge (`agy-tern-bridge`)**: Both `install.sh` and `install.ps1` install `tern-plugin/agy-tern-bridge` (`plugin.toml`, `window.luau`, `host.luau`) into `~/.config/tern/plugins/agy-tern-bridge` (`%APPDATA%\Tern\plugins\agy-tern-bridge` on Windows; skip with `--no-tern-plugin` / `-NoTernPlugin`). Pass `--configure-tern` / `-ConfigureTern` to register `Antigravity (ACP)` and merge `agent_command: "agy-tern"` + `ctrl+a` into Tern's `settings.json` with a `.bak` backup.

</details>

---

## Updating

`agy-tern` checks for new releases passively once every 24 hours on startup and includes a cross-platform self-updater (`Linux`, `macOS`, and `Windows 11`):

```sh
agy-tern update          # Download and install the latest SHA-256 verified release
agy-tern update --check  # Check whether a newer tag exists without changing files
agy-tern update --force  # Reinstall even on matching version or custom launcher shim
```

- **Standalone release installs** (`~/.local/share/agy-tern/current` on Linux/macOS or `%LOCALAPPDATA%\agy-tern\data\current` on Windows 11): downloads `agy-tern-<tag>.tar.gz` and `SHA256SUMS.txt`, rejects unsafe archive paths (absolute, drive-letter, `..`, symlinks/devices) before extraction via `tar` / `tar.exe`, performs a retry-guarded swap, updates the launcher symlink or `agy-tern.cmd` shim, and refreshes `agy-tern-bridge` automatically if already installed.
- **Git checkouts**: inspects git status and runs fast-forward `git pull --ff-only`, `bun install --frozen-lockfile`, `bun run build`, and `agy-tern-bridge` refresh automatically. Set `AGY_TERN_NO_UPDATE_CHECK=1` to mute the 24-hour startup check.

---

## Features

Looking for the full catalog from `v0.1.0` through `v2.0.0`? See [FEATURES.md](FEATURES.md), [WHATS_NEW.md](WHATS_NEW.md), and [CHANGELOG.md](CHANGELOG.md).

| Area | Implemented Capabilities |
| --- | --- |
| **Surface & Composer** | Multi-stage startup progress, `starburst` activity indicator, centered dock-lift composer (`92ch`), `@` workspace + `[gitignored]` autocomplete, clipboard screenshots (`Alt+V`/`Ctrl+V`), prompt queue (`/queue`), prompt templates (`/templates`), and optional `--native-chat` mode (`Reader`/`Spine`/`Console`, `Fold Work`). |
| **Tool & Media UX** | Clickable tool steps (`Open file`, `Inspect`, `Inspect diff`, `Split`, `Copy`), syntax stacktrace parser with jump-to-split & **Fix this error**, foldable `<json>` trees, ANSI SGR logs, localhost `<web>` previews, inline `<doc>` review with margin comments, and right-side dock sheets (`Dock right`). |
| **`agy` & ACP Parity** | Native `session/fork` (`/fork`), grouped `/model` families (`All`, `Gemini`, `Orchestrator`, `Claude`), `Alt+O` Orchestrator Planner/Executor settings synced to `~/.gemini/antigravity-cli/settings.json`, `update_steps` `<checklist>` rendering, `_meta.antigravity.autoReview` badges, `SubagentGroupCard`, `/skills`, `/hooks`, `/artifact`, `/codesearch`, and standalone `agy` / `-p` passthrough. |
| **Git & Sessions** | `git write-tree` checkpoints (`/rewind`), sticky pinned files (`/pin-file`), parallel git worktree tabs (`/worktree`), per-folder presets (`/profile`), live child task monitor (`/tasks`), cross-workspace session search (`/sessions`), daily quota & commit heatmaps (`/usage`, `/commits`), and context telemetry `<chart>` (`/context`). |
| **Tern Companion Bridge** | Persistent **Antigravity Mission Control** block (`[[blocks]]`, Desktop/Web/Mobile), `agy-cli` native shell lenses (`agy usage`, `conversations`, `mcp`, `plugin`), Carly exports (`list_panes`, `focus_waiting`, `dispatch`, `open_worktree`), `agy-deck` widget bar item, and Linux/macOS/Windows shortcut hooks. |
| **Explicit Safety** | Strict `agy acp --sandbox` subprocess boundary, zero local token/OAuth storage, and one-time tool approvals (`Tab`, `Ctrl+Y` allow once, `Ctrl+N` deny; `Enter` never auto-approves). |

---

## Usage

```sh
agy-tern                                          # Start a new interactive session in cwd
agy-tern -c                                       # Resume the latest session in this workspace
agy-tern --cwd /path/to/repo --add-dir ../shared  # Workspace + extra context directories
agy-tern --model gemini-4-hydrogen --thinking high --mode plan
agy-tern -p "Summarize repo changes" --output-format json   # Headless print mode via official agy CLI
agy-tern models                                   # Pass through official agy subcommands directly
agy-tern update                                   # Upgrade agy-tern in place (SHA-256 verified)
agy-tern --doctor                                 # Verify agy, tern, Bun, plugin, and clipboard tools
```

<details>
<summary>CLI Flags Reference</summary>

| Flag / Command | Description |
| --- | --- |
| `update [--check] [--force] [--version TAG]` | Check or install the latest verified release from GitHub Releases |
| `models \| usage \| changelog \| mcp \| plugin \| plugins \| conversations \| remote-control \| agents \| mic-serve \| acp \| install` | Pass standalone `agy` subcommands directly through to the official CLI |
| `-p`, `--print`, `--prompt`, `--output-format`, `--input-format`, `--json-schema`, `--settings`, `--remote-agent` | Execute headless/print or remote-agent modes via the official `agy` CLI |
| `--cwd <dir>` | Set primary workspace directory |
| `--add-dir <dir>` | Attach an additional workspace root (repeatable; forwarded to `agy` and indexed for `@file`) |
| `--agent <name>` | Select configured custom `agy` agent profile |
| `--model <id\|name>` | Apply initial ACP `model` session option once connected |
| `--mode <id\|name>` | Apply initial ACP `mode` session option once connected |
| `--thinking`, `--effort <level>` | Apply initial ACP reasoning effort option |
| `--append-system-prompt <text>` | Append instructions via ACP session metadata when advertised |
| `--sandbox` / `--log-file <path>` | Request official ACP terminal sandbox containment (enabled by default) or override ACP log path |
| `--project <id>` / `--new-project` / `--remote-control` | Forward official Antigravity project selection and Remote Control startup options |
| `--max-fps <5-60>` | Cap streaming frame rate (default `25`; lower values such as `15` reduce CPU/battery load) |
| `--motion <auto\|full\|reduced>` | Override animation preference (`reduced` caps cadence at `<= 12` FPS) |
| `--native-chat` / `--screen` | Launch in Tern inline native chat mode (Reader/Spine/Console, Fold Work) or dedicated screen mode |
| `-c`, `--continue` | Resume the most recent ACP session in this workspace |
| `-r`, `--resume`, `--conversation <id>` | Load a specific saved ACP session ID |
| `-i`, `--prompt-interactive`, `[PROMPT]` | Start interactively with an initial prompt |
| `--agy <path>` | Override the `agy` executable path (absolute or `PATH`-resolved) |
| `--doctor [--json]` | Verify `agy`, `tern`, clipboard tools, and launcher installation |
| `-V`, `--version` | Print installed `agy-tern` version |
| `-h`, `--help` | Show CLI usage help |

</details>

<details>
<summary>Keyboard Controls &amp; Slash Commands</summary>

**Keyboard Controls**:
- **Send / Queue / `@` Attachments**: `Enter` sends (or queues follow-up prompts while busy); `Shift+Enter` inserts a newline; in `@` autocomplete press `Tab` on a directory to drill into its contents (auto-quoting folders with spaces as `@"..."`), `Enter` to attach, and search case-insensitively by tokens or subsequences.
- **Composer Editing**: `Ctrl+A` / `Ctrl+E` (line start/end, or toggle `Ctrl+A` select-all in `/settings`; `Meta+A` always selects all), `Ctrl+Left`/`Right` or `Alt+B`/`F` (word jump), `Up`/`Down` (wrapped lines or prompt history `History i/N`), `Ctrl+W`/`U`/`K`, `Ctrl+Z` (undo).
- **Quick Panels & Session Tabs**: `Ctrl+K` opens the command palette, `Shift+Tab` cycles session mode (`default` / `plan` / `auto-edit`), `Ctrl+O` toggles thought/tool card folds across the transcript, `Ctrl+R` opens `/artifact` session files, `Ctrl+D` exits on an empty draft, `Ctrl+Tab` / `Alt+1..6` switch open session tabs, and `/keys` shows the full shortcut reference.
- **Modals, Cancel & Quit**: `Esc` closes overlays without cancelling a running turn, or cancels an active turn when no modal is open; pressing `Esc` twice on an empty idle draft opens `/turns`. `Ctrl+C`, clicking **Quit**, or `/quit` exits `agy-tern` and drops into an interactive shell when launched directly inside Tern.
- **Transcript & Inspector**: `PgUp` / `PgDn`, `Ctrl+Home` / `Ctrl+End` (top/bottom), `Ctrl+Shift+Z` / `Alt+Up` (jump to latest reply), `Ctrl+Up`/`Ctrl+Down` (jump user turns), or mouse wheel / scrollbar drag scroll history; inside `InspectOverlay`, use `Up`/`Down`/`PgUp`/`PgDn`/`Home`/`End` to scroll, `c` to copy, `l` to toggle diff layout, `a` to attach, `s` to open in Tern split, and `u`/`Backspace` to go up a directory.

**Slash Commands**:

| Command | Behavior |
| --- | --- |
| `/sessions`, `/conversations`, `/resume`, `/switch` | Browse `This folder`, `All workspaces`, and `Local named` sessions; search chat text; load, fast-resume, rename, close, copy resume command, or check storage |
| `/fork` | Fork the active conversation via native ACP `session/fork` (with prompt fallback when unadvertised) |
| `/turns`, `/outline` | Browse conversation turns, filter pinned turns, reuse prompts, fork from any turn, or jump directly |
| `/doc [path]` | Open a Markdown file or latest reply in interactive `<doc>` review with margin comments |
| `/worktree [new <branch>\|remove <path>]` | Manage sibling git worktrees and launch parallel `agy-tern` panes in new Tern tabs or splits |
| `/rewind`, `/checkpoint` | Inspect lightweight `git write-tree` per-turn snapshots, preview diffs, and roll back tracked changes |
| `/pin-file [path\|clear]`, `/pin` | Pin or unpin sticky workspace files attached automatically across turns |
| `/profile [save\|clear\|account <email>]` | Save or clear per-workspace presets (model, effort, mode, `--add-dir`, `AGY_ACCOUNT` hint) |
| `/follow [on\|off]` | Toggle auto-preview of edited files and generated image artifacts in a Tern split |
| `/mic [start\|stop\|status]` | Manage loopback-only official `agy mic-serve` daemon (`127.0.0.1:4713`) |
| `/queue` | Inspect, reorder (`Move up`/`Move down`), edit back into draft, or drop queued prompts |
| `/usage`, `/quota` | Official `/usage` quota table, ACP context telemetry, and `Details` account/runtime view |
| `/model [id\|name [<prompt>]]` | Switch active ACP model (`Alt+O` configures Orchestrator Planner & Executor) or run one-shot prompt under a temporary model |
| `/settings`, `/theme`, `/statusline`, `/config` | Open 4-page `<prefs>` modal (`prefs.json`) |
| `/find [query]`, `/search [query]` | Search transcript messages, thoughts, tools, diffs, plans, and notices |
| `/codesearch [query]`, `/cs [query]` | Search workspace and `--add-dir` source code with click-to-inspect or Tern split jump |
| `/changes`, `/diff` | Inspect session edits and workspace `git status` diffs; stage, unstage, discard (confirmed), copy diff, or open in Tern split |
| `/commits`, `/heatmap` | View daily commit contribution heatmap, streak stats, and recent commit patches |
| `/tasks`, `/running`, `/ps` | Inspect live child processes and tool activity, view streaming command output (`Enter`), or kill running processes |
| `/templates [query]` | Save, search, insert, or delete workspace prompt templates |
| `/mcp`, `/plugins` (`/plugin`), `/skills`, `/hooks`, `/agents` | Manage `agy` MCP servers, plugins, `SKILL.md` skills across scopes, `hooks.json` rules, and agent profiles |
| `/artifact`, `/artifacts`, `/open [path]`, `/add-dir <dir>` | Browse brain artifacts, inspect workspace files safely in modal/split, or attach additional runtime roots |
| `/btw <question>`, `/copy [n\|btw]` | Ask side questions in an isolated overlay or copy the latest assistant reply / `/btw` answer |
| `/context` (`/ctx`, `/status`), `/effort`, `/thinking [on\|off]`, `/mode` | Inspect context usage, adjust thinking effort or toggle live thinking display, and switch session modes |
| `/remote-control` (`/rc`), `/agy` (`/official`) | Manage official `agy remote-control` daemon or hand off temporarily to official `agy` CLI |
| `/new` (`/clear`), `/rename [name]`, `/title [name]` | Start a new session or set a local display label |
| `/export [file.md\|json]` | Export transcript as Markdown or JSON inside the workspace |
| `/expand`, `/collapse` | Expand or collapse all thought, subagent group, and tool cards (`Ctrl+O`) |
| `/paste-image`, `/clip` | Attach clipboard image (`Ctrl+V` / `Alt+V`) |
| `/credits`, `/changelog`, `/account`, `/logout`, `/permissions`, `/help`, `/quit` | Official reports, sign-in/switch/logout flow, capability audit, command catalog, exit |

</details>

---

## Platform Support

| Platform | Status | Runtime & Verification Notes |
| --- | --- | --- |
| **Linux (`x86_64` / `arm64`)** | Verified | Primary target; full unit suite, live PTY Tern E2E suite, `wl-copy`/`wl-paste` or `xclip`, and `install.sh` + `agy-tern update` verified in CI. |
| **macOS (`darwin`)** | Experimental | Typecheck, bundle build, and 23 cross-platform suites verified on `macos-latest` CI; uses `pbcopy` + `osascript`/`pngpaste`. |
| **Windows 11 (native)** | Supported (Experimental) | Uses `@stencil-hq/tern` `OSC 877` ConPTY transport, PowerShell clipboard, `.cmd` spawn quoting, interactive shell handoff (`pwsh.exe`/`powershell.exe`/`cmd.exe`), `scripts/install.ps1`, and `agy-tern update`; typecheck, bundle build, `install.ps1 -Help`, and cross-platform suites (including self-update/CLI/platform `.cmd` spawn) verified on `windows-latest` CI. |
| **Windows (via WSL2)** | Supported | Run inside WSL2 Linux with Bun, `agy`, and Tern (`powershell.exe` fallback still supported for clipboard image paste). |

---

## Trust Boundary

- **Subprocess isolation boundary**: `agy-tern` spawns `agy acp --sandbox`, does not implement its own filesystem or terminal RPC servers, and never passes permission-bypass flags. Requesting `--sandbox` does not verify OS-level kernel containment unless enforced by `agy` on the host.
- **Zero credential storage**: No tokens, OAuth state, or account pools are persisted by `agy-tern`. Sign-in and logout modify `agy`'s shared authentication directly.
- **Explicit approvals**: Tool permission prompts allow only `allow_once` or `reject_once` actions backed by server-provided option IDs. Existing `agy` allow rules still apply inside the subprocess.
- **Local state & release paths (`0700` dir / `0600` file on POSIX)**: Preferences, session names, prompt history, sanitized transcript caches, templates, workspace profiles, and 24h update cache live under `$XDG_STATE_HOME/agy-tern/` (default `~/.local/state/agy-tern/`, or `%LOCALAPPDATA%\agy-tern\state` on Windows). Standalone releases install under `$XDG_DATA_HOME/agy-tern/` (default `~/.local/share/agy-tern/`, or `%LOCALAPPDATA%\agy-tern\data` on Windows).

---

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build
bun run dist/cli.js --doctor
```

| Layer | Modules | Responsibility |
| --- | --- | --- |
| **Platform & ACP** | `src/platform.ts`, `src/contracts.ts`, `src/agent.ts`, `src/auth.ts`, `src/reports.ts`, `src/agy-settings.ts` | Cross-platform shell handoff, Windows `.cmd` quoting, ACP stdio lifecycle, OAuth login, CLI reports, and Orchestrator settings. |
| **State & Workspace** | `src/model.ts`, `src/history.ts`, `src/session-state.ts`, `src/draft.ts`, `src/files.ts`, `src/prefs.ts`, `src/session-names.ts`, `src/templates.ts`, `src/workspace-profiles.ts` | Transcript state machine, local persistent stores, multiline draft editing, clipboard attachment, and `@file` fuzzy indexing. |
| **CLI, Update & Monitoring** | `src/cli-args.ts`, `src/cli.tsx`, `src/updater.ts`, `src/commands.ts`, `src/extensions.ts`, `src/task-monitor.ts`, `src/tern-window.ts`, `src/checkpoints.ts`, `src/worktrees.ts`, `src/turn-telemetry.ts`, `src/heatmap.ts`, `src/usage-heatmap.ts`, `src/git-history.ts` | Argument routing, SHA-256 self-updater, slash command registry, process tree inspection, Tern splits/OSC signals, git checkpoints, worktrees, and heatmaps. |
| **Tern Surface UI & Bridge** | `src/tern-render.ts`, `src/ui-format.ts`, `src/ui-dock.tsx`, `src/transcript-view.tsx`, `src/panels.tsx`, `src/picker-nav.ts`, `src/settings-nav.ts`, `src/ui.tsx`, `src/doc-review.ts`, `src/subagents.ts`, `tern-plugin/agy-tern-bridge/*` | Adaptive TSP renderer, composer/status dock, overlay panels, `<doc>` comments, subagent grouping, and Luau bridge blocks/lenses/Carly exports. |

---

## Star History

<a href="https://www.star-history.com/#oktavsm/agy-tern&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date" />
    <img alt="agy-tern GitHub Star History" src="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date" width="100%" />
  </picture>
</a>

---

## Contributors

Thanks to everyone who has contributed to `agy-tern`:

- [@j0ltdevv](https://github.com/j0ltdevv) - Auto-derived session titles and `OSC 0` terminal pane titles ([#2](https://github.com/oktavsm/agy-tern/pull/2))

---

## Contributing & License

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [AGENTS.md](AGENTS.md), and [SECURITY.md](SECURITY.md) before opening a pull request or reporting security issues. Release history lives in [CHANGELOG.md](CHANGELOG.md).

Licensed under the [MIT License](LICENSE).
