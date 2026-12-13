# Install

| Harness        | Delivery                                       | Pinned by                      |
| -------------- | ---------------------------------------------- | ------------------------------ |
| OpenCode V2    | native plugin (npm package, with skills)       | the version in the package     |
| OpenCode V1    | native plugin (npm package, no skills)         | the version in the package     |
| Claude Code    | plugin: MCP server and skills                  | the release tag, as the ref    |
| Codex          | plugin: MCP server and skills                  | the release tag, as the ref    |
| Grok Build     | plugin: MCP server and skills                  | the release tag, as `@ref`     |
| Antigravity    | plugin: MCP server and skills                  | the release tag's tree URL     |
| Hermes Agent   | native plugin (Python, calls the command line) | the release commit, as the SHA |
| other MCP host | MCP server from npm                            | the version in the package     |

The tools need [Node.js](https://nodejs.org/) 24 or later.

Install from a release, never from the default branch: a release is a tag whose
commit carries the built `dist/`, and the default branch does not. In the
commands below, `<version>` is a release's version (`1.2.3`) and `<sha>` is the
commit its tag names:

```sh
gh api repos/craft-agent/web-ui-tools/commits/v<version> --jq .sha
```

## After installing

The tools that load a page run a browser a person installs once, with one
command ([`engine.md`](engine.md) says what it downloads):

```sh
npx -y -p @craftsamo/web-ui-tools@<version> web-ui-tools-cli engine install
```

Until then the page check still answers, and says which checks did not run. A
comparison of screenshots and a measure of an image read files and need no
browser.

The image tool reads the text of an image through Tesseract, which a person
installs with the system's package manager:

```sh
brew install tesseract          # macOS, with Homebrew
sudo apt install tesseract-ocr  # Debian and Ubuntu
```

Each comes with the data for English; the data of another language is a
package of its own (`tesseract-lang`, `tesseract-ocr-jpn`). No tool installs
either. Without Tesseract the measures of an image's pixels still run, and
the result says that no text was read. A harness that starts the tools with a
`PATH` that lacks the directory Tesseract was installed into is told where it
is by the `tesseract_path` setting ([`settings.md`](settings.md)).

A call takes seconds for a few pages or one image, and four tools may take 300
seconds or a little more: `webui_page_read` and `webui_screenshot_create` when
a call loads many pages or a page is slow to get ready,
`webui_screenshot_compare` when it compares many tall screenshots, and
`webui_image_read` when it reads an image's text. A harness that waits less
for a tool ends such a call first. Codex waits 300 seconds by default and
Antigravity 180, so their plugins set a wait of 345 seconds in the MCP
configuration they bundle (`tool_timeout_sec`, `timeoutSeconds`), as long as
the Hermes plugin waits. Claude Code, Grok Build and OpenCode wait far longer.
A person who adds the server to a harness by hand gives it the same wait.

## OpenCode

OpenCode V2 takes the package and its options in `opencode.json`:

```json
{
  "plugins": [{ "package": "@craftsamo/web-ui-tools@<version>", "options": { "read_only": false } }],
  "permissions": [{ "action": "webui_*", "resource": "*", "effect": "ask" }]
}
```

OpenCode V1 takes the package as a string, or as a pair with its options:

```json
{
  "plugin": [["@craftsamo/web-ui-tools@<version>", { "read_only": false }]],
  "permission": { "webui_*": "ask" }
}
```

OpenCode allows any action no rule names, so the plugin's request is granted
silently unless a rule says `ask`. Read tools never ask, so the `webui_*` glob
is safe.

V1 registers no skills. Unpack the package and copy its `skills/*` folders into
`~/.config/opencode/skills/`:

```sh
npm pack @craftsamo/web-ui-tools@<version>
tar -xzf craftsamo-web-ui-tools-<version>.tgz
mkdir -p ~/.config/opencode/skills
cp -r package/skills/* ~/.config/opencode/skills/
rm -rf package craftsamo-web-ui-tools-<version>.tgz
```

## Claude Code

```sh
claude plugin marketplace add craft-agent/plugins
claude plugin install web-ui-tools@craft-agent
```

[craft-agent/plugins](https://github.com/craft-agent/plugins) lists every
craft-agent package at its latest release. To pin this package to a release
instead, add its own marketplace at the tag, and do not install it from both:

```sh
claude plugin marketplace add craft-agent/web-ui-tools#v<version>
claude plugin install web-ui-tools@web-ui-tools
```

## Codex

```sh
codex plugin marketplace add craft-agent/plugins
codex plugin add web-ui-tools@craft-agent
```

[craft-agent/plugins](https://github.com/craft-agent/plugins) lists every
craft-agent package at its latest release. To pin this package to a release
instead, add its own marketplace at the tag, and do not install it from both:

```sh
codex plugin marketplace add craft-agent/web-ui-tools --ref v<version>
codex plugin add web-ui-tools@web-ui-tools
```

Codex turns `-` into `_` in server names, so it shows the tools as
`mcp__web_ui_tools__webui_*`. It starts the MCP server in the plugin's
install directory and passes no roots, so the server takes each call's directory
from what Codex sends with the call: its sandbox state, which the server asks
for, else the one workspace it names.

The plugin declares `default_tools_approval_mode = "writes"`: Codex asks before
every tool not marked read-only. A user's
`[plugins."<plugin>".mcp_servers.<server>]` setting can only tighten it. Setting
`auto` there yields `prompt` (reads asked too), since Codex treats `auto` and
`writes` as incomparable.

## Grok Build

```sh
grok plugin install craft-agent/web-ui-tools@v<version> --trust
```

Grok starts the MCP server in the session's working directory.

## Antigravity

Install from the tree of the release tag, never from the default branch, which
has no built `dist/`; Antigravity clones the tag into
`~/.gemini/config/plugins/web-ui-tools`.

```sh
agy plugin install https://github.com/craft-agent/web-ui-tools/tree/v<version>
```

## Hermes Agent

Hermes installs a commit, not a tag, and the plugin installs disabled:

```sh
hermes plugins install craft-agent/web-ui-tools --ref <sha>
hermes plugins enable web-ui-tools
```

If a Hermes gateway is already running, restart it (`hermes gateway restart`) to
load the plugin.

The plugin runs the Node it found when Hermes started. If a version manager
removes that version while Hermes runs, a call looks for Node again; when it
finds none, restart Hermes from a shell where `node` runs.

When the package's writes depend on another Hermes plugin, such as a guard
that blocks writes no one is there to approve, name it in `require_plugins`.
Hermes keeps loading this plugin when that one fails to import or register,
and treats a manifest's `requires_plugins` as advisory. With the setting,
while a named plugin is not loaded, every write is refused before it is
approved, even under `--yolo`, `approvals.mode: off` or a remembered answer,
naming the plugin that is missing. Reads still run.

```yaml
plugins:
  entries:
    web-ui-tools:
      settings:
        require_plugins: [write-guard]
```

## Any other MCP host

Add the server to the host's MCP configuration. Flags go in `args`:

```json
{
  "mcpServers": {
    "web-ui-tools": {
      "command": "npx",
      "args": ["-y", "@craftsamo/web-ui-tools@<version>", "--read-only"]
    }
  }
}
```
