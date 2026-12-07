#!/usr/bin/env python3
"""Repository policy checks for agy-tern.

Validates:
1. Text hygiene (no emoji in tracked text files, no em-dash in governed files).
2. No committed review evidence, logs, recordings, or secret env files.
3. Conventional Commit format on pull request titles when PR_TITLE is set.
"""

from __future__ import annotations

import os
import pathlib
import re
import subprocess
import sys

EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F]")
PR_TITLE_RE = re.compile(
    r"^(feat|fix|refactor|chore|docs|test|perf|ci|build|style|revert)"
    r"(\([a-z0-9._/-]+\))?!?: [a-z0-9].+$"
)

BINARY_SUFFIXES = {
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".mp4",
    ".ico",
    ".woff",
    ".woff2",
}

MEDIA_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4"}

HYGIENE_ROOTS = [
    "src",
    "test",
    "scripts",
    "site",
    ".github",
    "README.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "CONTRIBUTING.md",
]

NO_EM_DASH_ROOTS = {
    "src",
    "site",
    "scripts",
    ".github",
    "README.md",
    "CHANGELOG.md",
    "CONTRIBUTING.md",
}


def check_text_lines(rel_path: str, text: str, root_name: str) -> list[str]:
    violations: list[str] = []
    for line_no, line in enumerate(text.splitlines(), 1):
        if EMOJI_RE.search(line):
            violations.append(f"{rel_path}:{line_no}: emoji character found")
        if root_name in NO_EM_DASH_ROOTS and "\u2014" in line:
            violations.append(f"{rel_path}:{line_no}: em-dash character found")
    return violations


def check_tracked_paths(paths: list[str]) -> list[str]:
    violations: list[str] = []
    for raw in paths:
        norm = raw.replace("\\", "/")
        parts = norm.split("/")
        name = parts[-1]
        suffix = pathlib.Path(name).suffix.lower()

        if parts[0] == ".playwright-mcp":
            violations.append(f"{norm}: Playwright scratch directory must not be committed")
            continue
        if suffix in {".log", ".cast", ".har"}:
            violations.append(f"{norm}: log or recording artifact must not be committed")
            continue
        if (name == ".env" or name.startswith(".env.")) and name != ".env.example":
            violations.append(f"{norm}: environment secret file must not be committed")
            continue
        if suffix in MEDIA_SUFFIXES:
            allowed = norm.startswith("assets/") or norm.startswith("site/assets/")
            if not allowed:
                violations.append(
                    f"{norm}: review screenshot/media outside assets/ must stay in PR descriptions, not git"
                )
    return violations


def check_pr_title(title: str) -> list[str]:
    cleaned = title.strip()
    if not cleaned:
        return []
    violations: list[str] = []
    if EMOJI_RE.search(cleaned):
        violations.append("PR title must not contain emoji characters")
    if "\u2014" in cleaned:
        violations.append("PR title must not contain em-dash characters")
    if cleaned.endswith("."):
        violations.append("PR title must not end with a period")
    if len(cleaned) > 80:
        violations.append(f"PR title is {len(cleaned)} chars (keep <= 80 chars)")
    if not PR_TITLE_RE.match(cleaned):
        violations.append(
            "PR title must follow Conventional Commits: <type>(<scope>): <lowercase summary> "
            "(see CONTRIBUTING.md)"
        )
    return violations


def run_repo_checks(repo_root: pathlib.Path, pr_title: str) -> list[str]:
    violations: list[str] = []

    for root_name in HYGIENE_ROOTS:
        root = repo_root / root_name
        if not root.exists():
            continue
        files = [root] if root.is_file() else [p for p in root.rglob("*") if p.is_file()]
        for file_path in sorted(files):
            if file_path.suffix.lower() in BINARY_SUFFIXES:
                continue
            rel = file_path.relative_to(repo_root).as_posix()
            text = file_path.read_text(encoding="utf-8", errors="replace")
            violations.extend(check_text_lines(rel, text, root_name))

    git_proc = subprocess.run(
        ["git", "ls-files"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=True,
    )
    tracked = [line for line in git_proc.stdout.splitlines() if line]
    violations.extend(check_tracked_paths(tracked))
    violations.extend(check_pr_title(pr_title))
    return violations


def run_self_tests() -> None:
    assert check_text_lines("src/a.ts", "const ok = 'clean';\n", "src") == []
    assert len(check_text_lines("src/a.ts", "const bad = '\u2014';\n", "src")) == 1
    assert len(check_text_lines("README.md", "hello \U0001F680\n", "README.md")) == 1

    assert check_tracked_paths(["assets/preview.png", "site/assets/logo.png", ".env.example"]) == []
    assert len(check_tracked_paths([".playwright-mcp/shot.png"])) == 1
    assert len(check_tracked_paths(["docs/screenshot.png"])) == 1
    assert len(check_tracked_paths(["debug.log", "session.cast", ".env.local"])) == 3

    assert check_pr_title("feat(ui): auto-name sessions and emit OSC 0 pane title") == []
    assert check_pr_title("fix: guard empty pane titles") == []
    assert check_pr_title("docs(readme): credit first contributor") == []
    assert len(check_pr_title("Added a new feature.")) >= 1
    assert len(check_pr_title("feat(ui): Capitalized summary")) >= 1
    assert len(check_pr_title("feat(ui): bad title.")) >= 1
    print("Policy self-tests passed.")


def main(argv: list[str]) -> int:
    if "--self-test" in argv:
        run_self_tests()
        return 0

    repo_root = pathlib.Path.cwd()
    pr_title = os.environ.get("PR_TITLE", "")
    violations = run_repo_checks(repo_root, pr_title)
    if violations:
        print("\n".join(violations), file=sys.stderr)
        return 1
    print("Policy checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
