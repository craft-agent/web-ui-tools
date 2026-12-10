# Motion of arriving: a change of view, and what opens over the page

The entries in which the reader goes somewhere: to another page, to another
view of this one, or into something that opens over it. Read
[building.md](building.md) first: it holds for every build here.

What holds for all of them:

- **A view transition is the browser's picture of a change.** It takes a
  picture of the old view and of the new, and moves between the two in
  pseudo-elements above the page: `::view-transition-old()` and
  `::view-transition-new()` of a name, inside a `::view-transition-group()`
  that carries them from the one place and size to the other. Left to
  itself, it fades the old picture into the new. A duration and a curve are
  given to those pseudo-elements, from the target's tokens.
- **A view transition is guarded twice.** A script asks whether
  `document.startViewTransition` exists, and makes the change at once where
  it does not. And under reduced motion nothing travels: the script asks
  `matchMedia` before it starts one, or the names and the keyframes that
  make things travel are written under
  `prefers-reduced-motion: no-preference`, which leaves the fade.
- **Across pages, both pages ask**, under the same condition:
  `@view-transition { navigation: auto }` in the style sheet of each. Where
  only one asks, nothing moves. The pictures are drawn in the page that
  arrives, so its rules are the ones that style them.
- **A name is on one thing at a time.** Where two elements that show have
  one `view-transition-name`, the change is made with no transition. A name
  that passes from one element to another is on whichever of the two shows.
- **What opens over the page is the platform's.** A `dialog` shown with
  `showModal()` is what blocks the page: it takes the focus, keeps it,
  closes on Escape and gives the focus back. The `popover` attribute is for
  what does not block it. Both come in by `@starting-style`, and go out by a
  transition that holds `display` and `overlay` until it has ended
  (`allow-discrete`). Where a browser lacks one of the two, what leaves is
  gone at once.
- **What opens says so.** A button with `popovertarget` is reported as
  expanded or not by the browser, and writes no `aria-expanded` of its own.
  The control that opens a modal dialog has `aria-haspopup="dialog"`: while
  the dialog is open nothing behind it can be reached, so there is no state
  to read. Any other control that opens something carries `aria-expanded`.
- **A control that needs the script comes with the script.** It is `hidden`
  in the markup and shown by the script, so that nothing dead stands on the
  page where the script does not run.

## Between views

- **view crossfade**（ビュークロスフェード、画面がフェードで切り替わる）. Going to
  another page, or to another view of this one, the old view fades into the
  new one.
  - Trigger: change of route, change of state.
  - Tell: nothing travels, and everything that differs between the two views
    fades together. One element that fades into another inside a page is a
    **crossfade**.
  - Build: across pages, both pages carry the `@view-transition` rule and
    give `::view-transition-old(root)` and `::view-transition-new(root)`
    their duration and curve, with no script. Within one document, a script
    makes the change inside `document.startViewTransition()`.
  - Reduced: the view changes at once, as pages do.
- **shared element**（共有要素、一覧の画像が詳細へ広がる）. A small picture in a
  list travels and grows into the large picture of the page it leads to,
  while the rest of the page fades across.
  - Trigger: change of route.
  - Tell: one thing is carried from the old view into the new, and on the
    way back it returns to its place in the list. The reader sees where they
    went.
  - Build: as a **view crossfade**, with one `view-transition-name` that the
    picture has in both views, so that the browser moves its group from the
    one place and size to the other. The page that arrives names its large
    picture in its style sheet. A list names none of its pictures there: as
    the page is left (`pageswap`), a script gives the name to the picture of
    the link that leads where the reader goes, which the event's
    `activation` tells, and takes it off when the transition has finished.
    As the list is shown again (`pagereveal`), it gives the name to the
    picture of the page the reader comes from. Where the browser does not
    tell, or the script does not run, no picture is named and the pages only
    fade across.
  - Reduced: no travel. The page changes as pages do.
- **route slide**（ルートスライド、画面が横に送られる）. Going to the next view,
  the old one slides out to one side as the new one comes in from the other.
  Going back, they go the other way.
  - Trigger: change of route, press.
  - Tell: the side says forward or back, and the way back is the reverse.
    What stays between the views, such as a header, does not slide.
  - Build: the area the views change in has a `view-transition-name` of its
    own, and its group clips. The script makes the change in
    `document.startViewTransition()` with a type that says the direction,
    and rules under `:active-view-transition-type()` give the old and the
    new picture of the area keyframes of `translate` by its width. Without
    types for a transition, the area fades across.
  - Reduced: the views fade across. The name and the keyframes are under
    `no-preference`.
- **circular view transition**（円形に広がる切り替え）. A new look of the page
  spreads over the old one in a circle that grows from the point that was
  pressed.
  - Trigger: press.
  - Tell: the circle starts where the press was, and its edge is sharp:
    neither look fades.
  - Build: the script makes the change in `document.startViewTransition()`,
    and once the transition is `ready` it animates `clip-path` on
    `::view-transition-new(root)` with the Web Animations API
    (`pseudoElement`), from a circle of no size at the press to one that
    reaches the farthest corner. The script reads the duration and the curve
    from the target's custom properties. A press from the keyboard has no
    place, and the circle starts at the control's center. The old and the
    new picture have no animation of their own, and
    `mix-blend-mode: normal`. A page with other view transitions gives this
    one a type, and writes that rule under it.
  - Reduced: the look changes at once.
- **route progress bar**（ページ上端の読み込みバー）. A thin bar at the top edge
  of the view creeps forward while a view loads, then runs to the end and
  fades when the view is there.
  - Trigger: change of route.
  - Tell: it creeps and never arrives by itself, and it measures nothing. A
    bar that shows a share that is known is a **progress bar**.
  - Build: a fixed bar whose `scale` along the inline axis goes toward a
    share short of the whole, by a long transition on a curve that slows,
    while a class says that the view is loading. A second class takes it to
    the whole from wherever it is, and then fades it. Both are transitions:
    keyframes that a class takes over jump to their end. The script takes
    the classes off once the bar's animations have ended. The bar has no
    role, and a `role="status"` text says that the view is loading. When
    the view is there, the focus goes to its heading.
  - Reduced: no bar. The status text is shown.

## Over the page

- **modal dialog**（モーダルダイアログ）. A dialog appears over the page, which
  dims behind it. It fades in and grows a little, and leaves the same way.
  - Trigger: press.
  - Tell: the page behind is dimmed and cannot be used until the dialog is
    closed.
  - Build: a `dialog` shown with `showModal()`. Closed, it is clear and a
    little small, with transitions of `opacity`, `scale`, `display` and
    `overlay`. `[open]` makes it whole, and `@starting-style` gives `[open]`
    its start. Its `::backdrop` does the same with its color.
  - Reduced: a fade with no growth.
- **modal morph**（ライトボックス、押したものがダイアログに広がる）. What was
  pressed grows into what it opens over the dimmed page, and shrinks back
  into its place on close. A small picture that grows into its large one
  this way is a lightbox.
  - Trigger: press.
  - Tell: one thing in two sizes, and never both at once. A dialog that
    fades in by itself is a **modal dialog**, and a picture carried to
    another page is a **shared element**.
  - Build: one `view-transition-name`, on whichever of the two shows: both
    have it in the style sheet, and a rule takes it from the small one while
    the page `:has()` the open dialog. The script calls `showModal()` and
    `close()` inside `document.startViewTransition()`. The dialog and the
    dimming come with the page's own fade. The dialog's `cancel` event,
    which Escape sets off, is prevented and closes it the same way. Without
    the script, the small picture is a link to the large one.
  - Reduced: the dialog opens and closes at once.
- **sidebar reveal**（ドロワー、横から出るパネル）. A panel as tall as the view
  slides in from a side edge over the page, which dims.
  - Trigger: press.
  - Tell: it comes from an edge and lies over the page. A column of the
    layout that narrows and widens is a **sidebar collapse**.
  - Build: as a **modal dialog**, placed at the edge and as tall as the
    view, with a `translate` by its own width where the dialog has a
    `scale`. `closedby="any"` lets a press on the dimmed page close it where
    the browser knows the attribute, and a button in the panel closes it
    everywhere.
  - Reduced: the panel fades in where it stands.
- **bottom sheet**（ボトムシート、下から出るパネル）. A panel rises from the
  bottom edge of the view over the page, as tall as what it holds.
  - Trigger: press.
  - Tell: it comes from the bottom edge, and a press opens and closes it. A
    sheet that follows a finger from stop to stop is more than this build.
  - Build: as a **sidebar reveal**, on the block axis: the dialog is at the
    bottom edge, as tall as its content, and moved down by its own height
    while it is closed.
  - Reduced: the panel fades in where it stands.
- **popover**（ポップオーバー）. A small panel appears beside the control that
  opened it, and grows from that side.
  - Trigger: press.
  - Tell: the page under it can still be used, and a press outside it or
    Escape closes it. It grows from the control and not from its own middle.
  - Build: the `popover` attribute, and a button with `popovertarget`: no
    script opens it. Closed, it is clear and a little small, with the four
    transitions of a **modal dialog**, and `:popover-open` makes it whole,
    with its start in `@starting-style`. Inside `@supports` for anchor
    positioning, the button has an `anchor-name`, and the panel a
    `position-anchor`, a `position-area` and its `transform-origin` at the
    corner next to the button. The margin a browser gives a popover is taken
    off there, since it would center the panel. Outside it, the panel is
    where the browser puts a popover, in the middle of the view.
  - Reduced: a fade with no growth.
- **dropdown origin reveal**（ドロップダウンメニュー）. A list of choices opens
  under its button, growing from the button's corner, and its items arrive
  one after another.
  - Trigger: press.
  - Tell: the list grows from where the button is, and the items come in
    order from the top.
  - Build: a **popover** that holds links. Each item has its place in a
    custom property, and a transition of `opacity` and `translate` that
    waits by it. A rule in `@starting-style` for the items of the open list
    gives them their start: it holds for what is inside an element that has
    just been shown, so no script staggers them. Nothing staggers on the way
    out. A script hides the list when one of its links is followed to a
    part of the same page.
  - Reduced: the list is there at once.
- **tooltip**（ツールチップ）. A short label appears beside a control a moment
  after the pointer rests on it or the focus comes to it, and goes at once
  when they leave.
  - Trigger: hover, focus.
  - Tell: it waits before it shows, and does not wait before it goes. It
    describes its control and holds nothing to press.
  - Build: an element with `role="tooltip"` that the control names in
    `aria-describedby`, placed beside the control and out of sight with
    `visibility`. It shows by `:focus-visible` of the control, and by
    `:hover` of the wrapper of both under `@media (hover: hover)`. The
    transition and its delay are on the shown state alone, so the label
    leaves at once. A strip between the two keeps the hover while the
    pointer crosses onto the label. A script hides the label on Escape,
    until the pointer and the focus have both left.
  - Reduced: the label fades in after the same wait, with no travel.

## The controls of a page's navigation

- **icon morph**（アイコンモーフ、三本線が×になる）. The three lines of a menu
  button turn into a cross as the menu opens, and back as it closes.
  - Trigger: press, change of state.
  - Tell: the same lines become the cross, and no icon is put in place of
    another. An outline that changes point by point is a
    **svg path morph**.
  - Build: three elements for the lines, with transitions of `translate`,
    `rotate` and `opacity`. `aria-expanded="true"` on the button brings the
    outer two to the middle and turns them opposite ways, and fades the
    middle one. The lines are hidden from assistive technology, and the
    button has a name in words. The script sets `aria-expanded` and shows
    the menu.
  - Reduced: the icon changes at once.
- **sidebar collapse**（サイドバーを畳む）. A side column narrows to a rail of
  icons as the content beside it takes the room, and widens again.
  - Trigger: press.
  - Tell: the content beside the column moves with it. A panel that slides
    in over the page is a **sidebar reveal**.
  - Build: the page's grid has a transition of `grid-template-columns`
    between two lists of as many columns, in lengths the target names. The
    narrow list holds where the grid `:has()` the button with
    `aria-expanded="false"`, and there the labels fade and stay the links'
    names. The column clips and does not wrap, and the focus ring is drawn
    inside what has it, where the clip does not cut it. This lays the page
    out again at every frame, which the building guide says of a width.
    Without `:has()` the column stays wide: a class the script sets on the
    grid does the same in every browser.
  - Reduced: the column changes at once.
- **carousel**（カルーセル、スライドショー）. One slide shows at a time, and the
  slides change by themselves after a while, the old one fading into the
  new, with buttons for the one before, the next and a pause.
  - Trigger: time, press.
  - Tell: it turns by itself, and stops for a reader. A row that the reader
    scrolls from slide to slide is a **scroll snap**.
  - Build: the markup is the slides, one after another, and the script makes
    them a carousel. It gives the container `role="region"`,
    `aria-roledescription="carousel"` and a name, gives each slide
    `role="group"`, `aria-roledescription="slide"` and its place among them,
    and stacks them in one cell of a grid. A slide that is not the current
    one is clear, and `visibility` takes it out once the fade has ended. A
    timer shows the next slide only while the reader has not paused it, the
    pointer is not over it, the focus is not in it and reduced motion is not
    asked for. `aria-live` is `off` while it turns and `polite` while it
    does not. The pause button comes first, and its words say what it does
    now.
  - Reduced: it does not turn by itself, and the buttons change the slide at
    once.

## Sources

- **Nine names** are also names of entries in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio: view crossfade, shared element, route
  slide, circular view transition, modal morph, sidebar reveal, dropdown
  origin reveal, tooltip and icon morph. The names are taken, and nothing
  else: every description and every build is this package's own.
- **View transitions** are specified in CSS View Transitions,
  [Level 1](https://www.w3.org/TR/css-view-transitions-1/) for one document
  and [Level 2](https://www.w3.org/TR/css-view-transitions-2/) for a change
  of page and for the types of a transition. The `pageswap` and `pagereveal`
  events are those of
  [HTML](https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-pageswapevent-interface).
- **The `dialog` element and the `popover` attribute** are the platform's
  own, of HTML:
  [the dialog element](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element)
  and [popover](https://html.spec.whatwg.org/multipage/popover.html#the-popover-attribute).
  A popover is placed beside its control by
  [CSS Anchor Positioning](https://www.w3.org/TR/css-anchor-position-1/).
- **The tooltip and the carousel** follow the patterns of the ARIA Authoring
  Practices Guide:
  [tooltip](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) and
  [carousel](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/).
- **What a hover or a focus shows, and what turns by itself**, are held by
  the Web Content Accessibility Guidelines 2.2:
  [1.4.13 Content on Hover or Focus](https://www.w3.org/TR/WCAG22/#content-on-hover-or-focus),
  level AA, and
  [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  level A.
