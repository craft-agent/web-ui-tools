# Motion of numbers, charts and drawn paths

The entries in which what moves is a figure, a chart or a line of a drawing,
whatever sets it off. Read [building.md](building.md) first: it holds for
every build here.

What holds for all of them:

- **The data is there without the motion, and without sight.** Every chart
  has its numbers in the document as text: a table beside it, or the figure
  of each mark. The drawing has a name that says what it shows. A figure
  that counts is its final value for assistive technology from the start.
- **A chart is whole where the script does not run.** A start state that
  hides a bar or a line is armed, as the building guide says.
- **Under reduced motion nothing draws itself, grows or counts.** The final
  state is there at once.
- **A line is drawn by its dash.** A `pathLength` gives a path a length to
  count in, one dash covers it, and a `stroke-dashoffset` of that length
  hides it. The gap after the dash is longer than the path: after a gap as
  long as the path, a second dash begins at the path's end, and a round cap
  shows it as a dot before the line is drawn, at some sizes. Dashes begin again at every start within a path, so a path with
  two starts draws both parts at once: a stroke that is drawn is a path with
  one start.

## Numbers

- **count-up**（カウントアップ）. A figure counts from nothing up to its value as
  it comes into view, fast at first and slowing into the value.
  - Trigger: entering the view.
  - Tell: it ends on the true value and stays there. Its digits keep one
    width, so the line does not shake.
  - Build: the figure has `tabular-nums`, and an observer starts the count
    once. A script cannot work a CSS curve out from its text, so it starts
    an animation with no keyframes, which carries the target's duration and
    curve, and at each frame writes the value times that animation's
    progress, which is already eased. A copy of the final value that is not
    seen stands before the figure for assistive technology, and the one that
    counts is hidden from it. Where the script does not run, the figure is
    as it was written.
  - Reduced: the value is there.
- **number ticker**（数字のロール）. When a figure changes, each digit that
  changes rolls to its new value like the wheel of a counter, and the digits
  that stay stand still.
  - Trigger: change of state.
  - Tell: each digit moves by itself, and only when it has changed. A figure
    that runs through every value between is a **count-up**.
  - Build: each digit is a window one line high over a wheel of the ten
    digits. The wheel's `translate` is the digit times a tenth of the
    wheel's height, from a custom property the script writes, with a
    transition. The wheels are hidden from assistive technology, and the
    whole number stands beside them in a `role="status"` text. The wheels
    are in the markup with their digits, so the number shows where the
    script does not run.
  - Reduced: the digits change at once.

## Charts

- **staggered bar chart**（棒グラフが伸びる）. The bars of a chart grow from the
  baseline to their values, one after another, as the chart comes into view.
  - Trigger: entering the view.
  - Tell: every bar grows from the same line and ends at its value.
  - Build: each bar has its height from its value, and its `transform-origin`
    at the baseline. Armed, its `scale` along the block axis is nothing. The
    class an observer adds sets it to the whole, with a delay by the bar's
    place. The name and the figure of each bar are text beside it.
  - Reduced: the bars are there.
- **chart draw**（折れ線が描かれる）. The line of a chart draws itself from its
  first point to its last as it comes into view.
  - Trigger: entering the view.
  - Tell: the line is drawn in the order of its data.
  - Build: one `path` with a `pathLength`, and one dash as long as the path.
    Armed, its `stroke-dashoffset` hides it. The class sets the offset to
    nothing, with a transition. The drawing has a name, and a table beside
    it has the figures.
  - Reduced: the line is there.
- **donut segment draw**（ドーナツグラフの描画）. The segments of a donut chart
  sweep in one after another, each from where the one before ended.
  - Trigger: entering the view.
  - Tell: each segment starts at the end of the last, so the ring closes in
    one turn.
  - Build: one `circle` for each segment, with a `pathLength`, a
    `stroke-dasharray` of its share and then the whole, and a
    `stroke-dashoffset` that puts it at its start. Armed, the dash is
    nothing. Shown, it grows to the share at one speed, each segment after
    the one before. The transition is of the dash and not of the offset: an
    offset that moved would slide a hidden dash over the segment before. The
    shares are text, in a list beside the drawing.
  - Reduced: the donut is there.
- **chart update**（グラフの更新）. When the data of a chart changes, each bar
  goes from its old value to its new one.
  - Trigger: change of state.
  - Tell: a bar moves from where it was. A chart that starts from nothing at
    every change is a **staggered bar chart** played again.
  - Build: the values are custom properties the script writes on each bar,
    and the bar's `scale` along the block axis reads them, with a
    transition. The figures are text, and a `role="status"` text says which
    data is shown.
  - Reduced: the bars jump to their values.
- **gauge**（ゲージ）. A needle turns to a value on a half-round scale, and
  settles.
  - Trigger: change of state.
  - Tell: one needle about one foot, whose angle is the value.
  - Build: the needle is drawn upright and turns about its foot
    (`transform-box: fill-box`, with its `transform-origin` at its lower
    end). Its `rotate` is worked out from a share the script writes into a
    custom property, with a transition. The wrapper has `role="meter"` with
    its value and a text of it, and the drawing is hidden from assistive
    technology.
  - Reduced: the needle jumps.
- **series highlight**（系列の強調）. While the pointer is over one series of a
  chart, or the focus is on its name in the legend, that series stays full
  and the others fade back.
  - Trigger: hover, focus.
  - Tell: nothing moves. The others give way by fading.
  - Build: the lines and the buttons of the legend share a name in an
    attribute. One rule fades every line while the chart `:has()` a line or
    a name that is under the pointer, has the focus or is pressed, and a
    more specific rule for each series keeps its own line full. A rule that
    fades "the others" at once fails when the focus is on one name and the
    pointer on another. The hover is under `@media (hover: hover)`. A press
    on a name keeps its series, so that a finger can hold the highlight.
    Without `:has()` nothing fades.
  - Reduced: the others fade back at once.

## Paths

- **svg stroke draw**（線画が描かれる）. A drawing of several strokes draws
  itself, stroke by stroke.
  - Trigger: entering the view.
  - Tell: each stroke is drawn along its length, and they come in an order.
  - Build: as a **chart draw**, for several paths, each with a `pathLength`
    and a delay by its place. The drawing has a name and a caption.
  - Reduced: the drawing is there.
- **svg path morph**（パスモーフ）. One shape changes smoothly into another.
  - Trigger: press, change of state.
  - Tell: every point of the outline travels to its place in the new one.
    Two shapes that fade through each other are a **crossfade**.
  - Build: the two shapes are written with the same commands in the same
    order, with a point written twice where one shape has fewer. The script
    changes the path's `d` attribute, and the style sheet gives `d` a
    transition. Where `d` is a property the change takes the transition,
    and elsewhere the shape changes at once. A button whose icon morphs
    changes its words too.
  - Reduced: at once.
- **motion path**（パスに沿って動く）. A mark travels along a drawn route, and
  turns with it.
  - Trigger: press, change of state.
  - Tell: the mark keeps to the line, and faces the way it goes.
  - Build: `offset-path` holds the same path data as the drawn route,
    keyframes take `offset-distance` from the start to the end, and
    `offset-rotate: auto` turns the mark. On an element of an SVG, the
    path's numbers are the drawing's own units. All of it is inside
    `@supports`: without it a `transform` places the mark at the route's
    end. A `role="status"` text says what the travel means.
  - Reduced: the mark is at the end of the route at once.

## Sources

- **Seven names** are also names of entries in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio: count-up, number ticker, staggered bar
  chart, chart draw, donut segment draw, svg stroke draw and svg path morph. The names are
  taken, and nothing else: every description and every build is this
  package's own.
- **motion path** is the platform's own word: `offset-path` and
  `offset-distance` of [Motion Path](https://www.w3.org/TR/motion-1/).
- **The dash of a stroke**, `pathLength` and the `d` property are specified
  in SVG 2, under
  [painting](https://www.w3.org/TR/SVG2/painting.html#StrokeDashing) and
  [paths](https://www.w3.org/TR/SVG2/paths.html#TheDProperty).
- **The `meter` role** is that of
  [WAI-ARIA](https://www.w3.org/TR/wai-aria-1.2/#meter).
