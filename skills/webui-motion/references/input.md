# Motion set off by the pointer and the keyboard

The entries one control gives in answer to the reader's hand: a pointer
over it, the keyboard's focus on it, a press, a drag. Read
[building.md](building.md) first: it holds for every build here.

What holds for all of them:

- **A hover has companions.** What a hover shows, the keyboard's focus shows
  too, and the hover rule is under `@media (hover: hover)`, so that a device
  whose main pointer is a finger does not show it stuck on.
- **A press is the keyboard's too.** A real `button`, `a` or `input` takes
  the key that activates it, and what a `click` sets off, that key sets off.
- **What follows the pointer is for a pointer that can.** An entry that
  reads where the pointer is, without a press, is under
  `@media (pointer: fine)`, and gives a finger and the keyboard nothing
  they need.
- **A drag has a way without the drag**: a button does the same.

## Under the pointer and the focus

- **hover lift**（ホバーで浮く）. A card rises a little and its shadow deepens
  while the pointer is over it, or the keyboard's focus is on it.
  - Trigger: hover, focus.
  - Tell: the card leaves its place, and its shadow says how far. A card
    whose picture alone grows is a **hover zoom**.
  - Build: a transition of `translate` and `box-shadow` on the card, set by
    `:hover` under `@media (hover: hover)` and by `:focus-visible`. A strip
    below the card, as tall as the lift, keeps the hover while the card
    rises: without it a pointer at the card's lower edge loses the card, and
    the card falls and rises again.
  - Reduced: the card stays in its place. Its shadow or its border changes.
- **hover zoom**（ホバーズーム）. The picture of a card grows a little inside
  its frame while the pointer is over the card or the focus is on its link.
  The frame does not grow.
  - Trigger: hover, focus.
  - Tell: the frame clips the picture, so nothing around the card moves.
  - Build: a transition of `scale` on the picture, inside a frame with a
    fixed `aspect-ratio` that clips it. The rules are `:hover` on the card,
    under `@media (hover: hover)`, and `:focus-within`. The link's `::after`
    covers the card, so a press anywhere on it follows the link.
  - Reduced: no zoom. The card's border changes.
- **sliding underline**（下線が伸びる）. A line grows under a link from one side
  while the pointer is over it or the focus is on it, and draws back when
  they leave.
  - Trigger: hover, focus.
  - Tell: the line has a direction, and grows from one end. A line that
    appears whole is a change of decoration.
  - Build: the line is a background of one color at the foot of the link,
    and the transition is of its `background-size`, from no width to the
    whole. The rules are `:hover` under `@media (hover: hover)` and
    `:focus-visible`. A link in running text keeps an underline at rest, so
    this is for links that a list or a `nav` already sets apart.
  - Reduced: the line appears at once.
- **nudge**（矢印が少し動く）. A small arrow inside a link moves a short way in
  the direction it points while the pointer is over the link or the focus is
  on it, and comes back when they leave.
  - Trigger: hover, focus.
  - Tell: the arrow alone moves, the way it points, and the words of the
    link stand still.
  - Build: a transition of `translate` on the arrow, set by `:hover` of the
    link under `@media (hover: hover)` and by `:focus-visible`. The arrow is
    an inline block: an inline box takes no transform, and stays where it is
    though its style says it moved. It is hidden from assistive technology.
  - Reduced: the arrow stays. The link's color changes.
- **focus ring**（フォーカスリング）. A ring grows out from the edge of a
  control as the keyboard's focus arrives.
  - Trigger: focus.
  - Tell: it shows where the focus is, and it is whole once it has arrived.
    Its motion is short enough that a reader who tabs fast sees every stop.
  - Build: `:focus-visible` sets the outline's style, its color and its
    `outline-offset`, with a transition of the offset and the color. At rest
    the outline has no style, so nothing of it is painted, in forced colors
    either. The ring moves as it arrives, and goes at once when the focus
    leaves.
  - Reduced: the ring appears at once.
- **floating label**（フローティングラベル）. A field's label sits inside the
  field like a placeholder, and moves up and gets smaller when the field has
  the focus or holds a value.
  - Trigger: focus, change of state.
  - Tell: the label never goes away: it is the same text in both places. A
    placeholder that vanishes as the reader types is no label.
  - Build: the `label` follows the `input` and lies over it, with its
    `transform-origin` at its own start, and takes no pointer events. The
    input has a placeholder of one space, so that `:not(:placeholder-shown)`
    tells a field that holds a value. That rule, and `:focus-within` on the
    field, give the label its `translate` and its `scale`, with a
    transition. No script. A value the browser fills in by itself is not
    covered by these rules alone.
  - Reduced: the label takes its upper place at once.
- **magnetic button**（マグネットボタン）. A button leans toward the pointer
  while the pointer is near it, and goes back when the pointer leaves.
  - Trigger: hover.
  - Tell: the button moves before it is touched, by a share of how far the
    pointer is from it.
  - Build: `pointermove` on a padded area around the button writes how far
    the pointer is from the button's center into custom properties, and
    `pointerleave` removes them. The button's `translate` is that distance
    times a share, with a short transition, under `@media (pointer: fine)`.
    The center is read from the layout, which the lean does not change.
  - Reduced: no lean. The colors of the hover and of the focus stay.
- **pointer tilt**（ポインターで傾く）. A card tilts in depth toward the pointer
  as the pointer moves over it, and lies flat again when it leaves.
  - Trigger: hover.
  - Tell: the tilt follows where the pointer is on the card, about two
    axes. A **card flip** turns once, all the way over.
  - Build: a flat wrapper with `perspective` listens. `pointermove` writes
    where the pointer is on the wrapper, from one edge to the other, into two
    custom properties, and `pointerleave` removes them. Under
    `@media (pointer: fine)` the card's `transform` turns it about both axes
    by those values times the target's angle, with a short transition. The
    wrapper is measured, since the card's own box changes as it tilts.
  - Reduced: no tilt. The border changes under the pointer and the focus.
- **star rating**（スターレーティング、星で評価）. In a row of stars, the stars up to the one under
  the pointer fill as the pointer moves along the row, and a press keeps the
  choice.
  - Trigger: hover, press.
  - Tell: the row shows what a press would choose. The stars after the
    pointer empty, though a higher choice was made before.
  - Build: five radio buttons in a `fieldset` with a `legend`, each in a
    `label` that draws a star, in their natural order, so that the arrow
    keys and a screen reader run from one to five. A radio lies over its
    star, unseen. `:has()` fills the checked star and every star before it.
    Under `@media (hover: hover)` it fills up to the star under the pointer
    and empties those after it. The fill has a short transition, and the
    star under the pointer a small `scale`. All of it is inside
    `@supports selector(:has(a))`: without it the page shows five plain
    radio buttons, which work.
  - Reduced: the stars fill at once, with no change of size.

## On a press

- **button press**（ボタンの押し込み）. A button gets a little smaller while it
  is held down, and comes back on release.
  - Trigger: press.
  - Tell: it lasts as long as the hold. What plays after the release is a
    **click ripple**.
  - Build: `:active` with a transition of `scale`. The pointer and the space
    bar hold a button down. The Enter key activates it on the way down and
    never holds it, so it shows no press.
  - Reduced: no change of size. The color changes.
- **click ripple**（リップル）. A circle spreads from the point of the press
  across the button, and fades.
  - Trigger: press.
  - Tell: it starts where the pointer was, and it plays after the press,
    however long the hold.
  - Build: one `span` stays in the button, which clips it. On `click` a
    script places it as a circle around the point, wide enough to reach the
    farthest corner, and runs an animation of its `scale` and `opacity` with
    the Web Animations API, after it has cancelled the one before. A click
    that comes from the keyboard has no point, and starts at the center.
  - Reduced: the circle fades at its full size, and does not spread.
- **switch**（スイッチ、トグル）. A thumb slides from one end of a track to the
  other as the switch is turned, and the track changes color.
  - Trigger: press.
  - Tell: it is on or off as soon as it is pressed, and the slide follows.
    There is no place between.
  - Build: a checkbox with `role="switch"` lies over its label, unseen, and
    stays what the keyboard and assistive technology use. `:checked` moves a
    thumb by its own width along a track two thumbs wide, with a transition
    of `translate`, and changes the track's color. `:focus-visible` on the
    input draws the ring on the track. No script.
  - Reduced: the thumb jumps. The color still changes.
- **check draw**（チェックマークの描画）. A check mark draws itself as a box is
  checked, from its first point to its last.
  - Trigger: press.
  - Tell: the line is drawn along its length. A mark that fades in whole is
    a change of state with no drawing.
  - Build: an SVG `path` with a `pathLength`, dashed with one dash as long as
    the path and a gap longer than it, and a `stroke-dashoffset` that hides
    it. `:checked`, on a
    checkbox that lies over the box, sets the offset to nothing, with a
    transition. No script.
  - Reduced: the mark appears at once.
- **tab indicator**（タブの下線が動く）. A line under a row of tabs slides from
  the tab that was current to the one that is now, and takes its width.
  - Trigger: press.
  - Tell: one line serves every tab and travels between them. A line each
    tab has for itself, which fades out and in, is two changes of state.
  - Build: one element as wide as the row, with its `transform-origin` at
    its start. A script writes the current tab's offset, and its share of the
    row's width, into custom properties. The line's `translate` and `scale`
    read them, with a transition, and a `ResizeObserver` places the line
    again when the row changes. The transition is added after the first
    placing, so the line does not travel as the page loads. The tabs are a
    `tablist`, whose arrow keys move between them. Where the script does not
    run, they are links to the parts of the page, and no line shows.
  - Reduced: the line jumps.
- **heart like**（いいねのハート）. A press on a like button fills its heart,
  and the heart grows past its size for a moment before it settles.
  - Trigger: press.
  - Tell: it plays once, as the state turns on. Turning it off plays
    nothing.
  - Build: a `button` with `aria-pressed`, from which the heart's fill is
    styled. The script that turns the state on adds a class with keyframes
    of `scale` that pass the heart's size midway, and takes the class off
    and puts it on again to play them once more. The keyframes are on the
    class and not on the state, so a heart that is liked as the page loads
    does not swell.
  - Reduced: the heart fills at once.
- **card flip**（カードの裏返し）. A card turns over about its vertical axis to
  show its other side.
  - Trigger: press.
  - Tell: it is one object with two sides. Two contents that change in one
    place, with no turning, are a **crossfade**.
  - Build: a parent with `perspective`. The card has
    `transform-style: preserve-3d` and a transition of `rotate` about the
    `y` axis. Its two faces share one place, with
    `backface-visibility: hidden`, and the back is turned half a turn. A
    button outside the card turns it, and moves `inert` from one face to the
    other, so the focus is never on a face that is turned away. The script
    arms all of it: where it does not run, the two faces stand one after the
    other.
  - Reduced: the faces change at once.
- **hold to confirm**（長押しで確定）. A fill grows across a button while it is
  held, and the action happens only when the fill is whole. Letting go early
  empties it.
  - Trigger: press.
  - Tell: the action waits for the fill. A press that acts at once and shows
    a fill afterwards is feedback, and no hold.
  - Build: a fill inside the button, with its `transform-origin` at its
    start. `pointerdown`, and the key that activates the button, start an
    animation of its `scale` with the Web Animations API. A release, a
    pointer that leaves and a focus that is lost run it back, by its
    `playbackRate`. Its end, going forward, does the action. A hold asks for
    timing, which not every reader can give, so a second way stands beside
    it: a plain button that asks to confirm in a `dialog`.
  - Reduced: no fill. The second way alone.

## Under a drag

- **swipe dismiss**（スワイプで消す）. A card follows a sideways drag. Let go
  past a distance, it leaves. Let go short of it, it comes back.
  - Trigger: drag.
  - Tell: under the finger it has no motion of its own: it is where the
    finger is. Its motion starts at the release.
  - Build: `pointerdown` captures the pointer and turns the transition off,
    and `pointermove` writes the card's `translate`. On `pointerup`, past a
    share of the card's width, a class sends the card out by its own width
    and fades it. Short of that, the written value is cleared and a
    transition brings the card back. The script hides the card once its
    animations have ended. `touch-action: pan-y` leaves the page's own
    scroll to the finger. A button on the card dismisses it with no drag,
    and sends a focus that was in the card to what follows it.
  - Reduced: once let go, the card leaves or comes back at once.

## Sources

- **Fifteen names** are also names of entries in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio: hover lift, sliding underline, nudge,
  floating label, magnetic button, pointer tilt, star rating, button press,
  click ripple, check draw, tab indicator, heart like, card flip, hold to
  confirm and swipe dismiss. The names are taken, and nothing else: every description and
  every build is this package's own.
- **switch** and the row of tabs are the platform's own: the
  [`switch` role](https://www.w3.org/TR/wai-aria-1.2/#switch) of WAI-ARIA,
  and the
  [tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) of the ARIA
  Authoring Practices Guide. The ring of the focus is `:focus-visible`, of
  [Selectors](https://www.w3.org/TR/selectors-4/#the-focus-visible-pseudo).
- **What a drag and a hold owe a reader** is from the Web Content
  Accessibility Guidelines 2.2:
  [2.5.7 Dragging Movements](https://www.w3.org/TR/WCAG22/#dragging-movements),
  level AA, asks for a way with one pointer and no drag, and
  [2.1.1 Keyboard](https://www.w3.org/TR/WCAG22/#keyboard), level A, for a
  way that needs no timing of the keys.
