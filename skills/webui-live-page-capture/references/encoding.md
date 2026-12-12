# From frames to a file

Read this once the take has passed its ledgers. It says how the frames
become a timeline, how a part is encoded, how parts are joined without
encoding again, and what is read back from the file to show that it is the
take. ffmpeg and ffprobe do the work. The package ships neither, and where
one is missing, this part is reported as not run.

## From frames to a timeline

The frames of a take sit on the grid of the browser's own interval, and a
file has one fixed rate. The timeline says which frame each frame of the
file shows.

- **The slot of a frame** is its time from the first frame, in intervals of
  the browser, rounded. The first frame is slot 0.
- **A frame of the file shows one slot.** Where the take shows every `n`th
  slot, frame `k` of the file shows slot `k` times `n`, up to the slot of
  the last frame. Where that slot holds a frame, the file shows it.
- **An empty slot shows the last frame that came before it**, whichever
  slot that frame is on. No later frame came, so it is the last the
  browser showed of the page. At a still that is the page as it rested:
  where the browser's last frame before a still sits on a slot the take
  does not show, the still is that frame, and not the one the take showed
  before it. In the capturer's wait the page had gone on. Whether a frame was owed in an empty slot is
  settled before the encode, where the cadence is held.
- **The count goes into the report**: how many frames of the file have a
  frame of their own, how many show an earlier one, and why. A run of
  repeated frames is the capturer's wait when it begins within 0.2 s of an
  input's last change seen, lasts 0.2 s or more, and something on the page
  kept moving. Any other run is a still. A run begins at the time of the
  slot of its first repeated frame, and "within 0.2 s" is from 0 to 0.2 s
  after the input's last change seen. It is 0.2 s and no less because the
  slot a run of repeats begins on can fall a stride after the first empty
  one, and a change is seen up to a read late.
- **A frame is written as it came.** Each frame of the timeline becomes a
  numbered file, `frames/00000.png` and on, with the bytes the browser
  sent. Nothing is decoded or drawn again on the way.
- **The numbered files are the frames of the ledger.** Before the encode,
  hash each file and compare it with the ledger's hash of the frame the
  timeline names for it. This is the link between the ledger and what
  ffmpeg is given.

- **Measured** (Chromium 159 headless shell, macOS): one take of the
  package's check gave 1400 frames on a grid of 16.7 ms. At 30 frames a
  second its timeline has 745 frames: 700 with a frame of their own, and 45
  that show an earlier one.

## Encoding a part

A part is one directory of numbered frames, encoded by itself: a still held
for a title, a take, another take. The check makes two, a still of 15
frames and the take. A take that is one part needs no join: the part is the
file, and what ties it to the take is the numbered files against the
ledger. The comparison of decoded frames below is for a join, and for one
part it is reported as not made.

The rate, the size, the codec with its profile, and whether there is audio
are the request's. This is one worked example, the one the package's check
runs: H.264 at 30 frames a second, with no audio. Where a request names
only the codec, the example's settings are the default, and the report
says that every frame is then a key frame, which makes a large file.

```sh
ffmpeg \
  -framerate 30 -i frames/%05d.png \
  -vf scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709 \
  -c:v libx264 -preset veryfast -qp 18 \
  -bf 0 -g 1 -keyint_min 1 -sc_threshold 0 \
  -video_track_timescale 15360 \
  -an \
  part.mp4
```

The check gives `-v error -y` before these: errors only, and a file an
earlier run left is written over.

What each line is for:

- **The input** reads the numbered frames in order, at the rate of the
  take. The rate is the request's.
- **The filter converts the color.** The frames are RGB over the full
  range. The file is BT.709 over the limited range, with the color sampled
  at half the size, which is what players expect of H.264. `scale` makes
  the conversion, and marks the file with its range and its matrix.
  `setparams` marks it with the primaries and the transfer it then has,
  which a PNG does not name. The file then carries four marks.
- **One fixed quantizer** encodes every part alike, whatever it shows.
- **Every frame is its own key frame**, and none looks ahead. A part then
  begins and ends on a frame that stands alone, so it can begin and end
  anywhere.
- **One time base for every part** makes the times of the parts count in
  the same unit once they are joined.
- **`-an` writes no audio stream at all.** A file has one only where the
  request asked for it.

What the builds did:

- **Measured** (ffmpeg 8.1.2, macOS): the options `-color_primaries` and
  `-color_trc` leave the primaries and the transfer unknown in a file made
  of PNG frames. `setparams` in the filter marks them, and the decoded
  frames are the same either way.
- **Measured** (ffmpeg 8.1.2, macOS): ffprobe reads the file of this
  example as H.264 High, 1080x1920, 30 frames a second, BT.709 in all
  three of its marks over the limited range, and every frame a key frame.
- **Measured** (ffmpeg 8, macOS): with these settings, 22.8 s at
  1080x1920 and 30 frames a second came to 33.4 MB.

## Joining parts without encoding again

- **The parts are encoded with the same arguments**, and differ in nothing
  but their frames. That is what lets them be joined by copying.
- **A list names the parts in order.** `parts.txt` sits beside the files it
  names and holds a line for each: `file 'still.mp4'`, then
  `file 'body.mp4'`.
- **The concat demuxer reads the list, and the video is copied**:
  `ffmpeg -f concat -safe 0 -i parts.txt -c:v copy -an take.mp4`, with
  `-v error -y` first as for a part. With
  `-safe 0` the names of the list are taken as they are, and `-c:v copy`
  copies the video as it is encoded.
- **Where the join only works when it encodes, the parts differ**, and the
  encode of the parts is what to correct. A join that encodes is one more
  encode, and the file is then no longer its parts.
- **That ffmpeg succeeded shows that it succeeded.** That nothing was
  encoded again is shown by the frames, below.

## Reading the file back

Give each program `-v error` before its other arguments, as the check does.
Whatever it then writes to standard error is an error.

- **The hash of every decoded frame**:
  `ffmpeg -v error -i take.mp4 -map 0:v:0 -f framehash -hash sha256 -`, for
  each part and for the file. The output has one line for each frame, with
  the hash as its last field, under lines that begin with `#`. The hashes
  of the file are compared with those of its parts, one part after another
  in the order they were joined: frame for frame over all of them, never a
  sample. The counts are equal, and a file with no frame fails.
- **What ffprobe tells**:
  `ffprobe -v error -count_frames -show_streams -show_format -of json take.mp4`.
  The file has one video stream, of the `width` and the `height` asked for.
  Its `r_frame_rate` is the rate, within 0.1 % of the rate asked for. Its
  `nb_read_frames`, which `-count_frames` counts by reading the file, is
  the number of frames of
  all its parts. Its `color_range`, `color_space`, `color_primaries` and
  `color_transfer` are `tv`, `bt709`, `bt709` and `bt709` for the example
  above. It has no audio stream, or one where audio was asked for.
- **Whether every frame is a key frame**, as the example makes them:
  `ffprobe -v error -select_streams v:0 -show_entries frame=key_frame -of csv=p=0 take.mp4`.
  Count the lines whose first field is `1`, since a line may carry more
  fields than one. The count equals the number of frames of the file.
- **A decode of the whole file that says nothing**:
  `ffmpeg -v error -i take.mp4 -f null -`. It decodes from the first frame
  to the last and writes no file.

What the builds did:

- **Measured** (ffmpeg 8.0.1, Linux): on a hosted machine the check's file
  read back as asked: 765 frames, 15 of the still and 750 of the take, each
  decoded frame equal to its part's.
- **Measured** (ffmpeg 8.1.2, macOS): with the join made to encode again,
  the comparison of the frames fails on frame 0 of the file.

## What each of these shows, and what it does not

| What was done                                   | What it shows                               | What it does not show                                                         |
| ----------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------- |
| The numbered files hash to the ledger's frames  | ffmpeg was given the frames of the timeline | that it encoded them well                                                     |
| The join ended without an error                 | ffmpeg wrote a file                         | that nothing was encoded again                                                |
| The decoded frames of the file equal its parts' | the file decodes to the frames of its parts | that it holds the same bytes, or the pixels that were captured                |
| ffprobe gave the stream, the size and the rate  | the file has the shape that was asked for   | that any frame shows the right thing                                          |
| ffprobe counted the frames                      | the file is as long as its timeline         | which frames show an earlier one: the timeline says that, and the file cannot |
| The four color marks read back                  | the file names its color                    | that its frames hold that color: the filter's conversion makes them so        |
| A decode of the whole file said nothing         | every frame decodes                         | that a player shows it as meant: the check runs none                          |

- **Equal decoded frames are not equal bytes.** Say "the file decodes to
  the frames of its parts". The join copies the video into a new file, and
  nothing here compares the bytes of the two.
- **The encode is lossy unless a lossless one was asked for.** The example
  encodes at a fixed quantizer and samples the color at half the size, so a
  frame of the file is not the pixels that were captured.
- **What ties the file to the take is a chain**, and each link is one
  check: the ledger of frames, the timeline that picks from it, the
  numbered files against the ledger, and the decoded frames of the file
  against its parts'. A claim about the file names the link it rests on.
- **Whether the file looks right is the person's to say.** A sheet of a few
  of its frames, or the file itself, is what to show them.

## Sources

- **The concat demuxer and the `framehash` muxer** are FFmpeg's, in its
  [documentation of formats](https://ffmpeg.org/ffmpeg-formats.html): the
  list of `file` lines with `-safe`, the line of hashes for each frame with
  `-hash`, and `-video_track_timescale` of the MP4 muxer.
- **The codec options** of the example, `-bf`, `-g`, `-keyint_min`,
  `-sc_threshold` and those of `libx264`, are in its
  [documentation of codecs](https://ffmpeg.org/ffmpeg-codecs.html).
- **The filters** `scale`, `format` and `setparams`, with the options of
  each the example gives, are in its
  [documentation of filters](https://ffmpeg.org/ffmpeg-filters.html).

The commands were run with the versions the `Measured` lines name, as the
package's check runs them.
