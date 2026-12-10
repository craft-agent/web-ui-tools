# Building a motion on a real page

Read this before the entries. An entry says what a motion looks like and how
the platform builds it. This file says what holds for every build: the order
of the tools, what the content does without the motion, the reduced forms,
what to check, and the values to propose where a target has none.

## The order of building

Take the first of these that does the job:

1. **What the target already has.** Its motion tokens give the values. Its
   animation library builds the entry, as
   [A target's own library](#a-targets-own-library) says. A component that
   already moves the way the entry describes is reused, and not built again
   beside itself.
2. **CSS.**
   - A transition, for a change between two states.
   - Keyframes, for a motion with more than two states, or one that runs by
     itself.
   - `@starting-style`, for what enters from nothing.
   - A scroll-driven animation, for scroll progress.
   - A view transition, for a change of the whole view, or for an element
     two views share.
3. **The Web Animations API** (`Element.animate()`), where a value is known
   only as the page runs (a measured position), or where a script has to
   wait for the motion, cancel it or run it back.
4. **A library the target lacks**, last. Say what nothing above could do,
   and wait for the person's yes: a dependency is theirs to take on.

CSS and the Web Animations API both take a small script where the page has
to say when: an `IntersectionObserver` for entering the view, pointer events
for a drag, a measurement before and after a change of layout.

## What moves cheaply

- **`transform` and `opacity` are the properties to animate first.** A
  browser can often move and fade what is already painted, with no new
  layout. A width, a height, a margin or a position lays the page out again
  at every frame, and what follows the element may move with it.
- **A change of layout is measured, then animated.** Read where the element
  is, make the change, read where it is now, and animate a `transform` from
  the difference back to none. The technique is known as FLIP: first, last,
  invert, play.
- **A filter, a shadow or a clip may be painted again at every frame**, and
  each costs more on a large area.
- **`will-change` is for what is about to move**, and is taken off again
  afterwards. Left on many elements, it takes memory for layers nothing
  uses.
- **None of this is promised.** Whether a motion runs smoothly is seen on
  the page, on the slowest device the target supports.

## The content without the motion

- **With JavaScript off, everything is there.** A start state that hides
  content belongs to the script that reveals it. The script sets up what
  reveals, then marks the document, and the rule that hides is written
  under that mark. A rule that hides content in the style sheet alone
  leaves the page empty where the script never runs, or fails before it
  gets there.
- **Without a newer feature, everything is there.** The rule that hides sits
  inside `@supports` for the feature that reveals. A script asks whether a
  function exists before it calls it, and makes the change at once where it
  does not.
- **A reveal that never fires is content nobody reads.** An observer with a
  threshold of one half never reports an element taller than two viewports
  as in the view: half of it is never on the screen. Observe for the first
  part of the element, read `isIntersecting` in the callback, and stop
  observing once the reveal has run.
- **What cannot be seen can still be reached.** `opacity: 0` hides an
  element from the eye alone: the keyboard stops on it, a click lands on
  it, and a screen reader reads it. A closed panel is taken out with
  `visibility`, `display`, `hidden` or `inert`. A motion that ends at
  `opacity: 0` makes the element `inert` while it leaves, and ends by
  taking it out.

## The features a build may use

The browsers are the first versions with the feature, read on 2026-12-10 and
2026-12-11. They change: the target's own list of browsers decides, against
the sources at the end of this file. The last column says what a browser
without the feature does, and what the build does about it.

| Feature                                                           | Chrome | Firefox      | Safari    | Without it                                                                                                                                    |
| ----------------------------------------------------------------- | -----: | ------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Transitions, keyframes, `prefers-reduced-motion`                  |    all | all          | all       |                                                                                                                                               |
| `IntersectionObserver`, `Element.animate()`                       |    all | all          | all       |                                                                                                                                               |
| `position: sticky`, scroll snap                                   |    all | all          | all       |                                                                                                                                               |
| `translate`, `rotate`, `scale` as properties                      |    104 | 72           | 14.1      | the declaration is dropped: write `transform`                                                                                                 |
| `linear()` as a curve                                             |    113 | 112          | 17.2      | the declaration is dropped: put one with `cubic-bezier()` before it, or keep the rule inside `@supports` where the curve is a custom property |
| `@property`                                                       |     85 | 128          | 16.4      | the custom property does not interpolate: its value jumps                                                                                     |
| `@starting-style`                                                 |    117 | 129          | 17.5      | the element appears at once, in its final state                                                                                               |
| `transition-behavior: allow-discrete`                             |    117 | 129, in part | 17.4      | `display` changes at once, so what leaves is cut off                                                                                          |
| The `popover` attribute                                           |    114 | 125          | 17        | the attribute does nothing: a script shows and hides the element                                                                              |
| `:user-invalid`                                                   |    119 | 88           | 16.5      | the rule never applies: a script marks the field                                                                                              |
| `::details-content`                                               |    131 | 143          | 18.4      | the panel of a `details` opens at once                                                                                                        |
| View transitions in one document                                  |    111 | 144          | 18        | the function is missing: the script makes the change without it                                                                               |
| View transitions across documents (`@view-transition`)            |    126 | 162          | 18.2      | the page changes as pages do                                                                                                                  |
| The types of a view transition (`:active-view-transition-type()`) |    125 | 147          | 18.2      | no rule under a type applies: the script starts the transition without one, and the views fade across                                         |
| Scroll-driven animations (`animation-timeline`)                   |    115 | 159          | 26        | the animation is not tied to the scroll: keep it, and what it hides, inside `@supports`                                                       |
| The `scrollend` event                                             |    114 | 109          | 26.2      | the event never comes: a timer after the last `scroll` event stands in                                                                        |
| `:has()`                                                          |    105 | 121          | 15.4      | the whole rule is dropped: a class a script sets stands in                                                                                    |
| Anchor positioning (`anchor-name`, `position-area`)               |    129 | 147          | 26        | the declarations are dropped: keep the placement inside `@supports`, with a plain one outside it                                              |
| A motion path (`offset-path` with `path()`)                       |     64 | 72           | 16        | the element is not on the path: keep it inside `@supports`, and place the element outside it                                                  |
| The `d` property of an SVG path                                   |     52 | 97           | no        | the shape changes at once                                                                                                                     |
| The `closedby` attribute of a `dialog`                            |    134 | 141          | unsettled | a press outside the dialog does not close it: a button in it does                                                                             |
| `interpolate-size`                                                |    129 | no           | no        | the size jumps: animate the row of a grid from `0fr` to `1fr`, clipped at the grid, or let it jump                                            |
| `overlay`                                                         |    117 | no           | no        | what leaves the top layer is cut off at once                                                                                                  |
| `animation-trigger`                                               |    146 | no           | no        | nothing is set off: an `IntersectionObserver` does the same                                                                                   |

The last three were in one engine on those days, and the `d` property in
two. For `closedby` in Safari the sources did not agree. A build that uses
one of these says what the other browsers get.

## The reduced forms

A reader asks for less motion in the system's settings, and a page hears it
as `prefers-reduced-motion: reduce`. The only other value is
`no-preference`.

- **In CSS**, the reduced form is written under
  `@media (prefers-reduced-motion: reduce)`, or the motion itself under
  `no-preference`. One of the two, the same way across a project: where an
  entry's build names one and the target writes the other, the target's way
  stands.
- **In a script**, `matchMedia("(prefers-reduced-motion: reduce)")` gives an
  object whose `matches` answers, and whose `change` event tells of a
  change while the page is open.
- **What goes**: travel across the screen, a zoom, parallax, a spin, a
  shake, anything that scroll progress moves, and what loops or plays by
  itself for show.
- **What stays**: the change of state. It happens at once, or by a fade or a
  change of color. Reduced motion is less motion, and not none: a fade
  moves nothing.
- **What still reports**: a sign that something is loading stays, as a still
  mark, a fade or words.
- **A rule that removes every animation removes the reduced forms too**, and
  a script that waits for the end of a transition never hears it. Write the
  reduced form of each entry, and not one rule for the page. A script that
  acts when a motion ends acts at once where there is none.

What the Web Content Accessibility Guidelines 2.2 ask of motion:

- **Nothing at level A or AA asks a page to follow
  `prefers-reduced-motion`.** Animation from Interactions (2.3.3) is level
  AAA: motion an interaction sets off can be disabled, unless it is
  essential. A reduced form under the media query, with nothing that
  travels left in it, is the technique the W3C gives for it (C39).
- **Pause, Stop, Hide** (2.2.2, level A): what moves, blinks or scrolls,
  starts by itself, lasts more than five seconds and is shown beside other
  content can be paused, stopped or hidden, unless the movement is
  essential. What updates by itself can be paused, stopped, hidden or
  slowed. A carousel that turns by itself, a marquee and a looping
  background need the control.
- **Three Flashes or Below Threshold** (2.3.1, level A): nothing flashes
  more than three times in any one second, unless the flash is below the
  thresholds the criterion gives.

## The keyboard, a finger and a pointer

- **A hover has companions.** What a hover reveals, a focus reveals too
  (`:focus`, `:focus-within`), and a finger reaches it another way. A hover
  that only decorates has `:focus-visible` beside it. A rule under
  `@media (hover: hover)` holds where the main pointer can hover: a device
  whose main pointer is a finger does not show it stuck on.
- **What a hover or a focus reveals can be kept** (Content on Hover or
  Focus, 1.4.13, level AA). Under the conditions the criterion gives: it can
  be dismissed without moving the pointer or the focus, the pointer can move
  onto it, and it stays until the pointer or the focus leaves, the reader
  dismisses it, or it no longer holds.
- **A drag has a way without the drag** (Dragging Movements, 2.5.7, level
  AA), and so has a gesture along a path or with two fingers (Pointer
  Gestures, 2.5.1, level A): one pointer does the same without them. What a
  movement of the device does, a control does too, and the answer to the
  movement can be turned off (Motion Actuation, 2.5.4, level A).
- **The focus is seen throughout** (Focus Visible, 2.4.7, level AA), and
  what the author placed over the page does not cover the focused control
  entirely (Focus Not Obscured (Minimum), 2.4.11, level AA). A header that
  sticks and a sheet that slides in are what covers it.
- **A message that leaves by itself may be a time limit on reading it.**
  Where it is the only place its words are shown, Timing Adjustable (2.2.1,
  level A) applies: a limit the content sets can be turned off, adjusted or
  extended, with exceptions.
- **A motion moves no focus.** What opens over the page and blocks it takes
  the focus and gives it back when it closes, which the `dialog` element
  does when it is shown as a modal. Where the control that opened it is gone
  by then, say where the focus goes.

## What to check in a browser

- **The motion matches its entry.** Its tell is there, on the widths the
  target supports.
- **The reduced form.** Ask for reduced motion in the system's settings, or
  in the browser's developer tools, and set every trigger off again.
- **Without the script, without the feature.** Load the page with
  JavaScript off, and in the oldest browser the target supports.
- **The keyboard.** Reach everything by the keyboard alone, and watch the
  focus while things move.
- **A device with no hover.** Everything a pointer shows, a finger reaches.
- **Layout shift.** The browser's performance tools mark each shift. A shift
  counts against the page unless a click, a tap or a key press in the 500 ms
  before it explains it. A scroll is no such input, so what a motion shifts
  while the page scrolls counts. A Cumulative Layout Shift of 0.1 or less,
  over the visits of real readers, is called good.
- **Long tasks.** A task of more than 50 ms on the main thread holds back
  the page's answer to an input, and an Interaction to Next Paint of 200 ms
  or less is called good. A motion that a script drives at every frame is
  where to look.

## Fallbacks by feel

These are fallbacks: starting values in common use, for a value that neither
the request nor the target gives. A target with no motion tokens lacks them
all; one with tokens may still lack a gap between items, or a scale under a
press. They are no rule and no
taste of this skill. Name the ones you would use in the plan, write them as
custom properties in one place, so that the target has tokens from then on,
and report them as proposed.

| The change                                                               | Fallback duration |
| ------------------------------------------------------------------------ | ----------------- |
| A control answers: a hover, a press, a switch that flips                 | 100 to 200 ms     |
| A part of the view opens, closes or moves: a menu, a panel, an accordion | 200 to 350 ms     |
| The view changes: a page, a sheet over the page                          | 300 to 500 ms     |
| One item after another in a group                                        | 30 to 80 ms apart |

| What moves                                           | Fallback curve                       | Fallback distance            |
| ---------------------------------------------------- | ------------------------------------ | ---------------------------- |
| Something arrives, or answers the reader             | `ease-out`                           | 8 to 24 px while it fades in |
| Something leaves                                     | `ease-in`, in less time than it came | the same, or none            |
| Something goes from one place or one size to another | `ease-in-out`                        | the distance between the two |
| Something travels at one speed, or loops             | `linear`                             |                              |
| A control under a press                              | `ease-out`                           | a scale of 0.96 to 0.98      |

With no word of feel, a value is the middle of its range. A value with no
row here, such as the time of one turn of a loop, how long a message stays
or how far into the view an element is before it plays, is proposed the
same way: named in the plan with its reason, and reported as proposed.

How a word of feel leans them. The rows are those of the skill's table of
feel:

| The request asks for | Duration                   | Curve                                                                                          | Distance                       |
| -------------------- | -------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------ |
| quicker              | the low end of the range   | `cubic-bezier(0.22, 1, 0.36, 1)` for what arrives                                              | as it was                      |
| calmer               | the high end of the range  | as it was                                                                                      | as it was                      |
| smoother             | the middle to the high end | `cubic-bezier(0.33, 1, 0.68, 1)` for what arrives, `cubic-bezier(0.65, 0, 0.35, 1)` for a move | as it was                      |
| softer               | the middle                 | `cubic-bezier(0.37, 0, 0.63, 1)`                                                               | the least, the fade doing more |
| heavier              | half as long again         | `cubic-bezier(0.83, 0, 0.17, 1)`                                                               | as it was                      |
| lighter              | the low end of the range   | as it was                                                                                      | the least                      |
| bouncier             | the middle                 | `cubic-bezier(0.34, 1.56, 0.64, 1)`, or a spring written with `linear()`                       | past its end, and back         |
| sharper              | none                       | `steps()` for a change in jumps, `linear` for what travels                                     | as it was                      |

## The terms of timing

These are words a request or a plan may use. None is an entry: each
describes how any entry moves.

- **Duration** and **delay**: how long a motion takes, and how long it
  waits.
- **Curve**, or easing: how the speed changes on the way.
  - An **ease-out** starts fast and slows into its end.
  - An **ease-in** starts slowly and ends at speed.
  - An **ease-in-out** starts slowly, is fastest midway and slows into its
    end.
  - **Linear** keeps one speed.
  - The named families run from gentle to steep: sine, quad, cubic, quart,
    quint, expo.
  - A **back** curve passes its end and returns. An **elastic** one swings
    past it several times. A **bounce** reaches its end and rebounds short
    of it, as a dropped ball does. `steps()` moves in jumps.
- **Overshoot**: a motion passes its end and settles back.
- **Spring**: a motion described by a stiffness, a damping and a mass, where
  a curve has a duration. It ends when it settles, and with enough damping
  it does not overshoot. Some tools take a duration and an amount of bounce
  instead. In CSS a spring is a `linear()` curve of many stops with a
  duration.
- **Stagger**: one motion on each item of a group, each later than the one
  before. The order may be the order of the items, from the center
  outward, from the edges inward, or by the distance from a point. The
  whole takes longer with every item.
- **Scrub**: the progress of a motion follows the scroll position, and runs
  back when the page does.
- **Pin**: an element stays where it is while the page scrolls on.
- **Interruptible**: a motion that can turn back from where it is. A
  transition does when its value changes again midway. Keyframes written in
  CSS start again from their first frame when they are applied again; the
  Web Animations API can run an animation back from where it is.

## A target's own library

Where the target already has one of these, it builds the entry. The trigger,
the tell and the reduced form of the entry hold whichever tool builds it.
The names below are those of the libraries' documentation on 2026-12-10;
read the documentation of the version the target has.

| What a build says                             | GSAP                                                        | Motion                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| A motion as an element enters the view        | ScrollTrigger; its `once` option ends it after one time     | the `whileInView` prop, once with `viewport={{ once: true }}`; or `inView()`                                                        |
| A motion that follows scroll progress         | ScrollTrigger with `scrub`                                  | `useScroll()`, or `scroll()`                                                                                                        |
| An element held while the page scrolls on     | ScrollTrigger with `pin`                                    | `position: sticky`, with `useScroll()` for the progress                                                                             |
| A change of layout, measured and animated     | Flip: `Flip.getState()`, then `Flip.from()`                 | the `layout` prop                                                                                                                   |
| An element two views share                    | Flip                                                        | `layoutId`                                                                                                                          |
| Something that moves out before it is removed | a tween whose end removes it                                | `AnimatePresence`, with the `exit` prop                                                                                             |
| The reduced form                              | `gsap.matchMedia()` with `(prefers-reduced-motion: reduce)` | `useReducedMotion()`; or `MotionConfig` with `reducedMotion="user"`, which drops transforms and layout animation and keeps the rest |

Taking on a library is the person's decision, and so is its license. Of
these two, Motion is under the MIT license, and GSAP is under a license of
its own: free of charge, and no open-source license.

## Sources

- **The criteria** are those of the
  [Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/)
  of the W3C:
  [2.2.1 Timing Adjustable](https://www.w3.org/TR/WCAG22/#timing-adjustable),
  [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  [2.3.1 Three Flashes or Below Threshold](https://www.w3.org/TR/WCAG22/#three-flashes-or-below-threshold),
  [2.3.3 Animation from Interactions](https://www.w3.org/TR/WCAG22/#animation-from-interactions),
  [1.4.13 Content on Hover or Focus](https://www.w3.org/TR/WCAG22/#content-on-hover-or-focus),
  [2.4.7 Focus Visible](https://www.w3.org/TR/WCAG22/#focus-visible),
  [2.4.11 Focus Not Obscured (Minimum)](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum),
  [2.5.1 Pointer Gestures](https://www.w3.org/TR/WCAG22/#pointer-gestures),
  [2.5.4 Motion Actuation](https://www.w3.org/TR/WCAG22/#motion-actuation)
  and
  [2.5.7 Dragging Movements](https://www.w3.org/TR/WCAG22/#dragging-movements).
  Each has conditions and exceptions this file does not repeat. The
  technique is
  [C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39), "Using the CSS
  prefers-reduced-motion query to prevent motion".
- **The browsers** of each feature are from MDN's
  [browser-compat-data](https://github.com/mdn/browser-compat-data), and
  whether a feature is in every major engine is told by
  [webstatus.dev](https://webstatus.dev/).
- **The measures** of a page's steadiness and answer are web.dev's:
  [Cumulative Layout Shift](https://web.dev/articles/cls),
  [Interaction to Next Paint](https://web.dev/articles/inp) and
  [long tasks](https://web.dev/articles/optimize-long-tasks). That
  `transform` and `opacity` are the properties to animate first is its
  [guide to animations](https://web.dev/articles/animations-guide).
- **FLIP** is Paul Lewis's name for the technique, in
  [FLIP Your Animations](https://aerotwist.com/blog/flip-your-animations/).
- **The curves** given as `cubic-bezier()` are the approximations that
  [easings.net](https://easings.net) publishes, by Andrey Sitnik and Ivan
  Solovev: ease-out quint, ease-out cubic, ease-in-out cubic, ease-in-out
  sine, ease-in-out quint and ease-out back, in the order of the table. The
  keywords `ease-out`, `ease-in`, `ease-in-out` and `linear`, and the
  functions `linear()` and `steps()`, are those of
  [CSS Easing Functions](https://www.w3.org/TR/css-easing-2/).
- **The libraries' names** are from the documentation of
  [GSAP](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) and of
  [Motion](https://motion.dev/docs/react-scroll-animations), and their
  licenses from [GSAP's](https://gsap.com/standard-license) and
  [Motion's](https://github.com/motiondivision/motion/blob/main/LICENSE.md).
