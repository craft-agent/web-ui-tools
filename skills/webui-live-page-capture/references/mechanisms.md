# The capture mechanisms, and how each is proved

Read this before the take that counts. It compares five ways of getting
frames out of a browser, says what each did in the builds that were
measured, and says how each property of a recording is proved on the page
that is to be recorded.

The page measured was served on the local machine: a scroller that snaps on
one axis, a strip of cards that snaps on the other, a small bar that never
rests, and no script, laid out at 360 by 640 CSS pixels for frames of 1080
by 1920. The builds were Chromium headless shell 159.0.8154.6, which this
package's engine pins, on macOS and on Linux, and Google Chrome with
`--headless=new` on macOS, which replaced itself from 158.0.8127.108 to
159.0.8154.59 while it was measured. Windows, a browser with a window and a
take longer than 25 s were not run.

## Three properties decide a mechanism

- **The size of a frame**: the pixels the request asked for, and not those
  of the layout.
- **The browser's own input**: the page moves because the browser was given
  a touch, a wheel event or a key, and rests where its own snapping puts it.
- **The cadence**: while the page moves, a frame for every slot of the rate
  asked for.

Each is shown on the page that is to be recorded, at the size and the
length of the real take, and never assumed from this file. A short trial
shows the size and the input. For the cadence it only rules a mechanism
out.

## The mechanisms

| Mechanism                      | Call                              | What it gives                                   | Its limit                                                                      |
| ------------------------------ | --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| A screenshot for each step     | `Page.captureScreenshot`          | one image of the size asked for                 | too slow to keep a rate                                                        |
| The screencast                 | `Page.startScreencast`            | every frame the browser draws, each with a time | its scale is the launch's, a still sends nothing, its cadence is the machine's |
| Virtual time                   | `Emulation.setVirtualTimePolicy`  | a clock of the page that the script grants      | the input stops under it                                                       |
| A frame clock the script holds | `HeadlessExperimental.beginFrame` | one frame for each call, on the script's clock  | refused on macOS, and three conditions on Linux                                |
| The browser's own recorder     | `Page.startScreenRecording`       | a finished video file                           | no frame to hold before the encode                                             |

The table sums up. What each build did is in the lines marked `Measured`,
here and in the sections below.

- **A screenshot for each step** proves a size and shows one state of the
  page. A loop of them is no cadence.
  - **Measured** (Chromium 159 headless shell, macOS): at 1080x1920 a call
    took 67 to 104 ms while the page moved: 10 to 15 frames a second.
- **The screencast** sends each frame as a `Page.screencastFrame` event, an
  image with a timestamp, in real time, and each is answered with
  `Page.screencastFrameAck`. Its limits are the size, the stills, the
  capturer and the machine, each below. The package's check records with
  it on macOS and on Linux, asking for `format: "png"` and
  `everyNthFrame: 1`: every frame the browser draws.
- **Virtual time** pauses the clock of the page, and the script grants it
  time. Where the input stops under it, it records no page that input
  moves, and it stopped in both builds.
- **A frame clock** has the browser draw a frame when the script asks for
  one, on a target created with `enableBeginFrameControl: true`. macOS
  refuses it. On Linux it held in the headless shell, under three
  conditions.
- **The browser's own recorder** encodes the page itself and returns a
  file, with no frame to hold. Both builds have it.

## From the socket to a page

- **The socket is the browser's.** With the port and the path the file
  `DevToolsActivePort` holds, its address is `ws://127.0.0.1:<port><path>`.
  A message is JSON with an `id`, a `method` and its `params`. The answer
  carries the same `id`, and a message with no `id` is an event.
- **A page is a target with a session.** `Target.createTarget` with the
  `url` `about:blank` gives a `targetId`, and `Target.attachToTarget` with
  that and `flatten: true` gives a `sessionId`. Every message for the page
  carries that `sessionId`, and so does every event from it.
  - **Measured** (Chromium 159 headless shell, macOS): the page the browser
    opened at its start, attached to in the same way, gave a take as a
    created one does.
- **Listen before the page loads.** Turn on the `Page` and the `Network`
  domains, each by its `enable`, and set the size. Then call
  `Page.navigate`, wait for `Page.loadEventFired`, and go on waiting until
  no request is under way and none has started for a moment: an image that
  loads lazily near the view is asked for only after the load event. A
  request starts with `Network.requestWillBeSent` and ends with
  `Network.loadingFinished` or `Network.loadingFailed`. The check waits
  for half a second of quiet.
- **A read is `Runtime.evaluate`** of an expression that only reads, with
  `returnByValue: true`.
- **A frame of the screencast** comes as a `Page.screencastFrame` event. It
  holds `data`, the image in base64; `metadata.timestamp`, its time in
  seconds since the epoch; and a `sessionId` of its own, a number that is
  not the page's session. `Page.screencastFrameAck` takes that number.
- **Frames and inputs are compared as on one clock.** A frame's time is
  the browser's, in seconds since the epoch. An input's is the script's
  own, read in the same unit, and the check compares the two as they are.
  - **Measured** (Chromium 159 headless shell, macOS): a frame's timestamp
    runs a little ahead of its arrival. In one take a frame reached the
    script 2 ms before its timestamp at the median, and between 5 ms
    before it and 19 ms after it.

## The size of a frame

A layout in CSS pixels becomes a frame in device pixels by a scale, and
where the scale is set decides which mechanism follows it.

- **Measured** (Chromium 159 headless shell, macOS and Linux): a screenshot
  is 1080x1920 by a metrics override at scale 3, by
  `--force-device-scale-factor=3` at launch, or by a `clip` with a `scale`
  in the call. A frame of the screencast is 1080x1920 only when the scale
  was set at launch: under the override at scale 3 its frames are 360x640.
  Without `mobile: true` in the override, a scrollbar takes 15 pixels of
  the layout on Linux, and macOS gives the layout its full width either
  way.
- **Measured** (Chrome 158 and 159 new headless, macOS): the window is
  never narrower than 500 pixels, so a narrower layout needs the override.
  The launch scale with an override of the size alone gave 1080x1920 for a
  screenshot and for the screencast.
- **Measured** (Chromium 159 headless shell, macOS): `maxWidth` and
  `maxHeight` of `Page.startScreencast` make no frame larger. Asked for
  1080x1920 under the override at scale 3, the frames were 360x640.
- **Measured** (Chromium 159 headless shell, macOS): in takes with
  `mobile: true` in the override, the browser draws its own thin scrollbar
  over a scroller while it moves, and it is in the frames. Tell the person
  it is there: no way of hiding it was measured.

So the scale goes where the browser starts, and the override carries the
size alone. The check starts the browser with
`--force-device-scale-factor=3` and `--window-size=360,640`, then calls
`Emulation.setDeviceMetricsOverride` with the `width` and the `height` of
the layout, `deviceScaleFactor: 0`, which sets no scale, and `mobile: true`.

**How to prove it.** Read the size from the header of one screenshot, taken
in the short trial, and of every frame of each take, with nothing decoded.
A PNG begins with a signature of eight bytes, and its first chunk, `IHDR`,
holds the width at byte 16 and the height at byte 20, each as four bytes
with the most significant first. One frame of another size fails the take.

## The browser's own input

- **A touch swipe** is a `touchStart`, ten `touchMove` and a `touchEnd`,
  each an `Input.dispatchTouchEvent` with its `type` and its
  `touchPoints`: one point, `{ x, y, id }` in CSS pixels of the view, with
  `id` 1, and an empty list for the `touchEnd`. The point goes evenly
  along a straight line: the `touchStart` at its start, the ten moves
  16 ms apart with the first 16 ms after the `touchStart`, the tenth on
  its end, and the `touchEnd` 16 ms after it.
  The events go out on a timer, and not each after the answer to the one
  before, since waiting stretches the swipe. The check gives no
  `timestamp`, and gathers the answers afterwards.
  - **Measured** (Chromium 159 headless shell, macOS): a swipe whose end
    went out with its last move coasted and settled the same.
- **Its line** runs from 75 % to 25 % of the scroller's visible rectangle
  along its axis, at the middle across it, and the other way to go back.
  The visible rectangle is the scroller's box, cut to the view.
- **A wheel event** is one `Input.dispatchMouseEvent` of the type
  `mouseWheel` at a point over the scroller, with a `deltaX` or a `deltaY`:
  400 CSS pixels in the check, which sends no key.
- **Measured** (Chromium 159 headless shell, macOS and Linux): a touch
  event scrolls with no touch emulation turned on. A swipe coasts after its
  end and settles on a section's offset exactly: for about 670 ms at one
  device pixel to one and about 870 ms at three, on macOS. A wheel event
  settles on one exactly too.
- **Measured** (Chromium 159 headless shell, macOS and Linux): a key
  scrolls only after a click or a Tab. On macOS a Tab scrolled the page by
  itself when the focus went to something out of view.
- **Measured** (Chrome 158 and 159 new headless, macOS): touch and wheel
  do as in the headless shell, and a key never scrolled.
- **Measured** (Chromium 159 headless shell, macOS and Linux): a swipe does
  not land in the same place from run to run. On macOS the same three
  swipes of the cards gave three different sequences of cards over eight
  fresh pages, and once a swipe of the scroller travelled two sections. On
  Linux one or two swipes in ten travelled two. Each ended on a measured
  position.

### The positions a scroller can settle on

- **What scrolls** is an element whose content is longer than its box on
  an axis, with a computed overflow of `auto` or `scroll` on that axis.
  A document that scrolls as a whole does so with an overflow of
  `visible`, and is read at `document.scrollingElement`: none was
  measured here.
- **A position is measured from a child**, by its `scroll-snap-align` on
  that axis. Of two `scroll-snap-align` values the first is the block axis
  (y in horizontal writing) and the second the inline axis (x); one value
  is both. For `start` it is the child's start edge from the scroller's,
  inside the scroller's border. For `center` it is the child's center from
  the scroller's center: the center of its scrollport, inside its border
  and without its scrollbar. Add the scroller's offset at the moment of
  the read, and round nothing.
- **Cut each to the range the scroller can scroll**: from 0 to the length
  of its content less the length of its box. The page rests on nothing
  outside that range. A position before 0 becomes 0 and one past the end
  becomes the end: clamped, never dropped.
  - **Measured** (Chromium 159 headless shell, macOS): in the page of the
    check the first card measures 12 pixels before 0 and the last 12 beyond
    the range, and the strip rests at 0 and at the end of its range.
- **This is the check's arithmetic, for the check's page**: direct children
  aligned `start` or `center`, with no `scroll-padding` and no
  `scroll-margin`. A computed `auto`, the initial value, counts as none:
  only a length other than 0 is padding. A page with either, or with
  `end`, needs its own, and the landing table shows whether it is right.

### What follows for a script

- **Go by the position, never by a count.** A count goes wrong on the swipe
  that travels two sections. Swipe until the offset is on the position
  wanted, or until a swipe moves nothing, and choose each direction from
  where the scroller is.
- **Read the offset until it stays the same.** It is the offset of the
  input's own scroller. Read it at once after the input's events are
  answered, and ask each next read 30 ms after the answer to the last one.
  The first read is compared with the offset read just before the input's
  first event. A change is seen when the read that shows it is answered.
  The input has settled after 400 ms with no change, counted from the
  answer of the read that showed the last change, or from when the reading
  began if none did. The reading gives up after 10 s. Keep two moments:
  when the last change was seen, and when the read before that one was
  asked. The page is known to have still moved after that earlier read.
- **Compare a landing to half a device pixel.** Positions are measured from
  the rectangles as they are, and a page reports its offset rounded: a
  card's position of 515.977 is reported as 516. Half a device pixel is
  that rounding, and no window around a position.
- **Start no gesture on a link or a control**, which would take it for a
  press. The check reads `document.elementFromPoint` at the first point,
  and looks from there up for an `a`, a `button`, an `input`, a `select`, a
  `textarea`, a `summary` or anything with the role of a button. Where
  there is one, the gesture starts at another point across the scroller:
  the first of 50 %, 35 %, 65 %, 20 % and 80 % across it whose point is
  not on a control.

**How to prove it.** Write the landing table from the ledger of inputs: for
each input its kind, its scroller, the offset before and once settled, the
nearest measured position, and the distance to it in device pixels. Every
distance is at most a half, and every input moved its scroller. The table
shows that each input ended on a measured position, and no more.

## Cadence in real time, by the screencast

- **The frames sit on a grid of the browser's own interval**, which is read
  from the take: the median time between two frames in a row. The first
  frame is slot 0, and a frame's slot is its time from the first, in
  intervals, rounded.
  - **Measured** (Chromium 159 headless shell, macOS and Linux): the frames
    are 16.67 ms apart while the page moves, in three takes of 20 s with ten
    swipes on macOS, and on Linux in a container held to one CPU. With
    `everyNthFrame: 2` every interval was 33.33 ms.
  - **Measured** (Chrome 159 new headless, macOS): the same in three takes
    of four. One take missed two frames while the page moved.
- **The rate asked for is a whole share of that interval.** At 16.67 ms, 30
  frames a second is every second slot. The interval of the stride chosen
  is within 2 % of the interval asked for. A rate that is no whole share
  cannot be taken from this grid, and is the person's to change.
- **Keep every frame, and pick by slot.** `everyNthFrame` counts frames,
  and a still has none to count: after one, the count no longer says which
  slot a frame is on. With every frame kept, each has its slot in the
  ledger, an empty slot is seen as one, and which frame a slot of the take
  shows is decided afterwards, where it can be checked.
- **A still is one frame repeated**, and no fault of the take.
  - **Measured** (Chromium 159 headless shell, macOS): the screencast sends
    nothing while nothing changes. A hold shows as a gap of up to half a
    second in the frames' timestamps.
- **The recorder does nothing else during a take.** It acknowledges each
  frame as it comes, before anything else, and keeps the image as the text
  it came as, with its timestamp. Turning that text into bytes, hashing and
  writing wait until the take has stopped.

### The capturer's rule

The browser's capturer treats a region of the view as animated once it has
been updated for a second, and from then on passes over every update
elsewhere until that region has been still for a quarter of a second. The
rule is read in the browser's source, named under [Sources](#sources).

- **Measured** (Chromium 159 headless shell, macOS and Linux): after a
  movement that lasted a second, no frame comes for 266.7 ms, though the
  bar of the page never rests.
- **Measured** (Chromium 159 headless shell, macOS): at three device pixels
  to one, a swipe of the whole view by one section lasts 1.00 to 1.04 s
  from its first event, and most are followed by the wait: 12 of 14 over
  three runs. A swipe of the cards that travelled two cards lasted 1.10 to 1.14 s
  and was followed by it, three times of three. One that travelled one card
  lasted 0.77 to 0.85 s and never was. Nor was a wheel event, nor a swipe
  of the whole view at two device pixels to one, where the page coasts for
  a shorter time.

So what decides is how long the movement lasted, and not how much of the
view it covered. Where nothing moves once it has ended, there is no other
update to pass over, and the wait is a still like any other. Where
something small keeps moving, tell the person: for about a quarter of a
second after each movement of a second or more, the recording holds its
last frame while that small thing went on. Give the count of such frames,
and what was measured to have no such wait: a smaller scale, or a wheel
event in place of a swipe. Each changes the recording, so the choice is the
person's.

### The machine

The cadence is the machine's as much as the browser's. Slots that are empty
through the whole take are the machine's, and a smaller scale shows what it
holds.

- **Measured** (Chromium 159 headless shell, macOS): on a person's machine
  a take of 25 s gave 1400 frames of 1080x1920 on the grid. Of the 745
  frames of the take at 30 a second, 700 had a frame of their own and 45
  showed an earlier one. At 720x1280, each of 723 had its own. A hosted machine
  sent 874 frames of the same take, left slots empty during every input,
  and took 350 ms to send frames again after two of them. Where each input
  ended, the page and its requests passed there all the same.
- **Measured** (Chromium 159 headless shell, Linux): a hosted machine on
  x86-64 kept the grid at 1080x1920 in both of its runs. In the second, 743
  of the take's 750 frames had a frame of their own.

### Proving the cadence

Three verdicts over the ledger of frames, on a take as long as the real
one:

1. **The slots.** Every frame is on the grid, within a quarter of an
   interval of its slot in the check, and no slot holds two.
2. **The windows.** An input's window holds the slots from the slot of its
   first event to the slot of the last moment the page is known to have
   moved, both included. Every slot the take shows in a window has a frame
   of its own. The window ends one read early, so the last slot or two of a
   movement are in no window: an empty slot there is not told from the
   start of a still.
3. **The wait after an input.** From the last frame at or before the moment
   the last change of the offset was seen, to the start of the next input,
   or to the moment the recording was asked to stop, no two frames in a row
   are further apart than a limit: 0.3 s in the check, above the 266.7 ms
   of the pinned build. The wait runs to the next input's start: a gap that
   begins before it and ends after it is not counted for the earlier
   input, and the next input's own window covers what follows. It is for a
   page that never rests. A page at rest sends no frame and the wait is a
   still: the verdict is then reported as not made.

## Cadence under a clock the script holds

Two mechanisms give the script a clock. Neither was to be had on macOS.

- **Measured** (Chromium 159 headless shell, macOS and Linux): under
  virtual time, with the clock paused, the first touch events are answered
  and no later one is, however much time is granted afterwards: in one take
  of four on Linux the page came loose after a grant of five seconds.
  Screenshots hang from then on, and animations follow the wall clock all
  the while, with and without
  `--disable-threaded-animation --disable-threaded-scrolling`.
- **Measured** (Chromium 159 headless shell, macOS): a target with
  `enableBeginFrameControl: true` is refused: "BeginFrameControl is not
  supported on MacOS yet".
- **Measured** (Chrome 159 new headless, macOS): virtual time does as in
  the headless shell. The parameter of the frame clock is taken and
  ignored, and `HeadlessExperimental.beginFrame` answers "wasn't found".
- **Measured** (Chromium 159 headless shell, Linux): `Target.createTarget`
  takes the parameter with any flags, and `HeadlessExperimental.beginFrame`
  works once the browser was started with
  `--run-all-compositor-stages-before-draw`. Without the flag it answers
  that it is "only supported with --run-all-compositor-stages-before-draw".
- **Measured** (Chromium 159 headless shell, Linux): an input is answered
  by a frame. No touch or wheel event returns until a frame is issued, and
  each returns after exactly one. Send the input without waiting, then
  issue the frame: waiting for the input first never ends.
- **Measured** (Chromium 159 headless shell, Linux): with frames 33.333 ms
  apart, the offset advanced frame by frame and ended on a measured
  position, a CSS animation advanced by one interval a frame, and a wheel
  event settled in three frames. The screenshot a frame returns follows the
  launch scale alone: under the override at scale 3 it is 360x640.
- **Measured** (Chromium 159 headless shell, Linux): a take of 18 s of
  frame time took 8 s, at about 14 ms a frame of 1080x1920, and 15 ms on
  one CPU. The same take gave the same offsets, 540 of 540 frames between
  runs, in all but one take, which differed in one frame by one device
  pixel. The images were not the same bytes: a scrollbar fades on a clock
  of its own in the right twelve device pixels, and under a limit of CPUs
  one frame of the animation differed.

The frame clock held under three conditions, each found by a take that went
wrong:

1. **The touch events carry timestamps of the frame clock.** Left to the
   browser, two takes alike differed in 25 frames.
2. **The frame clock is never behind the browser's real clock.** Started a
   second or more behind, or slowed by a wait between frames, no swipe
   ended on a measured position.
3. **The take does not begin in the first seconds after the page loads.**
   Begun at once, 4 of 37 takes had a frame that never returned. Begun
   three seconds or more after the load, none of 37 had.

Not shown: the strip of cards or keys under the frame clock, another
interval, a take longer than 18 s of frame time, and any machine but one
container on arm64. No check of the package runs the frame clock, so every
line of it here is one probe's.

## The browser's own recorder

- **Measured** (Chromium 159 headless shell, macOS and Linux): the call
  `Page.startScreenRecording` returns an MP4 with one AV1 stream. Without a
  maximum size its frames are 338x600.
- **Measured** (Chromium 159 headless shell, macOS): its steps are 33.3 ms
  while the page moves, with a largest gap of 35.17 ms, and it writes no
  frame during a hold.

It is no ledger of frames. What reaches the script is one file, encoded
already: there is no frame to hash as it was captured, and nothing to hold
the file to. The call is marked experimental in both builds.

## Sources

- **The calls** are those of the
  [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/),
  in its domains `Browser`, `Emulation`, `HeadlessExperimental`, `Input`,
  `Network`, `Page`, `Runtime` and `Target`: the name of each call, each
  event and each parameter given here and in `SKILL.md`. The two builds' own descriptions of the protocol mark
  `Page.startScreenRecording` as experimental, and call
  `enableBeginFrameControl` "headless shell only, not supported on MacOS
  yet".
- **The two headless modes** told apart here, the headless shell and the
  mode of Chrome itself that `--headless=new` starts, are named as in
  [Chrome's page on its headless modes](https://developer.chrome.com/docs/chromium/headless).
- **The capturer's rule** is read in Chromium's source at the tag of the
  build that was measured,
  [animated_content_sampler.cc](https://github.com/chromium/chromium/blob/159.0.8154.6/media/capture/content/animated_content_sampler.cc):
  the second of updates after which a region counts as animated, and the
  quarter of a second it must then be still.

The measurements are this package's own, made with the builds each
`Measured` line names.
