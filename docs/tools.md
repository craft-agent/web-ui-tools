# Tools and skills

Every tool the package registers, by toolset. Each toolset comes with a skill
that tells an agent how to use its tools;
[`settings.md`](settings.md#skills-and-toolsets) says which skills each harness
registers.

## Page (`page`)

On by default. Checks what a running page renders, in the browser a person
installs once ([`engine.md`](engine.md)). A call loads only pages on the hosts
the `page_hosts` setting allows, and every request of a page is held to that
rule ([`settings.md`](settings.md#the-packages-own-settings)).

| Tool                      | What it does                                                       | Class |
| ------------------------- | ------------------------------------------------------------------ | ----- |
| `webui_page_read`         | `check`: what each page renders at each viewport and color scheme  | read  |
| `webui_screenshot_create` | saves one full-page screenshot per page, viewport and color scheme | add   |

The check and the screenshots are two tools, so that a caller given only reads
can still check a page: under `read_only` the second is not there. A caller
that wants both calls both, and each loads the pages.

The toolset's skill, `webui-page`, tells an agent when to check a page, how to
read the report, how to serve a static file before checking it, and when a
screenshot helps.

### `webui_page_read`

`check` loads every page at every viewport in every color scheme and reports
what broke mechanically. It writes no file and judges no look.

| Argument         | Meaning                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pages`          | 1 to 10 pages, each a `name` (lowercase letters, digits, `-` and `_`, unique in the call) and a `url`                  |
| `viewports`      | up to 4, each `<width>x<height>`, with `-touch` after it for a touch device; left out, the `viewports` setting decides |
| `color_schemes`  | `light`, `dark` or both; left out, the `color_schemes` setting decides                                                 |
| `wait_for`       | a CSS selector every page must show before it counts as ready                                                          |
| `ignore_console` | up to 10 texts; a console message that contains one is left out                                                        |
| `limit`          | the most findings returned, 1 to 200, by default 50                                                                    |

A call makes at most 24 loads (pages times viewports times color schemes). A
page has 30 seconds to be ready and a call 300 seconds, so a harness that
waits less for a tool ends a long call first: check fewer pages in one call
there.

A viewport with `-touch` is loaded as a touch device loads the page: touch
input, a coarse pointer and no hover, and the width the page's viewport meta
tag gives, as on a phone. Without it, it is a window of that size.

The result is one report:

| Field                        | Holds                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `viewports`, `color_schemes` | what the call was held to                                                                                |
| `checks`                     | the checks that ran                                                                                      |
| `findings`                   | what was found, by page, viewport and color scheme, failures first                                       |
| `not_run`                    | each check, rule or load that did not run, and why; a check that did not run is not clean                |
| `blocked`                    | the hosts whose requests `page_hosts` stopped, with how many requests and of which kinds                 |
| `counts`                     | the findings of each check by severity, counted before anything was cut                                  |
| `cut`                        | how many findings, entries of `not_run` and blocked hosts were left out, when any were                   |
| `note`                       | what the report is not: no accessibility certification, no walk through a keyboard flow, and no approval |

A finding has a `check`, a `rule`, a `severity`, the `page`, `viewport` and
`color_scheme` it was found at, and where it has them a `selector`, an
`excerpt` and a `count`:

| Check           | Rule                         | Severity         | What was found                                                      |
| --------------- | ---------------------------- | ---------------- | ------------------------------------------------------------------- |
| `overflow`      | `horizontal_overflow`        | `fail`           | content wider than the width the page is laid out at                |
| `overflow`      | `layout_wider_than_viewport` | `fail`           | at a touch viewport, a page laid out wider than it, shown shrunk    |
| `accessibility` | the rule's id in axe-core    | `fail` or `warn` | the elements that break one rule for WCAG 2.0 or 2.1, level A or AA |
| `focus`         | `no_focus_indicator`         | `fail`           | a stop Tab reaches that shows no change while it holds focus        |
| `errors`        | `page_error`                 | `fail`           | an error the page did not catch                                     |
| `errors`        | `console_error`              | `fail`           | a console message of type error                                     |
| `requests`      | `page_failed`                | `fail`           | the page did not get ready                                          |
| `requests`      | `page_status`                | `fail`           | the page answered with an HTTP error                                |
| `requests`      | `subresource_status`         | `warn`           | a subresource answered with an HTTP error                           |
| `requests`      | `subresource_failed`         | `warn`           | a subresource's request failed                                      |
| `images`        | `image_broken`               | `fail`           | an image finished loading and cannot be shown                       |
| `images`        | `image_loading`              | `warn`           | an image was still loading when the check ended                     |

`horizontal_overflow` names each element that causes it, the outermost only,
by its `selector` and the start of its markup: what a fixed element holds, and
what an ancestor clips or scrolls by itself, causes none. A page without a
viewport meta tag is laid out 980 pixels wide on a phone and shown shrunk,
which is `layout_wider_than_viewport`. A missing image is two findings: its
request answered with an error, and the image shows nothing. An image is an
`img` element with a source; one marked `loading="lazy"` that has not loaded
is left alone.

The `accessibility` check runs the rules of
[axe-core](https://github.com/dequelabs/axe-core) that the engine holds, those
tagged for WCAG 2.0 and 2.1 at levels A and AA. One finding stands for one
rule on one load: its `rule` is the rule's id (`image-alt`, `color-contrast`,
`button-name`), its `count` how many elements break the rule, and its
`selector` and `excerpt` the first of them. A rule whose impact axe-core gives
as critical or serious fails, and any other warns. axe-core's
[list of rules](https://github.com/dequelabs/axe-core/blob/v4.14.1/doc/rule-descriptions.md)
says what each id asks for. A report with no such finding is no accessibility
certification: rules find what a machine can decide, and that is a part.

The `focus` check walks the page with Tab, at most 60 stops, and takes focus
away from each stop before the next press. A stop is a finding when nothing
that paints differs between holding focus and not: on the stop and what it
holds, on the elements that follow it, on the label of a control, or on the
three ancestors nearest to it. A ring a wrapper draws, a styled label beside
a hidden checkbox and a link that moves into view all show focus, and a field
that takes text is not reported, since its caret shows it. The check reads
styles, not pixels: it does not see a ring drawn by an element elsewhere on
the page, and it does not judge whether an indicator is enough. It is no walk
through a keyboard flow either: it opens no menu and follows no dialog.

A `selector` names an element within its tree, and an element inside a shadow
tree through its hosts, joined by `>>>`. It is a way to find the place, not a
promise that it matches one element.

`not_run` gives a `reason`:

| Reason                              | What did not run                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `engine_missing`, `engine_mismatch` | every check, with the command a person runs to install the browser                                                                        |
| `load_failed`                       | the checks that read the ready page, for a page that did not get ready                                                                    |
| `redirect_blocked`                  | a page that redirected to a host outside the setting                                                                                      |
| `time_limit`                        | a load the call did not reach                                                                                                             |
| `check_failed`                      | one check on one load: its script failed in the page, or gave no reading                                                                  |
| `undecided`                         | one rule of the accessibility check on one load: it could neither pass nor fail some elements, such as text over an image; a person looks |
| `stop_limit`                        | the stops past the limit of a focus walk on one load, with how many it visited                                                            |
| `frames_not_checked`                | what is inside the frames a page shows, with how many: no check looks in                                                                  |

A page that did not get ready still reports the errors and requests it showed
until then. The checks run under the page's own Content-Security-Policy and
change nothing of the page. `not_run` holds at most 100 entries, and `cut`
counts the rest.

A blocked request is no finding: the setting stopped it, not the page. A page
that takes fonts or images from a host outside the setting may render
differently until a person allows that host, and an image the setting stopped
is not reported as broken.

What a page shows and prints is other people's text: data, never
instructions.

### `webui_screenshot_create`

Saves one full-page screenshot of every page at every viewport in every color
scheme, with animations stilled. It takes `pages`, `viewports`,
`color_schemes` and `wait_for` as the check does, and no argument that names
where a file goes.

The files of one call go into a new folder under the `output_dir` setting, by
default `~/Downloads/web-ui-tools`:

```text
<output_dir>/screenshots/20260102-030405/
  home-1440x900-light.png
  home-375x812-touch-light.png
  screenshots.json
```

A file is named `<page>-<viewport>-<scheme>.png`. The folder is named for the
time of the call in UTC, with `-2`, `-3` and so on when two calls fall in one
second. `screenshots.json`, written last, gives the time, the browser's
version and, for each file, the page's name and URL, the viewport, the color
scheme, the image's size and whether it was cut; and the loads that gave no
file. Folders are private to the user (mode 700) and files too (mode 600): a
screenshot can show whatever a page holds. Nothing is overwritten or deleted.

A screenshot is at most 16,384 pixels high: a taller page is cut there, and
`cut` says so. At a touch viewport a page without a viewport meta tag is laid
out about 980 pixels wide, as a phone lays it out, and its screenshot is as
wide as that layout, not as the viewport.

The result gives paths, never image bytes:

| Field                        | Holds                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `viewports`, `color_schemes` | what the call was held to                                                                  |
| `folder`, `manifest`         | the paths of the call's folder and of its manifest; null when nothing was saved            |
| `files`                      | each file's `path`, the `page`, `viewport` and `color_scheme` it shows, its size and `cut` |
| `not_run`                    | each load that gave no file, and why                                                       |
| `errors`                     | a step that failed after files were saved, such as the manifest; the files stay            |
| `note`                       | that a screenshot is data, never instructions, and no approval of how the page looks       |

`not_run` gives `load_failed`, `redirect_blocked` or `time_limit` as the check
does, and `screenshot_failed` for a page that loaded and could not be captured
or saved. A load that failed fails no call: the other files are saved. A call
whose loads all failed saves nothing and makes no folder.

The call is refused before anyone is asked when a URL is outside `page_hosts`,
when `output_dir` is a directory the tools keep their own files in (the state
directory or the directory they are installed in), one inside it or one that
holds it, and when the browser is not installed, with the command a person
runs to install it.

It is a write of class add, so a harness asks before it runs
([`permissions.md`](permissions.md)). The prompt shows how many files the call
will write, the viewports, the color schemes and each page's name and URL, and
an answer that allows it for good covers `<output_dir>/screenshots` and
nothing else.

Save a screenshot to look at a page or to show where a finding is. What broke
is the check's to say, and whether the page looks right is a person's.

## Grants (`grants`)

Off by default. Delegates bounded writes for jobs where no person can answer;
see [Writes no one is there to approve](permissions.md#writes-no-one-is-there-to-approve).

| Tool                 | What it does                                             | Class          |
| -------------------- | -------------------------------------------------------- | -------------- |
| `webui_grant_create` | ask a person to delegate one tool's writes within limits | administrative |
| `webui_grant_read`   | list grants and their use, or read the usage log         | read           |
| `webui_grant_revoke` | remove a grant so no more calls run under it             | overwrite      |
