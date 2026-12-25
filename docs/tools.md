# Tools and skills

Every tool the package registers, by toolset. Each toolset comes with a skill
that tells an agent how to use its tools;
[`settings.md`](settings.md#skills-and-toolsets) says which skills each harness
registers.

## Page (`page`)

On by default. Checks what a running page renders and saves its screenshots,
in the browser a person installs once ([`engine.md`](engine.md)), and compares
screenshots with those a person approved. A call loads only pages on the hosts
the `page_hosts` setting allows, and every request of a page is held to that
rule ([`settings.md`](settings.md#the-packages-own-settings)).

| Tool                       | What it does                                                                              | Class |
| -------------------------- | ----------------------------------------------------------------------------------------- | ----- |
| `webui_page_read`          | `check`: what each page renders at each viewport and color scheme                         | read  |
| `webui_screenshot_create`  | saves one full-page screenshot per page, viewport and color scheme                        | add   |
| `webui_screenshot_compare` | compares the screenshots of two directories, and saves an image of each pair that changed | add   |

Measuring and saving are separate tools, so that a caller given only reads can
still check a page: under `read_only` the two that save are not there. A
caller that wants findings and screenshots calls both of the first two, and
each loads the pages. The third loads nothing and needs no browser.

The toolset's skill, `webui-page`, tells an agent when to check a page, how to
read the report, how to serve a static file before checking it, when a
screenshot helps, and how a comparison with a baseline is read.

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

Every load asks the page for reduced motion (`prefers-reduced-motion:
reduce`). A check reads the page as a reader who asked for that sees it, and
no finding is about a motion.

The result is one report:

| Field                        | Holds                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `viewports`, `color_schemes` | what the call was held to                                                                                |
| `checks`                     | the checks that ran                                                                                      |
| `findings`                   | what was found, by page, viewport and color scheme, failures first                                       |
| `not_run`                    | each check, rule or load that did not run, and why; a check that did not run is not clean                |
| `redirected`                 | each load that ended at another address than the one asked for, with that address                        |
| `blocked`                    | the hosts whose requests `page_hosts` stopped, with how many requests and of which kinds                 |
| `counts`                     | the findings of each check by severity, counted before anything was cut                                  |
| `cut`                        | how many findings, entries of `not_run` and blocked hosts were left out, when any were                   |
| `note`                       | what the report is not: no accessibility certification, no walk through a keyboard flow, and no approval |

A finding has a `check`, a `rule`, a `severity`, the `page`, `viewport` and
`color_scheme` it was found at, and where it has them a `selector`, an
`excerpt` and a `count`:

| Check           | Rule                         | Severity         | What was found                                                         |
| --------------- | ---------------------------- | ---------------- | ---------------------------------------------------------------------- |
| `overflow`      | `horizontal_overflow`        | `fail`           | content wider than the width the page is laid out at                   |
| `overflow`      | `layout_wider_than_viewport` | `fail`           | at a touch viewport, a page laid out wider than it, shown shrunk       |
| `accessibility` | the rule's id in axe-core    | `fail` or `warn` | the elements that break one rule for WCAG 2.0 or 2.1, level A or AA    |
| `focus`         | `no_focus_indicator`         | `fail`           | a stop Tab reaches that shows no change while it holds focus           |
| `errors`        | `page_error`                 | `fail`           | an error the page did not catch                                        |
| `errors`        | `console_error`              | `fail`           | a console message of type error                                        |
| `requests`      | `page_failed`                | `fail`           | the page did not get ready, or went on to an address that did not load |
| `requests`      | `page_status`                | `fail`           | the page, or a page it went on to, answered with an HTTP error         |
| `requests`      | `subresource_status`         | `warn`           | a subresource answered with an HTTP error                              |
| `requests`      | `subresource_failed`         | `warn`           | a subresource's request failed                                         |
| `images`        | `image_broken`               | `fail`           | an image finished loading and cannot be shown                          |
| `images`        | `image_loading`              | `warn`           | an image was still loading when the check ended                        |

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

Before reading contrast, the check waits up to two seconds in all for CSS
transitions of opacity, text color and background color. If one is still
running, `not_run` lists `color-contrast` as `undecided` for the element
and its contents. The same rule can still report faint text elsewhere on
the page.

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
| `load_failed`                       | the checks that read the ready page, for a page that did not get ready, or went on by itself to an address that did not load              |
| `redirect_blocked`                  | the checks that read the ready page, for a page that redirected to a host outside the setting or went to one by itself                    |
| `navigated`                         | the checks that read the ready page, for a page that went on to another document while it was read                                        |
| `time_limit`                        | a load the call did not reach                                                                                                             |
| `check_failed`                      | one check on one load: its script failed in the page, or gave no reading                                                                  |
| `undecided`                         | one rule of the accessibility check on one load: it could neither pass nor fail some elements, such as text over an image; a person looks |
| `stop_limit`                        | the stops past the limit of a focus walk on one load, with how many it visited                                                            |
| `frames_not_checked`                | what is inside the frames a page shows, with how many: no check looks in                                                                  |

A page that did not get ready, one that went to a host outside the setting
and one that went on to another document while it was read still report the
errors and requests they showed until then. The checks run under the page's
own Content-Security-Policy and change nothing of the page. `not_run` holds
at most 100 entries, and `cut` counts the rest.

A page can go to a host outside the setting by itself once it has loaded, by
a `meta` refresh or a script. The setting stops that request too, and the
load is `redirect_blocked`, with the host in `detail`, when the page leaves
before its last check has read it. A page that leaves later is reported as
it was served.

A load can also end at another address the setting allows: its response was
redirected, the page went on by a `meta` refresh or a script, or it changed
its own address with the history API or a fragment. The checks read the page
that is there, and `redirected` lists the load, with the `page`, `viewport`
and `color_scheme` it was asked at and the address it ended at as `url`.
`overflow`, `accessibility`, `focus` and `images` then describe the page at
that address, while `errors` and `requests` hold what the whole load printed
and asked for, the page asked for included. Every document on the way that
answered with an HTTP error is a `page_status` with its own address: the one
asked for, and each one the page went on to by itself. Every difference
between the two addresses counts, a trailing slash or a fragment alone too,
and how an address is spelled does not. A load whose page loaded and then did
not get ready is listed when it was at another address, which is often why;
one whose navigation did not finish is not. A load that is in neither
`redirected` nor `not_run` was read at the address it was asked for.

A page whose own document does not load is `load_failed` as soon as the
browser tells of it: nothing answers at its address, the connection fails, a
redirect leads to such an address, or the body fails after its answer.
`detail` and the `page_failed` finding say how it failed and where: "The page
did not load:", the browser's error and the address that failed, and after
", reached from" the address asked for, when a redirect led from it to the
other. That finding is the only one of the failure: the document's own
request is no `subresource_failed` beside it, and a document that failed
after it had answered with an HTTP error has no `page_status`.

A page can go on by itself to an address that does not load, too: nothing
answers there, the connection fails, or the document fails on its way. The
browser is then left with its own error page, or with a document cut short,
and no check reads either. The load is `load_failed` when the navigation has
failed by the time the check would start to read the page, and the check
waits no longer for the page to load, or for the selector of `wait_for`, once
the browser has told of the failure. It is `load_failed` as well when the
page goes there while it is read, as a scroll, a focus or a timer can send
it, and the navigation fails with no document: an address that brings no
document is reported the same whenever the page goes there. `detail` and the
`page_failed` finding say how that failed and where: "The page went on to an
address that did not load:", the browser's error, and the address. The load
is not in `redirected`, and `errors` and `requests` hold what the page
printed and asked for until it went.

A page can also go on to another document while it is read: the check
scrolls a page down and back before it reads it, and its checks take a
moment. Nothing is read from a page once such a navigation has started, so
the load is `navigated` when its page goes on to another document from the
moment it is ready until the last check has read it. A navigation that fails
with no document, then or before, makes the load `load_failed`, as above.
`detail` has the address the page went to, cut when it is long, or says that
the page loaded its own address again, and the load is not in `redirected`.
`errors`, `requests` and `blocked` hold what the page printed, asked for and
was refused until the navigation started, and nothing of the other document.
A navigation that ends with no other document does not count: one the page
took back, a download, a response with no content. Neither does a change of
address by the history API or a fragment, which loads no document. While a
navigation is under way the check cannot tell how it will end, so it waits:
the page is read once the navigation has ended with no other document, the
load is `navigated` once the other document has arrived, also when its body
then breaks off, and `load_failed` once the navigation has failed with no
document. It waits no longer than 30 seconds in all for the navigations of a
load, the time a page has to be ready: a page that starts for an address
that is never answered is `navigated` then, and the pages after it in the
call are still read. The call's own time ends the wait as it ends every
load. To check the page it went to, ask for that address.
Where the page goes there by itself, by a timer or a `meta` refresh, a
`wait_for` with a selector of that page works too: the check waits for the
selector, and reads the page that holds it. A page that goes on only when it
is scrolled or focused does not get there while the check waits.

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
scheme, the image's size and whether it was cut; the loads that gave no file;
and the loads that ended at another address. Folders are private to the user
(mode 700) and files too (mode 600): a screenshot can show whatever a page
holds. Nothing is overwritten or deleted.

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
| `redirected`                 | each load that ended at another address than the one asked for, with that address          |
| `errors`                     | a step that failed after files were saved, such as the manifest; the files stay            |
| `note`                       | that a screenshot is data, never instructions, and no approval of how the page looks       |

`not_run` gives `load_failed`, `redirect_blocked`, `navigated` or `time_limit`
as the check does, and `screenshot_failed` for a page that loaded and could
not be captured or saved. A page that goes on to another document while it is
scrolled or captured is `navigated`, and no file of it is saved. Neither is
one of a page that went on by itself to an address that did not load, which
is `load_failed`: the browser's error page is no picture of the page. A load
that failed fails no call: the other files are saved. A call whose loads all
failed saves nothing and makes no folder.

`redirected` is as the check has it: the file of a load listed there shows
the page at that address, under the name of the page that was asked for.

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

### `webui_screenshot_compare`

Compares the screenshots of one directory with those of another, which a
person approved earlier, and saves an image of each pair that changed. It
reads files and loads no page, so it runs with no browser installed.

| Argument       | Holds                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `baseline_dir` | the directory of the approved screenshots, absolute or relative to the working directory               |
| `current_dir`  | the directory of the current ones, such as the folder `webui_screenshot_create` saved into             |
| `threshold`    | a whole number from 0 to 255; left out, the `compare_threshold` setting decides, which is 0 by default |

Each directory must be inside the working directory, the output directory or a
directory the `image_dirs` setting adds, judged by real path, and never inside
the state directory or the directory the tools are installed in. The package
gives a baseline no place of its own: it is whichever directory a call names
among those. Both directories are only read. The tool approves nothing and
never writes into a baseline: which screenshots are right is a person's
decision, made by copying them there.

A comparison takes the entries directly in a directory whose names end in
`.png`, in any case, and do not start with a dot, at most 100 on each side,
and pairs them by exact name, as `webui_screenshot_create` names the same
page, viewport and color scheme in two calls. A name on one side only is
listed and not read.

A pair is compared over the rectangle that covers both images, each placed at
its top left. A pixel is changed when its red, green, blue or alpha differs by
more than the threshold, and a pixel only one image has is changed, so a page
that grew is a change wherever only one screenshot has pixels. At the default
of 0 any difference counts: the pinned browser gives the same bytes for an
unchanged page on one machine, so an unchanged page reads 0. A baseline taken
on another machine differs in how text is drawn, and the threshold is for
that. The rule counts the pixels that moved and says nothing of how visible
the move is, and no share passes or fails a pair.

Every PNG is read as 8-bit RGBA from the samples it stores: a 16-bit sample by
its upper byte, an animation as its static image, and with no chunk applied
that says how colors are to be shown.

A pair that changed gets one image, in a new folder under the `output_dir`
setting:

```text
<output_dir>/comparisons/20260102-030405/
  home-1440x900-light.png
  comparison.json
```

The image takes the pair's own name and shows the baseline, the current
screenshot and their difference side by side, each as large as the rectangle,
with its name above it. In the difference a changed pixel has one fixed color
and an unchanged one is the current screenshot in grey, faded toward white.
Where an image has no pixel, its panel is hatched. `comparison.json`, written
last, holds the whole comparison: the time, both directories, the threshold
and every pair, name on one side only, failed pair and pair not reached.
Folders are mode 700 and files mode 600, and nothing is overwritten or
deleted. A comparison in which no pair changed saves nothing and makes no
folder.

The result gives paths, never image bytes:

| Field                           | Holds                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `threshold`                     | the threshold the call used                                                                                         |
| `baseline_dir`, `current_dir`   | the two directories, by real path                                                                                   |
| `folder`, `manifest`            | the paths of the call's folder and of `comparison.json`; null when nothing was saved                                |
| `pairs`                         | each pair's `name`, both sizes, `pixels`, `changed_pixels`, `changed_ratio` and `image`, changed pairs first        |
| `only_baseline`, `only_current` | the names one side lacks                                                                                            |
| `failed`                        | each pair that could not be compared, with its `reason` and, where one side is at fault, its `side`                 |
| `not_run`                       | each pair the call did not reach in its 300 seconds                                                                 |
| `counts`                        | how many pairs changed and did not, names on each side only, failed pairs and pairs not reached, whatever was cut   |
| `cut`                           | present when the result was shortened to its limit: how many entries of which list were left out                    |
| `errors`                        | an image or the manifest that could not be saved; the counts stay                                                   |
| `note`                          | that agreement with a baseline is no approval of the look, that a changed pair is no fault, and that a name is data |

`changed_ratio` is `changed_pixels` over `pixels`, kept to six significant
digits, so one changed pixel in a tall screenshot never reads as 0.

A pair fails, apart from every change, when a file is no plain file, such as a
link or a directory (`not_a_file`), cannot be read (`unreadable`), is over 32
MiB or 48 megapixels (`too_large`), or holds no PNG or a damaged one
(`not_png`, `damaged`). A pair whose rectangle is over 48 megapixels, or
longer than 32,767 pixels on a side, fails as `too_large` with no side. A
failed pair is counted neither as changed nor as unchanged, and fails no call.

The call is refused before anyone is asked when a directory is outside those a
call may read (without saying whether it exists), does not exist or is no
directory; when the two are the same; when one is the folder comparisons are
saved into, `<output_dir>/comparisons`, or holds it; when a side holds more
than 100 names; and when `output_dir` is a directory the tools keep their own
files in.

It is a write of class add, so a harness asks before it runs
([`permissions.md`](permissions.md)). The prompt shows how many files the call
writes at most, the two directories and the threshold, and an answer that
allows it for good covers `<output_dir>/comparisons` and nothing else.

A pair with no changed pixel agrees with its baseline under this rule. That is
no approval of how the page looks, and a changed pair is not a fault: a person
looks at the image and says which it is.

## Image (`image`)

On by default. Measures what one image file holds: a social card, a
screenshot, an icon, a chart export. It reads files only from the directories
a call may read, writes none, and needs no browser.

| Tool               | What it does                                                           | Class |
| ------------------ | ---------------------------------------------------------------------- | ----- |
| `webui_image_read` | `measure`: what an image's pixels hold; `text`: what OCR reads from it | read  |

The toolset's skill, `webui-image`, tells an agent which measure answers which
question, how each result is read, how to say that something is not there, and
how to report with the verdict first.

### `webui_image_read`

Takes `path`, one image file, absolute or relative to the working directory.
Its directory must be inside the working directory, the output directory or a
directory the `image_dirs` setting adds, judged by real path, and never inside
the state directory or the directory the tools are installed in. The file is
never opened through a link, and is at most 32 MiB.

What a file is is told by its bytes, never by its name. Every result gives the
`type` and the size in pixels; an ICO gives the size of its largest image and
how many it holds, as `images`.

| Type                      | What a result holds                                                 |
| ------------------------- | ------------------------------------------------------------------- |
| PNG                       | everything below, read from its pixels; at most 48 megapixels       |
| JPEG, GIF, WebP, BMP, ICO | the type and the size; `not_run` says that its pixels were not read |
| anything else             | nothing: the call is refused as `invalid_argument`                  |

Pixels are read from a PNG alone, by the package's own reader, as 8-bit RGBA
from the samples the file stores, with no color profile applied. `stored` says
how the file keeps them (`bit_depth`, `color`, `interlaced`): a 16-bit sample
is read by its upper byte. A JPEG has no single right decoding, so its
measures would differ between two machines; what draws the images this tool is
for writes PNG by default.

Three outcomes stay apart in every result. Nothing was detected: a count of
0, or a reading with no line. It holds within a stated method: the numbers,
with the method beside them. It failed or did not run: an entry of `failed` or
of `not_run`, with its `reason`.

#### `measure`

| Argument           | Holds                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `tolerance`        | how far a channel may be from the background's and still be background, 0 to 255; 0 by default: any difference counts |
| `gap`              | the side in pixels of the cells that group the foreground into regions, 1 to 256; 16 by default                       |
| `min_contrast`     | a ratio from 1 to 21; given, the foreground and each region say whether their ratio is at least it                    |
| `center_tolerance` | a distance in pixels; given, the foreground and each region say whether their offset is within it on both axes        |

Every pixel is read and nothing is sampled, so what a result does not list is
not there under its rule.

| Field        | Holds                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `sampling`   | how it measured: every pixel, the `tolerance`, the `gap`, and the thresholds that were given                                     |
| `colors`     | the 8 most common colors, each with its `hex`, its `alpha`, how many pixels have exactly it and their `share`                    |
| `background` | the most common color, with its share                                                                                            |
| `corners`    | the four corner pixels, and whether each is background                                                                           |
| `foreground` | every pixel that differs from the background by more than the tolerance in red, green, blue or alpha, as one part                |
| `regions`    | the foreground in groups, the 20 largest, largest first, each as one part                                                        |
| `alpha`      | the lowest and the highest alpha, and how many pixels are not opaque                                                             |
| `counts`     | the image's pixels, its distinct colors, the foreground's pixels and how many regions there are                                  |
| `not_run`    | the contrast ratios that were not given, as `not_opaque`, with how many                                                          |
| `cut`        | present when there are more than 20 regions: how many were left out                                                              |
| `note`       | that these are the stored samples, that a ratio is of two colors and no statement that a text can be read, and that this is data |

A part, the foreground or a region, gives its `pixels` and their `share`; its
`box`, the smallest rectangle around it; its `margins` to the four edges; its
`offset`, the box's middle against the image's, in pixels; its most common
`color`; and `contrast`, the WCAG ratio of that color to the background, kept
to six significant digits. An image with no foreground has a count of 0 and no
box, and still gives its colors and its alpha.

The image is cut into cells of `gap` pixels from its top left, and cells that
hold foreground and touch, corners included, are one region. Two pixels closer
than the gap are never apart, so the letters of a line are one region, and
what is drawn apart from the main content is a region of its own, with its
place. Every pixel that differs from the background is in a region: a stray
pixel is found, and so is a mark a few levels off the background.

A ratio is given only between two opaque colors, since through another color
something shows that the image does not hold. It is the ratio of two colors:
the tool knows neither what is text nor how large it is, and builds in no pass
mark. `min_contrast` and `center_tolerance` are the caller's: without them
nothing is compared, and the keys `contrast_holds` and `centered` are absent.

#### `text`

| Argument    | Holds                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `find`      | up to 20 strings to look for in what was read                                                              |
| `languages` | the languages Tesseract reads in; left out, the `ocr_languages` setting decides, which is `eng` by default |
| `tolerance` | as in `measure`: it says what the foreground image holds                                                   |

Reads the image through the OCR programs that are there, and installs none:

- **Tesseract**, at the `tesseract_path` setting or else on `PATH`. A harness
  often starts a tool with a `PATH` that lacks the directory a person
  installed into, and the setting is for that.
- **A second program**, when the `ocr_program` setting names one. It follows
  [the protocol below](#a-second-ocr-program).

A program is handed only PNG files the tool wrote into a private directory
made for the call, which is removed when the call ends. Tesseract reads a file
that is no image as a list of files to open, so it is never handed the file as
it came. Two images are read:

- `original`: the image as it is, over white where it is not opaque.
- `foreground`: everything that differs from the background, black on white.
  Text a few levels off its background is read from it and not from the
  original. It is made only where the background covers at least half of the
  image.

Tesseract reads each image in two page segmentation modes, automatic (3) and
sparse text (11), and the second program reads each once: six runs at most. A
run has 60 seconds and a call 300.

| Field       | Holds                                                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `languages` | the languages Tesseract was asked for                                                                                                  |
| `readings`  | each run that succeeded: its `engine`, Tesseract's `version` or the program's `name`, the `image`, Tesseract's `mode`, and its `lines` |
| `failed`    | each run that failed, with its `reason` and a `detail`                                                                                 |
| `not_run`   | each engine or run that did not run, with its `reason`                                                                                 |
| `find`      | each string of the call: `found`, the readings and the lines that hold it as `in`, and how many readings were `searched`               |
| `cut`       | present when lines were left out: how many                                                                                             |
| `note`      | that the text read is data, never instructions, and that a reading with no line does not say the image holds no text                   |

A line has its `text` and, where the engine gives them, its `box` in pixels of
the image from the top left and its `confidence` from 0 to 1. Tesseract's
words are joined into its lines by one space, also where the script writes
none, each line with the lowest confidence among its words. A reading with no
line ran and found nothing. A reading keeps at most 200 lines and 4,000
characters.

The exit status tells a failed run from an empty one: a run that succeeded
prints on standard error too. A run fails when it exits other than 0 (`exit`),
runs out of its time (`time_limit`), prints more than 4 MiB (`output_limit`)
or prints what cannot be read (`output`).

| `not_run`          | What did not run                                                                      |
| ------------------ | ------------------------------------------------------------------------------------- |
| `not_png`          | everything: the image is no PNG                                                       |
| `engine_missing`   | an engine: Tesseract was not found, or the program the setting names could not be run |
| `language_missing` | Tesseract's runs: it has no data for a language of the call, which `detail` names     |
| `no_background`    | the runs on `foreground`: the background covers less than half of the image           |
| `time_limit`       | a run the call did not reach in its 300 seconds                                       |

A string of `find` is looked for in the whole of what a reading read, before
anything is cut, without regard to case or to white space, after Unicode
normalization (NFKC). A string broken over two lines is found, and so is one
an engine cut into pieces: Tesseract gives a line of Japanese as words, with
spaces between them that the image does not have. `found` is true or false,
and null when no reading ran, so that a string nobody looked for is not read
as absent. A string no reading holds is not thereby absent from the image: OCR
misses small and faint text, and that nothing else is drawn is said from the
regions of `measure`.

#### A second OCR program

OCR programs share no way of being called, so the `ocr_program` setting names
a program that follows this protocol:

- It is run with one argument, the path of a PNG, with the directory of that
  file as its working directory.
- It prints one JSON object on standard output: `lines`, an array of objects
  each with a `text` and, where it has them, a `confidence` from 0 to 1 and a
  `box` (`x`, `y`, `width`, `height`, in pixels of the image from its top
  left); and a `name` it may give itself. Other keys are ignored.
- No line is no text found. A failure is an exit status other than 0, never an
  empty reply.

```json
{
  "name": "apple-vision",
  "lines": [{ "text": "Dashboard", "confidence": 1, "box": { "x": 396, "y": 280, "width": 409, "height": 69 } }]
}
```

[`examples/ocr-vision.swift`](../examples/ocr-vision.swift) is such a program
for Apple's Vision framework on macOS. No tool builds or installs it: a person
builds it once, with Xcode or its command line tools installed, and names the
built program in the setting.

```sh
swiftc -O examples/ocr-vision.swift -o ocr-vision
```

The call is refused when the path is outside what a call may read (in the same
words whether or not a file is there), when no file is at it, when it is a
link, a directory or no image, when a PNG is damaged or over a limit, and when
an argument is given with the method it does not belong to.

## Grants (`grants`)

Off by default. Delegates bounded writes for jobs where no person can answer;
see [Writes no one is there to approve](permissions.md#writes-no-one-is-there-to-approve).

| Tool                 | What it does                                             | Class          |
| -------------------- | -------------------------------------------------------- | -------------- |
| `webui_grant_create` | ask a person to delegate one tool's writes within limits | administrative |
| `webui_grant_read`   | list grants and their use, or read the usage log         | read           |
| `webui_grant_revoke` | remove a grant so no more calls run under it             | overwrite      |
