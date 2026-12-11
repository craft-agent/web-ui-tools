---
name: webui-motion
description: 'Use when motion on a real web page or app is to be named or built: finding the name of what a request describes ("make the cards come in one after another", "pin this section while it plays", "animate the page change", "make it feel snappier", スタッガー, パララックス, スクロールで出てくる動き, ふわっと表示して, ぬるっと動かして, 弾む感じに, もっと重く, アコーディオンを滑らかに, ページ遷移をアニメーションで), choosing what sets it off (load, entering the view, scroll progress, hover, focus, press, drag, a change of state or of route), building it with what the target already has before CSS, the Web Animations API or a new library, and giving it its form under prefers-reduced-motion. A dictionary of named motions, each with a Japanese alias, its trigger, what it looks like, what tells it from its neighbors, its build and its reduced form; never a rulebook. The request and the target decide what moves, for how long and along which curve. Not for choosing a visual direction, checking what a page renders, measuring an image, or recording a page to video.'
---

# Naming and building motion on a web page

A request for motion comes in loose words: "make it pop", "bring the cards in
nicely", ぬるっと動かして. This skill gives each motion one name, so that a plan
can say "a stagger as the list enters the view" and whoever builds it knows
what a reader should see, what sets it off and what is left of it for a
reader who asked for less motion.

## What this skill is

- **A dictionary, never a rulebook.** An entry names a motion, says what it
  looks like and how it is built. No entry says that a page should move, how
  much, or how often, and the skill keeps no list of motions to avoid.
- **It adds no motion of its own.** The request decides what moves. Where a
  request leaves it open ("make it feel alive"), propose the entries by name
  and wait for a yes. Where the look of a screen is being decided, the
  motion pass of `webui-design-craft` says what moves and why, and this
  skill says what it is called and how it is built.
- **A more exact name always wins.** Where the person or the target already
  has a word for a motion, use that word.

## Whose values decide

A motion has values: how long it lasts, along which curve, over what
distance. This skill holds none of its own. Each is settled by the first of
these that speaks to it:

1. **The request**: what the person asked for, here or in the project's own
   instructions.
2. **The target's motion tokens and libraries**: the durations and curves it
   defines, the animation library it already has, and the components that
   already move.
3. **The package's settings**: the viewports a check covers. They settle
   where a motion must hold, and nothing of how it moves.
4. **What the interface already does consistently**: the time every menu
   takes, the curve every panel follows.

Where none of them gives a value:

- **On a target with no design system, where the request chose a style
  profile** such as the `quiet` profile of `webui-design-craft`, the
  profile's motion values fill the gap. A profile is never applied to a
  target that has a design system.
- **Otherwise, propose a value** from the table of fallbacks in
  [references/building.md](references/building.md#fallbacks-by-feel). Name
  it in the plan, before anything is built, and say in the report that it
  was proposed. Never take a number from an example for a rule.

## Finding an entry

### By what sets it off

Every entry has one or more triggers, out of ten:

| Trigger           | What happens on the page                                             |
| ----------------- | -------------------------------------------------------------------- |
| load              | the page or a view has just been shown                               |
| entering the view | an element scrolls into the viewport, once or each time              |
| scroll progress   | the scroll position itself drives the motion, forward and back       |
| hover             | a pointer rests over an element; a finger has no such state          |
| focus             | the focus arrives on an element                                      |
| press             | a click, a tap, or the key that activates a control                  |
| drag              | a pointer moves while it is held down: a swipe, a pull, a reorder    |
| change of state   | something in the interface changes: an item is added, a request ends |
| change of route   | the reader goes to another view or page                              |
| time              | a loop or a timer runs, with nothing done by the reader              |

The entries are in six references, by trigger or by what moves:

| What sets it off, or what moves                                               | Reference                                            |
| ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| Scrolling: entering the view, scroll progress                                 | [references/scroll.md](references/scroll.md)         |
| A change of state, or time: something enters, leaves, opens, loads or reports | [references/state.md](references/state.md)           |
| The pointer or the keyboard on one control: hover, focus, press, drag         | [references/input.md](references/input.md)           |
| Going somewhere: a change of route or of view, what opens over the page       | [references/navigation.md](references/navigation.md) |
| Text is what moves, whatever sets it off                                      | [references/text.md](references/text.md)             |
| A chart, a number or a drawn path is what moves, whatever sets it off         | [references/data.md](references/data.md)             |

An entry is filed once. A heading that plays as the page loads is an entry
of text; the same heading revealed as its section arrives is one of
scrolling, applied to a heading. Load has no file of its own: what plays as
a page is first shown is an entry of the file that holds its motion, such as
a **fade slide**, a **stagger** or a **text reveal**. Read each file the
request touches, and combine entries: "the cards bounce in one after another" is a stagger as the
list enters the view, with an overshoot on each card, which passes its place
and settles back.

### By a word

Each entry carries a Japanese alias after its name, in full-width
parentheses. Either name finds the entry. Where two entries could answer one
word, choose by what each looks like, and write the name you chose.

The names, by the file that holds each. A name in bold inside an entry is
another entry, and this list says where it is:

- [scroll.md](references/scroll.md): scroll reveal, stagger, clip-path
  reveal, blur-in reveal, background color transition, parallax, scale on
  scroll, scroll progress bar, shrinking header, header shadow,
  hide-on-scroll header, scrollspy, back-to-top button, sticky, stacking
  cards, pin + scrub, horizontal scroll, scrollytelling, scroll snap, smooth
  scroll, scroll hint.
- [state.md](references/state.md): fade slide, pop scale, overshoot,
  crossfade, image fade-in, accordion, chevron turn, list slide stack, list
  trim collapse, FLIP reorder, highlight fade, badge pop, attention bounce,
  copy feedback, error shake, inline validation, toast, skeleton shimmer,
  spinner, progress bar, indeterminate progress bar, circular progress, step
  progress, loading to success, typing indicator, pulse ring.
- [input.md](references/input.md): hover lift, hover zoom, sliding
  underline, nudge, focus ring, floating label, magnetic button, pointer
  tilt, star rating, button press, click ripple, switch, check draw, tab
  indicator, heart like, card flip, hold to confirm, swipe dismiss.
- [navigation.md](references/navigation.md): view crossfade, shared element,
  route slide, circular view transition, route progress bar, modal dialog,
  modal morph, sidebar reveal, bottom sheet, popover, dropdown origin
  reveal, tooltip, icon morph, sidebar collapse, carousel.
- [text.md](references/text.md): text reveal, line rise, typewriter,
  scramble, word swap slot, marquee, gradient sweep text, marker highlight,
  text fill on scroll, variable font hover.
- [data.md](references/data.md): count-up, number ticker, staggered bar
  chart, chart draw, donut segment draw, chart update, gauge, series
  highlight, svg stroke draw, svg path morph, motion path.

### By feel

A word of feel in a request names no motion. It says which way the values
of a motion lean:

| The request asks for | In words such as                             | What it asks to change                                                   |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| quicker              | snappy, crisp, きびきび, シュッと, サクサク  | less time, and a start at speed                                          |
| calmer               | relaxed, unhurried, ゆったり, 落ち着いた     | more time, and nothing else                                              |
| smoother             | fluid, seamless, なめらか, ぬるっと          | a long slowing into the end, with time for it; no overshoot and no steps |
| softer               | gentle, subtle, やわらかい, ふわっと, そっと | less distance, and more of the change carried by a fade                  |
| heavier              | weighty, solid, 重い, どっしり, 重厚に       | more time, a slow start, no overshoot                                    |
| lighter              | light, airy, 軽く, 軽快に, 軽やかに          | less time and less distance                                              |
| bouncier             | springy, playful, 弾む, ぽよんと, バウンド   | an overshoot that settles                                                |
| sharper              | mechanical, digital, カチッと, パキッと      | a change at once or in steps, and one speed where something travels      |

A word that names neither a motion nor a lean, such as "alive", "modern" or
いい感じに, leaves the request open: propose entries by name, and wait.

Two words of feel in one request each lean what the other leaves alone: of
"smooth but snappy", one leans the curve and the other the time. Where both
lean one value opposite ways, the plan says which it took.

A feel changes values and never the entry: a stagger is a stagger at any
speed. On a target with motion tokens, a feel chooses among its tokens. On
one with none, the same rows in the table of fallbacks say what to propose.

## The parts of an entry

Read [references/building.md](references/building.md) once, before the
entries: it says what holds for every build.

```md
- **name**（別名）. What a reader sees, in a sentence or two.
  - Trigger: one or more of the ten.
  - Tell: the detail that makes it read as itself, and how it differs from
    the entry it is most often taken for.
  - Build: how the platform builds it, and what the content does where
    JavaScript or a newer feature is missing.
  - Reduced: what a reader who asked for reduced motion gets in its place.
```

- **The build is the form for a target with no library.** A target's own
  library builds the same entry: the trigger, the tell and the reduced form
  hold, and
  [references/building.md](references/building.md#a-targets-own-library)
  says what each mechanism is called there.
- **A build holds no number.** It names the mechanism, and a duration, a
  curve or a distance in it is the target's token.
- **Every build was run in a browser before it was written down**, in one
  engine. The browsers a feature needs are in
  [references/building.md](references/building.md#the-features-a-build-may-use),
  and the target's own list of browsers decides.

## From a request to a motion

1. **Read the target.** Find its motion tokens, the animation library among
   its dependencies, how its components already move, and the browsers it
   supports. Where a project states none of this, ask where the answer
   changes what is built, and otherwise report the gap.
2. **Name what was asked.** Map the person's words to entries, and write the
   names into the plan, each with its trigger. A name is something a person
   can say yes to, or correct, before anything is built. A request that says
   what should move is built once it is named, and one that leaves it open
   waits for the yes.
3. **Settle the values**, in the order above. Where the target has several
   tokens and the request has no word of feel, an entry takes the token the
   target already uses for a change of the same kind, and the plan says
   which. A value you propose goes into the same plan.
4. **Build**, in the order of
   [references/building.md](references/building.md#the-order-of-building):
   what the target already has, then CSS, then the Web Animations API. A
   library the target lacks comes last, and only with the person's yes.
5. **Give it its reduced form.** Every entry has one, and it ships in the
   same change. Where an entry allows two, at once or by a fade, take the
   one the target's own components already have.
6. **Check it in a browser.**
7. **Report.**

## What every build keeps

- **The content is there without the motion.** With JavaScript off, and in a
  browser without the newer CSS, everything can still be read and used. A
  start state that hides content is applied only once what reveals it is
  set up.
- **The reduced form.** Under `prefers-reduced-motion: reduce`, nothing
  travels, zooms or loops for show. A state still changes, at once or by a
  fade.
- **The keyboard.** Whatever a pointer can set off, the keyboard can, and
  its focus stays visible while things move.
- **Touch.** What a hover reveals, a finger can reach another way.
- **A steady page.** Nothing moves the layout under the reader unless their
  own press asked for it, as a panel that opens does, and a motion does not
  hold back the page's answer to an input.

Each is said in full, with what the standards ask, in
[references/building.md](references/building.md).

## Checking in a browser

- **With `webui_page_read`**, run `check` on the pages that changed. Every
  load asks the page for reduced motion, so the report is about the reduced
  form: content that overflows, a focus stop with no visible indicator, an
  error a script threw. Add a viewport with `-touch`, which loads the page
  as a device with no hover does.
- **With `webui_screenshot_create`**, save the pages and look at them. The
  loader scrolls down the page before the picture, and the picture shows
  the reduced form with every animation at its end. A block that a motion
  reveals and that is missing from it is a place to look at in a browser:
  the reduced form may leave it hidden. A long page is scrolled only so
  far, and a picture is cut at a height its result names.
- **By looking, in a browser**, for what no tool here sees. A script that
  drives a browser and reads what the page computes at every frame is a way
  of looking:
  - the motion matches its entry: its tell is there;
  - with reduced motion asked for, each trigger gives the reduced form;
  - with JavaScript off, the content is there;
  - the keyboard reaches everything, and its focus is seen throughout;
  - the browser's performance tools show no shift of layout and no long
    task while it runs.
- **Where a tool is missing**, do the rest, and report each of these that
  was not done.

A check finds what broke. Whether the motion is right for the page is the
person's to say.

## The report

- The entries used, by name, each with its trigger and where it is on the
  page.
- How each was built: with the target's library, with CSS or with the Web
  Animations API, and any feature that needs a recent browser.
- Each value and where it came from: the request, the target's token, a
  profile the request chose, or a fallback this skill proposed.
- The reduced form of each.
- What changed beside the motion: the markup an entry needed, a role, what
  now works without the script.
- What was checked and how, and what was not: a browser that was not run, a
  device that was not tried.
