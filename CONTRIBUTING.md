# Contributing to agy-tern

Thank you for contributing to `agy-tern`.

## Design Principles & Trust Boundary

Before proposing changes, read [`AGENTS.md`](AGENTS.md) and [`README.md`](README.md):

1. **Official CLI subprocess only**: Antigravity authentication, credentials, models, and tool execution stay inside `agy acp --sandbox`. Never bypass the official CLI or inspect private Antigravity Google endpoints or tokens.
2. **Native Tern UI**: Build interfaces with `@stencil-hq/tern` native elements and semantic design tokens rather than parallel custom ANSI or CSS style systems. Keep full keyboard navigation parity across modals, pickers, approvals, and composer inputs.
3. **Honest capabilities**: Advertise only ACP capabilities and session options verified in `@agentclientprotocol/sdk` and the running CLI.
4. **Cross-platform by default**: Linux, macOS, and native Windows 11 are supported targets. Keep platform-specific logic isolated in `src/platform.ts` and ensure other targets keep building and passing tests.
5. **Small dependency surface**: Reuse Bun/Node standard libraries and existing modules whenever practical. Any new dependency needs a clear justification worth its size, maintenance, and security footprint.
6. **Privacy & clean repository**: Never commit credentials, OAuth tokens, private chat transcripts, logs, recordings, or review screenshots. Keep zero emoji and zero em-dash characters in code, UI copy, docs, and commit messages.

## Development Setup

Prerequisites:
- Bun `>= 1.2.22`
- Official `agy` CLI with `agy acp` support
- Tern terminal (`tern`) for native surface testing

Run locally without touching global binaries:

```sh
bun install --frozen-lockfile
bun run start
```

Check environment integration:

```sh
bun run src/cli.tsx --doctor
```

## Verification

Run typecheck, tests, build, and policy checks before opening a pull request:

```sh
bun run typecheck
bun test
bun run build
python3 .github/scripts/check-policy.py
```

For UI changes, verify live rendering in a real Tern surface or headless `tern serve` session across dark and light themes. Attach redacted before/after screenshots or a short recording in the pull request description rather than committing media files to git.

## Branching & Pull Request Workflow

- **Linear `main` via squash-merge**: `main` keeps a clean linear history. Open short-lived branches from `main` using `<type>/<short-kebab-description>` (for example, `feat/auto-session-title`, `fix/dock-queue-overlap`, `docs/update-readme`).
- **One concern per pull request**: Keep each pull request focused on a single change. Avoid bundling unrelated refactors or formatting churn.
- **Conventional Commits v1.0.0**: Pull request titles and commits must follow `<type>(<scope>): <lowercase imperative summary>` without a trailing period (for example, `feat(ui): auto-name sessions and emit OSC 0 pane title`, `fix(acp): handle cancellation during session resume`).
- **Automated PR checks**: Every pull request runs both:
  - `Policy` (`.github/workflows/policy.yml`): text hygiene, no committed review artifacts or secrets, and Conventional Commit PR title validation.
  - `CI` (`.github/workflows/ci.yml`): typecheck, production bundle build, installer validation, and test suites across Linux, macOS, and Windows.
- **Maintainer polish & contributor credit**: Outside pull requests are squash-merged into `main` so your GitHub profile is credited directly on the commit, in `CHANGELOG.md`, in `README.md`, and in GitHub Release notes. A maintainer may push small test or hardening commits to your PR branch before merging.
- **Authorship responsibility**: The same quality and review standards apply to hand-written and tool-assisted code. Every contributor must understand and take responsibility for every submitted line.
