# Development

How a tool is added to the package, and where everything lives.
[`conventions.md`](conventions.md) has the rules the tools follow, and
[`CONTRIBUTING.md`](../CONTRIBUTING.md) the checks to run and how a change is
proposed.

## Adding a tool

1. Write the spec in `src/core/<domain>/<verb>.ts` with `defineTool`: an ID
   `<prefix>_<domain>_<verb>`, a title and description, the Zod argument and
   output schemas, its toolset and write class, and `execute(args, context)`.
   A write tool also gives `targets(args, context)`: what the call writes to,
   as a permission rule should name it. A tool whose settings can put some
   calls out of reach whatever the person answers gives
   `gate(args, context)`, which throws for such a call; it is refused before
   anyone is asked, and before `execute`. A write tool that gives
   `describe(args, context)` for the prompt also throws there what `execute`
   refuses after the same reads, so the native plugins refuse the call without
   a question; `execute` keeps the check, since the MCP server never describes
   a call. When the arguments alone do not show what the call will do, as with
   files to move that are given by path, the tool also declares
   `needsDescription: true`, and a native plugin refuses a call it cannot
   describe instead of asking without a description.
2. Test it beside the spec (`<verb>.test.ts`), calling it through `invoke` as
   the entry points do. A tool that runs a program is tested against a fake of
   that program on `PATH`; no test reaches a real service.
3. List it in `src/tools.ts`. A new toolset goes into `toolsets` in
   `src/project.ts` (and `defaultToolsets` when it is on by default), a
   setting of the package's own into `options` (and `OPTIONS` in `project.py`
   with `config_schema` in `plugin.yaml`), and a variable the tool reads
   besides the settings into `toolVariables` (and `SECRET_VARIABLES` in
   `project.py` when it holds a credential).
4. Add or update the toolset's skill, `skills/<prefix>-<toolset>/SKILL.md`,
   whose frontmatter names the toolset under `metadata`.
5. Run `pnpm run build && pnpm run manifests` to list the tool in
   `plugin.yaml` and its variables in Codex's manifest, then describe it in
   [`tools.md`](tools.md), and a new toolset in the README's
   [Tools and skills](../README.md#tools-and-skills) list too.

[`conventions.md`](conventions.md) has the rules each step follows.

A skill an agent follows with or without the tools belongs to no toolset. It
is a folder `skills/<prefix>-<name>/` with `SKILL.md` and, where it needs
them, references in `references/`. Its frontmatter has no `metadata`, so
every harness registers it whatever tools are on. It links only to files of
its own folder, names a tool by its ID where a step can use one and says what
to do without it, and credits what it takes from elsewhere in a section of
sources at the end of the file that uses it. The tests in
`src/opencode/skills.shipped.test.ts` hold every skill to its name, its
description, its links and the names no skill may hold, and a test of its
own can hold a reference to its shape, as
`src/opencode/skills.design-craft.test.ts` does. List the skill in the
README's [Tools and skills](../README.md#tools-and-skills).

A package declares each option as `text`, `boolean`, `number`, `list`, `path`
or `paths`, or as an object with `type` and optional bounds. For example, in
`src/project.ts`:

```ts
options: {
  notes_dir: "path",
  note_limit: { type: "number", integer: true, min: 1, max: 50 },
}
```

`integer: true` requires a whole number; `min` and `max` bound a number or
count a `list` or `paths` value's items. An object with only `type` means the
same as the type alone. Hermes's `OPTIONS` mirrors the declarations on one
line, with double quotes and Python's `True` for `integer`:

```python
OPTIONS: dict[str, str | dict[str, object]] = {"notes_dir": "path", "note_limit": {"type": "number", "integer": True, "min": 1, "max": 50}}
```

## Adding an entry to the motion skill

An entry of `webui-motion` is added with a demo of its build, since a build
is a claim about how browsers behave.

1. **Write the entry** in the reference of its trigger, in the parts
   `SKILL.md` gives: its name with a Japanese alias, then `Trigger`, `Tell`,
   `Build` and `Reduced`. A build names no duration, curve or distance: those
   are the target's, and the fallbacks are in one table of `building.md`.
   Credit a name taken from someone else's catalogue in the file's sources,
   and add the name to the list of names in `SKILL.md`, under its file and
   in the file's order.
2. **Write its demo**, a page of its own in
   `scripts/fixtures/motion/<reference>/`, that builds the motion as the
   entry says, with the tokens of `scripts/fixtures/motion/demo.css` for its
   values. The page marks what the check needs:

   | Mark                    | Where              | Meaning                                                                                                    |
   | ----------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
   | `data-entry`            | a `section`        | the entry's name                                                                                           |
   | `data-trigger`          | the section        | how the check sets it off: `enter`, `progress`, `hover`, `focus`, `press`, `drag`, `load`, `time`, `route` |
   | `data-moves`            | the section        | what moves, of a sample's fields: `opacity`, `translate`, `scale`, `clip-path`, `y` and the rest           |
   | `data-watch`            | elements inside    | the elements that are sampled                                                                              |
   | `data-control`          | one element inside | what the pointer or the keyboard acts on; the first watched element without it                             |
   | `data-read`             | elements inside    | the content that must show with scripts off; the watched elements without it                               |
   | `data-drag="dx,dy"`     | the section        | how far a `drag` moves the pointer                                                                         |
   | `data-frame="viewport"` | the section        | positions are taken in the viewport, for what is fixed by nature; in the document without it               |
   | `data-reduced="same"`   | the section        | the reduced form keeps the motion's places, since nothing travels by itself                                |

   A `route` presses its control, a link, and samples the page that arrives
   from its first frame: a file of the same folder whose name starts with
   `_`, so that it is no demo of its own, with a section of the same name
   and its own `data-watch`. A view transition shows in no element, so two
   fields of a sample are the document's: `view-transition-place` holds the
   `transform`, size and `clip-path` of the transition's pseudo-elements that
   have left where they began, and counts as a place under reduced motion;
   `view-transition-fade` holds their `opacity`, and does not.

3. **Run it**: `pnpm run check:motion` after `engine install`, or with
   `--only <reference>` for one folder. The check loads each demo afresh in
   the pinned browser, three ways, and prints a line for each: with motion
   allowed, its trigger moves every field it names through states between;
   under reduced motion, no watched element passes through three places,
   which for a drag is counted once the pointer has let go; with scripts off,
   its content shows. A load whose verdict fails is done again, three loads
   at most, after a line that begins `aside` and says what failed. It ends
   with status 2 where the engine is missing.
   `scripts/fixtures/motion/_sample.html` holds a passing demo of
   every trigger but `route`, `_sample-route.html` one of `route` with the
   page it leads to, and `_broken.html` demos that fail, each for one reason:
   run `_sample`, `_sample-route` or `_broken` with `--only`.
4. **Run the tests**: `src/opencode/skills.motion.test.ts` holds every entry
   to its parts, to triggers of the skill's ten, to no value of its own, to
   its place in the skill's list of names, and to one demo that says what
   moves.

The check holds a demo to what a script can tell. Whether the motion looks
like its entry is seen by opening the page.

## Changing the capture skill

`webui-live-page-capture` is a procedure for a script of a person's own, and
`pnpm run check:capture` is that procedure run on a page of the repository:
`scripts/check-capture.mjs` with the modules beside it, and the page in
`scripts/fixtures/capture/`.

- **A step the skill gives is a step the check makes.** Change the check
  first, run it after `engine install`, and write down what it showed. It
  takes `--scale` for a machine too slow for the usual size, `--browser` for
  another Chromium, and `--keep` to leave the frames and the file for a
  person to look at. Where ffmpeg and ffprobe are not on `PATH`, it says the
  encode did not run.
- **What one build did begins with `**Measured**`**, with the build and the
  system in parentheses, such as
  `**Measured** (Chromium 159 headless shell, macOS and Linux):`. When the
  engine's pin moves, run the check, and read the lines of the build before
  it against what the check and a probe now show.
- **A call or a command the skill names is one the check runs**, or is
  listed as measured and not run. `scripts/check-capture-skill.test.mjs`
  holds the commands of `references/encoding.md` to the arguments of
  `scripts/check-capture-video.mjs`, and every call of the DevTools protocol
  the skill names to the check's scripts or to that list.

The workflow runs the check on Linux alone: the hosted macOS runner does not
keep the cadence at the check's size, so on macOS it is run by hand.

## What a grant can limit

Every write tool can be granted for its targets, calls per hour and expiry.
A tool adds what a grant can also limit by declaring `bounds` and giving
`measure(args, context)` in its spec: a ceiling (`max`), a yes or no
(`allow`), values from a list (`oneOf`) or the paths a value must sit under
(`prefix`); see the
[conventions](conventions.md#writes-no-one-is-there-to-approve).

## Loading a page

A tool that needs a page calls the one loader, `loadPages` in
`src/core/page/load.ts`, and starts no browser itself. It gives the loads (a
URL, a viewport, a color scheme) and the steps to run on each page once it is
ready, and reads their results: the page stays in the driver's process. The
loader refuses a URL outside `page_hosts` before anything runs, and without a
usable engine it starts nothing and says which command installs it.

No test of `pnpm test` starts a browser: the loader is tested against a fake
driver, the driver against a fake library, and a page tool against the fake
driver's replies. The checks in the real browser are apart, and need the
engine ([`engine.md`](engine.md)) and the built files:

```sh
pnpm run build
node dist/cli.js engine install   # once
pnpm run check:engine             # the loader; exits 2 when the engine is not installed
pnpm run check:page               # the page tools, on pages the script serves
```

## Adding a check to the page check

A check of `webui_page_read` is one module in `src/core/page/checks/`, listed
in `checks/index.ts` and named in `PAGE_CHECKS`. It says whether it needs the
ready page, gives the steps it wants run there, and makes findings of their
results and of what the load showed.

A script a check has evaluated in the page runs in the page's own world and
under its Content-Security-Policy: it builds no code from text, adds no
element, and leaves the page as it found it. What it returns is the page's
data, so the check reads it against a schema with bounds, and a value it does
not read makes the check `not_run` for that load. Such a script has no test in
`pnpm test`; add a page with the fault and one without it to
`scripts/check-page.mjs`, and run `pnpm run check:page`.

A script of the engine's, such as the accessibility rules, is never part of
the package and is too large to send with each load. The loader reads it from
the engine and sends it once: the request names it under `sources`, a step
names it as its `source`, and the step's script gets a second argument, a
function that runs the source when called. The script takes what the source
defined and puts the page's globals back as they were before it waits for
anything.

A change to the pin (`engine/package.json`, then `pnpm run engine:lock`, then
the browser's revision and version in `src/core/engine/pin.ts`) is followed
by that check, since the browser moves with it.

## Reading an image

A tool that needs an image's pixels calls `readImageFile` in
`src/core/image/file.ts`, which judges the path, opens the file never through
a link and tells its type by its bytes, and then `decodePng`. It reads no
image another way, and pixels of a PNG alone.

An OCR program is run through `src/core/image/ocr/`, on files the tool wrote
into the call's scratch directory (`withScratch`), never on the file as it
came. No test of `pnpm test` runs a real OCR program: the reader of
Tesseract's output is tested against output kept as fixtures, and the runs
against fakes of the programs. The check with the real programs is apart, and
needs Tesseract and the built files:

```sh
pnpm run build
pnpm run check:image   # the measures, then the text; exits 2 when Tesseract is not installed
```

A change to what an OCR program is handed, to how its output is read or to
`examples/ocr-vision.swift` is followed by that check.

## Measuring a tool

A measurement counts how often a tool agrees with an answer that comes from
somewhere else. The [conventions](conventions.md#measurements) say where such
an answer may come from, and why a measurement passes nothing. It needs the
built files, the engine and its corpus:

```sh
pnpm run build
node dist/cli.js engine install   # once
pnpm run measure:fetch            # once: each corpus at its pinned revision, about 130 MB
pnpm run measure:act              # the accessibility check against the W3C's ACT test cases
pnpm run measure:focus            # the focus check against what the pixels show
pnpm run measure:overflow         # the overflow check against what scrolling shows
pnpm run measure:image            # the image tool against an independent reader
pnpm run measure:repeat           # whether a check and its screenshots repeat
pnpm run measure:skill-load       # whether each skill loads for the requests it is for; runs sessions of a model
pnpm run measure:skill-follow     # whether a loaded skill is followed and reported; runs sessions of a model
pnpm run measure:skill-build      # what a person chooses, with the skills and without; runs sessions of a model
```

`measure:fetch` is the one script of the measurements that reaches the
network. It keeps the corpora under `$XDG_CACHE_HOME/web-ui-tools/corpora`,
or `~/.cache/web-ui-tools/corpora`, and `--corpus-dir` names another place,
for it and for a measurement. A measurement exits 0 once it has counted, 2
when it did not run, naming what to run first, and 1 when it broke.

`measure:act` serves the test cases from the loopback address. It first runs
the rules once to see which of them run: axe-core leaves a rule it marks
deprecated or experimental out of a run by tag, whatever its tags. For each
test case of an ACT rule that a rule which runs names, it reads the outcome
ACT expects, what axe-core says when it is run plainly in the engine's
browser, and what `webui_page_read` reports through the built command line.
It prints the counts by ACT rule for both, the rules the check does not
cover, and every test case on which the check disagrees with ACT or with
axe-core run plainly. `--rule` takes ACT rule ids separated by commas, to
measure only those; `--jobs` how many calls run at once; and `--out` a file
that gets every test case with what each side answered. A disagreement is
settled from that file and the test case's page, never from a count.

`pnpm run measure:focus` walks each page with the real Tab key in the
engine's browser and asks of every stop whether the pixels of the viewport
differ while it holds focus: at least 5 pixels that differ both from the
image before the stop got focus and from the one after it lost it. It reads
no style, which is how the check decides. An image is taken once the page
has come to rest, two shots in a row within that noise, and the walks run
one at a time: several pages painting at once in one browser made a shot
catch a page half-painted, and a count that changes from run to run settles
nothing. It then gives each finding of the check to the stop its selector
names, and counts the stops the check found, missed and reported though
they show focus. What the check leaves alone is counted apart: a field that
takes text, a stop in a frame, the browser's own controls of a media
element, the stops past the check's limit. Its pages are the ACT test cases
of visible focus, the cases written in `scripts/fixtures/measure/focus/`
and three sets of real pages. `--kind` and `--page` choose among them, and
`--shots <dir>` writes a cropped pair of images for every disagreement,
which is what one is settled from. A full run takes about eight minutes.

`pnpm run measure:overflow` asks what a person gets from a page that is too
wide. It loads a page as the check does and moves it with the browser's own
input, sent through the DevTools protocol: the arrow keys and a wheel at three
heights of the view in a window, a swipe at three heights at a touch viewport.
It reads where the visual viewport went, and none of the widths the check
compares. A page scrolls when an input moved it, is cut off when none did and
a script can still scroll it, and else fits; at a touch viewport it is shown
shrunk when the browser gives a scale under 1. In a window
`horizontal_overflow` is held against a page that scrolls. At the touch
viewport a finding of either rule is held against a page that scrolls or is
shown shrunk: without `initial-scale=1` the browser zooms a page out until
its content fits, so the same overflow shows as a page shown shrunk. Which of
the two rules the check gave is laid out by what the page does and by its
viewport tag, for a reader to settle. Its pages are the cases written in
`scripts/fixtures/measure/overflow/`, the three sets of real pages, and the
real pages that fit on the phone with one known cause added. The server
appends a script that puts one of ten kinds of cause first in the body or
last in the deepest container, so that the check and the oracle load the same
page; which causes make a page overflow is the oracle's to say. For a cause
that is known, the report says what the finding's selector names: the cause,
something around it, something inside it, or nothing. `--cause` chooses the
causes, or `none`. A full run takes about eighteen minutes.

The written cases are expected answers a person can check by reading: a page
and a label for each stop of a focus case, and for each size of an overflow
case, by a writer who read neither the check, its documentation nor the
oracle. A label changes only when reading the page shows it was wrong, never
to agree with a program, and the note beside the cases says how.

`pnpm run measure:image` holds `webui_image_read` against a reader that
shares no code with it. Pillow, run by `scripts/measure-image-pillow.py`,
only decodes: it gives a file's pixels as 8-bit RGBA, and the measurement
computes every measure from them in its own code, from what
[`tools.md`](tools.md#image-image) says each measure is. It reads three sets.
The 175 files of PngSuite were made to exercise a decoder, and 14 of them are
damaged on purpose. A list of drawn images, whose content is known from the
list, is held three ways: the tool against what was drawn, the reader against
it, and the tool against the reader. And 512 images of text come from the
engine's browser, at eight sizes and eight contrast ratios, in two typefaces
and two languages, each with ten strings: `text` looks for those and for ten
that differ from them by one character that reads alike, and the measurement
counts how often `find` finds a string of each kind and which of the tool's
readings hold it. It needs Python 3 with Pillow besides the build, the corpus
and the engine, and it counts as not run what a missing Tesseract or language
would have read. `--part` chooses among the three sets, and `--keep <dir>`
copies out the images a disagreement is settled from. A full run takes about
seven minutes.

`pnpm run measure:repeat` holds the tools against themselves, so it has no
expected answer: it counts what differs between runs on an unchanged page,
and each difference is settled by reading it, as the page's doing or the
tool's. It reads the HTML test cases of the ACT rules in a window, and the
written cases of focus and overflow and the real pages in a window and on a
phone. At both sizes it also reads a page whose cards fade in as they scroll
into view (`--kind fade`). The part `checks` checks every page five times,
in five passes over all of them, and holds the findings and the `not_run`
entries of a load against each other, check by check; a load that differs is
checked five more times alone, one call at a time, to tell the page from a
busy machine. `shots` saves every page twice through
`webui_screenshot_create` and compares the two folders at a threshold of 0
through `webui_screenshot_compare`; a pair that changed is saved twice more
alone. `time` times calls of 1, 2, 10, 20 and 24 loads, one at a time, and
belongs on a machine that runs nothing else. What a run saves goes into a
directory made for it and removed at the end, also when the run is
interrupted. `--part` runs one part, which prints its own report when it
ends, and `--keep <dir>` copies out the image of each pair that changed. The
three parts take about an hour together, and a run that is stopped keeps
nothing of the part in flight.

The server of `scripts/measure-serve.mjs` answers a range request as a real
server does. A browser asks for the file of an `audio` or `video` element by
range, and a server that answers in full leaves the element loading, so that
the page's network never goes quiet and a check waits ten seconds more for
each load: the first run of `measure:repeat` counted that.

`pnpm run measure:skill-load` measures a skill and not a tool, so it runs
sessions of an agent: Claude Code's command for evaluating a plugin,
`claude plugin eval`, once for the requests of each skill. A session is a
session of a model on the account `claude` is signed in to. The script
therefore says how many sessions it would run and runs none without `--yes`,
which a person passes once they have agreed to the batch. Its requests are
the fixture `scripts/fixtures/measure/skill-load/`: for each skill the
requests it is for and near misses, in English and in Japanese, each with
where it comes from, and the small project they are asked in.

The command gives every session a home, a configuration and a working
directory of its own, and loads a copy of the package as `pnpm pack` makes
it. The copy differs from the package in one place: its server is given the
state directory, since a run's home is not the person's and the server would
not find the engine there. A working directory starts empty. The script puts
the fixture's project into it when the case's scaffold script asks, serves
the directory from the loopback address on a port of its own, and writes
that address into the project's README. A session is capped at three turns,
since what is counted is whether a skill is loaded and not what is done with
it, and the report says in which turn each first load came, which shows
whether the cap cut loads off. A session that reached its cap without
loading a skill says only that none was loaded in those turns: in the first
batch the four sessions that missed their skill were all still listing and
reading the project. Such a request runs again with a higher `--turns`
before a description is changed for it. A background command of a session
that ends after the cap starts the session again, so a few sessions go past
it, as 4 of that batch's 240 did.

Which skills a session loaded is read twice from its own record: by a grader
of the command for each skill, and from the calls of the `Skill` tool in the
run's trace, a call that was refused left out. A session on which the two
differ, or whose run ended otherwise than by finishing or at the cap, is not
run. The command keeps each run's directory for its trace; the script
removes them once it has read them, and `--keep <dir>` copies the traces
out, which is what a request that went the wrong way is settled from.
`--skill` and `--request` choose requests; `--runs`, `--turns` and `--jobs`
say how many runs, turns and sessions at once; `--model` names a model in
place of a session's default; and `--max-cost` starts no session once the
batch has cost that much at list price. The file of `--out` is written after
each skill's sessions, so a run that is stopped keeps the skills that ended.
A skill none of whose sessions ran ends the batch, since sessions that all
fail the same way are not worth what they cost. An interrupt may leave a
directory of the command behind, in the system's temporary directory.

`pnpm run measure:skill-follow` asks what `measure:skill-load` does not: of a
skill that is loaded, whether the session follows it and reports what it
found. It runs the same command and has the same limits, and its tasks are
the fixture `scripts/fixtures/measure/skill-follow/`. A task is a project, made
of the directory `base` and, for most tasks, one more with something planted in
it (or nothing, for a task that asks about a project that is right); a
request that names no tool; graders read from the session's record, the calls
it made; and graders read from its final message twice, by a pattern and by
the command's judge model, which `--judge-model` names (`haiku` unless it is
given). A message grader holds when both readings say so, and a session whose
two readings differ is listed in the report for a person to read. Each task
runs in two arms: the package as it is published, and a copy of it without its
skills, which keeps the tools, so that what the skills add is the difference
between the two. A task without an engine runs on copies whose state
directory is empty, so that every check comes back as not run; its group runs
after the others, and its progress line says `no engine`.

The report first says what the tools give on each task's project, read
outside any session, so that a reader sees that what is planted is there.
`--plants` prints that section alone, runs no session of a model and needs no
`--yes`. The sessions of the arm with the skills are also counted by whether
the task's skill was loaded in them, since a skill that was not loaded can
not have been followed. After a session that was asked to change a page, the
script serves the page the session left and checks it at a phone's width in
the light scheme, with the same tool: the count `left no overflow` is how many
of those pages the check found clean, and a page it could not check is counted
as not run, never as clean.

`--task` keeps the tasks whose id holds the text and `--arm` runs one arm;
`--runs` (default 5), `--turns` (default 20) and `--jobs` say how many runs,
turns and sessions at once; `--model`, `--max-cost`, `--claude`, `--out` and
`--keep <dir>` are as for `measure:skill-load`, and the traces are kept as
`<arm>-<task>-<run>.jsonl`. It runs no session of a model without `--yes`, and
says how many it would run: with ten tasks, two arms and five runs, a hundred.

`pnpm run measure:skill-build` is for the skills that cannot be held to an
expected answer. Whether a page the design skill made looks right, or a motion
the motion skill built feels right, is a person's to say, so the measurement
keeps what sessions built with the skills and without them and has a person
choose between the two, blind. Its tasks are the fixture
`scripts/fixtures/measure/skill-build/`: six requests on small static sites,
four for a look (a page with no style is given one, a page a model made is
redesigned) and two for a motion, in English and in Japanese, each with the
person away so that nothing is asked. Its README says who wrote what.

A person and the script go through it in this order, every step but the first
with `--dir <dir>`, which names where everything is kept:

- `--starts` reads what the page check and the motion probe find on each
  task's starting project. It runs no session and needs no `--dir`.
- The batch runs each task twice in each arm, the package as it is published
  and a copy without its skills, as `measure:skill-follow` does, and needs
  `--yes`. It may run one arm at a time (`--arm full`, then `--arm tools`) into
  the same directory, and never runs a session the directory holds again. What
  each session left is copied to `builds/`, its trace to `traces/`, and
  `sessions.json` says what ran.
- `--facts` runs the page check and the motion probe on the start of each task
  and on every build, and writes `facts.json`.
- `--pairs` makes a pair of the two builds of a task and run when both ran and
  changed a file, draws which is `a`, and writes `blind.json` for the person
  and `key.json` for the script. It says which pairs it left out and why.
- `--judge`, with `--yes`, asks a model which of each pair better does what
  the request asks, in both orders, and writes `judge.json`. It runs sessions
  of a model.
- `--serve` starts the page where the person compares each pair side by side
  and chooses one, or says there is no difference, with a note. It listens on
  the loopback address and keeps the choices in `choices.json` until Ctrl-C.
- `--report` prints what the person chose by kind of task, with each task's
  pairs and results. It names the arms, so it is held back until every pair
  has a choice, unless `--early` is given.

Beside the choice the script counts, for each build, whether the task's skill
was loaded, how the session ended, its turns and cost, how many files it
changed, what the page check finds at both viewports in both schemes, and for
a motion task what moves, hides and travels with motion, with reduced motion
and with scripts off. These are counts, not a verdict: a build with fewer
findings is not thereby the better one. `--dir` must be outside the repository,
since what sessions left is not the repository's, and the script refuses one
inside it.

Its limits are the measurement's own. A session has one message, so it measures
only work a person leaves unattended, and says nothing of a direction that is
proposed, discussed and approved. A task runs twice in each arm, so what a
difference between two runs of one arm is, is not known, and one pair says
little. Every session runs on one model. A choice is one person's.

A new measurement keeps to the same parts:

- **Its expected answers come from outside the tool**, as the conventions
  say. A corpus is added to `scripts/measure-corpora.mjs` with its
  repository, its revision, the paths that are fetched and its licence. One
  whose licence does not allow fetching it is not added.
- **It counts with `scripts/measure-shared.mjs`**: the tally, a share with
  its interval, the tables and the file of `--out`, so that two measurements
  read the same way.
- **It serves its pages with `scripts/measure-serve.mjs`** and stops every
  request to another host, so that a run repeats.
- **What it showed is recorded on the issue it was planned on**, with each
  disagreement settled as the tool's error, the expected answer's, or a limit
  the documentation states.

## Layout

- `src/project.ts` — the package's name, tool ID prefix, setting prefix,
  toolsets, tool options and the other variables its tools read.
- `src/core/` — the tool contract and the tools, free of any harness and of
  the project's names.
- `src/tools.ts` — the list of every tool, which each entry point registers.
- `src/words.ts` — the translations of the tools' words, per language, which
  the native plugins use in their approval prompts.
- `src/mcp/` — the MCP server, built to `dist/mcp.js` and run by
  `web-ui-tools`.
- `src/opencode/` — the OpenCode plugin, built to `dist/opencode.js`.
- `src/cli/` — the command line the Hermes plugin calls, built to `dist/cli.js`
  and run by `web-ui-tools-cli`.
- `src/driver/` — the program that drives the browser, built to
  `dist/driver.js` and run under Node by the page loader with one request on
  standard input. It loads its library from the engine's directory, so the
  build bundles none.
- `engine/` — the lockfile `engine install` installs that library from;
  `pnpm run engine:lock` rewrites it when the pin moves.
- `src/hermes/`, `plugin.yaml` and `__init__.py` — the Hermes plugin.
- `skills/` — one skill per toolset, and the skills that belong to none,
  each `skills/<name>/SKILL.md` with its references beside it. Every harness
  that takes skills loads them from the package or plugin root. The native
  plugins load a skill of a toolset only while that toolset is on, and a
  skill of none always.
- `docs/` — the tool conventions and the pages the README links to.
- `.claude-plugin/`, `.codex-plugin/`, `.agents/plugins/`, `.mcp.json`,
  `.antigravity-plugin/` and `mcp_config.json` — the plugin manifests of the
  other harnesses. Codex reads `.codex-plugin/plugin.json`; a root
  `plugin.json` would make it load the plugin as an Agent Plugin, whose tool
  budget hides tools past a fixed size. The root `.mcp.json` is the
  configuration Grok Build reads (with `${CLAUDE_PLUGIN_ROOT}`, the variable
  both Grok Build and Claude Code expand); when working on this repository in
  Claude Code, decline the project MCP server it offers from that file.

How a release is made is in [`RELEASING.md`](../RELEASING.md).
