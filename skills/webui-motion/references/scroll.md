# Motion set off by scrolling

The entries a reader's scrolling sets off. Read
[building.md](building.md) first: it holds for every build here.

A motion is tied to scrolling in one of three ways, and the first thing to
settle is which:

- **Once, on entering the view.** The motion starts when an element comes
  into the viewport, runs on its own clock, and does not run back.
- **By scroll progress.** The scroll position is the clock: the motion goes
  forward as the page goes down and back as it goes up. This is a scrub.
- **Held, while a sequence plays.** A section stays in place for a stretch
  of scrolling, and the scroll plays what is inside it. This is a pin.

What holds for all of them:

- **The scroll stays the reader's.** No entry here changes how far a turn of
  the wheel or a swipe moves the page, and none stops the page from
  scrolling.
- **The keyboard scrolls too.** Whatever the wheel sets off, the arrow keys
  and the space bar set off, since they scroll the same scroller.
- **A hidden start state is armed by the script that ends it**, as the
  building guide says. Where an entry says "armed", it means that rule.

## Entering the view

- **scroll reveal**（スクロールリビール）. A block that was not there fades in,
  with a short rise, as the page brings it into view. It plays once and
  stays.
  - Trigger: entering the view.
  - Tell: once it starts it runs on its own clock, and it does not run back
    when the page scrolls up. With a sideways travel it is called a
    slide-in（スライドイン）. A motion that follows the scroll position is a
    scrub, as in **parallax**.
  - Build: an `IntersectionObserver` adds a class to a block the first time
    it reports the block in the view, and stops observing it. The class sets
    the end state, with a transition of `opacity` and `translate` that takes
    the target's duration, curve and distance. The start state is armed: the
    blocks are there where the script does not run.
  - Reduced: the fade with no rise, or the block is simply there.
- **stagger**（スタッガー）. The items of a group arrive one after another, each
  a moment behind the one before, so that the group reads as one wave.
  - Trigger: entering the view, load, change of state.
  - Tell: every item makes the same motion, and only its delay differs, by
    its place in the group. Items that each arrive when they themselves
    enter the view are separate reveals, and no stagger.
  - Build: one observer on the group adds a class to the group. Each item
    carries its place in a custom property, and its `transition-delay` is
    that place times the target's step. The start state is armed. What each
    item does is another entry, most often the fade and rise of a
    **scroll reveal**. The observer watches the box the items are in: a
    group with room above its items is reported before any item shows.
    Where the items stand one under another, the later ones play below the
    view, and each is better a reveal of its own.
  - Reduced: the items appear together, by a fade or at once.
- **clip-path reveal**（マスクリビール）. A picture or a block is uncovered from
  one edge, as if a cover slid off it. What is uncovered does not move.
  - Trigger: entering the view.
  - Tell: the edge of what can be seen travels, and the content stands
    still. Nothing fades and nothing rises, which is what tells it from a
    **scroll reveal**.
  - Build: a transition of `clip-path` from an `inset()` that covers the
    block from one side to one that covers nothing, when an observer adds
    the class. The start state is armed.
  - Reduced: a fade, or the block is simply there. No edge travels.
- **blur-in reveal**（ブラーイン）. A block comes into focus: blurred and faint
  at first, sharp once it has settled.
  - Trigger: entering the view.
  - Tell: it sharpens where it stands. Nothing travels.
  - Build: a transition of `filter: blur()` and `opacity`, when an observer
    adds the class. The blur is painted at every frame, so it goes on a
    heading or a small picture, and its radius is the target's. The start
    state is armed.
  - Reduced: the fade alone.
- **background color transition**（背景色の切り替え）. The ground of the page
  changes color as one section gives way to the next.
  - Trigger: entering the view.
  - Tell: the whole ground changes, at the boundary between two sections,
    and the text stays readable on it at every moment of the change.
  - Build: every section names its ground. An observer with a root margin
    that narrows the view to a line at its middle reports the section on
    that line, and a script gives its ground to the page's wrapper, which
    has a transition of `background-color` and `color`. Where the script
    does not run, each section keeps a ground of its own.
  - Reduced: the same, or at once. A change of color moves nothing.

## Following the scroll

- **parallax**（パララックス）. Layers move at different speeds as the page
  scrolls, so that a near one seems to pass a far one.
  - Trigger: scroll progress.
  - Tell: the layer's speed differs from the page's, and it runs back when
    the page does. A layer that only changes its size is a **scale on
    scroll**.
  - Build: the layer has keyframes that `translate` it along the scroll
    axis, with `animation-timeline: view()` and a linear timing, so that its
    place follows how far it has crossed the view. The layer is larger than
    its frame, and the frame clips it, so no edge shows. All of it is inside
    `@supports (animation-timeline: view())`: without it the layer stands
    still.
  - Reduced: no parallax. The layers scroll with the page.
- **scale on scroll**（スクロールで拡大縮小）. A picture or a heading grows, or
  shrinks, as the page scrolls past it.
  - Trigger: scroll progress.
  - Tell: its size follows the scroll position and runs back with it. Its
    place does not change.
  - Build: keyframes of `scale` with `animation-timeline: view()` and a
    linear timing, inside `@supports`. Its frame clips it, so that it
    neither pushes its neighbors nor makes the page wider.
  - Reduced: it keeps one size.
- **scroll progress bar**（スクロール進捗バー）. A thin bar along an edge of the
  view fills as the reader moves through the page.
  - Trigger: scroll progress.
  - Tell: it reports a place: empty at the top, full exactly at the end. A
    bar that fills while something loads reports time, and is no entry of
    this file.
  - Build: a fixed element with its `transform-origin` at the starting edge
    and keyframes of `scale` along the inline axis, from nothing to full,
    with `animation-timeline: scroll(root)` and a linear timing. It is shown
    only inside `@supports (animation-timeline: scroll())`. It repeats what
    the scroll bar says, so it is hidden from assistive technology.
  - Reduced: the same. It reports, and nothing travels across the page.
- **shrinking header**（縮むヘッダー）. A tall header becomes compact once the
  reader has left the top of the page, and tall again at the top.
  - Trigger: scroll progress.
  - Tell: it stays in the view and changes its size. A header that leaves
    the view is a **hide-on-scroll header**.
  - Build: the header is fixed, with a spacer of its tall height in the
    flow, so its change moves nothing below it. An observer watches a
    sentinel at the top of the page and sets a class on the header when the
    sentinel leaves the view. The class's rule has the compact padding, with
    a transition.
  - Reduced: the compact form at once.
- **header shadow**（ヘッダーに影が付く）. A header that stays at the top gains
  a shadow once the page has scrolled under it, and loses it at the top.
  - Trigger: scroll progress.
  - Tell: it says that something is under the header now. The header keeps
    its size and its place.
  - Build: a `position: sticky` header with a transition of `box-shadow`.
    An observer on a sentinel at the very top of the page sets a class on
    the header while the sentinel is out of the view.
  - Reduced: the shadow appears at once.
- **hide-on-scroll header**（スクロールで隠れるヘッダー）. The header slides out
  of the view when the reader scrolls down, and comes back as soon as they
  scroll up.
  - Trigger: scroll progress.
  - Tell: it answers the direction of the scroll and not the place: any
    scroll up brings it back, wherever the page is.
  - Build: a fixed header with a transition of `translate`. A passive
    `scroll` listener compares the position with the last one, ignores a
    change smaller than a tolerance, and sets a class that moves the header
    out by its own height. The header stays while the focus is inside it
    (`:focus-within`), and at the top of the page. Where the script does not
    run it stays.
  - Reduced: the header stays in place.
- **scrollspy**（スクロールスパイ、現在地ハイライト）. In a list of the page's
  sections, the entry of the section being read is marked, and the mark
  moves on as the reader scrolls.
  - Trigger: scroll progress.
  - Tell: one entry is current at a time, and it changes at the boundary of
    a section. A mark that grows without steps is a **scroll progress
    bar**.
  - Build: an observer with a root margin that narrows the view to a band
    near its top reports the section in the band, and a script sets
    `aria-current` on that section's link and takes it off the others. The
    mark is styled from the attribute, with a transition of its color. The
    links are in-page links, and work where the script does not run.
  - Reduced: the mark changes at once.
- **back-to-top button**（トップへ戻るボタン）. A button appears in a corner
  once the reader is well down the page, and a press brings the page back to
  its top.
  - Trigger: scroll progress, press.
  - Tell: it is absent at the top, where it would do nothing.
  - Build: a fixed link to the top of the page. An observer on a sentinel
    near the top adds a class once the sentinel has left the view. Without
    the class the link is faded out and has `visibility: hidden`, so the
    keyboard passes it, and that state is armed: where the script does not
    run the link is always there. The travel is a **smooth scroll**.
  - Reduced: it appears at once, and the press jumps.

## Held in place

- **sticky**（スティッキー、追従）. An element scrolls with the page until it
  meets an edge of the view, stays there while its section passes, and
  leaves with the section's end.
  - Trigger: scroll progress.
  - Tell: it keeps its place in the flow, and it lets go when its container
    ends. An element that is always there is fixed. A section that holds the
    page while something plays is a **pin + scrub**.
  - Build: `position: sticky` with an inset on the scroll axis. Its
    container gives the stretch over which it sticks. An ancestor whose
    `overflow` is `hidden`, `auto` or `scroll` becomes the scroller it sticks
    in, which is why a sticky element may seem not to work; `overflow: clip`
    makes no scroller. `scroll-padding` on the scroller keeps a link's target
    and the focus from landing under it.
  - Reduced: the same. Nothing travels by itself.
- **stacking cards**（重なるカード）. Cards arrive one by one, each stops near
  the top of the view, and the next slides over it, until the stack is
  whole.
  - Trigger: scroll progress.
  - Tell: every card sticks at the same place, or a little lower than the
    one before, and a later card covers an earlier one.
  - Build: each card is **sticky** in one container, with an inset that may
    grow with its place. A later card paints over an earlier one by the
    order of the document. A card is no taller than the view, so that it can
    be read before it is covered.
  - Reduced: the same, or a plain list where the covering hides what a
    reader needs.
- **pin + scrub**（ピン留めスクラブ）. A section stays in place while the scroll
  plays a sequence inside it, forward and back. When the sequence is done,
  the page moves on.
  - Trigger: scroll progress.
  - Tell: the page seems to stop, and scrolling drives the sequence. With
    **sticky** alone, nothing plays.
  - Build: a wrapper as tall as the scroll the sequence should take, with a
    named view timeline (`view-timeline`). Inside it, a **sticky** stage as
    tall as the view. Each part of the sequence has keyframes with that
    timeline, a linear timing, and an `animation-range` inside `contain`,
    which is the stretch where the stage is held. All of it is inside
    `@supports` and under `prefers-reduced-motion: no-preference`: without
    them the parts stand in the flow, one after another, in their end state.
  - Reduced: no pin. The parts are ordinary blocks, one after another.
- **horizontal scroll**（横スクロール）. As the reader scrolls down, a row of
  panels travels sideways through a section that stays in place. Then the
  page goes on down.
  - Trigger: scroll progress.
  - Tell: scrolling down is turned into travel sideways. A row the reader
    drags sideways themselves is a strip with **scroll snap**.
  - Build: a **pin + scrub** whose sequence is one move: the row's
    `translate` along the inline axis, by its own width less the view's. The
    stage clips the row. Without the feature the row is a strip that scrolls
    sideways by itself. A focus that moves into a panel off to the side does
    not bring the panel into the view, so a row with controls in it is built
    as that strip.
  - Reduced: the strip, which the reader scrolls sideways.
- **scrollytelling**（スクロリーテリング）. A graphic stays in place beside a
  column of short texts, and changes to match each text as it passes the
  middle of the view.
  - Trigger: scroll progress, entering the view.
  - Tell: the graphic changes in steps, one for each text, and the texts
    scroll as text does. In a **pin + scrub** nothing scrolls and the change
    has no steps.
  - Build: the graphic is **sticky**. An observer with a root margin that
    narrows the view to a line at its middle reports the text on that line,
    and a script writes its step on the graphic as an attribute. The
    graphic's states are styled from the attribute, with transitions
    between them. Where the script does not run, the graphic keeps its first
    state and every text can be read.
  - Reduced: the graphic changes at once.

## The scroll itself

- **scroll snap**（スクロールスナップ）. A scroller comes to rest on a section
  or a card, and never between two.
  - Trigger: drag, press.
  - Tell: only where the scroll rests is decided. The travel is the
    reader's.
  - Build: `scroll-snap-type` on the scroller, with its axis and how strict
    it is, and `scroll-snap-align` on what it rests on. A strict snap on
    sections taller than the view can leave a part of one out of reach, so
    those take `proximity`. Buttons that move a strip by a step call
    `scrollBy()`, and the snap finishes the move.
  - Reduced: the same snap. A move a button starts is made at once.
- **smooth scroll**（スムーススクロール）. On a press of a link to a place in the
  page, the page travels there and does not jump.
  - Trigger: press.
  - Tell: the page moves once, by the reader's own action, to a place the
    link names. Easing every turn of the wheel is another thing, which
    replaces the browser's scrolling, and is no entry of this skill.
  - Build: `scroll-behavior: smooth` on the scroller, under
    `prefers-reduced-motion: no-preference`. `scroll-margin` on a target
    keeps it clear of a header that stays. A script that scrolls leaves the
    behavior to the style sheet, so the same rule governs both.
  - Reduced: the jump.
- **scroll hint**（スクロールを促す矢印）. A small mark at the foot of the first
  screen nods to say that there is more below, and goes once the reader
  scrolls.
  - Trigger: time.
  - Tell: it asks for one action and leaves after it. A mark that goes on
    nodding is a loop for show.
  - Build: keyframes of `translate` that run a set number of times, and a
    `scroll` listener that runs once and hides the mark. The mark is hidden
    from assistive technology.
  - Reduced: a still mark, which goes on the first scroll all the same.

## Sources

- **scroll reveal** is also the name of an entry in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio. The name is taken, and nothing else:
  the description and the build are this package's own.
- **sticky**, **scroll snap** and **smooth scroll** are the platform's own
  words: `position: sticky` of
  [CSS Positioned Layout](https://www.w3.org/TR/css-position-3/),
  [CSS Scroll Snap](https://www.w3.org/TR/css-scroll-snap-1/) and
  `scroll-behavior` of
  [CSSOM View](https://www.w3.org/TR/cssom-view-1/).
- **Scroll-driven animations**, with `animation-timeline`, `view()`,
  `scroll()`, `view-timeline` and `animation-range`, are specified in
  [Scroll-driven Animations](https://www.w3.org/TR/scroll-animations-1/).
- **A loop that starts by itself** and lasts more than five seconds beside
  other content needs a way to stop it:
  [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  level A, of the Web Content Accessibility Guidelines 2.2. The **scroll
  hint** stops by itself.
