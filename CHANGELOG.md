# Changelog

All notable changes to `agy-tern` are documented in this file.

## [3.1.4] - 2026-12-07

### Added & Merged
- Merged upstream `oktavsm/agy-tern` through `v3.1.3` (`v2.1.0` through `v3.1.3`), while preserving `pumachen/agy-tern` fork installer/updater bindings, new-session `Auto` default mode (`defaultMode` setting), and Unicode NFC workspace path matching.

### Security
- Hardened Windows `.cmd`/`.bat` argument quoting (`quoteWindowsCmdArg`) and batch executable path validation in [src/platform.ts](src/platform.ts) to prevent `cmd.exe` quote/percent injection.
- Added strict session brain containment (`resolveSafeSessionBrainDir`, `resolveSafeArtifactPath`) and secret-file filtering (`isBlockedSecretFilename`, covering `.env`, `.env.*`, tokens, keys, credentials) for `/artifact` and external file inspection in [src/agy-settings.ts](src/agy-settings.ts) and [src/ui.tsx](src/ui.tsx).
- Updated `/btw` (`runBtwQuestion` in [src/ui.tsx](src/ui.tsx)) to pass `--print <question>`, `--sandbox`, `--print-timeout 90s` via `buildSpawnSpec`, avoiding CLI flag injection and capping output buffers at 512 KB.
- Escaped `%` as `%%` and rejected control/newline characters in Windows `.cmd` launcher shims in [src/updater.ts](src/updater.ts) and [scripts/install.ps1](scripts/install.ps1).

### Fixed
- Aligned `searchWorkspaceCode` ripgrep invocation in [src/agy-settings.ts](src/agy-settings.ts) to `--ignore-case` so workspace and `--add-dir` code search matches the JS fallback consistently.

## [3.1.3] - 2026-12-07

### Added
- **Auto Session Titles & OSC 0 Terminal Pane Title** (by [@j0ltdevv](https://github.com/j0ltdevv) in [#2](https://github.com/oktavsm/agy-tern/pull/2)):
  - Automatically derives a single-line local session label (up to 48 characters) from the first user prompt when a turn finishes on an unnamed session (`deriveAutoSessionTitle` in [src/session-names.ts](src/session-names.ts)), while preserving `/rename` and server-provided titles.
  - Emits deduplicated TTY-only `OSC 0` terminal pane/tab titles (`AGY: <session or workspace>`) via `buildPaneTitleSequence` and `emitPaneTitle` in [src/tern-window.ts](src/tern-window.ts) and [src/ui.tsx](src/ui.tsx), with control-character and Unicode surrogate hardening plus unit tests in [test/session-names.test.ts](test/session-names.test.ts) and [test/tern-window.test.ts](test/tern-window.test.ts).
- **Pinned Collapsible Plan Dock**:
  - Promoted active plan progress into `PinnedPlanDock` in [src/ui-dock.tsx](src/ui-dock.tsx) with header/button/keyboard (`Alt+P`) expand and collapse controls plus post-completion `Hide`.

### Fixed & Improved
- **Dock Queue vs Running Task Overlap**:
  - Separated non-native-chat `WorkingHudRow` (`agy.dock.working`) and `QueuedPromptsList` (`agy.dock.queue`) from inline `omp.*` dock positioning rules in [src/ui-dock.tsx](src/ui-dock.tsx) and [src/surface-styles.ts](src/surface-styles.ts) so queued follow-up prompts and live task status stack cleanly without overlapping.
- **PR Policy Gate, Release Notes & Landing Page**:
  - Added required `Policy` workflow ([.github/workflows/policy.yml](.github/workflows/policy.yml)), reusable policy checker ([.github/scripts/check-policy.py](.github/scripts/check-policy.py)), CI concurrency/timeouts ([.github/workflows/ci.yml](.github/workflows/ci.yml)), GitHub release notes config ([.github/release.yml](.github/release.yml)), and refreshed [CONTRIBUTING.md](CONTRIBUTING.md) and [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md).
  - Simplified the landing page video showcase (`site/`) to pure autoplay with scroll-linked optical expansion and per-section choreography.

## [3.1.2] - 2026-12-06

### Fixed & Improved
- **Windows Self-Updater Hardening (`agy-tern update`)**:
  - Updated [src/updater.ts](src/updater.ts) to reject Windows drive-letter paths in `validateTarPaths`, hide console windows (`windowsHide: true`) on child `tar`/`git`/`bun` invocations, invoke `process.execPath` directly for git-checkout builds, retry directory swaps cleanly on transient Windows file locks (`renameDirWithRetry`), and automatically refresh an existing `agy-tern-bridge` plugin installation via `syncInstalledTernPlugin`.
  - Expanded [test/updater.test.ts](test/updater.test.ts) with `.cmd` shim assertions, Windows drive-letter archive rejection, and automatic plugin sync checks, and enabled `test/updater.test.ts` on both `windows-latest` and `macos-latest` CI in [.github/workflows/ci.yml](.github/workflows/ci.yml).
- **Documentation**:
  - Redesigned [README.md](README.md) with a clearer open-source structure, dual-theme architecture diagram, side-by-side preview screenshots, consolidated feature and module tables, explicit Windows 11 update instructions, and adaptive GitHub Star History chart.

## [3.1.1] - 2026-12-06

### Fixed
- **Windows Path & CI Compatibility**:
  - Updated `resolveSafeTaskLogPath` and `BG_LOG_URI_RE` in [src/task-monitor.ts](src/task-monitor.ts) to decode `file://` Windows drive paths, match case-insensitive brain roots using native separators, and split relative segments across both `/` and `\`.
  - Used explicit `path.posix` vs `path.win32` operations per target `platform` in [src/platform.ts](src/platform.ts) so cross-platform config/state/data/bin path helpers remain isolated on every OS, and added a live `.cmd` shim execution test on `win32` in [test/platform.test.ts](test/platform.test.ts).
  - Normalized workspace-relative path labels in `formatPathLabel` ([src/ui-format.ts](src/ui-format.ts)) to forward slashes on Windows and updated [test/ui-format.test.ts](test/ui-format.test.ts) and [.github/workflows/ci.yml](.github/workflows/ci.yml) so all 14 cross-platform suites pass on `windows-latest`.

## [3.1.0] - 2026-12-06

### Fixed
- **Return to Interactive Terminal on `Ctrl+C` and `Quit`**:
  - Added cross-platform parent process inspection and interactive shell handoff (`detectParentProcessName`, `shouldDropToShellOnQuit`, `resolveInteractiveShell`, `spawnInteractiveShell`) in [src/platform.ts](src/platform.ts) wired into [src/cli.tsx](src/cli.tsx) and [src/ui.tsx](src/ui.tsx). When launched directly inside a Tern pane (e.g., via `agent_command` or `tern new tab` without a parent shell), `Ctrl+C`, clicking `Quit`, or `/quit` tears down the TSP surface cleanly (`keep: false`) and hands the pane to the user's interactive shell instead of closing the pane. Set `AGY_TERN_NO_SHELL_FALLBACK=1` to exit directly without spawning a shell.
  - Guarded `quit()` against re-entrant `AbortController` `abort` listener overwrites in [src/ui.tsx](src/ui.tsx) so `returnToShell: true` is preserved on `Ctrl+C` and `Quit` clicks, while external pane closes (`SIGTERM`, `SIGHUP`, stdin EOF) still exit cleanly without spawning a shell.

### Added
- **Native Windows 11 Support (No WSL Required)**:
  - Verified `@stencil-hq/tern@0.2.0` ConPTY `OSC 877` transport support and ported subprocess spawning (`buildSpawnSpec`, `quoteWindowsCmdArg` for `.cmd`/`.bat` shims, `windowsHide: true`), SIGHUP registration guards, and Windows `LocalAppData`/`AppData` paths across [src/agent.ts](src/agent.ts), [src/auth.ts](src/auth.ts), [src/extensions.ts](src/extensions.ts), [src/reports.ts](src/reports.ts), [src/tern-window.ts](src/tern-window.ts), [src/prefs.ts](src/prefs.ts), [src/history.ts](src/history.ts), [src/templates.ts](src/templates.ts), [src/session-names.ts](src/session-names.ts), [src/workspace-profiles.ts](src/workspace-profiles.ts), [src/agy-settings.ts](src/agy-settings.ts), and [src/updater.ts](src/updater.ts) (generating `agy-tern.cmd` launchers in `linkLauncher`).
  - Added PowerShell `Set-Clipboard` / `Get-Clipboard` / `System.Windows.Forms.Clipboard` image and UTF-8 text support in [src/transcript-view.tsx](src/transcript-view.tsx) and [src/files.ts](src/files.ts), Windows path formatting in [src/ui-format.ts](src/ui-format.ts), and `Get-CimInstance Win32_Process` + `taskkill.exe` task monitoring in [src/task-monitor.ts](src/task-monitor.ts).
  - Updated Tern companion bridge [window.luau](tern-plugin/agy-tern-bridge/window.luau) and [host.luau](tern-plugin/agy-tern-bridge/host.luau) with `tern.runtime.os == "windows"` clipboard detection and cross-platform path handling.
  - Added native Windows PowerShell installer [scripts/install.ps1](scripts/install.ps1), `verify-windows` CI job in [.github/workflows/ci.yml](.github/workflows/ci.yml), release bundling in [.github/workflows/release.yml](.github/workflows/release.yml), and unit/E2E coverage in [test/platform.test.ts](test/platform.test.ts) and existing suites.

## [3.0.0] - 2026-12-06

### Added
- **Full `agy 1.5.25` ACP & CLI Parity**:
  - Added unstable ACP `session/fork` support in [src/agent.ts](src/agent.ts), [src/contracts.ts](src/contracts.ts), and `/fork` command integration in [src/ui.tsx](src/ui.tsx), plus `availableModels` metadata parsing and `_meta.antigravity.autoReview` capability detection.
  - Added live `update_steps` subtask promotion to native `<checklist>` blocks (handling both array and JSON-stringified `steps`, including `skipped` and `failed` statuses) and `_meta.antigravity.autoReview` policy badges (`Auto-approved` / `Escalated` with trigger and reason) in [src/model.ts](src/model.ts), [src/transcript-view.tsx](src/transcript-view.tsx), and [src/ui-dock.tsx](src/ui-dock.tsx).
  - Added official Orchestrator Planner & Executor configuration support in [src/agy-settings.ts](src/agy-settings.ts), [src/panels.tsx](src/panels.tsx), [src/settings-nav.ts](src/settings-nav.ts), and [src/ui.tsx](src/ui.tsx): atomic `0o600` updates to `~/.gemini/antigravity-cli/settings.json` (`"orchestrator": {"planner": "<Label>", "executor": "<Label>"}`), grouped `/model` picker tabs (`All`, `Gemini`, `Orchestrator`, `Claude`), `Alt+O` / button shortcut to configure Planner & Executor models and efforts, and live composer bar `Planner -> Executor` indicator.
  - Added standalone `agy` subcommand passthrough (`models`, `usage`, `changelog`, `mcp`, `plugin`/`plugins`, `conversations`, `remote-control`, `agents`/`agent`, `mic-serve`, `acp`, `install`), headless `-p`/`--print`/`--remote-agent`/`--settings` passthrough, and `--sandbox`, `--log-file`, `--project`, `--new-project` forwarding in [src/cli-args.ts](src/cli-args.ts) and [src/cli.tsx](src/cli.tsx).
  - Expanded native slash commands and keyboard shortcuts in [src/commands.ts](src/commands.ts), [src/picker-nav.ts](src/picker-nav.ts), [src/panels.tsx](src/panels.tsx), and [src/ui.tsx](src/ui.tsx): `/skills` (progressive-disclosure `SKILL.md` explorer), `/hooks` (workspace/global/plugin `hooks.json` inspector), `/artifact` (`Ctrl+R` session artifact browser), `/codesearch` (`/cs` workspace + `--add-dir` grep search), `/thinking [on|off]` (synced with `settings.json` `showThinking`), `/copy [n|btw]`, `/btw`, `/add-dir`, `/open`, `/logout`, `/theme`, `/statusline`, `/title`, one-shot `/model <model> <prompt>`, `Shift+Tab` mode cycle, `Ctrl+O` fold toggle, and `Ctrl+D` quit on empty draft.
  - Added `SubagentGroupCard` in [src/subagents.ts](src/subagents.ts) and [src/transcript-view.tsx](src/transcript-view.tsx) to collapse consecutive subagent, workflow, schedule, and swarm launches cleanly while auto-expanding live runs.

### Fixed
- **Mobile Composer Overlap & Parent-Relative Path Clutter**:
  - Updated `@media (max-width: 560px)` rules in [src/surface-styles.ts](src/surface-styles.ts) so `.sf-row[data-role='omp.composer.bar']` stacks cleanly into two explicit rows (Row 1: model, non-wrapping effort/orchestrator indicator, mode; Row 2: context usage meter left, `Stop`/`Send` right) and caps overlay widths at `calc(100vw - 12px)`. Verified visually via `tern serve` at `390x844` and `1200x760` across Dark & Light themes.
  - Normalized parent-relative path sequences (`../../../../...`) inside `summarizeToolCall` titles in [src/ui-format.ts](src/ui-format.ts) so external paths display cleanly (e.g., `/tmp/...` or `~/.gemini/...`).
  - Fixed YAML folded/literal block `description` parsing in `discoverAgySkills` ([src/agy-settings.ts](src/agy-settings.ts)).

## [2.2.3] - 2026-12-05

### Fixed
- **Dual-Viewer Desktop/Mobile Width Consistency (No Shrink When Mobile Attaches)**:
  - Removed PTY column-dependent inline sizing (`safeCols - 12` prose clamp, `safeCols < 84` modal resize, `safeCols < 56` welcome collapse, and `colsNow >= 96` status tier toggle) from the shared TSP document in [src/ui-format.ts](src/ui-format.ts) and [src/ui.tsx](src/ui.tsx), fixing `proseMaxW` to a constant `'92ch'` so attaching Tern Mobile never shrinks Desktop prose or mutates Desktop chrome.
  - Delegated narrow-screen sizing purely to per-client `@media (max-width: 560px)` CSS in [src/surface-styles.ts](src/surface-styles.ts) (`max-width: 100% !important` on `.sf-md` and `agy.dock.center`, `min-width: 0; max-width: 100%; box-sizing: border-box` on messages/tools/traces/cards, and hiding `agy.dock.lift` on phones), verified visually via `tern shot` at `390x844` (mobile) and `1200x760` (desktop) with zero clipping or control overlap.

## [2.2.2] - 2026-12-05

### Added
- **Centered Startup Composer with Spring Glide-to-Bottom**:
  - Opens new empty desktop sessions with the composer card seated in the visual center of the viewport below the Antigravity startup hero (`agy.dock.lift`), with quick-start suggestion chips aligned directly underneath in a single balanced row ([src/ui.tsx](src/ui.tsx), [src/ui-dock.tsx](src/ui-dock.tsx), [src/surface-styles.ts](src/surface-styles.ts)).
  - The instant the user starts typing, attaches context, or sends a prompt, `agy.dock.lift` collapses smoothly to `agy.dock.floor` (`560ms spring(560ms, 0.2)`), gliding the composer down to the bottom dock above the status bar while staying stably anchored for the session (and resetting to centered on `/new`).
  - Automatically stays bottom-docked on narrow mobile viewports (`@media (max-width: 560px)` / `rowsNow < 24`) and respects `prefers-reduced-motion: reduce` / `.sf-still`.

## [2.2.1] - 2026-12-05

### Fixed & Improved
- **Cinematic Multi-Layer Tern Startup Intro (`WelcomeEmptyState`)**:
  - Fixed empty `<row>` elements collapsing under Tern's `sf-void` (`display: none !important`) rule by mounting `<spacer>` children inside `intro-burst`, `intro-sky`, and `intro-flux` in [src/ui-dock.tsx](src/ui-dock.tsx), and lowered the visibility threshold to `rowsNow >= 14` so splits and mobile screens also display the intro.
  - Upgraded the startup choreography in [src/surface-styles.ts](src/surface-styles.ts) with a 1.9s one-shot opening wave burst (`flux(0.92, ...)` + `color-field(...)` + `ripple(...)` + 56 `particles(sparks)`), a 118px dual-layer braille + ASCII glyph horizon sky (`omp-intro(braille band, ...)` + `omp-intro(glyphs band, ...)` + drifting `color-field` aurora + 28 sparks), a spring-animated Antigravity crest (`spring(580ms, 0.34)`), a streaming `flux` energy filament divider, and a per-glyph kinetic wordmark reveal (`-stencil-text-effect: reveal` + `spring`).
  - Removed the duplicate empty-state placeholder icon (`.sf-empty-ic`) under the Antigravity crest and centered the quick-start suggestion chips; verified live across both dark and light themes via `tern shot`.

## [2.2.0] - 2026-12-05

### Added
- **Native Tern Startup Intro Animation**:
  - Upgraded `WelcomeEmptyState` in [src/ui-dock.tsx](src/ui-dock.tsx) and [src/surface-styles.ts](src/surface-styles.ts) with a Tern-native startup stage inspired by OMP/Codex/Claude: a drifting braille horizon band (`omp-intro(braille band, ...)` driven by `-stencil-time` over Tern theme tokens), a one-shot per-glyph title reveal (`-stencil-text-effect: reveal` + `-stencil-progress`), an animated connecting halo around the Antigravity emblem that settles once ready, a `starburst` + `kitt` shimmer startup progress row, and direct 1-click **Reconnect** / **Account** buttons if disconnected.
  - Fully honors `prefers-reduced-motion: reduce`, `.sf-still`, and the `/settings` Motion toggle (`syncMotionStylesheet`).

### Performance & Reliability
- **Eliminated Spurious Startup & Session-Open Timeout Disconnects**:
  - Raised cold ACP startup ceiling from `30s` to `90s` (`STARTUP_TIMEOUT_MS` in [src/agent.ts](src/agent.ts)) with stage-aware error diagnostics and a 5s MCP startup hint (`Opening workspace session (3/4 · starting MCP servers)` in [src/ui.tsx](src/ui.tsx)) so cold MCP launches (`uvx`/`npx`) no longer abort startup.
  - Decoupled read-only `listSessions` timeouts (`60s`, `disconnectOnTimeout: false`) so a slow conversation index scan never kills a healthy ACP session, and removed the eager startup background `loadSessions()` storm (loading `/sessions` cleanly on demand with bounded initial pagination).
  - Made `session/load` timeouts progress-aware (`60s` inactivity timeout reset on every incoming `session/update`, `180s` hard cap) so large streaming replays never time out mid-stream.
- **Fast-Resume Session Opening**:
  - Added `openSessionWithFastResume` in [src/ui.tsx](src/ui.tsx) for `/sessions`, `--conversation`, `--continue`, and reconnect: whenever local snapshot or official brain history already exists on disk (or in memory), `agy-tern` uses fast `session/resume` (typically `<0.3s` vs `18s+` for full ACP replay) with instant local history hydration and automatic fallback to `session/load` when needed.

## [2.1.0] - 2026-12-05

### Security
- **Release Tarball & Symlink Validation**: Hardened [scripts/install.sh](scripts/install.sh) and [src/updater.ts](src/updater.ts) to verify every tarball entry before extraction, rejecting absolute paths, `..` traversal, symlinks, hardlinks, and device/special files before unpacking.
- **Symlink-Safe Workspace Bounds**: Added `resolveBoundedWorkspacePath` in [src/files.ts](src/files.ts) using `realpathSync` across workspace roots and `--add-dir` directories, and applied the same bounds check to `openFileInTernSplit` in [src/tern-window.ts](src/tern-window.ts) (preventing symlink escapes outside authorized directories).
- **Full Command Confirmation Preview**: Expanded the `confirm` modal overlay in [src/panels.tsx](src/panels.tsx) and [src/ui.tsx](src/ui.tsx) to display the complete, untruncated command inside a scrollable `<code lang="sh">` block before launching a command in a Tern split.
- **Luau Carly Bridge Input Sanitization**: Hardened [tern-plugin/agy-tern-bridge/window.luau](tern-plugin/agy-tern-bridge/window.luau) to strip ANSI/C0 control bytes and newlines in `dispatch` (`sanitize_dispatch_prompt`) and validate branch names against `git check-ref-format` rules in `open_worktree` (`validate_worktree_branch_name`).

### Fixed
- **Mobile Touch Single-Tap Picker Activation**: Updated `onActivate` across all 9 pickers (`changes`, `find`, `turns`, `queue`, `commands`, `mcp`, `plugins`, `templates`, `tasks`) in [src/panels.tsx](src/panels.tsx) to resolve `event.item` directly with `highlighted` fallback, fixing single-tap touch activation when no prior `onSelect` event fired.
- **Symlink & Unicode Session Path Matching**: Added `normalizeWorkspacePath` (`realpathSync` + Unicode `NFC`) in [src/picker-nav.ts](src/picker-nav.ts) and [src/panels.tsx](src/panels.tsx) so `/sessions` matches workspace folders consistently across symlinks and macOS/Linux NFC/NFD paths and displays an accurate `This folder` tab count.
- **Narrow Viewport & Card Layout Polish**:
  - Stacked submitted follow-up response items vertically inside a `<col gap="sm">` card in [src/transcript-view.tsx](src/transcript-view.tsx) so long question labels and answers wrap cleanly on phones.
  - Truncated attachment paths longer than 36 characters (`...tail`) in the `/context` **Draft Attachment Token Breakdown** ([src/panels.tsx](src/panels.tsx)).
  - Added mobile `@media (max-width: 560px)` polish in [src/surface-styles.ts](src/surface-styles.ts) for message body `min-width: 0; max-width: 100%`, composer context label ellipsis, and tighter dock status horizontal padding while preserving desktop/mobile consistency.

## [2.0.1] - 2026-12-04

### Improved
- **Rapid-Step Prompt History Timer (`1.2s`)**: Added `shouldStepPromptHistory` (`PROMPT_HISTORY_STEP_GRACE_MS = 1200`) in [src/draft.ts](src/draft.ts), [src/session-state.ts](src/session-state.ts), and [src/ui.tsx](src/ui.tsx) so consecutive `Up`/`Down` taps within 1.2 seconds jump immediately across multi-line prompts in history, while pausing past 1.2s (or moving horizontally / editing) seamlessly edits lines inside the recalled prompt.
- **Mobile Remote Layout & Desktop/Mobile Consistency**:
  - Eliminated overlapping composer controls (`High`/`Default` and context meter/`Usage`/`Stop`), right-edge clipping in `agy.composer.context`, and crushed HUD shimmer labels on narrow mobile viewports by adding clean flex wrapping (`wrap`, `flex-shrink: 0`, `min-width: 0`) across [src/ui.tsx](src/ui.tsx), [src/ui-dock.tsx](src/ui-dock.tsx), and [src/surface-styles.ts](src/surface-styles.ts).
  - Stabilized the shared TSP node tree across desktop and mobile clients (`showComposerBar`, `ctx`, `session-tabs`, and label widths no longer flip/teleport controls when switching between desktop and mobile or opening the mobile keyboard), delegating phone-specific refinements cleanly to `@media (max-width: 560px)` CSS (auto-hiding the touch-redundant key legend and duplicate HUD Stop button, widening user bubbles to `88vw`).
  - Normalized parent-relative external paths (`../../../../.gemini/...` -> `~/.gemini/...`, `../../../../../../tmp/...` -> `/tmp/...`) in `formatPathLabel` ([src/ui-format.ts](src/ui-format.ts)).
  - Placed the workspace name first in surface titles (`<workspace> · agy-tern`) so Tern Mobile's header and Switch Tab sheet distinguish repositories immediately.

## [2.0.0] - 2026-12-02

### Added
- **Persistent Mission Control Block (`[[blocks]]`) & Native `agy` CLI Lenses (`[[lenses]]`)**:
  - Added [tern-plugin/agy-tern-bridge/host.luau](tern-plugin/agy-tern-bridge/host.luau) declaring a persistent daemon-backed `mission-control` block (**Antigravity Mission Control**) visible across Tern Desktop, Web, and Mobile with live status filters, pane table, 1-click **Focus** / **Interrupt (Esc)** / **Copy directory**, and **New agy-tern tab** launch.
  - Added the `agy-cli` Tern command lens transforming `agy usage`, `agy conversations list`, `agy mcp list`, and `agy plugin list` shell output in any regular Tern shell into native Tern quota meters, stats, and structured tables (falling back cleanly to raw text when unmatched).
  - Updated [scripts/install.sh](scripts/install.sh) to install `host.luau` alongside `plugin.toml` and `window.luau`, and included [FEATURES.md](FEATURES.md) in `.github/workflows/release.yml`.
- **Carly Orchestrator Exports (`tern.carly.export`)**:
  - Exported `list_panes`, `focus_waiting`, `dispatch`, and `open_worktree` plus a live `tern.carly.context` pane summary in [tern-plugin/agy-tern-bridge/window.luau](tern-plugin/agy-tern-bridge/window.luau) so Tern's Carly meta-agent can inspect, focus, prompt, and spawn parallel `agy-tern` worktree sessions.
- **Git Turn Checkpoints & Safe Time-Travel Rollback (`/rewind`)**:
  - Added [src/checkpoints.ts](src/checkpoints.ts) capturing lightweight `git write-tree` snapshots via a temporary `GIT_INDEX_FILE` before every turn (zero `git stash` clutter, zero mutation of the real git index, untracked files untouched).
  - Added `/rewind` (aliases `/checkpoint`, `/checkpoints`) with live diff preview, full diff inspection, manual snapshot capture, and confirmed rollback ([src/panels.tsx](src/panels.tsx), [src/ui.tsx](src/ui.tsx)).
- **Sticky Pinned Context Files (`/pin-file`), Inline `<questions>`, & Turn Telemetry Charts**:
  - Added `/pin-file [path|clear]` (aliases `/pin`, `/unpin`) and a **Pin sticky** action in the file inspector so selected workspace files stay attached automatically across turns until unpinned ([src/session-state.ts](src/session-state.ts), [src/turn-telemetry.ts](src/turn-telemetry.ts), [src/ui.tsx](src/ui.tsx)).
  - Rendered choice-based assistant follow-up questions inline inside the transcript using Tern's native `<questions variant="inline">` element alongside the modal fallback ([src/transcript-view.tsx](src/transcript-view.tsx)).
  - Recorded per-turn latency, TTFT, throughput, and context growth in [src/turn-telemetry.ts](src/turn-telemetry.ts) and visualized them with Tern's native `<chart kind="bars">` and `<chart kind="line">` inside `/context`.

### Fixed
- Fixed `chooseCommand` in [src/ui.tsx](src/ui.tsx) to honor `hint`-declared local commands so `/pin-file`, `/doc`, `/worktree`, `/profile`, `/follow`, and `/mic` accept arguments cleanly.
- Expanded [test/e2e/cockpit.e2e.test.ts](test/e2e/cockpit.e2e.test.ts) to cover sticky `/pin-file`, inline `<questions>`, telemetry `<chart>` rendering, and `/rewind`.

## [1.0.0] - 2026-12-02

### Added
- **Smart Tool Output Rendering (`<stacktrace>`, `<json>`, `<ansi>`, `<web>`)**:
  - Added [src/output-parser.ts](src/output-parser.ts) to parse JS/TS/Bun/Node, Python, Go, Rust, and Java/Kotlin stacktraces into Tern's native `<stacktrace>` element with local source excerpts, double-click frame opening in Tern splits, and a 1-click **Fix this error** prompt loader.
  - Rendered structured JSON tool outputs using Tern's interactive foldable `<json open={1}>` tree, preserved colorized test/CLI outputs via native `<ansi preview={{ lines: 12 }} follow>` (instead of stripping ANSI), and detected local dev-server URLs (`localhost`, `127.0.0.1`, `[::1]`) for 1-click embedded `<web>` previews in the inspector ([src/tern-elements.ts](src/tern-elements.ts), [src/transcript-view.tsx](src/transcript-view.tsx), [src/panels.tsx](src/panels.tsx)).
- **Interactive `<doc>` Markdown Review & Persistent Right-Side Sheet**:
  - Added [src/doc-review.ts](src/doc-review.ts) and `/doc [path]` (plus **Review doc** actions on assistant replies and Markdown file previews) using Tern's native `<doc edit comment>` element with live `comment`, `uncomment`, `editing`, and `change` wire event tracking and 1-click **Send comments to Antigravity** prompt serialization.
  - Added persistent right-side sheet docking (`panelLayout: 'modal' | 'sheet'` in [src/prefs.ts](src/prefs.ts) and `/settings`), plus a 1-click **Dock right** / **Center modal** toggle button on Inspect, Doc Review, Task Inspect, and Context overlays (`<overlay side="right" variant="inset" modal={false}>`).
- **Parallel Git Worktree Sessions (`/worktree`) & Smooth Handoff**:
  - Added [src/worktrees.ts](src/worktrees.ts) and `/worktree [new <branch>|remove <path>]` to list, create sibling git worktrees (`../<repo>-wt-<slug>`), remove linked worktrees (guarded against removing main or active checkouts), and launch isolated parallel `agy-tern` sessions in new Tern tabs or splits (`openAgyTernInTernPane` in [src/tern-window.ts](src/tern-window.ts)).
  - Polished handoff/login transitions to call `surface.suspend()` + `surface.close({ keep: false })` cleanly and preserve `--native-chat` transcripts with `keep: true` on exit.
- **Mission Control `agy-deck` Widget & OSC `9;4` Native Status**:
  - Upgraded `tern-plugin/agy-tern-bridge` to `1.0.0` with a native `tern.chrome.widget("agy-deck")` status bar widget and hover card tracking every live `agy-tern` pane (`working`, `waiting_input`, `idle`) with 1-click **Focus** buttons, `tern.chrome.program_icon("agy-tern", "tern")`, and the **Jump to waiting agy-tern pane** (`focus-waiting`) command ([tern-plugin/agy-tern-bridge/window.luau](tern-plugin/agy-tern-bridge/window.luau)).
  - Emitted OSC `9;4` progress states alongside OSC `7501` in [src/tern-window.ts](src/tern-window.ts) so Tern's native `cx.agents:list()` tracks working, waiting-for-approval, and idle `agy-tern` panes automatically.

### Changed & Fixed
- Modularized dock/approval/HUD/welcome/session-tab views out of [src/ui.tsx](src/ui.tsx) into [src/ui-dock.tsx](src/ui-dock.tsx) while preserving all wire node IDs.
- Fixed subagent tool detection in [src/subagents.ts](src/subagents.ts) to also match underscore tool titles (`invoke_subagent`, `run_workflow`, `swarm`) when ACP omits a separate `name` field.
- Added [test/e2e/cockpit.e2e.test.ts](test/e2e/cockpit.e2e.test.ts) covering atomic `SendEvent`, `<agent>`, `<stacktrace>`, `<json>`, `<web>`, `<doc>` margin comments, right-side sheet docking, and `--native-chat` inline mode.

## [0.6.0] - 2026-12-02

### Added
- **Opt-In Native Tern Chat Mode & Atomic `send` Protocol**:
  - Added `--native-chat` / `--screen` CLI flags ([src/cli-args.ts](src/cli-args.ts)) and a **Surface mode** (`Screen` | `Native Chat`) toggle in `/settings` ([src/prefs.ts](src/prefs.ts), [src/settings-nav.ts](src/settings-nav.ts)). In `Native Chat` mode, `agy-tern` opens an `inline` `omp.session` surface so Tern's live **Reader / Spine / Console** chat styles, **Fold Work**, **Fold Thinking**, **Workplane**, and **Bring-to-Middle** apply natively.
  - Advertised Tern's `send` program feature, wired `sendable` on `<editor key="draft">`, and handled incoming `SendEvent` payloads in [src/ui.tsx](src/ui.tsx) so Tern's **Send Selection to Agent (`Ctrl+Alt+Shift+L`)**, **Reply with Selection**, Carly, and Workplane submit or queue prompts atomically.
  - Upgraded active tool permission cards in the dock to Tern's native `<tool status="ask">` styling while strictly keeping server-provided option IDs and the `Enter` never-approves guarantee.
- **Workspace Cockpit (Subagents, Live Follow Split & Smart Context Advisor)**:
  - Rendered `invoke_subagent`, `swarm` (`add`), and `run_workflow` tool steps as native Tern `<agent>` cards ([src/subagents.ts](src/subagents.ts), [src/transcript-view.tsx](src/transcript-view.tsx)) with model/workspace badges, live duration stats, and an active subagent counter badge in the dock HUD.
  - Added `/follow [on|off]` and a `/settings` switch (`followEditsInSplit`) to automatically preview edited files and generated image artifacts in a Tern preview split as tools complete ([src/ui.tsx](src/ui.tsx)).
  - Added a 1-click **Compact** advisor button beside the composer context meter above 75%/90% usage plus a sorted **Draft Attachment Token Breakdown** section inside `/context` ([src/panels.tsx](src/panels.tsx), [src/ui.tsx](src/ui.tsx)).
- **Daily Workflow Upgrades**:
  - Added per-workspace preset profiles (`/profile`, alias `/preset`) stored atomically in `$XDG_STATE_HOME/agy-tern/profiles.json` (`0600`, zero credentials) via [src/workspace-profiles.ts](src/workspace-profiles.ts), auto-merged below explicit CLI flags on startup ([src/cli.tsx](src/cli.tsx)) and forwarding `AGY_ACCOUNT` hints to official `agy` split sign-in ([src/tern-window.ts](src/tern-window.ts)).
  - Added **Fork from turn** in `/turns` (`buildTurnForkPrompt` in [src/turn-outline.ts](src/turn-outline.ts)) and **Copy resume cmd** in `/sessions` (`buildSessionResumeCommand`).
  - Added `/mic [start|stop|status]` (alias `/voice`) to manage a loopback-only `agy mic-serve` (`127.0.0.1:4713`) subprocess with automatic cleanup on exit ([src/tern-window.ts](src/tern-window.ts), [src/ui.tsx](src/ui.tsx)).
  - Registered `Antigravity (ACP)` (`agy acp --sandbox`) under `agents.custom` when running `./scripts/install.sh --configure-tern` ([scripts/install.sh](scripts/install.sh)).

### Changed
- Extracted Tern layout and motion CSS out of [src/ui.tsx](src/ui.tsx) into [src/surface-styles.ts](src/surface-styles.ts) for cleaner modularity.

## [0.5.0] - 2026-12-02

### Added
- **Deep Tern `0.9.41` Native Integration**: Annotated transcript messages, notices, HUD rows, and composer controls with native Tern `chatPart` (`prompt`, `reply`, `notice`, `working`, `queue`) and `composerPart` (`composer`, `bar`, `foldUnfocused: false`) attributes, enriched `<tool>` nodes with native `command` (hover Copy-command button), `access` (`read`/`write`/`execute`), and `intent` metadata, enabled `lightDismiss` on read-only info overlays, and emitted Tern `OSC 7501` Program Status (`idle` / `working` / `blocked`) in [src/tern-window.ts](src/tern-window.ts) and [src/ui.tsx](src/ui.tsx) for live tab spinners, needs-attention inbox, and safe close confirmation.
- **Optional Bundled Tern Bridge Plugin (`tern-plugin/agy-tern-bridge`)**: Shipped a clean, zero-patch Tern window plugin (`plugin.toml` + `window.luau`) supporting Wayland (`wl-paste`), X11 (`xclip`), and macOS (`osascript`) `Ctrl+V` image paste forwarding, `Ctrl+Home`/`Ctrl+End` scroll forwarding, and overlay-aware `agy-tern-bridge.ctrl-a` smart select-all. Integrated automatic plugin installation (`--no-tern-plugin` to opt out, `--configure-tern` for backed-up `settings.json` setup) in [scripts/install.sh](scripts/install.sh), `.github/workflows/release.yml`, and `agy-tern --doctor`.
- **Official `agy 1.5.16`–`1.5.22` CLI Parity**:
  - Added `-r` / `--resume <ID>` CLI flag aliases in [src/cli-args.ts](src/cli-args.ts).
  - Auto-detected direct `agy usage` (`1.5.22+`) and `agy changelog` (`1.5.20+`) CLI subcommands in [src/reports.ts](src/reports.ts) with automatic fallback to `--print /<command>` for older CLI versions.
  - Added `Storage` (disk usage via `agy conversations list`) and confirmed `Compact` (`agy conversations compact --dry-run` / `--yes`) actions in `/sessions` (plus `/conversations` alias) via [src/extensions.ts](src/extensions.ts), [src/panels.tsx](src/panels.tsx), and [src/ui.tsx](src/ui.tsx).
  - Added explicit `--` separator handling in `parseMcpAddCommand` (`agy 1.5.18` syntax), friendly `-32002` desktop-session load explanations in [src/agent.ts](src/agent.ts), and dynamic `clientInfo.version` matching `package.json`.
- **Keyboard Navigation & Local Preferences**:
  - Added native `Ctrl+Home` / `Ctrl+End` conversation scroll, `Ctrl+Shift+Z` / `Alt+Up` jump to start of latest assistant reply, and double-`Esc` on an empty idle draft to open `/turns`.
  - Added `/settings` toggles for **Show open session tab strip** (`showSessionTabs`), **Ctrl+A selects all draft text** (`ctrlASelectsAll`), and **Surface typography** (`surfaceFont`: `sans` | `mono`) in [src/prefs.ts](src/prefs.ts), [src/draft.ts](src/draft.ts), and [src/settings-nav.ts](src/settings-nav.ts).

### Fixed
- Eliminated duplicate command previews in expanded `Run command` tool headers ([src/transcript-view.tsx](src/transcript-view.tsx)) by hiding redundant header `target` while keeping the native `command` hover-copy prop.
- Fixed folded `.sf-caption` composer bar overlap on blur, clipped long `<input>` textboxes in modal overlays, clipped multi-line option buttons in modal forms, and right-aligned user bubble footer spacing natively in `COMPOSER_LAYOUT_CSS` ([src/ui.tsx](src/ui.tsx)).

## [0.4.5] - 2026-11-26

### Improved
- Opened official `agy` side-by-side inside a Tern split pane (`openOfficialAgyInTernSplit` in [src/tern-window.ts](src/tern-window.ts)) from inline `<plugin-card>` widgets (`Sign in (split)`) and the `/plugin` manager (`Sign in / Add account`) so you can sign in or add multiple OAuth accounts without closing `agy-tern` (automatically falling back to full handoff when Tern split is unavailable).
- Added one-click `Reload session` buttons directly on `<plugin-card>` widgets ([src/transcript-view.tsx](src/transcript-view.tsx)) and in the `/plugin` picker ([src/panels.tsx](src/panels.tsx)) to restart `agy acp` in-place after plugin sign-in and pick up newly authorized accounts immediately, plus multi-account `AGY_ACCOUNT=<email>` hints.

## [0.4.4] - 2026-11-24

### Improved
- Rendered submitted ACP follow-up (`elicitation`) answers directly in the conversation transcript as a persisted native Tern `<card head="..." meta="Submitted">` (`recordFollowUpResponse` in [src/model.ts](src/model.ts), [src/transcript-view.tsx](src/transcript-view.tsx), [src/history.ts](src/history.ts)) with `<kv>` question/answer rows and a `Copy` button.
- Prevented duplicate post-turn follow-up popups when an `ask_question` tool call was already answered via ACP elicitation during the same turn ([src/ui.tsx](src/ui.tsx)).

## [0.4.3] - 2026-11-24

### Fixed
- Fixed untypable textboxes inside the Follow-up modal ([src/follow-up.ts](src/follow-up.ts), [src/panels.tsx](src/panels.tsx), [src/ui.tsx](src/ui.tsx)): added `stepFollowUpKey` with full `draftKey` keyboard editing fallback for answer, custom-option, and additional-note inputs (previously all raw keystrokes were dropped by the modal key loop), added deterministic keyed container IDs (`choices`, `note-wrap`) and `variant="field"` on follow-up `<input>` controls so `surface.focus()` targets every textbox accurately, enabled full `Tab`/`Shift+Tab` cycling across choices, custom inputs, and `Additional note`, and stopped `Home`/`End` from hijacking text-cursor navigation to scroll the overlay.

## [0.4.2] - 2026-11-24

### Improved
- Added responsive horizontal and vertical transcript padding inside `COMPOSER_LAYOUT_CSS` in [src/ui.tsx](src/ui.tsx) (`.sf-scroll[data-role='agy.conversation'] > .sf-scroll-view` and `[data-role='agy.tabs']`) so messages, thoughts, and tool outputs sit with balanced breathing room aligned to the centered composer column instead of flush against the left pane edge.

## [0.4.1] - 2026-11-24

### Improved
- Interactive `@` directory drill-down in [src/files.ts](src/files.ts) and [src/ui.tsx](src/ui.tsx): pressing `Tab` on a directory keeps the `@` selector open and drills into that folder (`@dir/` or auto-quoted `@"dir with spaces/"`) so you can continue browsing nested subdirectories and files, while pressing `Enter` attaches the highlighted directory or file immediately.
- Flexible, case-insensitive `@` attachment search (`filterWorkspaceEntries`, `searchWorkspacePrefix`, `atMentionQuery`): supports middle-of-name matches (`@akhir`, `@monitor`), space-separated multi-token queries via `@"..."` or `@a\ b`, compact separator-insensitive matching (`@myfolder`, `@uiformat`), ordered fuzzy subsequence matching (`@ufmt`), case-insensitive `git` pathspec lookup, and expanded result limits (16 matches / up to 8 visible popup rows on tall terminals).

## [0.4.0] - 2026-11-24

### Added
- Native inline `<plugin-card catalog-id="...">` rendering in [src/transcript-view.tsx](src/transcript-view.tsx) and [src/ui-format.ts](src/ui-format.ts): strips raw `<plugin-card>` XML from prose and renders interactive Tern `<card>` widgets enriched with local `plugin.json` / `auth.json` metadata plus `Open /plugin`, `Install`, and `Sign in (official agy)` actions, alongside direct `Open ... OAuth` and `Copy URL` buttons for OAuth sign-in URLs (via safe `openExternalUrl` in [src/tern-window.ts](src/tern-window.ts)).
- Upgraded `/plugin` (`/plugins`) and `/mcp` managers in [src/extensions.ts](src/extensions.ts), [src/panels.tsx](src/panels.tsx), and [src/ui.tsx](src/ui.tsx): added `/plugin` and `/mcps` aliases, `plugin.json` / `auth.json` OAuth metadata display (`OAuth` badges, `Sign in / Accounts` handoff, `suggestedPrompts`), `agy plugin import` (`Import` modal), `Reload MCP` live session restart in `/mcp`, and `-e`/`--env` + `-H`/`--header` flag support in `agy mcp add`.
- Added official `agy 1.5.15` slash command parity in [src/commands.ts](src/commands.ts), [src/panels.tsx](src/panels.tsx), [src/ui.tsx](src/ui.tsx), and [src/cli.tsx](src/cli.tsx): `/context` (`/ctx`, `/status`) capacity & `AGY_CLI_AUTO_COMPACT_OVERRIDE` breakdown modal, `/remote-control` (`/rc`, `/remote`) daemon status/start/stop overlay, direct `/effort` (`/thinking`) and `/mode` selectors, `/clear` (`/new`) & `/models` aliases, and `/agy` (`/official`) seamless interactive handoff to official `agy` CLI that automatically resumes your conversation back in `agy-tern` on exit.

## [0.3.6] - 2026-11-23

### Fixed
- Added `Ctrl+V` clipboard paste support in [src/ui.tsx](src/ui.tsx) alongside `Alt+V` and `/paste-image`: attaches screenshots or copied image files (`text/uri-list`) when present on the clipboard, and seamlessly falls back to pasting clipboard text (`readClipboardText`) when no image is copied.
- Intercepted pasted or dropped local image file paths inside Tern's native `<editor>` `onEdit` handler (and empty bracketed paste fallback) so `Ctrl+Shift+V` and drag-and-drop image paths attach automatically as `[Image: ...]` chips.
- Extended `readClipboardImage` in [src/files.ts](src/files.ts) and `--doctor` in [src/cli.tsx](src/cli.tsx) with parameterized MIME matching, file-manager `text/uri-list` image resolution (Nautilus/Dolphin), built-in macOS `osascript` (`NSPasteboard`) fallback, WSL `powershell.exe` fallback, and distro-aware `wl-clipboard` (`dnf`/`apt`) install hints.

## [0.3.5] - 2026-11-22

### Fixed
- Separated `agy`-spawned MCP stdio helper daemons (`mcp-server-fetch`, `playwright-mcp`, `duckduckgo-mcp-server`, `rea-agents`, `uvx`, `npm exec ... mcp`) from real session subprocesses in [src/task-monitor.ts](src/task-monitor.ts) (`category: 'session' | 'mcp'` with subtree inheritance) and [src/panels.tsx](src/panels.tsx) (`Session live`, `All session`, `Finished`, and dedicated `MCP helpers` tab in `/tasks`).
- Kept the working HUD visible whenever a session background process or active tool is waiting on output even after the ACP turn yields (`Waiting output: <command> · PID <pid> [taskId]`), with direct `Live output`, `Tasks (N)`, and `Kill PID <pid>` buttons plus continuous 1s background polling while active.
- Streamed bounded tails of official session background task logs (`~/.gemini/antigravity-cli/brain/<uuid>/.system_generated/tasks/task-*.log` parsed via `extractBackgroundTaskRef` and `readTaskLogTail`) into `/tasks` preview and the `task-inspect` (`Enter`) overlay, and clearly labeled MCP stdio daemons when inspected.

## [0.3.4] - 2026-11-21

### Added
- Antigravity Usage Activity Heatmap inside `/usage` (`Overview` tab) via [src/usage-heatmap.ts](src/usage-heatmap.ts) and shared [src/heatmap.ts](src/heatmap.ts), aggregating daily prompt counts, active sessions, and streaks across local Antigravity session logs and active ACP sessions using `<chart kind="heatmap" token="accent">`.
- Active working directory (`~`-compacted workspace path + git branch) and active session indicator (`title · shortId`) directly inside the chatbox header (`role="agy.composer.context"`), clickable to inspect `/changes` or switch via `/sessions`.

## [0.3.3] - 2026-11-21

### Added
- GitHub-style Commit Contribution Heatmap (`/commits`, aliases `heatmap`, `contributions`) backed by [src/git-history.ts](src/git-history.ts), rendered with Tern `<chart kind="heatmap" token="success">` plus commit streak stats (`Commits`, `Current streak`, `Peak day`), clickable recent commit diffs, and a quick `Commit map` shortcut inside `/changes`.

## [0.3.2] - 2026-11-21

### Fixed
- Updated `parseQuotaReport` in [src/reports.ts](src/reports.ts) to parse official `agy --print /usage` space-padded columns and its leading `Quota:` header in addition to tab-delimited output.
- Added reset countdown indicators (`formatQuotaResetCountdown`, `formatQuotaResetDisplay`, `selectSoonestQuotaReset`) in `/usage` Overview (`Next reset` stat card and `Tightest quota` reset detail) and raised `Reset` column priority in quota tables so reset times stay visible.

## [0.3.1] - 2026-11-21

### Added
- Live child process supervision for `/tasks` via [src/task-monitor.ts](src/task-monitor.ts): monitors strict descendant processes under the active `agy` subprocess PID (`LIVE PID` badges, elapsed runtime, state, and automatic 1s polling while `/tasks` is open), correlates them with tool calls, and supports confirmed `Kill process` (`SIGTERM`) / `Force SIGKILL`.
- Dynamic live task output overlay (`task-inspect`) opened on `Enter` in `/tasks`: auto-follows streaming tool output (`stick="end"`) combining ACP `content` chunks and `rawOutput` (`extractToolLiveOutput`), with `Copy output`, `Refresh`, `k` kill shortcut, and `Esc` back to `/tasks`.

## [0.3.0] - 2026-11-18

### Added
- Multi-session open tab strip and fast tab switching (`Ctrl+Tab`, `Alt+1`..`Alt+6`) with an expanded 6-session in-memory LRU cache (`DEFAULT_MAX_IN_MEMORY_CONVERSATIONS = 6`).
- Turn Outline Navigator (`/turns`, aliases `outline`, `jump`) with turn search, `Pinned` filter tab, turn pinning from transcript messages (`Pin turn` / `Unpin turn` + `[Pinned]` badges), and direct jump/reuse actions.
- Interactive Git Workbench inside `/changes`: `Stage`, `Unstage`, and confirmation-guarded `Discard` actions for working-tree and untracked paths (`stageGitPath`, `unstageGitPath`, `discardGitPath`), plus `Staged` badges from `git status`.
- Prompt Queue Manager (`/queue`, alias `queued`) with `Move up`, `Move down`, `Send #1`, `Edit in draft`, and `Drop` controls for queued follow-up prompts.
- Pre-send context budget estimator (`src/context-budget.ts`) showing `Est. ~X tok` and remaining window percentage with hover breakdown beside attached `@file`, `@dir/`, and image chips.
- Cached tier and tightest quota summary snapshot inside `/account` alongside the existing official sign-in flow (`logout` + `agy acp --sandbox --login`).

### Changed
- Extracted `src/context-budget.ts`, `src/turn-outline.ts`, and `src/ui-session-helpers.ts` for cleaner UI modularity and unit testability, and simplified composer queue editing to reuse `SessionStateManager.pullQueuedAt`.

## [0.2.4] - 2026-11-18

### Added
- Quick command palette (`Ctrl+K`) opening the searchable `/commands` overlay and a dedicated `/keys` (`/shortcuts`, `/hotkeys`) keyboard shortcuts reference modal.
- Interactive `/update` (`/upgrade`) command that checks GitHub releases against `CURRENT_VERSION`, inspects git/install location, and presents a confirmation modal for self-update or up-to-date status.
- Multi-tab `/changes` picker (`Session edits`, `Modified`, `Untracked`) with quick `Copy path` / `Copy diff` clipboard actions and `@path` insertion.
- Live streaming output rate (`<rate unit="ch/s">`) in the active-turn HUD and circular `<meter style="ring">` gauges for context usage and tightest quota in `/usage` Overview.
- Desktop attention notification fallback (`notify-send` on Linux, `osascript` on macOS) when the Tern surface is hidden (`!visible`) on approvals, follow-up modals, or long turns (`>= 8000ms`), controlled by `notifyOnTurnComplete`.
- Keyboard navigation parity inside follow-up modals: `Up`/`Down` moves `optionCursors`, `Space` toggles `multi-select` checkboxes, and `Left`/`Right` toggles `boolean` fields.

### Fixed
- Fixed multiline `@file` / `@dir` and `/` command popup `Up`/`Down` arrow navigation on line 2+ of `<editor key="draft">` by switching the composer into `mode="insert"` while a popup list is visible (paired with `.sf-ed-mode[data-mode='insert'] { display: none; }` and `Ctrl+P`/`Ctrl+N` aliases).
- Inserted `@file`, `@dir/`, and `[Image: name]` tokens inline at the mention/caret inside the draft editor with Tern `Decor[]` highlighting (`accent` / `info`), removing inline tokens on chip dismiss and using boundary-checked token matching in `formatPromptWithAttachments` so context is neither duplicated nor missed.

## [0.2.3] - 2026-11-18

### Fixed
- Removed unsupported `@media (prefers-reduced-motion: no-preference)` and `~` sibling combinators from the `agy-motion` stylesheet so Tern parses every motion rule cleanly without startup warnings.

## [0.2.2] - 2026-11-18

### Added
- Antigravity visual branding: native square logo badge rendered via Tern PNG blob on the welcome screen and assistant message avatars (with automatic `tern` icon fallback), plus adaptive dark/light lockup header in `README.md`.
- Live expandable Gemini reasoning cards (`<trace variant="card">`) that stream active thought text while working, show live extracted step topics in both the card title and working HUD, and fold smoothly once completed unless pinned or configured open.
- Adaptive `agy-motion` CSS stylesheet choreography (`agy-brand-in`, `agy-card-in`, `agy-hud-in`, `agy-thought-rail`, `agy-composer-halo`), paired with `orbit` startup spinners and `kitt` active-turn shimmer while respecting `motion: reduced` and `prefers-reduced-motion`.
- Automatic centered follow-up modal opening at turn completion for tool follow-up payloads and markdown questions/multiple-choice lists, including clickable option extraction for trailing question choice blocks and `prompt`/`choices` tool inputs.

### Fixed
- Fixed `Tern: unknown id layer.panel.overlay-scroll.input-q1` when opening text follow-up modals by adding deterministic `key="form"` hierarchy and `followUpFocusTarget()` focus resolution across open, validation errors, and `Tab` field navigation.
- Fixed uneditable free-form `<input>` fields inside follow-up modals (`input-*`, `custom-*`, `free-note`) by dispatching `ctx.onFocus(event.id)` on click/focus and tracking native `cursor`/`anchor` state per field.
- Resolved single-select custom-answer override conflicts so preset selection and `"Or type a custom answer..."` stay mutually consistent across validation and prompt submission.
- Surfaced explicit toast lock reasons when locked ACP options (`Model` / `Thinking level` while busy, disconnected, or single-option), missing slash command targets, or unavailable session actions are triggered in `/settings`, narrow dock segments, or the composer, and added `cfg-model` / `cfg-thought_level` / `perm-mode` colon-free row IDs plus `/help [query]` filtering and `onEdit` search input handlers across picker panels.

## [0.2.1] - 2026-11-18

### Added
- Full keyboard navigation inside `/settings` (`Up`/`Down`/`Home`/`End`/`PageUp`/`PageDown` row focus, `Left`/`Right` option stepping, `Enter`/`Space` switch toggles and actions, `Tab`/`Shift+Tab` and `Alt+1..4` page switching).
- Frontend version readout and interactive `Check for updates` action in `/settings`, backed by GitHub Releases.
- `Esc` / completion return stack from `/settings` sub-panels (`permissions`, `account`, `config` pickers) back to the active settings page.

### Fixed
- Fixed `/settings` sidebar page navigation clicks (`onChange` value/item, `onSelect`, `onAction`) and per-row `Reset` actions.
- Fixed all boolean switch controls in `/settings` by reading Tern `ChangeEvent.on` and `ChangeEvent.checked` fields in addition to `value`.
- Eliminated duplicate `cfg:mode` row IDs between `Session & Model` and `Permissions & Sandbox` using distinct `perm:mode` routing.

## [0.2.0] - 2026-11-18

### Added
- Standalone `curl | bash` installer via [`scripts/install.sh`](scripts/install.sh) fetching SHA-256 verified GitHub Release archives into `~/.local/share/agy-tern` without requiring `git clone`.
- Self-update command (`agy-tern update`, `agy-tern update --check`, `--version`, `--force`) and `-V` / `--version` flag, plus a non-blocking 24h passive update check notification.
- Multi-stage startup connection indicator (`1/4` to `4/4`) with starburst spinner, shimmer status, and elapsed timer.
- `All workspaces` tab in `/sessions` (`session/list` without `cwd` filtering) showing each session's origin directory, plus non-blocking background indexing so search filters across titles, local labels, folder names, IDs, and chat message content.

### Fixed
- Enabled clickable, draggable conversation and overlay scrollbars (`flex: 1 1 0` viewport sizing inside `.sf-main`, `bar="always"`, `user-select: none` on `.sf-scroll-bar`).
- Fixed `/usage` segmented tab clicking (`onSelect` / `onActivate` + `onChange`) and enriched the `Details` tab with tier, auth boundary, sign-in method, runtime info, context breakdown, and quota table.
- Fixed `/sessions` `<picker state="loading">` spinner suppression when an active session row was present and replaced N+1 session-name stat reads with a single-`readdir` batch lookup.

## [0.1.0] - 2026-11-18

### Added
- Native [Tern](https://docs.stencil.so/tern/protocol/index.md) Surface Protocol (TSP) frontend wrapping official `agy acp --sandbox` over stdio.
- Centered rounded composer card (`92ch`) with shell-style editing, `@` workspace file/directory/image attachments (`[gitignored]` badges), prompt queue, undo (`Ctrl+Z`), and clickable `Usage` + `<meter>` bar.
- Interactive follow-up question modal (`elicitation/create` form & URL modes plus `ask_question` tool and agent follow-up extraction).
- Clickable tool tasks in the transcript: clicking file-read tasks opens contents in `InspectOverlay`; hover pill actions (`Open file`, `Inspect`, `Inspect diff`, `Split`, `Copy`) and expanded task controls across all tool kinds.
- Slash command panels (`/model`, `/settings`, `/templates`, `/find`, `/tasks`, `/changes`, `/mcp`, `/plugins`, `/agents`, `/sessions`, `/new`, `/rename`, `/export`, `/paste-image`, `/usage`, `/credits`, `/changelog`, `/account`, `/permissions`, `/help`).
- Multi-terminal store serialization (`PromptHistoryStore.append`, `PrefsStore`, `SessionNames`, `PromptTemplatesStore`) and `$TERN_PANE`-scoped split targeting.
- macOS clipboard image support (`pngpaste`) alongside Linux Wayland (`wl-paste`/`wl-copy`) and X11 (`xclip`).
- GitHub Actions CI (`ubuntu-latest` + `macos-latest`), tag-based Release workflow, `SECURITY.md`, Issue/PR templates, and Platform Support Matrix.

### Fixed
- Prevented mid-turn UI freezes caused by synchronous dual-credit `settle` bursts during streaming and stale hidden-pane gating during busy turns.
