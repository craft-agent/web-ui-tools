# The engine

The tools that load a page run a browser of the package's own: Chromium's
headless shell, driven by [Playwright](https://playwright.dev/)'s library.
The accessibility check runs the rules of
[axe-core](https://github.com/dequelabs/axe-core) in the page. A person
installs all three once, and no tool installs, downloads or updates anything.
Without them the page check still answers, saying which checks did not run
and with which command, and the tool that saves screenshots refuses the call
with the same command.

## Commands

These are commands a person runs, never tools. `web-ui-tools-cli` is the
package's command line
(`npx -y -p @craftsamo/web-ui-tools@<version> web-ui-tools-cli …`, or
`node <plugin root>/dist/cli.js …` from an installed plugin), and each takes
`--state-dir <path>` when the state root is not the default.

```sh
web-ui-tools-cli engine install   # install the pinned library, browser and rules
web-ui-tools-cli engine status    # is the engine there, as this release pins it?
```

`engine status` reads files and runs nothing. It prints `engine: ready` with
the versions, `engine: not installed`, or `engine: needs reinstall` with what
it found, and exits 0 only when the engine is ready. When an update of the
package moves the pin, it says so, and `engine install` brings the engine up
to it.

For a ready engine it also prints where the engine is, where the browser's
executable is, and the Node the driver runs under:

```text
engine: ready (playwright-core 1.65.2, Chromium headless shell 159.0.8154.6, axe-core 4.14.1)
directory: <state root>/engine
browser: <state root>/engine/browsers/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell
node: /path/to/node
```

The `browser:` line is the absolute path of the browser's executable, whose
directory is named for the platform. A script of a person's own can read the
path from this line and start that browser without knowing how the directory
is laid out. When the build holds no executable, the line reads
`browser: not found`.

## What `engine install` needs

- [Node.js](https://nodejs.org/) 24 or later, with `npm` on `PATH`. The
  command must itself run under Node: the engine's driver later runs under
  the same Node executable, which the install records.
- macOS, or Linux with glibc, on arm64 or x64. Elsewhere the command fails
  before it downloads anything.
- On Linux, the system libraries Chromium needs. The command installs no
  system package: when the browser does not start, it fails with what the
  browser reported, which names the missing library. Playwright's
  [documentation](https://playwright.dev/docs/browsers) lists the packages
  for Debian and Ubuntu.
- On Linux, unprivileged user namespaces, which the browser's sandbox needs.
  On Ubuntu 23.10 and later an AppArmor restriction denies them to the
  engine's browser ([Ubuntu's
  announcement](https://ubuntu.com/blog/ubuntu-23-10-restricted-unprivileged-user-namespaces),
  [Chromium's
  note](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)).
  Lift it with
  `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`, and put the
  same setting in a file under `/etc/sysctl.d/` to keep it after a restart; or
  write an AppArmor profile for the browser's path. As root, in a container
  for one, the browser cannot have its sandbox: run the install and the tools
  as a user who is not root, or set `no_browser_sandbox`, which starts the
  browser without it and so gives up the browser's own wall between a page's
  code and the machine. Set it for the install and for the tools alike.
- Network access to the npm registry and to the hosts below, through the
  proxy and the certificates the usual variables name (`HTTPS_PROXY`,
  `SSL_CERT_FILE` and the like).

## What it downloads

| What                                 | From                                                                                              | Size                                            | Checked against                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------ |
| `playwright-core` 1.65.2             | the npm registry                                                                                  | 14 MB unpacked                                  | the hash in the lockfile the package ships |
| `axe-core` 4.14.1                    | the npm registry                                                                                  | 3.4 MB unpacked                                 | the hash in the lockfile the package ships |
| Chromium headless shell 159.0.8154.6 | `cdn.playwright.dev`, which redirects to Chrome for Testing's storage at `storage.googleapis.com` | a 106 MB archive, 206 MB unpacked (macOS arm64) | its size alone                             |
| Playwright's ffmpeg build            | `cdn.playwright.dev`                                                                              | 3 MB                                            | its size alone                             |

The library and the rules are installed with `npm ci` from the package's
lockfile, running no install script, so a copy that differs from the pinned
one is refused. The browser is downloaded by the library's own installer,
which compares the size it received with the size the server announced, and
no hash. The ffmpeg build comes with that installer, and the engine does not
use it.

A release pins one version of the library, and that version names one build
of the browser. It pins one version of the rules too: a newer version finds
more on an unchanged page, so a finding moves with a release and never with
the day of an install. An install whose library names another build, or
whose rules are of another version, is refused, and the install ends by
starting the browser once and comparing the version it reports with the pin.

axe-core is under the
[Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). The package
ships no file of it: the registry's copy comes with its own licence and
notice, and the accessibility check reads its script from the engine.

An engine that an earlier release installed without the rules reads as
`needs reinstall`, and `engine install` brings it up to the pin without
downloading the browser again.

## Where it lives

Under the `state_dir` [setting](settings.md), by default
`$XDG_STATE_HOME/web-ui-tools`, else `~/.local/state/web-ui-tools`:

```text
<state root>/engine/
  node_modules/playwright-core/   the library
  node_modules/axe-core/          the accessibility rules
  browsers/                       the browser, as the library's installer lays it out
  engine.json                     the record: what was installed, for which platform, under which Node
```

The directories are private to the user (mode 700). To remove the engine,
delete `<state root>/engine`. Installing again replaces it.
