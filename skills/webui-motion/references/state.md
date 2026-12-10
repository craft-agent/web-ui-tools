# Motion set off by a change of state

The entries that answer a change the interface makes, or learns of:
something enters or leaves, a list changes, a field is refused, work is
under way. Read [building.md](building.md) first: it holds for every build
here.

What holds for all of them:

- **What enters from nothing starts in `@starting-style`.** The rule gives
  the state a transition starts from when an element is first styled. It
  holds at any element's first style, so it is written for a class or an
  attribute that only the change gives: without one, what is in the page as
  it loads plays too.
- **What leaves is taken out when its motion has ended.** A transition of
  `display` with `allow-discrete` does it in the style sheet. A script waits
  for the animations that are running on the element (`getAnimations()`, and
  the `finished` of each), and not for an event: under reduced motion there
  are none, and the element is taken out at once.
- **A state is said in more than motion.** A shake, a pop or a tint says
  nothing to a reader who does not see it. The same is in text, and reaches
  assistive technology by `role="status"`, `aria-invalid` or `aria-busy`.
- **A motion that plays again is started again**: the script takes its class
  off, reads a value of the layout, and puts the class on.
- **A loop is for work under way, and ends with it.** One that goes on for
  more than five seconds beside content the reader is using needs a way to
  stop it, unless it is essential.

## Entering and leaving

- **fade slide**（フェードスライド）. A block that was not there appears with a
  fade and a short rise, and leaves by a fade.
  - Trigger: change of state, load.
  - Tell: it enters where it stands, and what follows it makes room at
    once. On entering the view it is a **scroll reveal**. With a growth of
    its size it is a **pop scale**.
  - Build: the block is in the page, and a script hides it with `hidden` as
    it starts, so that the block is there where the script does not run.
    Showing takes `hidden` off: `@starting-style` gives the start of
    `opacity` and `translate`, and a transition of `opacity`, `translate`
    and `display` with `allow-discrete` ends it. Hiding sets `hidden` again:
    the rule for `[hidden]` fades the block, and its `display` turns to
    `none` when the fade has ended. Without `@starting-style` the block
    appears at once. As a page is first shown, the same rule written for the
    block itself plays it with no script. A message only the script knows
    of, such as the result of a request, is not in the markup: the script
    writes it into a `role="status"` region that is there and empty.
  - Reduced: the fade with no rise.
- **pop scale**（ポップ）. Something appears growing from a little smaller to
  its size, with a fade.
  - Trigger: change of state.
  - Tell: it grows from a corner or from its center, and does not travel.
    One that passes its size and settles back is an **overshoot**.
  - Build: as a **fade slide**, with `scale` in the place of `translate`,
    and a `transform-origin` at the corner it grows from, which is the side
    of the control that opened it.
  - Reduced: the fade alone.
- **overshoot**（オーバーシュート）. Something arrives, passes its place a
  little, and settles back.
  - Trigger: change of state, load.
  - Tell: one swing past the end, and back. A hop that is repeated is an
    **attention bounce**.
  - Build: the travel has a `linear()` curve whose stops are sampled from a
    spring, and the fade has a plain curve, so that the `opacity` does not
    pass its end. Where the curve is a custom property, a fallback declared
    before it does not hold, so the rule is inside
    `@supports (transition-timing-function: linear(0, 1))`. Outside it the
    motion ends with no swing.
  - Reduced: it arrives by a fade, with no travel and no swing.
- **crossfade**（クロスフェード）. One content gives way to another in the same
  place: the old fades out as the new fades in.
  - Trigger: change of state.
  - Tell: both are there for a moment, and neither moves. The place has the
    size of the larger.
  - Build: the two layers share one cell of a grid. The one that is not
    current has no `opacity` and `visibility: hidden`, and its `visibility`
    changes after the fade, by a delay, so that it is out of reach once it
    is gone. A class names the current one. The script arms all of it:
    where it does not run, both layers stand one after the other.
  - Reduced: the same fade, or at once. A fade moves nothing.
- **image fade-in**（画像のフェードイン）. A picture fades in once it has
  loaded, over a placeholder of its size.
  - Trigger: load.
  - Tell: nothing shifts as it arrives, since its place was kept for it.
  - Build: the `img` has its `width` and its `height`, over a frame with a
    tint. A script adds a class on `load`, on `error`, and at once where the
    picture is `complete`. The hidden start is armed, and the transition is
    on the class alone, so that arming never fades a picture out. A picture
    that is there at the first paint does not fade, which is as it should
    be.
  - Reduced: the same fade, or at once.

## Opening, and lists

- **accordion**（アコーディオン）. A panel opens under its heading and pushes
  what follows down, and closes again.
  - Trigger: press.
  - Tell: what follows moves with it, since the panel takes its room in the
    flow. A panel that opens over the page takes none.
  - Build: a `details` with its `summary`, which opens with no script.
    `interpolate-size: allow-keywords` on the root lets a height go to
    `auto`. `::details-content` has no height, clips, and has a transition
    of `height` and of `content-visibility` with `allow-discrete`. With
    `[open]` its height is `auto`. Without `interpolate-size`, the panel is a
    grid whose row goes from `0fr` to `1fr`: the panel clips, and its child
    may shrink to nothing. Without `::details-content` the panel opens at
    once. No script can wait for this panel: its transition is not among the
    animations a script can ask for, and no event of it reaches the
    `details`.
  - Reduced: it opens at once.
- **chevron turn**（矢印の回転）. The small arrow beside a heading that opens a
  panel turns to point the other way as the panel opens, and back as it
  closes.
  - Trigger: press.
  - Tell: it says which way the panel goes, before and after. It goes with
    an **accordion**, and is no sign by itself.
  - Build: the arrow is an inline element in the `summary`, whose own marker
    is hidden (`list-style: none`, and `::-webkit-details-marker`).
    `details[open]` gives it a `rotate`, with a transition. No script.
  - Reduced: it points the other way at once.
- **list slide stack**（リスト項目の追加）. A new item enters a list by growing
  from nothing and fading in, and the items below move down as it grows.
  - Trigger: change of state.
  - Tell: the others give way as it grows. An item that fades in over a gap
    already made is a **fade slide**.
  - Build: every item is a grid of one row, with a transition of
    `grid-template-rows` and `opacity`. The item clips, and its child may
    shrink to nothing (`min-height`). Between nothing and the whole, the row
    is shorter than its grid: at a half the grid has half the height and the
    row a quarter, so a child that clips shows less than the item has room
    for. A new item carries a class that only the script gives, and
    `@starting-style` for that class has a row of `0fr` and no `opacity`.
  - Reduced: the item is there at once.
- **list trim collapse**（リスト項目の削除）. An item fades and closes up, the
  items below move up, and then it is gone.
  - Trigger: change of state.
  - Tell: the gap closes as the item goes, and not after it.
  - Build: the script first sends the focus to a neighbor and makes the item
    `inert`, then adds a class that takes its row to `0fr` and fades it. It
    removes the item when the animations the class started have finished.
  - Reduced: removed at once.
- **FLIP reorder**（並べ替え）. The items of a list change their order, and
  each travels to its new place.
  - Trigger: change of state.
  - Tell: an item can be followed from where it was to where it is. Items
    that fade out and in at new places are a **crossfade**.
  - Build: FLIP with the Web Animations API. The script reads every item's
    rectangle, cancels what still runs on the items, changes the order in
    the document, reads again, and animates each item's `translate` from the
    difference to none. It reads the duration and the curve from the
    target's custom properties, which a script gets as text.
  - Reduced: the order changes at once.

## Saying what happened

- **highlight fade**（ハイライト）. A row that has just changed shows a tint
  that fades away.
  - Trigger: change of state.
  - Tell: the tint is strongest at the change, and goes by itself. A tint
    that stays is a state, and no motion.
  - Build: keyframes of `background-color` that start from the tint, on a
    class. What changed is also said in a `role="status"` text.
  - Reduced: the same. A change of color moves nothing.
- **badge pop**（バッジのポップ）. The badge of a count grows for a moment as
  its number changes, and settles.
  - Trigger: change of state.
  - Tell: it marks the change of a number, once. A mark that goes on beating
    is a **pulse ring**.
  - Build: keyframes of `scale` that pass the badge's size midway, on a
    class that is put on again at each change. The count is in a
    `role="status"` text.
  - Reduced: the number changes with no pop.
- **attention bounce**（跳ねて知らせる）. A control that has something new for
  the reader hops once or twice to say so, and is still again.
  - Trigger: change of state.
  - Tell: a set number of hops, and then rest.
  - Build: keyframes of `translate` that run a set number of times, on a
    class the script puts on when the state changes. A badge and a tint say
    the same in both forms, and a `role="status"` text says it to assistive
    technology.
  - Reduced: no hop. The badge and the tint.
- **copy feedback**（コピー完了の表示）. After a press on a button that copies,
  its label gives way to a word that says it is done, and comes back after a
  moment.
  - Trigger: change of state.
  - Tell: the button keeps its size and its place, and only its words
    change.
  - Build: two labels share one cell inside the button, and a class the
    script sets, and takes off after a time, fades one out and the other in.
    The second label is hidden from assistive technology, so that the button
    keeps its name, and the result is said in a `role="status"` text. It
    says that it is done only when the copy was made.
  - Reduced: the labels change at once.
- **error shake**（エラーで揺れる）. A field shakes sideways a few times when
  what was entered is refused.
  - Trigger: change of state.
  - Tell: short, sideways, and back to its place. It says no, and nothing of
    why.
  - Build: keyframes of `translate` on a class the script puts on again at
    each refusal. The why is in text tied to the field by
    `aria-describedby`, with `aria-invalid`, and the focus goes to the
    field.
  - Reduced: no shake. The text and the border say it.
- **inline validation**（インラインバリデーション）. A short message appears
  under a field once the field is found invalid.
  - Trigger: change of state.
  - Tell: it appears after the reader has acted, and never as the page
    loads.
  - Build: `:user-invalid` on the input shows a message that follows it, by
    a fade of `opacity` with `visibility`. It holds once the reader has
    changed the field and left it, or has tried to submit, and not for a
    field that was only passed through. The rule is inside
    `@supports selector(:user-invalid)`. A script turns the browser's own
    bubbles off, and sends the focus to the first invalid field.
  - Reduced: the message appears at once.
- **toast**（トースト）. A short message slides in at an edge of the view,
  stays a while, and leaves by itself.
  - Trigger: change of state.
  - Tell: it comes over the page and asks for nothing. What must be answered
    is a dialog.
  - Build: a fixed region with `role="status"` is in the page from the
    start, so that what is put into it is announced. The message enters and
    leaves as a **fade slide** does. It has a `display` of its own, so its
    rule for `[hidden]` says `display: none` itself. A timer takes it away,
    and waits while the pointer is over it or the focus is in it. A button
    dismisses it, and gives the focus back.
  - Reduced: the fade with no slide.

## While work is under way

- **skeleton shimmer**（スケルトン）. Grey blocks stand where content is
  loading, and a band of light sweeps across them again and again. When the
  content arrives it takes their place.
  - Trigger: time.
  - Tell: the blocks have the shape of what is coming, so that nothing
    shifts when it comes.
  - Build: each block has a gradient wider than itself, and keyframes of its
    `background-position` sweep it, under
    `prefers-reduced-motion: no-preference`. The region has `aria-busy`
    while it loads. On a large area, a band that is an element of its own,
    moved by `translate`, costs less.
  - Reduced: still blocks.
- **spinner**（スピナー）. An arc of a ring turns at one speed while something
  is busy.
  - Trigger: time.
  - Tell: it says that work goes on, and not how much is left. Where the
    share is known it is a **progress bar**.
  - Build: keyframes of `rotate` through one turn, linear and without end,
    under `prefers-reduced-motion: no-preference`, in a `role="status"` text
    whose words can be read.
  - Reduced: a still mark, and the words.
- **progress bar**（プログレスバー）. A bar fills to the share of the work that
  is done, and moves to each new value.
  - Trigger: change of state.
  - Tell: its length is a number, and it moves only when the number does.
  - Build: a track with `role="progressbar"`, `aria-valuenow` and a text of
    the value. The bar inside has its `transform-origin` at its start, and a
    `scale` along the inline axis from a custom property the script writes,
    with a transition.
  - Reduced: it jumps to the value.
- **indeterminate progress bar**（不確定のプログレスバー）. A short segment
  travels along a track again and again, while the length of the work is not
  known.
  - Trigger: time.
  - Tell: a segment of one length that travels. A bar that grows reports a
    share.
  - Build: `role="progressbar"` with no value, named by a sentence that can
    be read. Keyframes of `translate` take the segment from before the track
    to past its end, linear.
  - Reduced: a full bar that does not move, and the words.
- **circular progress**（円形プログレス）. A ring fills around a circle to the
  share that is done.
  - Trigger: change of state.
  - Tell: a **progress bar** bent round.
  - Build: an SVG circle with a `pathLength`, dashed with one dash of that
    length, whose `stroke-dashoffset` is the share that is left, from a
    custom property, with a transition. The drawing is turned a quarter
    back, so that it starts at the top.
  - Reduced: it jumps to the value.
- **step progress**（ステップの進行）. In a row of numbered steps, the line
  between two steps fills as the reader goes from one to the next, and the
  next step's mark takes its current look.
  - Trigger: change of state.
  - Tell: it fills a step at a time, and each step is a place the reader can
    name.
  - Build: an ordered list, with `aria-current="step"` on the current step.
    The line before a step holds a fill whose `scale` along the inline axis
    the current step and the passed ones set to the whole, with a
    transition. The mark's colors wait for the line, by a delay.
  - Reduced: the line and the mark change at once.
- **loading to success**（ローディングから完了）. A button shows that it is
  working, and then that it is done: its label gives way to a spinner, and
  the spinner to a check mark that draws itself.
  - Trigger: change of state.
  - Tell: three states in one place, and the button keeps its size through
    them.
  - Build: the button's state is an attribute. The label fades out and stays
    the button's name. The spinner and the mark are in the middle of the
    button, out of sight until their state, and the mark is drawn as a
    **check draw** is. The button has `aria-busy` while it works and
    `aria-disabled` until it is idle again, and the result is said in a
    `role="status"` text.
  - Reduced: the states change at once, with no turning and no drawing.
- **typing indicator**（入力中インジケーター）. Three dots bob one after
  another, again and again, while someone else is writing.
  - Trigger: time.
  - Tell: a wave that goes through the dots, by a delay for each dot's
    place.
  - Build: keyframes of `translate` on each dot, with an `animation-delay`
    of its place times a step. Words beside the dots say who is writing.
  - Reduced: three still dots, and the words.
- **pulse ring**（パルス）. A dot that marks something live has a ring that
  grows from it and fades, again and again.
  - Trigger: time.
  - Tell: the dot is still, and the ring leaves it. It marks what is live
    now, and stops when that ends.
  - Build: the ring is a child of the dot, with keyframes of `scale` and
    `opacity`, under `prefers-reduced-motion: no-preference`.
  - Reduced: a still dot.

## Sources

- **Sixteen names** are also names of entries in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio: fade slide, pop scale, overshoot,
  list slide stack, list trim collapse, FLIP reorder, badge pop, attention
  bounce, error shake, inline validation, toast, skeleton shimmer, circular
  progress, loading to success, typing indicator and pulse ring. The names are taken, and nothing else: every description and
  every build is this package's own.
- **The panel that opens** is the platform's own `details` element, of
  [HTML](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element),
  and what several of them make together is the
  [accordion pattern](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/)
  of the ARIA Authoring Practices Guide.
- **The roles** are those of WAI-ARIA:
  [`status`](https://www.w3.org/TR/wai-aria-1.2/#status) and
  [`progressbar`](https://www.w3.org/TR/wai-aria-1.2/#progressbar).
- **`@starting-style` and `transition-behavior`** are specified in
  [CSS Transitions Level 2](https://www.w3.org/TR/css-transitions-2/), and
  `:user-invalid` in
  [Selectors](https://www.w3.org/TR/selectors-4/#user-invalid-pseudo).
- **FLIP**, by which the items of a list travel, is credited in the
  building guide.
- **A loop beside other content**, and a message that leaves by itself, are
  held by the Web Content Accessibility Guidelines 2.2:
  [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  level A, and
  [2.2.1 Timing Adjustable](https://www.w3.org/TR/WCAG22/#timing-adjustable),
  level A.
