# Changelog

All notable changes to the WorkflowyCLI project will be documented in this file.

## [Unreleased]

### Fixed
- Prevented semaphore over-release during 429 retries, so request throttling remains effective under rate limiting.
- Made full-tree sync single-flight so concurrent callers share one in-progress refresh instead of issuing duplicate bulk syncs.
- Made `wf ignore add|rm` transactional: if the refresh fails, the previous ignore list and last good cache are preserved.

## [1.1.0] - 2026-03-20

### Added
- **Node Ignore Feature**: `wf ignore [add|rm|ls]` command to dynamically skip syncing large subrees (e.g., Archives), significantly improving performance and preventing API rate limits.
- **Bulk Sync Optimization**: Leverages the Workflowy `/api/beta/list-all/` endpoint to fetch the entire tree in a single network request instead of recursive per-node requests.
- **Improved Cache TTL**: Increased cache validity to 55 minutes to align with the beta API rate limit, making the CLI much faster and more reliable for large accounts.

### Fixed
- Sync timeouts (60 seconds) on accounts with large non-lazy trees.
- Stale-while-revalidate cache bug where deleted/moved nodes continued showing up because background refresh syncs continuously timed out.

---

## [1.0.0] - 2026-03-13

### Core Capabilities
- **ID-Based Command Suite**:
    - `get <id>` — Fetch any node globally by UUID, bypassing `cd` state.
    - `update <id> --name="..." --note="..."` — Edit any node directly by UUID.
    - `insert <parentId> <name> [note]` — Create a child node under any parent by UUID.
    - Designed for LLM agents (like Batman/OpenClaw) to overcome stateful navigation challenges.
- **MCP Server Integration**: Supports the Model Context Protocol with tools for `ls`, `tree`, `add`, `rm`, `complete`, `find`, `export`, and the Batman suite (`get`, `update`, `insert`).
- **Import/Export Suite**: Supports Markdown, JSON, and OPML formats for both importing into and exporting from Workflowy.
- **Universal Scripting Support**:
    - Includes `--json` flag on all core commands for machine-readable output.
    - Non-interactive CLI support (e.g., `wf ls /Inbox`).
    - Absolute and relative path support.
    - Pipe support for the `add` command (e.g., `cat tasks.txt | wf add`).
- **Performance & Search**:
    - Implemented a full tree sync service with stale-while-revalidate caching.
    - Instant cached search via the `find` command.
- **UX Improvements**:
    - Bookmarks system (`mark` and `goto`) for quick navigation.
    - `cat` command for viewing node content and notes.
    - Persistent command history and session state.
    - Delete confirmation with TTY awareness and child count warning.
- **Developer Infrastructure**:
    - Command Registry for unified flag parsing and auto-generated help.
    - `MockWorkflowyClient` and integration testing suite.

### Fixed
- Note parameter support in the `add` command.
- `mv ..` logic for moving nodes to parent directories.
- API base URL updated to production.
- Toggling completion status now correctly supports uncompleting items.

---

## [Roadmap] - Upcoming Features

### AI & Scripting (Active Planning)
- **Core SDK Extraction**: Decoupling logic into `@workflowy/core` for programmatic usage.
- **`wf ai` Suite**: LLM-powered subcommands (`ask`, `summarize`, `subtasks`).
- **Shadow Git Backup**: One-way sync to a local Git repository for granular history.
- **Smart Templates**: Markdown templates with variable interpolation.
