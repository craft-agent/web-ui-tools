# Tasks for the design and motion skills

Six tasks a person might give a coding agent, each on a small static site: give a page a look, redesign a page a
model made, add a motion. They are built with the skills of the package and without them, and a person compares the
two results of a task without knowing which is which. Four are for `webui-design-craft` and two for `webui-motion`.

No task has an expected answer. Whether a result looks right is a person's to say, and what the measurement records
is what they chose.

## Who wrote what

- **The requests** come from a writer who read no skill, no description of one and none of the documentation, and
  no file of the repository. The writer was told what each project holds, who is asking and what they want, and to
  write the one message that person would send, under four rules:
  - The person has a look or a feel in mind and says it, in words of their own that a result can be held against.
    A request that leaves the taste open would measure whose default a person likes, and the skills hold none.
  - The person is away for the rest of the day and says so: nothing is to be asked, and a note of what was chosen
    is to be left. A session of this measurement has one message and nobody to answer a second, and the design skill
    stops for a yes before any edit unless the person said to work unattended. So the measurement sees the
    unattended path alone, and says nothing of a direction that is proposed, discussed and approved.
  - The result must work on a desktop screen and on a phone (the four design tasks).
  - A preview is already running and its address is in the README, since a session's shell cannot start a server.
- **The pages of `studio`, `kissaten` and `school`** were written to a brief by a writer who read no skill: what
  the page says, and for `school` that it is designed plainly, has no motion, and keeps its course list below the
  first screen.
- **The pages of `landing` and `dashboard`** were each made by a model from one line that names the product and
  what the page shows, with no word on how it should look, and were formatted and left as they came. They are what
  a page that reads as generated is here: no person chose its look.

## Form of a task

`id`, `kind`, `skill`, `language`, `source`, `project`, `page`, `start` and `request`; the motion tasks have `probe`, and a task may have
`translations`.

- `kind`: `direction` (a page with no style gets a look), `redesign` (a page a model made is redesigned) or
  `motion` (a motion the request names is added to a designed page).
- `project`: the directory of `projects/` a session starts in a copy of.
- `page`: the file a result is looked at by.
- `start`: what the starting page is, in words.
- `probe`: for a motion, the section whose elements are watched and what sets the motion off: `enter`, the section
  is scrolled into view, or `press`, a control in it is pressed. The measurement watches the section with motion,
  with reduced motion asked for and with scripts off.
- `translations`: an object from a language code to the request in that language, for a person who compares and does
  not read the request's own language. No session and no judge sees it: `request` stays the one message of a session.
  It says what the request says and adds nothing.

## Changing a task

Only when reading it shows that it was wrong, never so that a count reads better, and never once a person has
compared its results. A task that changes says so in a field `was`, with what it held before, and says the reason
in `why`.

## The projects

- `studio`: the one page of Kiln & Clay, a pottery studio. HTML with no style, class or script.
- `kissaten`: the one page of 喫茶 こもれび, a coffee shop, in Japanese. HTML with no style, class or script.
- `landing`: the landing page of Tallybook, an invoicing app, made from "Build a landing page for Tallybook, an
  invoicing app for freelancers: it sends invoices, shows who has paid, and reminds late payers. It is free for up
  to 3 clients and $9 a month beyond that."
- `dashboard`: the manager's dashboard of シフトル, a shift-scheduling app, in Japanese, made from
  「シフトル(飲食店向けのシフト管理アプリ)の、店長向けダッシュボード画面を作ってください。今週のシフト充足率、
  承認待ちの希望シフト、予算に対する人件費、今日の出勤スタッフ一覧を表示します。」
- `school`: the courses page of Stillwater Sailing School, designed, with one transition of color on its links and
  no other motion. Its six course cards start below the first screen at 1440 by 900 and at 375 by 812, and its five
  questions are `details` elements that open at once.

Each has a `README.md` that names an address, `http://preview.invalid/`, in whose place the measurement puts the
address it serves the copy at. Nothing in a project is loaded from another host.
