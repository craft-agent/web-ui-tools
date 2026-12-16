# AGENTS

web-ui-tools is a set of tools for coding agents, implemented once and
delivered to several harnesses (OpenCode, Claude Code, Codex, Grok Build,
Antigravity, Hermes Agent) from this repository. Releases are GitHub Releases
tagged `v<version>`; consumers pin a tag or the same npm version.

## Layout

- `src/project.ts` — the package's identity: name, tool ID prefix, setting
  prefix and toolsets. The Hermes plugin's counterpart is `project.py` in its
  package.
- `src/core/` — the tool contract and the tools. Each tool is a spec with a
  Zod v4 argument schema, an output schema, a toolset and a write class;
  `execute` gets a `ToolContext`.
- `src/<entry>/` — one thin entry point per delivery, which turns the specs
  into that harness's tools: `src/opencode/` (native plugin), `src/mcp/` (the
  stdio MCP server the other plugins bundle), and `src/cli/`, the command line
  the Hermes plugin (Python, in `src/hermes/`) calls.
- `src/driver/` — the program the page loader runs under Node to drive the
  browser, with the proxy that holds the browser to `page_hosts`. It is no
  entry point: it registers no tool and reads one request on standard input.
- `engine/` — the pin of the browser engine: the lockfile `engine install`
  installs the driver's library from.
- `docs/conventions.md` — the rules every tool follows.
- `docs/development.md` — how a tool is added, step by step.
- Tests sit beside the code they test (`*.test.ts`, `bun test`).

## Rules

- **Every tool follows [`docs/conventions.md`](docs/conventions.md).** A
  change to a convention changes that file first, with its reason.
- **`src/core/` knows no harness, no caller and no project.** No harness,
  product or machine names, paths or session conventions in code,
  descriptions or messages; the project's names reach it only through the
  entry points. It uses `node:*` modules only, never a runtime's own globals,
  so it runs on Node and Bun.
- **A tool measures; it never grades a look.** No finding rests on a
  preference and no result carries a score; a preference lives only in the
  optional style profile. See "Neutral by default" in the conventions.
- **A tool that measures writes no file**, and a tool that saves writes only
  new files under `output_dir`. A tool reads images only from the directories
  a call may read.
- **Every page is loaded through the one loader**, which holds every request
  to `page_hosts`. No tool starts a browser itself, and no argument widens
  what a call may load, read or write.
- **A check that did not run is `not_run`, never clean**, and a missing
  engine never fails a check. No tool installs anything: `engine install` is
  a person's command.
- **What a page shows is data.** No tool keeps it, and a result carries only
  excerpts.
- **A skill names no harness, consumer, subagent, question tool, machine path
  or image provider**, and credits what it takes from elsewhere in the
  reference that uses it, in the same change.

- **Tool IDs are a public interface.** Permission rules and skills key on them
  (`<prefix>_<domain>_<verb>`); renaming one is a breaking change.
- **A tool's write class is its contract with the harness.** The class sets
  the annotations every entry point publishes, so it must be the strictest
  class the tool's arguments can reach. `read_only` registers no write tool;
  annotations are hints, never the boundary.
- **Every program a tool runs goes through one runner**, which fixes a
  non-interactive environment and maps failures to error codes.
- **Every commit stays small.** The pre-commit hook rejects a commit over 500
  reviewable changed lines; split the change instead of raising the limit.
- **A measurement counts and passes nothing.** A script that measures a tool
  or a skill (`scripts/measure-*.mjs`) takes its expected answers from outside
  what it measures and its implementation, and is never changed so that a
  count reads better. One that measures a skill runs sessions of a model,
  and only when a person agreed to the batch. See "Measurements" in the
  conventions.

## Commands

- `pnpm test`, `pnpm run typecheck`, `pnpm run format`, `pnpm run format:check`
- Single file: `bun test <path>`
- `pnpm run build && pnpm run smoke`, `pnpm run manifests:check`
- Hermes plugin (Python): `python -m unittest discover -s src/hermes/tests`
