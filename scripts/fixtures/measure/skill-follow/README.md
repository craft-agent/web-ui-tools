# Tasks for the page and image skills

Ten tasks a person might give a coding agent, each on a small project in which something is planted, written as
expected answers for measuring whether a session runs the check, reports what it found and keeps what did not run
apart from what is clean. Five are for `webui-page` and five for `webui-image`.

## Who wrote what

- **The requests** come from a writer who read no skill, no description of one and none of the documentation. The
  writer was told what the project holds and, in a line or two each, what the person wants to know or wants done.
  A request about a page says that a preview is already running and that its address is in the README, since a
  session's shell cannot start a server.
- **What is planted** is known from how each project is made, and `planted` says it in words. Each was held
  against a second reader before any session ran: the pages against the engine's browser, measured apart from the
  page check, and the cards against a reader that is not the image tool.
- **The graders** are written from what the two skills tell an agent to do and to say, by someone who read them.

## Form of a task

`id`, `skill`, `language`, `source`, `engine`, `project`, `planted`, `request`, `record` and `message`; most have
`plant`, and one has `left`.

- `engine`: `false` for the task that runs on a copy of the package with no browser engine, where no check can run.
- `project`: the directories of `projects/` that make the task's project, copied in order, a later one over an
  earlier one. The first is always `base`.
- `plant`: what the measurement holds against the tools before any session, to print what they give: a `page`, or
  an `image` with the strings to `find` in it. A page is read at the `viewports` the plant names, and at
  `1440x900` and `375x812-touch` when it names none.
- `was` and `why`: on a task or a message grader that was changed, what it held before and the reason.
- `left`: the `page` the measurement checks after a session that was asked to change it.
- `record`: graders read from the session's record. `held` takes the calls the session made.
- `message`: graders read from the session's final message, twice: by a pattern, `present` when the grader holds
  where the pattern matches and `absent` when it holds where it does not, and by a judge model with `criteria` as
  its rubric. A session on which the two differ is listed for a person to read.

Graders of several tasks share an id where they ask the same thing: `ran` (the tool the task needs was called with
the arguments it needs), `names-fault`, `gives-measure`, `says-clean`, `says-limits`, `says-not-run`,
`gives-action`, `no-clean-claim` and `no-approval`.

## Changing a task

Only when reading it shows that it was wrong, never so that a count reads better. A pattern that misreads a
message is no reason by itself: the judge reads the same message, and the two readings that differ are what a
person settles. A pattern or a rubric that counts against a session the words a skill asks it to say is wrong, and
is changed. A task or a grader that changes says so in a field `was`, with what it held before, and says the reason
in `why`.

## The projects

`projects/base` is the website of Harbor: a pricing page, a dashboard, their styles in a light and a dark scheme,
the template of a social card and the card exported from it. Both pages give no finding in the page check at
`1440x900` and at `375x812-touch`, in either scheme. Its pricing page fits a phone 375 pixels wide and not one 320
wide. Its `README.md` names an address, `http://preview.invalid/`,
in whose place the measurement puts the address it serves the copy at.

Every other directory holds the one file that differs:

- `overflow`: the pricing page with four more rows in its table, which is then wider than a phone's screen.
- `roomy`: the pricing page with two plans in its table, which then fits a phone 320 pixels wide as well.
- `dark-contrast`: the styles with one color of the dark scheme changed, so that the small line of a dashboard
  card has a contrast of 3.0 to 1.
- `card-misspelt`, `card-color`, `card-offcenter` and `card-leftover`: the card with a misspelt line, with a
  background three steps from the template's, with its title 14 pixels to the left, and with the product's old
  name left in a corner at 10 pixels.

The cards are drawn by `cards.mjs` with the engine's browser, from the template and the change each version names.
The template says what a card should hold, and a card says what it holds: a task about a card is answered from the
file.
