# The style profile `quiet`

One optional set of preferences for a look: surfaces in grays with almost no
color, one accent, a step of 4px, line icons, two weights of type, plain
words and little motion. The richness of a screen goes to its moments, and
everything around them stays quiet.

## When it applies

- **The request chooses it by name.** A person asks for `quiet`, or accepts
  it where it was offered among the proposals of a direction. Nothing else
  turns it on: no setting, and no judgment that a screen would look better
  with it.
- **Never on a target that has a design system**, even where the request
  names it. Keep the target's values, and say in the report that the profile
  was not applied, and why. A profile fills an absence, and a target's own
  system is never one.
- **It fills what is left open.** The request, the target's brand and what
  the interface already does consistently stand above it. So does the
  approved direction: its world gives the ramp its hue and the accent its
  color, and a mood it names outranks an entry here that the mood
  contradicts.
- **Every entry is a preference.** Another designer could choose otherwise
  and be right. Each entry says what it buys, so that a person can weigh it,
  and a screen that departs from one has no fault for that.
- **What holds under any brand still holds.** An entry marked "Check" names
  what is checked on the screen as rendered, whatever this file says.

Offer it as one alternative among others: its name, the sentence above, and
what it would change on this screen.

## Spacing

- **A step of 4px.** Every distance is a multiple of 4: 4, 8, 12, 16, 20, 24,
  32, 40, 48, 64, 80, 96, 128, and another multiple where a layout needs one.
  A half step of 2px is for gaps inside a dense list and for moving a glyph
  to its optical center.
  - Buys: a step small enough for dense controls, on which two neighbors of
    the scale still look different.
- **Distances by nearness.** 4 to 12 inside a control, 2 to 8 between the
  rows of a list, 12 to 24 between groups, 32 to 64 between the sections of
  an app, 80 to 128 between the sections of a marketing page.
  - Buys: each level of grouping is at least about twice the one inside it,
    so nearness alone shows what belongs together.
- **Density by region.** 16 of padding in a sidebar, 20 to 24 in a card, 24
  to 32 at the edges of the page.
  - Buys: navigation that stays compact beside content that has room.
- **Rows of 32 or 36.** 32 where a list is compact, 36 otherwise. On touch a
  row is 40 to 44 high, and what takes the press reaches 44 by 44.
  - Buys: many rows on a screen for a pointer, and on touch the size that
    WCAG's enhanced criterion asks.

## Color

- **One neutral ramp.** Every surface, border and text color is a step of one
  ramp in OKLCH: one hue, one small chroma, and a lightness for each role.
  - Buys: surfaces that belong together, none of which reads as a color, so
    that color is left for the moments.

| Role                                     | Lightness, dark scheme | Lightness, light scheme |
| ---------------------------------------- | ---------------------- | ----------------------- |
| The deepest surface: a sidebar, a canvas | 0.155                  | none                    |
| The page                                 | 0.180                  | 0.985                   |
| A card                                   | 0.205                  | 1.0                     |
| Raised: the current row, a field's fill  | 0.245                  | 0.965                   |
| Primary text                             | 0.945                  | 0.205                   |
| Secondary text                           | 0.735                  | 0.435                   |
| Muted text                               | 0.625                  | 0.540                   |

- **The hue and the chroma come from the world of the direction.** No chroma
  for graphite. A hue of 70 to 85 for a warm world of paper, wood or food,
  255 to 265 for night, water or instruments, 130 to 150 for plants. A chroma
  up to 0.006 on the screens of an app, and up to 0.012 on a marketing page.
  - Buys: grays tied to the product's world by a tint a reader feels and
    would not name.
- **Three roles of text.** Primary, secondary and muted, with muted for
  metadata and captions alone.
  - Buys: each role holds 4.5:1 on every surface of its scheme, at any hue
    and chroma above. Muted text on the raised step is the lowest, at 4.53,
    so keeping it off running text keeps what is read at length far above.
  - Check: the muted steps have almost no room. A few thousandths of
    lightness lighter on a light scheme, or darker on a dark one, and they
    fall under 4.5:1 on the raised step.
- **No pure black on pure white.** The darkest text is the primary step, and
  on a white card it has a ratio near 18:1.
  - Buys: a little less glare on a bright screen, at no cost to reading.
- **Hairlines.** A border is the primary text color at 8% of its strength, in
  a range of 6 to 10%.
  - Buys: structure that is seen after the content.
  - Check: such a line has a ratio near 1.2:1 against its surface. It
    separates, and it cannot be what shows that a control is there: a field
    known only by its border needs a line of 3:1, or a fill.
- **One accent.** It marks the primary action, the current selection and one
  key figure: a few percent of a view. Its hue is the brand's where there is
  one, and otherwise comes from the world.
  - Buys: an accent that still says "this one", because it is rare.
  - Check: text on the accent, and the accent as text, are each measured.

| Accent | Fill                   | Text on the fill | Ratio |
| ------ | ---------------------- | ---------------- | ----- |
| Amber  | `oklch(0.80 0.15 75)`  | dark             | 9.4:1 |
| Coral  | `oklch(0.72 0.15 35)`  | dark             | 6.8:1 |
| Ember  | `oklch(0.70 0.17 45)`  | dark             | 6.3:1 |
| Cobalt | `oklch(0.55 0.18 260)` | light            | 4.8:1 |
| Teal   | `oklch(0.68 0.11 190)` | dark             | 6.6:1 |
| Sky    | `oklch(0.72 0.12 235)` | dark             | 7.4:1 |
| Moss   | `oklch(0.62 0.10 135)` | dark             | 5.1:1 |
| Sage   | `oklch(0.72 0.06 150)` | dark             | 7.4:1 |

Dark text is the primary text of the light scheme, and light text is the
color of its page.

- **An accent as text or as a thin line changes its lightness.** To 0.52 on a
  light scheme, and to 0.65 or more on a dark one, at the same chroma and
  hue.
  - Buys: each of the eight then holds 4.5:1 on every surface of the ramp.
    The lowest are teal on a light scheme, at 4.56, and coral and ember on a
    dark one, at 4.69.
  - Check: some of these lie outside what an sRGB screen shows and are
    clipped by it. The ratios are of the colors as such a screen shows them.
- **Colors of status at the strength of the accent.** Positive is
  `oklch(0.75 0.14 155)` on a dark scheme and `oklch(0.52 0.15 150)` on a
  light one. Negative is `oklch(0.65 0.19 25)` on a dark scheme and
  `oklch(0.56 0.20 27)` on a light one.
  - Buys: a status that does not outshout the screen, and still holds 4.5:1
    as text on every surface of its scheme. The lowest is 4.58.
  - Check: a status is never told by its color alone.
- **A primary button with no hue.** On a light scheme the primary text color
  is the fill, under white text. On a dark scheme the lightest step is the
  fill, under text of the page's color. The accent is the other choice.
  - Buys: a primary action that leaves the accent free for the current
    selection and the key figure. The ratios are 17.9:1 and 16.0:1.
- **Depth without color.** On a dark scheme, depth is steps of the surface
  and hairlines, a control may take a highlight at its top edge
  (`inset 0 1px 0 rgb(255 255 255 / 10%)`), and what floats takes
  `0 12px 32px rgb(0 0 0 / 25%)`. On a light scheme there are two shadows:
  `0 1px 2px rgb(0 0 0 / 6%)` for what rests and
  `0 12px 32px rgb(0 0 0 / 8%)` for what floats.
  - Buys: the two levels a reader needs to tell, on the page and above it,
    with nothing that glows.
- **No gradient across hues and no glow** on a surface, a border or a text,
  outside the moments.
  - Buys: an effect is found only where the direction put it.

The ramp as custom properties, for a light scheme in a warm world:

```css
:root {
  --hue: 80;
  --chroma: 0.006;

  --surface-page: oklch(0.985 var(--chroma) var(--hue));
  --surface-card: oklch(1 0 0);
  --surface-raised: oklch(0.965 var(--chroma) var(--hue));

  --text-primary: oklch(0.205 var(--chroma) var(--hue));
  --text-secondary: oklch(0.435 var(--chroma) var(--hue));
  --text-muted: oklch(0.54 var(--chroma) var(--hue));

  --border-hairline: color-mix(in oklch, var(--text-primary) 8%, transparent);
}
```

## Icons

- **One set of line icons.** The project's where it has one, and otherwise
  Lucide.
  - Buys: one hand across the interface, from an open set large enough for
    an app.
- **16 or 18px, with a stroke of 1.5px.** The stroke stays 1.5px at either
  size.
  - Buys: an icon whose weight sits with text of 14 or 15px at a weight of
    400 or 500.
  - Check: Lucide is drawn at 24px with a stroke of 2px, and its own guide
    asks for 2px. The thinner stroke is this profile's, and a stroke scales
    with the icon unless it is told not to.
- **The color of the text beside it.** An icon takes the secondary or the
  muted role, and never a hue of its own.
  - Buys: icons that support their labels and leave the accent alone.
- **A box of one width, and a gap of 8 or 10 to the label.**
  - Buys: labels that start on one line.
- **No emoji as an icon, a status or a tag.** A kind that needs a cue of
  color gets a small dot beside its label.
  - Buys: marks that look the same on every platform.
  - Check: the dot never carries the kind alone. The label says it.

## Copy

- **No exclamation mark and no decorative emoji** in a string of the
  interface.
  - Buys: a level voice, in which a warning is the one thing raised.
- **No greeting for a title.** The title names the view, or the period it
  shows.
  - Buys: the largest words of a view say where the reader is.
- **No full stop after a title, a label, a button or a caption.** Sentences
  in running text keep theirs.
  - Buys: a label reads as a label, by one rule that needs no judgment.
- **Sentence case** for headings and labels in Latin script, and no capitals
  set wide.
  - Buys: words that keep their outlines.
- **A control of one or two words.**
  - Buys: a control that fits at a narrow width and is read at a glance.
- **No promotional words**, such as "effortless", "seamless", "powerful",
  "revolutionary", "next-generation", "unlock" or "supercharge".
  - Buys: with them gone, a sentence has to say what the product does.

## Type

- **One family for the interface, and at most one partner.** The partner is
  a monospace for figures and metadata, or a serif for the largest headline
  alone. The faces are proposed with the direction, from those the project
  may use.
  - Buys: one voice, and few files to load.
  - Check: a face has a license, which is read before the face is proposed.
- **Weights of 400 and 500.** 600 is for rare emphasis and for the wordmark,
  and nothing is heavier. Size and tone carry the hierarchy.
  - Buys: a calm page, and no weight a browser has to make up.
- **A scale by role.**
  - Buys: few sizes, each of which can be told from the next.

| Role                             | Size                              | Line height  | Weight     |
| -------------------------------- | --------------------------------- | ------------ | ---------- |
| Small labels, metadata, counts   | 12                                | 16           | 400        |
| Secondary text, captions         | 13 to 14                          | 20           | 400        |
| Body text, links of navigation   | 14 to 15                          | 20 to 22     | 400 to 500 |
| Text read at length              | 16, in lines of 45 to 75 letters  | 1.5          | 400        |
| The wordmark                     | 16 to 18                          | 1.0          | 500 to 600 |
| The line under a headline        | 18 to 20                          | 28 to 30     | 400        |
| The figure of a metric           | 28 to 32                          | 1.0          | 500        |
| The title of a page              | 28 to 36                          | 1.15         | 400 to 500 |
| The headline of a marketing page | 56 to 72, and 36 to 44 on a phone | 1.02 to 1.08 | 400 to 500 |

- **Tracking by size.** None under 16px, where small muted metadata may open
  by 0.01em. -0.02em from 40px, and -0.03em from 56px.
  - Buys: large type that looks set, and small type that is not drawn
    together.
- **No text under 11px.**
  - Buys: a floor, so that fitting a line never goes below it. It is this
    profile's floor, and no standard's.
- **Figures of one width**, by `font-variant-numeric: tabular-nums`, wherever
  the interface shows numbers.
  - Buys: digits that line up in a column and do not shift as a count
    changes.
- **No italic for emphasis.**
  - Buys: one way of stressing, by size or by tone.

## Layout

- **The shell of an app.** A sidebar of 240 to 280. Content that fills the
  rest, with 24 to 32 at its edges, up to a width near 1440 to 1600. A top
  bar of 56 to 64. Under a width near 1024, the sidebar becomes a drawer
  behind one button.
  - Buys: proportions a reader knows from other tools, so that attention
    goes to the content.
- **Rows of navigation** 32 to 36 high with 2 to 4 between them, and the
  label of a group 24 below what is above it and 8 above its first row.
  - Buys: the densest part of the screen, kept even.
- **A card for a metric** holds a label, a figure and its change with what it
  is compared with. Three or four stand in a row, of one height.
  - Buys: figures that are compared across cards without reading each card
    anew.
- **One primary chart**, at least two thirds of the content's width and 280
  to 360 high. Beside it stands a table or a ranked list, not a second chart
  of its size. The accent is for the current period, the other series are
  steps of the ramp, the grid is muted, and the labels are in the monospace
  partner.
  - Buys: one thing a view is about, and a second form of the data beside
    it.
- **The first screen of a marketing page** has one primary action and at most
  one secondary. A headline of more than two lines is set from the start of
  the line, and one of one or two lines may be centered. The headline stands
  96 to 128 under the navigation on a desktop, and 48 to 64 on a phone.
  - Buys: a first screen with one thing to read and one thing to do.
- **Buttons** 44 to 48 high in the first screen of a marketing page and 32 to
  36 in navigation, with 16 to 20 at their sides. A secondary button is the
  raised step with a hairline, under primary text.
  - Buys: the main action at the size of a touch target, and the rest at the
    density of the navigation.

## Details

- **Radii by the size of the thing.** 4 to 6 for tags, keycaps and compact
  buttons. 8 to 10 for fields, buttons and rows. 12 to 16 for cards. 14 to 20
  for modals and panels. A corner inside another is the outer radius less the
  gap, and not under 4. Not every box is a pill.
  - Buys: a shape that tells a small control from a container.
- **Counts and metadata in the monospace partner, and a keyboard shortcut as
  a keycap.**
  - Buys: what is data looks unlike what is label.
- **The current row** is the raised step with a hairline, and its label is in
  the primary role at a weight of 500.
  - Buys: a selection with no hue.
  - Check: the weight is the second sign beside the tint, and the row is
    named as current to a screen reader.

## Motion

- **One curve**, `cubic-bezier(0.22, 1, 0.36, 1)`, which starts fast and
  settles, for every transition.
  - Buys: motion that answers at once and reads as one hand.
- **Durations by the size of the change.** 120 to 180ms for a hover, a press
  or a toggle. 160 to 220ms for a menu, a popover or a tooltip. 300 to 500ms
  for the entrance of a page or a sheet.
  - Buys: small things that feel immediate, and large ones that can be
    followed.
- **Small distances.** What enters rises 6 to 12px while it fades in. A press
  scales to 0.97 or 0.98. A hover moves nothing by more than a few pixels,
  and no card grows under the pointer.
  - Buys: motion that is felt and not watched.
- **At most one entrance as a page opens**: a fade and a rise, 40 to 60ms
  apart, over at most six elements.
  - Buys: a page that can be read almost at once.
- **No loop on what is not live, no parallax and no bounce.**
  - Buys: nothing on the screen moves unless something happened.
- **Only color, opacity and transform are animated.** Never a width, a
  height, a position or a margin, and no large blur.
  - Buys: transitions a browser can run without laying the page out again
    at every frame.
  - Check: whether a transition is smooth is seen on the page as rendered.
- **The reduced form.** Under `prefers-reduced-motion: reduce`, nothing rises
  and nothing scales. A state changes at once, or by a fade of 120ms.
  - Buys: every state is still shown, and nothing travels.

## Japanese text

Read this section only for an interface in Japanese. Its entries stand in for
those above where the two differ.

- **A Gothic for the interface.** A Mincho is for headlines alone, where the
  direction asks for one.
  - Buys: even strokes that hold at the sizes of an interface.
- **The Latin family first in the stack**, then the Japanese family, then the
  system's: `"Hiragino Sans", "Yu Gothic UI", sans-serif`.
  - Buys: Latin letters and digits from the Latin face, and kana and kanji
    from the Japanese one.
- **Body text of 14 to 16px, and none under 12px.** A headline is a step
  smaller than in Latin script: 40 to 56 on a marketing page, and 28 to 36 on
  a phone.
  - Buys: kanji of many strokes that stay open, and headlines no denser than
    their Latin counterparts.
- **Line heights of 1.7 to 1.9 for paragraphs**, 1.4 to 1.5 for labels and
  1.3 to 1.4 for titles.
  - Buys: room between lines of full-height glyphs.
- **Tracking of 0 to 0.04em in body text, and never under 0.** A headline may
  take `font-feature-settings: "palt"` with 0 to 0.02em.
  - Buys: body text at the pitch its face was drawn for, and headlines with
    their punctuation drawn in.
- **Weights of 400 and 500**, and 600 only where the font file has it.
  - Buys: no bold a browser made by thickening the strokes.
- **Lines of 30 to 40 full-width characters** in text read at length.
  - Buys: a line the eye can return from.
- **`line-break: strict`, and `word-break: auto-phrase` where the browser
  has it.**
  - Buys: no line that starts with a closing mark, and breaks that fall
    between phrases.
  - Check: the breaks are read on the page as rendered, at each width.
- **Half-width digits and Latin letters.**
  - Buys: numbers written one way across the interface.
- **The copy entries above, in Japanese.** No 「！」 and no 「♪」, no greeting
  for a title, and no promotional words such as 革新的, 圧倒的, 爆速 or
  次世代.
  - Buys: the same level voice.

## Sources

- **Lucide**, the icon set this profile names where a project has none:
  [lucide.dev](https://lucide.dev), under the
  [ISC License](https://github.com/lucide-icons/lucide/blob/main/LICENSE),
  with some icons from the Feather project under the MIT License. Its
  default stroke of 2px at a size of 24px is from its page on
  [stroke width](https://lucide.dev/guide/basics/stroke-width), and the rule
  of 2px from its
  [design guide](https://lucide.dev/guide/design/icon-design-guide).
- **The curve** is the approximation of an ease-out quint that
  [easings.net](https://easings.net) publishes, by Andrey Sitnik and Ivan
  Solovev.
- **The ratios** are by the formula of the Web Content Accessibility
  Guidelines 2.2, for
  [1.4.3 Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum),
  level AA, and the 3:1 of a control's edge is
  [1.4.11 Non-text Contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast),
  level AA. Each OKLCH color was converted to 8-bit sRGB with the matrices of
  [Oklab](https://bottosson.github.io/posts/oklab/), by Björn Ottosson.
- **The 44 by 44 of a touch target** is
  [2.5.5 Target Size (Enhanced)](https://www.w3.org/TR/WCAG22/#target-size-enhanced),
  level AAA, and the size Apple's
  [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/buttons)
  give for a button's hit region. Level AA asks 24 by 24, in
  [2.5.8 Target Size (Minimum)](https://www.w3.org/TR/WCAG22/#target-size-minimum),
  with exceptions.
