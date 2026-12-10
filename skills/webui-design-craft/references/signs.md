# The signs of a screen nobody designed

What to look for in the audit. A sign is something on the screen that often
costs its reader. Each one below says what it costs, how it is corrected and
how to tell that it is fixed.

- **A sign is a candidate.** It is a finding only where it costs the reader
  of this screen something, and a finding is weighed against the direction.
  What the approved direction gives to an element stays. What the target's
  design system settles is kept, and reported where it fails a check that
  holds under any brand.
- **No sign is a matter of taste.** A gradient, a heavy weight, a round
  corner or a centered headline is no sign. The signs are about what such a
  thing does where nobody chose it: it is everywhere, it hides the text, or
  it says something that is not so.
- **A correction names no value.** The value comes from the target, or from
  the approved direction.
- **Some signs a check can find.** Where `webui_page_read` is available, its
  `check` reports text under the contrast its rules ask, a control or an
  image with no name, and a focus stop with no visible indicator. The other
  signs are found by looking at the rendered screen. Where the tool is
  missing, all of them are.

## Surfaces

- **Emphasis on every surface.** The cards, the borders, the badges and the
  buttons each carry a hue, a gradient or a glow of their own.
  - Costs: emphasis works by being rare. Where everything claims the eye, the
    reader cannot tell what the view is about.
  - Correction: the color and the effects go to the moments the direction
    names, and the rest takes the target's plain surfaces.
  - Fixed when: with the moments covered, nothing left on the view asks to be
    read first.
- **Text on a ground that changes behind it.** Text sits on a translucent
  panel, a picture or a gradient.
  - Costs: its contrast differs from place to place, and the worst place may
    not be readable.
  - Correction: a ground the text can rely on, or a check at the worst place.
  - Fixed when: the contrast holds over the lightest and the darkest part of
    what is behind the text, at each width.
- **Frames louder than what they hold.** Borders are saturated or strong
  around every box.
  - Costs: the reader sees a grid of frames before any content.
  - Correction: separate by space or by tone first, and give a border only
    the strength the separation needs.
  - Fixed when: with eyes half closed, the content is seen before its frames.
- **Distances nobody chose.** Values fall between the steps of the scale, and
  peers differ: one card's padding from the next, one row's height from the
  next.
  - Costs: peers look unrelated, and a difference of a few pixels reads as a
    mistake.
  - Correction: every distance is a step of the target's scale, or of the one
    the direction settled, and peers share theirs.
  - Fixed when: the distinct distances on the screen are the steps of one
    scale, and the measured peers are equal. Look at the navigation first.
- **A heading nearer to what is above it.** A section floats in space and
  crowds the one that follows.
  - Costs: the reader groups by nearness, and takes the heading for the end
    of the section before it.
  - Correction: less space inside a group than between two groups.
  - Fixed when: every heading is closer to its own content than to what comes
    before it.

## Navigation and controls

- **A mark that is not the brand's.** The logo is drawn with effects the
  brand does not have, or is a shape made up for the screen.
  - Costs: the reader cannot tell whose product this is.
  - Correction: the brand's own mark as the brand gives it. Where there is
    none, the name in the interface's type, and a question to the person.
  - Fixed when: the mark is the brand's file, or the person approved what
    stands in for it.
- **Badges that state nothing.** Many items carry a tag ("New", "Hot", a
  glowing count) that no fact stands behind.
  - Costs: a badge claims a state. Where most items have one, the reader
    stops reading them, and misses the one that is true.
  - Correction: keep a badge that states a fact about its item, such as a
    real plan or a real count, and drop the rest.
  - Fixed when: each badge states something a reader could check.
- **One shape for what is pressed and what is read.** Buttons, tags, fields
  and cards share one outline.
  - Costs: the reader cannot tell a control from a label without trying it.
  - Correction: the shapes follow the target's kinds, so that what can be
    pressed looks unlike what is only read.
  - Fixed when: a person can point at every control on a still picture.
- **The current place looks like the rest.** The item of the navigation for
  this view is drawn like the others, or differs by a tint alone.
  - Costs: the reader does not know where they are.
  - Correction: a state of its own for the current item, told by more than a
    color.
  - Fixed when: the current item can be found on a picture in shades of gray,
    and is named as current to a screen reader.
- **A sentence for a placeholder, and no label.** A field explains itself in
  gray text that goes away at the first key.
  - Costs: the words are cut off at a narrow width and gone while typing, and
    a field with no label has no name for a screen reader.
  - Correction: a label that names the field, and a placeholder, if any, of a
    word or two.
  - Fixed when: nothing is cut off at the narrowest width, and the field has
    an accessible name.

## Text and numbers

- **Text filled with a gradient or an effect.**
  - Costs: the contrast changes along the line, and its weakest part may be
    under what the text needs.
  - Correction: a solid color of the role. Where the direction gives the
    effect to one heading, keep it there.
  - Fixed when: the weakest part of each filled text holds the contrast.
- **Weight on everything.** Headings, labels, figures and buttons are all
  heavy.
  - Costs: where everything is stressed nothing is, and the reader cannot
    find the heading.
  - Correction: weight goes to what the hierarchy names, and size and tone
    carry the rest.
  - Fixed when: the heavy text of a view is a short list, and each entry has
    a reason.
- **Sentences in capitals.** Whole lines are set in capitals, or typed so in
  the source.
  - Costs: words lose their outlines and read slower, and a screen reader may
    read a word typed in capitals letter by letter.
  - Correction: capitals for short labels, where the target uses them, and
    made by the style, not typed.
  - Fixed when: no capitals run past a few words, and the source holds the
    text in its normal case.
- **Sizes with no scale.** Many sizes a pixel or two apart, and one role at
  several sizes.
  - Costs: the reader cannot tell the levels apart, and two things of one
    level look like two kinds.
  - Correction: every size is a step of one scale, and each role has one.
  - Fixed when: the distinct sizes on the screen are the steps, and each role
    names its own.
- **Several tints for one role of text.** Secondary text comes in three
  shades that differ by a little.
  - Costs: a difference that means nothing is read as one that does, and the
    palest shade may fall under the contrast text needs.
  - Correction: one color for each role.
  - Fixed when: each color of text on the screen belongs to one role, and
    each holds its contrast on its surface.
- **Numbers written differently where they are compared.** One figure has two
  decimals and the next has none, or digits of differing widths stand in one
  column.
  - Costs: the reader compares by length and by place, and both mislead.
  - Correction: one precision and one way of grouping digits, and figures of
    one width where numbers stand under each other.
  - Fixed when: the digits of a column line up, and like figures are written
    alike.
- **Small text squeezed to fit.** A size was lowered, or the letters were
  drawn together, to get a line into its box.
  - Costs: the text cannot be read at a phone's width.
  - Correction: fewer words, or more room.
  - Fixed when: the smallest text of the screen is readable as rendered at
    each width, and is at least the target's smallest size where it has one.

## Words

- **A title that does not say where the reader is.** The largest text of a
  view greets, or cheers, and names nothing.
  - Costs: the reader looks to the title to learn what the view holds, and
    learns nothing there.
  - Correction: the name of the view, or of the period or the thing it shows.
    A greeting may stand beside it where that is the target's voice.
  - Fixed when: the title alone tells a returning reader which view this is.
- **A change with nothing to compare it with.** "Up 18%", with no period and
  no base.
  - Costs: the figure cannot be read as good or bad, large or small.
  - Correction: say what it is compared with: "18% more orders than in the
    week before".
  - Fixed when: every change names its base. Where the page does not hold it,
    ask the person, and do not make one up.
- **A claim nobody can source.** A count of customers, a multiple of speed, a
  row of stars that links to no review.
  - Costs: the reader is told something that may not be so.
  - Correction: show it to the person, who confirms it, makes it exact or
    drops it.
  - Fixed when: each claim has a source the person gave, or is gone, and the
    report lists them.
- **Placeholder content.** Filler text, a row of zeros, a name in brackets.
  - Costs: nobody can judge the layout at the real lengths, and the filler
    may ship.
  - Correction: content the product could really show, at the lengths it
    would really have.
  - Fixed when: no filler is left, and the report says which content was made
    up to stand in.
- **Words that fit any product.** A headline promises to "transform the way
  you work", and a feature is "smart", "effortless" or "powerful".
  - Costs: having read them, the reader still does not know what the product
    does.
  - Correction: what it does and for whom, from facts the page or the person
    gave.
  - Fixed when: the sentence would be false under a competitor's name.
- **A control named for the act of pressing it.** "Click here", "Submit", and
  six links that each say "Learn more".
  - Costs: the reader cannot tell what will happen, and read out of their
    place, as a screen reader lists them, the names tell nothing apart.
  - Correction: name what the control does or where it leads.
  - Fixed when: each name read alone says what follows.

## Icons

- **Emoji standing for icons.** An emoji marks an item of the navigation, a
  status or a kind.
  - Costs: each platform draws it with its own font, so its shape, its size
    and its color are not the interface's, and a screen reader reads its name
    aloud.
  - Correction: an icon of the target's set, or the label alone. Where the
    direction gives emoji a place, as an illustration, they stay there.
  - Fixed when: the mark looks the same on each platform, and is hidden from
    a screen reader where it repeats its label.
- **An icon that marks nothing.** A sparkle beside every feature, a glyph
  before every heading.
  - Costs: a mark with no meaning teaches the reader to pass over marks.
  - Correction: drop it, or keep it where it tells something the label does
    not.
  - Fixed when: for each icon, one sentence says what it adds.
- **Icons from several sets.** Outlines beside filled shapes, thin strokes
  beside thick, three sizes in one list.
  - Costs: a difference in drawing reads as a difference in kind or in
    weight, where there is none.
  - Correction: one set, and one size and one weight for each role.
  - Fixed when: the icons of one role differ in what they show and in nothing
    else.
- **Icons out of line.** The icons of a list differ in width, so each label
  starts at a place of its own.
  - Costs: the eye cannot run down the labels.
  - Correction: one box for the icons of a list, and one gap to the label.
  - Fixed when: the labels of a list start on one line.
- **A control that is an icon alone, with no name.**
  - Costs: a screen reader says "button" and no more, and a sighted reader
    must guess from the drawing.
  - Correction: an accessible name, and a label or a hint on hover and on
    focus where the drawing is not a common one.
  - Fixed when: every control has a name, which the page check reports
    otherwise.

## Displays of data

- **Color in a chart that means nothing.** Each bar has a hue of its own, or
  a fill fades from one color to another, and the data has no such
  difference.
  - Costs: a reader takes a color for a category, and looks for a legend that
    does not exist.
  - Correction: a color stands for something in the data, or the marks share
    one.
  - Fixed when: for each color of a chart, one can say what it stands for.
- **Series that cannot be told apart.** Four lines in four shades of one hue,
  named in a legend far from them.
  - Costs: the reader cannot follow one series, and a reader who does not see
    the hues cannot at all.
  - Correction: tell series apart by more than a hue, and name each where it
    is.
  - Fixed when: each series can be followed on a picture in shades of gray.
- **A chart too small to read, in every card.** A tiny line or a row of bars
  sits under each figure.
  - Costs: it takes the eye and tells nothing the figure did not.
  - Correction: the figure with what it is compared with, and a chart where
    the shape of the data is the point.
  - Fixed when: each chart answers a question its figure alone does not.
- **Unequal things shown as equals.** The one figure the view is for sits in
  a card like the five beside it.
  - Costs: the reader must read everything to find what matters.
  - Correction: decide what is primary on the view, and give it the size or
    the place. Things that are peers stay alike.
  - Fixed when: a person shown the view for a moment can say what it is
    about.
- **A form that does not fit the data.** A line joins categories that have no
  order, or a circle is cut into a dozen shares.
  - Costs: the reader sees a trend, or compares angles, where the data has
    neither.
  - Correction: a line for what is continuous, bars for what is compared item
    by item, parts of a whole for a few shares.
  - Fixed when: what the form suggests, such as order, a trend or a whole, is
    true of the data.
- **A figure or a chart with no unit, scale or period.**
  - Costs: the reader cannot tell what was counted, or over what time.
  - Correction: name the unit and the period, and give an axis its scale.
  - Fixed when: each figure can be read aloud as a full sentence.

## The first screen of a marketing page

- **Decoration behind the headline.** Shapes, a grid, particles or a field of
  light lie under the largest text of the page.
  - Costs: the headline is harder to read, and the largest area of the screen
    says nothing of the product.
  - Correction: a plain ground, or a view of the product or of its world,
    with room kept free for the words.
  - Fixed when: the headline holds its contrast at every point behind it, and
    one sentence says what the picture shows of this product.
- **Something read before the headline that says less than it.** A pill above
  the headline announces what is no news.
  - Costs: the first words a reader meets are spent.
  - Correction: drop it, or let it link to the news it names.
  - Fixed when: what stands above the headline is true, dated or linked, or
    nothing stands there.
- **Several actions of one weight.** Three buttons alike, a row of faces and
  a field for an address, under one headline.
  - Costs: the reader is left to choose with no help, and many choose
    nothing.
  - Correction: decide which action is primary, and give the others less
    weight or another place.
  - Fixed when: one action is seen first at each width.
- **A grid of features that fit any product.** Six cards, each an icon, two
  words in bold and a line that could stand on any page.
  - Costs: a wall of equal claims is passed over, and the reader learns
    nothing of what the product does.
  - Correction: the few things the product really does, each said with what
    it does to what.
  - Fixed when: each card would be false under a competitor's name.

## Imagery

- **A picture that could illustrate anything.** Glossy shapes, a cloud of
  light, a robot or a glowing brain for anything a machine does.
  - Costs: the largest thing on the screen tells the reader nothing of the
    product.
  - Correction: a view of the product, of what it makes or of its world, or
    no picture.
  - Fixed when: one sentence says what the picture shows, and why this
    product and no other would show it.
- **A picture in every section.**
  - Costs: each one is weight to load and a claim on the eye, and none stands
    out.
  - Correction: a picture where it tells something, and none where it does
    not.
  - Fixed when: each picture left has its sentence, as above.
- **A picture whose edges do not meet the page.** Its ground is a shade off
  the page's, or its corners are square in a round frame.
  - Costs: it reads as pasted on, and as a mistake.
  - Correction: a ground of the page's color, an edge that fades, or a frame
    drawn on purpose.
  - Fixed when: in each color scheme, the edge meets the page or is a frame.
- **Text and controls drawn into a picture.** A screenshot or a rendering
  holds the words a reader needs, or a button that cannot be pressed.
  - Costs: such text is not read aloud, not translated and not sharp when
    enlarged, and such a button does nothing.
  - Correction: the words and the controls in the page, over a picture
    without them.
  - Fixed when: the page read with pictures off still says everything.
- **Details that contradict each other.** A number in the picture differs
  from the same number beside it.
  - Costs: the reader sees it, and trusts the rest less.
  - Correction: one story across the picture and the page: the same names,
    numbers and dates.
  - Fixed when: every detail that appears twice appears the same.
- **A picture with no size, or with no alternative.**
  - Costs: the page jumps as the picture loads, and a reader who does not see
    it is told nothing, or is read a file name.
  - Correction: its dimensions in the markup, and a text alternative, or a
    mark that it is decoration.
  - Fixed when: nothing moves as the page loads, and the page check reports
    no image without an alternative.

## Motion and states

- **A loop on something that is not live.** A badge pulses, a card floats, a
  glow breathes, with no end.
  - Costs: it draws the eye from the reading again and again, and says "this
    is changing" of something that is not.
  - Correction: stillness. A loop stays on what is live, with a way to stop
    it.
  - Fixed when: nothing on the screen moves by itself for more than a moment,
    or what does is live and can be paused.
- **Content that waits for its entrance.** Every block fades or flies in as
  the page opens or scrolls.
  - Costs: the reader waits to read, and a block that never enters the view
    the right way is never shown.
  - Correction: content that is there at once. An entrance stays where the
    direction gives one.
  - Fixed when: the page can be read from its first frame, and with motion
    turned off.
- **Motion with no reduced form.** Things travel with the scroll or the
  pointer, whatever the reader's system asks.
  - Costs: for some readers, motion that travels brings on dizziness or
    nausea.
  - Correction: under `prefers-reduced-motion: reduce` nothing travels, and a
    state changes at once or by a fade.
  - Fixed when: with that setting on, the screen shows every state and moves
    nothing across it.
- **A transition on everything.** One rule animates every property of an
  element, or a hover makes an element grow.
  - Costs: things move that nobody meant to move, and a neighbor jumps when
    the pointer passes.
  - Correction: a transition names its properties, and a hover moves nothing
    out of its place.
  - Fixed when: passing the pointer over the screen moves no neighbor.
- **A control with a state missing.**
  - Costs: a keyboard user cannot see where the focus is, and nobody can tell
    a disabled control from one that is slow.
  - Correction: each state that applies: hovered, focused, pressed, disabled.
  - Fixed when: each control was put into each of its states and looked at,
    and the page check reports no focus stop without an indicator.
- **A view of data with a state missing.**
  - Costs: with no data, a slow answer or an error, the reader meets a blank
    box or a broken one.
  - Correction: each state that applies: empty, loading, failed, and longer
    than its box.
  - Fixed when: each view was looked at in each of its states.
- **A state told by color alone.** An error is a red border, a selection is a
  tint.
  - Costs: a reader who does not tell the colors apart does not get the
    state.
  - Correction: a second sign beside the color: a word, an icon, a weight or
    a shape.
  - Fixed when: each state can be told on a picture in shades of gray.

## After the passes

Read these four once the passes are done. None is a sign by itself: each is
what fills the place of a decision nobody made.

| What is on the screen                                                                        | The decision that was skipped                              |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| An empty frame, or a picture from stock, where the main visual should be                     | what the screen shows of the product: the visuals pass     |
| The look of another kind of product: a choir's rehearsal planner drawn like a trading screen | the world of the direction, and what it gives to the color |
| A headline that would hold under a competitor's name                                         | the product line of the direction, and the copy pass       |
| A screen that could be the framework's starting page with the name changed                   | the moments and the signature of the direction             |

Where one is found, go back to the line of the direction it names, and to
its pass.

## Sources

The checks of accessibility named above are from the Web Content
Accessibility Guidelines 2.2 of the W3C. Each criterion has conditions and
exceptions this file does not repeat:

- [1.1.1 Non-text Content](https://www.w3.org/TR/WCAG22/#non-text-content),
  level A: a text alternative for a picture, and decoration that assistive
  technology can ignore.
- [1.4.1 Use of Color](https://www.w3.org/TR/WCAG22/#use-of-color), level A:
  a state or a series is not told by color alone.
- [1.4.3 Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum),
  level AA: the contrast of text, on a ground that changes and in a filled
  text as anywhere.
- [1.4.5 Images of Text](https://www.w3.org/TR/WCAG22/#images-of-text), level
  AA: text is text, and not a picture of it, where the page can show it so.
- [2.2.2 Pause, Stop, Hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide),
  level A: what moves by itself for more than five seconds beside other
  content can be paused, stopped or hidden.
- [2.4.7 Focus Visible](https://www.w3.org/TR/WCAG22/#focus-visible), level
  AA: a visible indicator of the keyboard's focus.
- [4.1.2 Name, Role, Value](https://www.w3.org/TR/WCAG22/#name-role-value),
  level A: a control has a name and a state that a program can read.
