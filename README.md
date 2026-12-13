# web-ui-tools

Web UI tools for coding agents: rendered-page checks, image measurements and design skills.

It runs in OpenCode, Claude Code, Codex, Grok Build, Antigravity, Hermes Agent
and any other MCP host, and needs [Node.js](https://nodejs.org/) 24 or later.

## Install

Install from a release, never from the default branch: only a release tag
carries the built `dist/`. In the commands below, `<version>` is a release's
version (`1.2.3`).

OpenCode takes the package in `opencode.json`:

```json
{
  "plugins": [{ "package": "@craftsamo/web-ui-tools@<version>" }],
  "permissions": [{ "action": "webui_*", "resource": "*", "effect": "ask" }]
}
```

The other harnesses install it as a plugin:

```sh
# Claude Code
claude plugin marketplace add craft-agent/plugins
claude plugin install web-ui-tools@craft-agent

# Codex
codex plugin marketplace add craft-agent/plugins
codex plugin add web-ui-tools@craft-agent

# Grok Build
grok plugin install craft-agent/web-ui-tools@v<version> --trust

# Antigravity
agy plugin install https://github.com/craft-agent/web-ui-tools/tree/v<version>

# Hermes Agent installs a commit: <sha> is the one the release tag names
gh api repos/craft-agent/web-ui-tools/commits/v<version> --jq .sha
hermes plugins install craft-agent/web-ui-tools --ref <sha>
hermes plugins enable web-ui-tools
```

[`docs/install.md`](docs/install.md) covers OpenCode V1, pinning Claude Code
and Codex to a release, any other MCP host, what each harness needs to know
after installing, and the one command that installs the browser the page
tools run.

## Tools and skills

Each toolset comes with a skill that tells an agent how to use its tools.

- **Page** (`page`, skill `webui-page`): checks what a running page renders,
  saves its screenshots, and compares them with screenshots a person approved.

  | Tool                       | What it does                                                                                                                                                                           | Writes                        |
  | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
  | `webui_page_read`          | reports, for each page, viewport and color scheme: content wider than the viewport, accessibility findings, focus stops with no indicator, errors, failed requests and broken images   | no                            |
  | `webui_screenshot_create`  | saves one full-page screenshot of each page at each viewport and color scheme                                                                                                          | new files under one directory |
  | `webui_screenshot_compare` | compares the screenshots of two directories by name: how many pixels of each pair changed, and an image of each pair that did, with the baseline, the current one and their difference | new files under one directory |

  The skill says when to check a page, how to read the report, when a
  screenshot helps and how a comparison with a baseline is read. The first two
  tools run a browser a person installs once
  ([`docs/engine.md`](docs/engine.md)); until then the check says which checks
  did not run, and with which command. The comparison reads files and needs no
  browser.

- **Image** (`image`, skill `webui-image`): measures what one image file
  holds, such as a social card, a screenshot, an icon or a chart export.

  | Tool               | What it does                                                                                                                                                                                                                                                  | Writes |
  | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
  | `webui_image_read` | `measure`: the exact colors, the background, where the content sits and how far off center, contrast ratios, what is drawn apart from the main content, and the alpha; `text`: what OCR reads, line by line, and whether the strings a caller lists are there | no     |

  The skill says which measure answers which question, how each result is
  read and how to say that something is not there. Pixels are read from a
  PNG, with no browser and no program; another image type gives its type and
  size. `text` runs Tesseract where a person installed it, and a second OCR
  program where a setting names one; without either the measures still run,
  and the result says that no text was read.

- **Grants** (`grants`, off by default): delegates bounded writes for jobs
  where no person can answer.

The tools measure and never judge a look, and they load only the pages a
setting allows: by default, those served on the local machine. A tool that
measures writes no file, so `read_only` leaves every check and takes only the
tools that save.

Three skills belong to no toolset, and an agent follows them with or without
the tools:

- **`webui-design-craft`**: how to give a web interface a visual direction,
  or to redesign one that reads as generated. It reads what the target's
  brand and design system already settle, audits the screen for what costs
  its readers, writes a direction for the person to approve, and then works
  through nine passes, from spacing to motion. It holds no taste of its own:
  where neither the request nor the target settles a choice, it proposes and
  asks. One optional style profile, `quiet`, holds a set of preferences, and
  is used only where the request names it and the target has no design
  system.
- **`webui-motion`**: a dictionary of the motions of a real web page, about a
  hundred of them, each with a Japanese alias. An entry says what sets the
  motion off, what it looks like and what tells it from its neighbors, how
  the platform builds it, and what is left of it for a reader who asked for
  reduced motion. It is no rulebook: the request decides what moves, and a
  duration or a curve is the target's own, or a fallback the skill proposes
  and reports. Every build was run in a browser before it was written down.
- **`webui-live-page-capture`**: how to record a live page's real motion to
  video, and to show that the recording is faithful. It is a procedure, and
  the package ships no recorder: an agent writes a small script that starts
  a Chromium of its own, speaks the DevTools protocol to it and moves the
  page by the browser's own input alone, then encodes the frames with
  ffmpeg, which the package does not ship either. The browser is configured
  and the page is never touched, each step leaves a ledger, and a claim says
  no more than its check shows. What one build of a browser did is marked as
  measured, to be probed again on another.

[`docs/tools.md`](docs/tools.md) lists every tool with what it does and its
write class.

## Documentation

| Document                           | What it covers                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| [Install](docs/install.md)         | every harness's install steps and what to know after installing                |
| [Tools](docs/tools.md)             | every tool, by toolset, with what it does and its write class                  |
| [Settings](docs/settings.md)       | the settings, their flags and variables, and where each harness reads them     |
| [Engine](docs/engine.md)           | the browser a person installs: its commands, what they download and from where |
| [Permissions](docs/permissions.md) | which calls each harness asks about, and grants for writes no one can approve  |
| [Development](docs/development.md) | adding a tool, declaring its options, and the repository's layout              |
| [Conventions](docs/conventions.md) | how the tools are named and how they behave                                    |
| [Releasing](RELEASING.md)          | how a release is made                                                          |
| [Contributing](CONTRIBUTING.md)    | how to propose a change and get it merged                                      |

## License

[AGPL-3.0 with Commons Clause](LICENSE)
