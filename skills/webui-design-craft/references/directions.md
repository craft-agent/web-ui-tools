# Writing a direction

A direction is five lines that every later choice of look is held against.
This file says how each line is found, gives seven moods as a vocabulary for
talking about looks, and works two directions through: one on a target that
settles most of its look, one on a target that settles nothing.

A direction sits inside the order of authority: the request, then the
target's brand, design system and tokens, then the package's settings, then
what the interface already does consistently. It decides only what those
leave open, and the person approves it before any edit.

## The five lines

Each line is traced to something on the page, in the brief or in what the
person said. Write the source beside the line while drafting. A line with no
source is a guess, and goes to the person as a question.

| Line      | What it says                                             | Where it comes from                                               | What it settles later                          |
| --------- | -------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| Product   | what it does and for whom, in one sentence               | the page's own words, the brief, the data it shows                | the copy, and what is primary on each view     |
| Character | two or three words for how it behaves                    | how the product speaks, what its readers expect, the person       | the voice, the density, how much motion        |
| World     | the place or the material it belongs to                  | where it is used, what it handles, its name                       | the source of the colors and of the imagery    |
| Moments   | the one or two places where color and effect are spent   | what the reader came for: the figure, the chart, the thing itself | where the richness goes, and where it does not |
| Signature | one small detail that recurs and belongs to this product | a habit of the trade, a mark of the thing the product handles     | a detail of the details pass                   |

- **Product.** If the sentence would do for a competitor, it is not yet about
  this product. "Books the berths of one marina, for the two people in its
  harbor office" decides more than "a booking platform".
- **Character.** Pick words that rule something out. "Unhurried,
  plain-spoken, particular" rules out a bouncing button and a cheering
  headline. A word every product would claim rules out nothing.
- **World.** A world is concrete: a harbor office with tide tables on the
  wall, a potting bench, a print shop's proofing table. It is where a color
  comes from when the target gives none, and what a picture shows. Keep the
  color scheme the screen has, unless the world gives a reason to change it,
  and offer the other as an alternative.
- **Moments.** Name the element, and what it is given: "the berth map, which
  alone carries the signal color". What a moment gets, nothing else on the
  view gets.
- **Signature.** One detail, small enough to recur without tiring: a tide
  line under the day's date, the fold mark of a seed packet at a card's
  corner. It appears where it means something. Choose one.

A sixth line, **Mood**, names a look by its common name. Write it only where
the request named one or the person chose one.

## What the person is shown

- **Where the target settles the look**, the lines say what the target
  already is, each with where that is defined, and what little is left open.
  Nothing is proposed against it.
- **Where the target settles nothing**, show the direction you would take,
  and one or two alternatives. An alternative is written as the lines that
  differ, so the person sees what the choice is between.
- **An assumption is a question.** What the page does not say, such as who
  reads it, what period a figure covers or which of two things it says is
  true, is asked beside the direction and never written into it as a fact.
- **Say what each choice costs**: an alternative that changes the typeface
  or needs a picture is more work than one that does not.
- **The profile `quiet` may be one of the alternatives**, where the target
  has no design system: give its name, and say in a sentence what it would
  give this screen. It is in [profile-quiet.md](profile-quiet.md), and it
  applies only once the person picks it.

## The moods

A mood is a common name for a family of looks. The seven below are a
vocabulary: they turn a word of a request ("make it more editorial",
ポップにして, 高級感を出して) into what would change on the screen, and they
give an alternative a name the person can say yes or no to.

- **A mood is never applied unasked.** It enters a direction when the request
  names it or the person picks it.
- **A mood is no direction.** It knows nothing of the product. Two products
  in one mood still differ in their world, their moments and their signature.
- **A mood describes, and gives no value.** "Small radii" is not a number:
  the number comes from the target, or is proposed with the direction.
- **The target outranks a mood.** On a target with a design system, a mood
  can change only what the system leaves open.
- **Two moods can be joined** where the person asks: say which part comes
  from which, such as the type of one and the color of the other.

| Mood            | A request says                                 | Suits                                                   |
| --------------- | ---------------------------------------------- | ------------------------------------------------------- |
| Dark tech       | technical, terminal-like, サイバー, かっこよく | tools for monitoring, for developers, for dense data    |
| Clean SaaS      | trustworthy, professional, きちんと, 信頼感    | business software, admin consoles, documentation        |
| Playful pop     | fun, friendly, ポップに, かわいく              | consumer apps, learning, communities                    |
| Elegant minimal | minimal, quiet, ミニマルに, 上品に             | portfolios, galleries, products with little on a screen |
| Editorial       | like a magazine, 雑誌っぽく, 読み物らしく      | content sites, long reading, a landing page with a view |
| Luxury          | premium, 高級感, ラグジュアリー                | brand sites, costly goods, hospitality                  |
| Brutalist       | raw, bold, 無骨に, あえて飾らない              | statements: event pages, portfolios, culture            |

### Dark tech

- **Made of**: a near-black ground in cool grays, and one bright signal color
  kept for what is live or wrong. A geometric sans with a monospace for data
  and labels, and figures of one width. Square or nearly square corners,
  hairlines, a visible grid. Depth by steps of the surface, not by shadow.
- **Breaks it**: warm pastels, soft round shapes, a friendly rounded type,
  and the signal color spent on decoration.
- **Watch**: light text on dark is checked for contrast like any text, and a
  glow around text lowers it.

### Clean SaaS

- **Made of**: a white or near-white ground, neutral grays and one confident
  hue for the primary action. One humanist sans, with the hierarchy carried
  by steps of size. Moderate corners, the same everywhere. Light borders or
  shifts of the ground to separate, and a soft shadow for what floats.
- **Breaks it**: a third hue, borders around everything, a button with an
  effect.
- **Watch**: this is the look a framework gives before anyone decides
  anything, so it reads as no direction unless the world and the signature
  are plainly there.

### Playful pop

- **Made of**: a few saturated pastels on a warm ground, and text in a color
  of the palette where gray would stand. A rounded sans, heavy at display
  sizes, and big figures. Large radii, pills, thick outlines. Flat color with
  hard offset shadows, as if cut out and laid on the page. Illustration, and
  one bounce where the primary action is pressed.
- **Breaks it**: pure black, hairlines, sharp corners, an office's grays.
- **Watch**: saturated pastels under text fall short of contrast quickly, and
  a bounce needs a reduced form.

### Elegant minimal

- **Made of**: an off-white ground, near-black text and one muted accent.
  One refined sans, light at display sizes, with small capitals for the names
  of sections. Square or small corners. Space does the separating, with a
  thin rule here and there. Almost no depth.
- **Breaks it**: a loud accent, heavy weights throughout, tight packing.
- **Watch**: a light weight and a pale gray together are the first things to
  fail contrast, and much space on a phone pushes the content away.

### Editorial

- **Made of**: a paper or cream ground, ink for text, and one accent that
  marks a few words on a page. A serif for headlines beside a neutral sans
  for the interface, with large jumps of size. Sharp corners, a strong grid
  broken on purpose, wide margins. Flat: the type carries the hierarchy. Pull
  quotes, numbered sections, small labels above a headline.
- **Breaks it**: round bubbly cards, translucent panels, everything centered.
- **Watch**: a serif made for display is hard to read small, so the
  interface's own text stays in the sans.

### Luxury

- **Made of**: a deep charcoal or an ivory ground, everything desaturated,
  and a metallic accent in very small amounts. A high-contrast serif for
  display over a restrained sans. Sharp or barely rounded corners, thin
  rules. Large pictures, a small centered wordmark, wide-set capitals for
  labels. Slow fades.
- **Breaks it**: bright saturated color, chunky buttons, a busy layout,
  emoji.
- **Watch**: a thin serif in a metallic tone on a dark ground is a contrast
  failure waiting, and a slow fade still needs a reduced form.

### Brutalist

- **Made of**: black and white with one or two harsh accents, and the
  browser's own blue for links as a statement. A system or monospace type at
  extreme sizes. No radius, thick borders, the structure left showing. No
  depth, or hard shadows with no blur. Underlined links, an exposed grid.
- **Breaks it**: soft shadows, gradients, a harmony of pastels, polish.
- **Watch**: it suits a statement more than a tool. A screen with many forms
  needs its states and its hierarchy as much as any other.

## A worked direction where the target settles the look

A console for the harbor office of a marina with two hundred berths. The
request: "it looks generated, tidy it up".

**What the target settles**, each with where:

- colors, in custom properties of a theme file: a navy for the primary
  action, five grays, a green and a red for status;
- type: one sans the marina's site also uses, in three weights;
- spacing: a scale in steps of eight, and the component library's radii;
- habits: every table has the same row height.

**What it leaves open**: the color of the series in the occupancy chart, how
an empty table looks, and the map of the berths, which was added later with
colors of its own.

**The audit** finds raw values where tokens exist, a gradient on the cards of
the overview that the theme does not have, three sizes of icon in the
navigation, and "Welcome back" as the title of every view.

**The weight** is light: the system is the look.

> - Product: books and bills the berths of one marina, for the two people in
>   its harbor office.
> - Character: unhurried, plain-spoken, particular. From the office's own
>   notices.
> - World: the harbor office: tide tables, a berth plan on the wall, a radio.
> - Moments: the berth map. It alone carries the status colors at full
>   strength.
> - Signature: the day's high and low water under the date, as on the
>   office's board.

**Asked beside it**: whether the chart may take its series from the five
grays with the navy for this year, since the system names no chart colors;
and whether occupancy is counted by night or by berth.

Nothing of the system changes. The work puts tokens where raw values stood,
takes the gradient off, gives the icons one size, names each view in its
title, and brings the berth map onto the theme's colors. No mood is written:
none was asked for, and the system leaves no room for one.

## A worked direction where the target settles nothing

A page for a neighborhood seed library: people take seeds in spring and bring
back seeds from what they grew. One page built from a framework's starter,
with no brand and no tokens. The request: "give it a visual direction".

**What the target settles**: nothing but its words and its one photograph of
the shelf.

**The audit** finds the starter's look unchanged, a headline that would fit
any community project, six feature cards of equal weight, and an emoji for
each.

> - Product: lends vegetable and flower seeds to one neighborhood, and takes
>   back seeds from the harvest.
> - Character: patient, handwritten, strict about dates. From the labels on
>   the shelf.
> - World: a potting bench: paper packets, a pencil stub, a trowel, soil.
> - Moments: the list of what can be sown this month, set as a row of
>   packets.
> - Signature: the fold mark of a packet at the corner of each card.

**Alternatives**, as the lines that differ:

> - A. Mood: editorial. The catalogue reads as a small almanac: a serif for
>   the names of plants, the month as a large numeral. More type work, and no
>   new picture.
> - B. World: a seed catalogue of a century ago, with engraved plates.
>   Moments: one plate per season. Needs four pictures, which would be
>   generated or drawn, and so a yes to that spend.
> - C. The profile `quiet`, under the world above: warm grays, one accent of
>   moss, line icons, and the packets as the one place with color. The least
>   work of the three.

**Asked beside it**: who reads the page, gardeners who know the library or
neighbors who have never heard of it; and whether "over 300 varieties" is a
count someone made.

The person picks, changes a line, or asks for another. Until then nothing is
edited.
