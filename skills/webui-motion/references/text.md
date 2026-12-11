# Motion of text

The entries in which the words themselves move, whatever sets them off. Read
[building.md](building.md) first: it holds for every build here.

What holds for all of them:

- **The text stays text.** A reader, a screen reader, a search and a copy
  get the whole sentence, in order. Where a script cuts a text into words or
  letters, it gives the sentence once to assistive technology and hides the
  pieces from it, or it leaves the pieces in the line with their spaces, so
  that the text reads as it did. An `aria-label` does this on a heading; on
  a paragraph a copy that is not seen stands in.
- **The script does the cutting.** The markup holds the plain sentence, so
  where the script does not run nothing is cut and nothing is hidden.
- **A clock can be in the style sheet.** An animation with no keyframes has
  a duration and nothing to show. A script follows its turns and its end,
  and reads how far it has come; `animation-play-state` pauses it, and under
  reduced motion it is not there.
- **What turns by itself stops.** It runs a set number of times, or it has a
  button that pauses it, and it pauses under the pointer.
- **Words that are faint for a while are still read.** The faintest state a
  motion passes through has the contrast text needs.

## Appearing

- **text reveal**（テキストリビール）. A heading appears word after word, each
  rising a little as it fades in.
  - Trigger: load, entering the view.
  - Tell: the words come in the order they are read, a moment apart. Whole
    lines that rise from behind an edge are a **line rise**.
  - Build: a script cuts the heading's text at its spaces and wraps each
    word in an inline block that carries its place in a custom property,
    leaving the spaces as text. Keyframes on a word start from no `opacity`
    and a `translate`, fill both ways, and wait by the word's place times a
    step. The script sets the sentence as the heading's `aria-label` and
    hides the pieces from assistive technology. Without the script there are
    no pieces, and nothing is hidden.
  - Reduced: the heading fades in once, with no rise and no wait.
- **line rise**（行がせり上がる）. Each line of a heading rises into view from
  behind the lower edge of its own line, as if out of a slot, one line after
  another.
  - Trigger: entering the view, load.
  - Tell: an edge that does not move cuts the line, and nothing fades. Words
    that fade and rise where they stand are a **text reveal**.
  - Build: each line is a block that clips, around an inner block. Armed,
    the inner one is moved down by its own height. An observer adds a class,
    and the inner block goes to its place by a transition, later by its
    line's place. The observer watches the heading: below its slot an inner
    block is clipped away, and is never reported as in the view. The lines
    are in the markup, since where a line ends is the author's to say here.
  - Reduced: the lines fade in where they stand.
- **typewriter**（タイプライター）. A line appears letter by letter, as if
  typed, with a caret at its end.
  - Trigger: load, entering the view.
  - Tell: the letters come at one pace, in order, with nothing between two
    of them. The caret blinks a few times after the last, and goes.
  - Build: the line stays one text, and its box is what grows. A script
    counts the letters into a custom property and adds a class, under which
    the line does not wrap, clips, and has a `width` of that many `ch`
    animated from nothing in as many `steps()`. The caret is the border at
    the line's end, which a second animation blinks a set number of times.
    When both have finished, the script takes the class off, so that the
    line can wrap again. This holds for one line, in a face whose letters
    have one width.
  - Reduced: the whole line at once, with no caret.
- **scramble**（スクランブル）. A word settles out of random characters, from
  its first letter to its last, until it reads.
  - Trigger: load, press.
  - Tell: the letters that have settled stay, and the rest go on changing.
    The line keeps its width, in a face whose letters have one width.
  - Build: a script writes the text at each frame: the letters before a
    point are the word's own, the rest are random, and the spaces are kept.
    The point follows the progress of an animation with no keyframes, which
    carries the duration. The heading has the word as its `aria-label`, and
    the text that changes is hidden from assistive technology. At the end
    the plain text is put back and the label is removed.
  - Reduced: the word is there, untouched.

## Turning and passing

- **word swap slot**（単語の入れ替え）. One word of a sentence gives way to
  another, again and again: the old one leaves upward as the new one comes
  from below.
  - Trigger: time.
  - Tell: one slot in a sentence that stays, with one word in it at a time.
  - Build: the markup is the plain sentence with all the words in it. The
    script arms it: the words share one cell of an inline grid that clips,
    one is in place, and classes send the one before it upward and bring the
    next from below, with a transition on those two alone. The clock is an
    animation with no keyframes, whose turns the script follows, so that
    `animation-play-state` pauses it under the pointer and by a button. A
    screen reader gets the whole sentence once, and never hears the turning.
  - Reduced: the whole sentence stands still, as it does where the script
    does not run.
- **marquee**（マーキー、流れる文字）. A strip of short notices travels sideways
  at one speed, again and again, with no gap where it wraps.
  - Trigger: time.
  - Tell: one speed, one direction, and a seam nobody sees.
  - Build: the script copies the list, hides the copy from assistive
    technology and makes it `inert`, and puts it after the list in a row
    that clips. Each copy is at least as wide as the strip, and travels by
    its own width, linear and without end. The strip pauses under the
    pointer, while the focus is in it, and by a button. A link in it is
    clipped away as it passes though it has the focus, so what a reader must
    reach is not put in a strip.
  - Reduced: one list, as a line that wraps.
- **gradient sweep text**（光が走る文字）. A band of light passes across a word
  a few times.
  - Trigger: time.
  - Tell: the letters stand still, and the light crosses them.
  - Build: the word keeps its color. Inside
    `@supports (background-clip: text)` it has a gradient wider than itself,
    clipped to its letters, with a transparent color, and keyframes of
    `background-position` sweep it a set number of times. Then it rests in
    its plain color.
  - Reduced: plain text.

## Marking

- **marker highlight**（マーカーを引く）. A marker's stroke is drawn behind a
  phrase, from its start to its end, as the phrase comes into view.
  - Trigger: entering the view.
  - Tell: the stroke runs through the lines of a phrase in turn, as a hand
    draws it.
  - Build: the `mark` has a background of one color that does not repeat.
    Armed, its `background-size` has no width, and the class an observer
    adds takes it to the whole, with a transition. Left as it is, the stroke
    of a phrase that wraps runs line after line. With
    `box-decoration-break: clone` every line draws at once.
  - Reduced: the mark is there.
- **text fill on scroll**（スクロールで文字が濃くなる）. The words of a
  paragraph go from faint to full, one after another, as the reader scrolls
  through it.
  - Trigger: scroll progress.
  - Tell: it follows the scroll and runs back with it, a word at a time.
  - Build: a script wraps each word in an inline element with its place,
    and the paragraph has a named view timeline. Each word has keyframes
    from a faint `opacity` on that timeline, with an `animation-range` that
    is its place's share of the paragraph's crossing. An inset of the
    timeline ends the filling before the paragraph leaves the view, so that
    the last words are full while they can still be read. All of it is
    inside `@supports` and under `prefers-reduced-motion: no-preference`:
    without them the paragraph is full.
  - Reduced: the paragraph is full.
- **variable font hover**（ホバーで太くなる）. A word gets heavier, smoothly,
  while the pointer is over it or the focus is on it.
  - Trigger: hover, focus.
  - Tell: the weight passes through every weight between. In a face with
    two weights and nothing between, it jumps once, partway.
  - Build: a transition of `font-weight`, in a variable face. The word
    shares one cell of an inline grid with a copy at the heavy weight that
    is not seen, so the box has the width the word grows to, and its
    neighbors do not move.
  - Reduced: the weight changes at once.

## Sources

- **Three names** are also names of entries in
  [モーションリファレンス](https://motion-reference.takayustudio.jp/), a
  catalogue of motion by TakayuStudio: typewriter, marquee and marker
  highlight. The names are taken, and nothing else: every description and
  every build is this package's own.
- **The `mark` element** is the platform's own, of
  [HTML](https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-mark-element),
  and a face with every weight between two is a variable font, of
  [CSS Fonts](https://www.w3.org/TR/css-fonts-4/#font-variation-props).
- **What turns by itself beside other content** for more than five seconds
  can be paused, stopped or hidden:
  [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  level A, of the Web Content Accessibility Guidelines 2.2.
