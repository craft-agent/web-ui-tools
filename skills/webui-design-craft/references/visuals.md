# Visuals

Whether a screen needs a picture, what the picture is made from, how one is
briefed and paid for, what stands in when there is none, and how a picture is
fitted into the page. Read it before the visuals pass.

A picture is the most expensive thing on a screen: to make, to load and to
look at. The order of authority holds here as in every pass: a brand's own
photographs and illustrations, and its rules for them, come first, then the
pictures the interface already uses. The direction gives a picture its
subject, from its world and its moments.

## Whether the screen needs one

Say in one sentence what the picture would show of this product, and what a
reader would learn from it. Where the sentence cannot be written, the screen
needs no picture.

- **A view people work in**, such as a table, a form or a dashboard, takes
  its richness from its data, its states and its type. A picture seldom earns
  a place there.
- **The first screen of a marketing page, an onboarding step and an empty
  state** are where one more often does.
- **Each further picture** is more to load and one more claim on the eye.
  Give each its own sentence, or leave it out.

## What it is made from

Ask first what pictures exist: the brand's, the product's own screenshots,
the person's photographs. What exists and is true comes before anything made
for the page. Then, from the least spend to the most:

| Source                                | What it is                                                                                 | Where it serves                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| A view of the product built in markup | the one scene of use that makes the headline true, with data the product could really hold | wherever the product itself is the subject. It needs no generator |
| An object                             | one physical thing from the product's world, set into the interface                        | where the product touches the physical world                      |
| A scene                               | a wide picture of the product's world, its subject to one side and room left for the words | the first screen of a marketing page                              |

- **A view shows one moment of use**, not the whole product: a clinic's
  scheduler with one appointment being moved, a parcel tracker with the one
  stop where a parcel is held.
- **A frame of a browser or a device** goes around a view only where it
  helps the reader take it for the product.
- **One story.** A name, a number or a date that appears in the picture and
  beside it is the same in both.

## The brief

A brief is what the person is shown before anything is generated, and what
the report holds where nothing is.

Write the subject first, in one sentence with one thing at its center. Where
the sentence names two things, pick one: a picture of two subjects is read by
nobody at a glance, and neither is a montage.

> A wooden tide gauge against a harbor wall at low water, under an overcast
> sky.

| Field          | What it says                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Subject        | the one sentence                                                                                                                 |
| Composition    | which side the subject takes, and which area stays empty for the words. Where a view overlaps the picture, that part stays plain |
| Setting, light | a plain setting, the page's color where the edges must meet it, and where the light comes from                                   |
| Look           | the medium, and the pictures it must sit beside                                                                                  |
| Size           | the ratio of its slot, at twice the size it is shown at                                                                          |
| Keep out       | lettering, marks, anything that looks like an interface, a watermark                                                             |

The look comes from the character and the world of the direction, and from
the pictures already on the page: two media side by side read as two sources.
What each medium is, and what tends to go wrong when one is generated:

| Medium            | What it is                                                | What goes wrong                                                                                   |
| ----------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| A photograph      | one real thing on a plain ground, lit from one side       | the ground fills up, or a second thing appears                                                    |
| A rendering       | one object with true materials, as from a studio          | words are made up on the object. Ask for blank faces, and put the words over it in the page       |
| Matte 3D          | a small scene of soft shapes that do not shine            | gloss and chrome come back                                                                        |
| A painting        | a landscape or a sky by hand, with open room for the type | asked for grain or paper, it returns a repeating mesh. Ask for a clean surface, and add it in CSS |
| A print           | one ink, as an engraving or a woodcut, on a tinted ground | alone on a plain page it reads as a filter. The type and the palette must be of its world         |
| An event of light | one thing light does, on a dark ground                    | it turns into a rainbow, or several effects pile up                                               |

## The consent to the spend

Generating a picture may cost the person money, so each try is theirs to
allow.

1. **Before the first picture**, show the brief, say what will generate it
   and at what size, say that it may cost money, and wait for a yes. Use
   whatever generator the person has. A yes may cover a stated number of
   tries.
2. **Generate one**, and hold it against the subject, the palette and what
   was to be kept out.
3. **Where it misses**, find the field of the brief that caused the miss and
   change that field. Running the same brief again changes nothing but the
   luck. Another try is another spend: ask again, unless the yes covered it.
4. **Keep the picture in the project**, among its assets. An address at the
   generator may stop working.
5. **Whether the picture may be used** as the product needs depends on the
   generator's terms, which are the person's to confirm.

## The reserved slot

Without a generator, or without a yes:

- **Where the product can be the visual**, build the view in markup. It
  costs nothing, and it is the truest picture a product has.
- **Otherwise leave a slot**: an empty box of the picture's size, ratio and
  corners, in a color of the surface, with nothing written in it. A labeled
  box can pass for finished, and an empty one cannot.
- **Report it as unfinished**, with its brief, the place it goes and the
  name the file should get.
- **Put nothing else in its place**: no picture from stock, and no gradient
  that passes for one.

## An object set into the interface

- **Brief** one object, on a ground of the page's exact color, with a soft
  shadow where it rests and the angle the layout needs.
- **Cut it out** with whatever removes a background, or fade its rim into
  the page. Watch the parts whose tone is near the ground's: a dark screen
  on a dark ground goes with it. Ask for such parts in a flat color that is
  unlike the ground.
- **A device that shows the product** is generated face-on with a blank
  screen. Measure the screen's rectangle, lay live markup over it, and turn
  the two together, so that the text stays text: sharp, selectable and read
  aloud.
- **Let it overlap what it belongs to**, a card's edge or a panel's, with a
  shadow in the darkest tone of the page, so that it sits in the interface
  and not beside it.

## Fitting it into the page

- **The file** is in a compressed format a browser shows, such as WebP or
  AVIF, at twice the size it is shown at.
- **Its dimensions are in the markup**, so nothing shifts as it arrives. The
  main picture of the first screen is asked for early
  (`fetchpriority="high"`), and a picture further down is left until it is
  near (`loading="lazy"`).
- **Its text alternative** says what is pictured. A picture that is only
  decoration has an empty one.
- **Its edges meet the page** in each color scheme: a ground of the page's
  color, an edge that fades under a mask, or a frame drawn on purpose. A
  picture made for a light page is looked at on the dark one, and may need a
  second version.
- **Words over a picture** hold their contrast at every point behind them.
- **Where it moves**, the movement belongs to the subject, and it has a
  reduced form.
- **A treatment in code** can bring a picture to the page's palette at no
  further spend: two tones mapped to two colors of the page, a screen of
  dots, a few colors dithered. It is a choice of the direction, not a finish
  for every picture. One that animates samples its picture once, stops when
  it is out of view, and stops under reduced motion.

## Before it is handed over

- One sentence says what the picture shows, and why this product and no
  other would show it.
- The words have room, and hold their contrast.
- The picture and the page tell one story.
- The file is in the project, with its dimensions and its text alternative.
- The report holds the brief, each yes that was given, and each slot left
  unfinished.
