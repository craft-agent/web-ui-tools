# PNG fixtures

Files that programs other than this package's code wrote, for the reader's
tests (`../decode.fixtures.test.ts`). None comes from a third party's test
suite: each was generated on one machine from the patterns below, by
ImageMagick or Pillow. Every file is tiny (a few hundred bytes), and
`engine-screenshot.png` is the one real screenshot.

| Program     | Version                        | Used for                                                             |
| ----------- | ------------------------------ | -------------------------------------------------------------------- |
| ImageMagick | 7.1.2-26 Q16-HDRI (libpng 1.6) | every depth and type, and every interlaced file (Pillow writes none) |
| Pillow      | 12.3.0                         | the files that are not interlaced, where it can write the type       |

Before a file was kept: (1) its `IHDR` bytes were read and the color type, bit
depth and interlace method confirmed to be the intended ones, since a program
silently picks another type when it cannot write the one asked for; (2) it was
decoded by the other program, and the pixels confirmed to be the pattern's, at
8 bits (Pillow decoded the ImageMagick files, ImageMagick the Pillow files).
For the 16-bit files the 16-bit samples were confirmed too, as ImageMagick reads
them (`magick file.png -depth 16 -endian MSB rgba:-`).

## File names

`<pattern>-<depth>-<program>[-adam7].png`: the pattern, its bit depth, `magick`
or `pillow`, and `-adam7` for an interlaced file. The test reads the pattern and
the depth from the name and builds the pixels from the formulas below.

ImageMagick was fed the raw samples, so a 16-bit sample is exactly the
pattern's:

```sh
magick -size 11x9 -depth <8|16> -endian MSB <gray|rgb|rgba>:<samples> \
  -define png:color-type=<type> -define png:bit-depth=<depth> \
  [-define png:exclude-chunk=bKGD]  `# palette types` \
  [-interlace PNG] <name>.png
```

Grey of 1, 2 and 4 bits was fed as 8-bit samples scaled by 255 / (2^depth − 1).
Grey with alpha was fed as `rgba` with equal red, green and blue. Pillow wrote
modes `1`, `L`, `LA`, `RGB`, `RGBA`, `I;16` and `P` (with `bits` 1, 2, 4 or 8),
with `transparency` for the color keys and the palette alpha.

## Patterns

All are 11 wide and 9 high, and `n = x + y * 11`.

- `grey`, depth `d` of 1, 2, 4 or 8: sample `n mod 2^d`; depth 16: sample
  `(n * 2731 + 12345) mod 65536`.
- `grey-alpha`, depth 8: grey `(n * 5) mod 256`, alpha `1 + (n * 37) mod 255`;
  depth 16: grey `(n * 2731 + 12345) mod 65536`, alpha
  `256 + (n * 4099) mod 65280`.
- `rgb`, depth 8: red `(n * 7) mod 256`, green `(n * 13 + 50) mod 256`, blue
  `255 - n * 2`; depth 16: red `(n * 2731 + 12345) mod 65536`, green
  `(n * 4099 + 777) mod 65536`, blue `(n * 1237 + 40000) mod 65536`.
- `rgba`: the `rgb` pattern of the same depth with the alpha of `grey-alpha`.
- `palette`, depth `d` of 1, 2, 4 or 8: index `n mod 2^d`; entry `i` is red
  `(i * 53) mod 256`, green `(i * 101 + 30) mod 256`, blue
  `((255 - i * 7) mod 256 + 256) mod 256`.
- `palette-alpha`: the `palette` pattern at depth 4 whose entries 0 to 4 have
  alpha `(i * 67 + 5) mod 256` and the rest 255.
- `grey-key`: the `grey` pattern at depth 8 with a `tRNS` color key of 40, so the
  pixel `n = 40` is transparent. `rgb-key`: the `rgb` pattern at depth 8 with
  the color of `n = 40` as the key.

Alpha never reaches 0 in the patterns with alpha on purpose: some encoders
change the color of a fully transparent pixel. Both programs kept the color of
the keyed pixel in `grey-key` and `rgb-key`.

## Files

| File                             | Program              | Color type              | Bit depth | Interlaced | Pattern         |
| -------------------------------- | -------------------- | ----------------------- | --------- | ---------- | --------------- |
| `engine-screenshot.png`          | the browser engine   | 2 (truecolor)           | 8         | no         | a real page     |
| `grey-1-magick-adam7.png`        | ImageMagick 7.1.2-26 | 0 (grey)                | 1         | Adam7      | `grey`          |
| `grey-1-magick.png`              | ImageMagick 7.1.2-26 | 0 (grey)                | 1         | no         | `grey`          |
| `grey-1-pillow.png`              | Pillow 12.3.0        | 0 (grey)                | 1         | no         | `grey`          |
| `grey-16-magick-adam7.png`       | ImageMagick 7.1.2-26 | 0 (grey)                | 16        | Adam7      | `grey`          |
| `grey-16-magick.png`             | ImageMagick 7.1.2-26 | 0 (grey)                | 16        | no         | `grey`          |
| `grey-16-pillow.png`             | Pillow 12.3.0        | 0 (grey)                | 16        | no         | `grey`          |
| `grey-2-magick-adam7.png`        | ImageMagick 7.1.2-26 | 0 (grey)                | 2         | Adam7      | `grey`          |
| `grey-2-magick.png`              | ImageMagick 7.1.2-26 | 0 (grey)                | 2         | no         | `grey`          |
| `grey-4-magick-adam7.png`        | ImageMagick 7.1.2-26 | 0 (grey)                | 4         | Adam7      | `grey`          |
| `grey-4-magick.png`              | ImageMagick 7.1.2-26 | 0 (grey)                | 4         | no         | `grey`          |
| `grey-8-magick-adam7.png`        | ImageMagick 7.1.2-26 | 0 (grey)                | 8         | Adam7      | `grey`          |
| `grey-8-magick.png`              | ImageMagick 7.1.2-26 | 0 (grey)                | 8         | no         | `grey`          |
| `grey-8-pillow.png`              | Pillow 12.3.0        | 0 (grey)                | 8         | no         | `grey`          |
| `grey-alpha-16-magick-adam7.png` | ImageMagick 7.1.2-26 | 4 (grey and alpha)      | 16        | Adam7      | `grey-alpha`    |
| `grey-alpha-16-magick.png`       | ImageMagick 7.1.2-26 | 4 (grey and alpha)      | 16        | no         | `grey-alpha`    |
| `grey-alpha-8-magick-adam7.png`  | ImageMagick 7.1.2-26 | 4 (grey and alpha)      | 8         | Adam7      | `grey-alpha`    |
| `grey-alpha-8-magick.png`        | ImageMagick 7.1.2-26 | 4 (grey and alpha)      | 8         | no         | `grey-alpha`    |
| `grey-alpha-8-pillow.png`        | Pillow 12.3.0        | 4 (grey and alpha)      | 8         | no         | `grey-alpha`    |
| `grey-key-8-magick-adam7.png`    | ImageMagick 7.1.2-26 | 0 (grey)                | 8         | Adam7      | `grey-key`      |
| `grey-key-8-magick.png`          | ImageMagick 7.1.2-26 | 0 (grey)                | 8         | no         | `grey-key`      |
| `grey-key-8-pillow.png`          | Pillow 12.3.0        | 0 (grey)                | 8         | no         | `grey-key`      |
| `palette-1-magick-adam7.png`     | ImageMagick 7.1.2-26 | 3 (palette)             | 1         | Adam7      | `palette`       |
| `palette-1-magick.png`           | ImageMagick 7.1.2-26 | 3 (palette)             | 1         | no         | `palette`       |
| `palette-1-pillow.png`           | Pillow 12.3.0        | 3 (palette)             | 1         | no         | `palette`       |
| `palette-2-magick-adam7.png`     | ImageMagick 7.1.2-26 | 3 (palette)             | 2         | Adam7      | `palette`       |
| `palette-2-magick.png`           | ImageMagick 7.1.2-26 | 3 (palette)             | 2         | no         | `palette`       |
| `palette-2-pillow.png`           | Pillow 12.3.0        | 3 (palette)             | 2         | no         | `palette`       |
| `palette-4-magick-adam7.png`     | ImageMagick 7.1.2-26 | 3 (palette)             | 4         | Adam7      | `palette`       |
| `palette-4-magick.png`           | ImageMagick 7.1.2-26 | 3 (palette)             | 4         | no         | `palette`       |
| `palette-4-pillow.png`           | Pillow 12.3.0        | 3 (palette)             | 4         | no         | `palette`       |
| `palette-8-magick-adam7.png`     | ImageMagick 7.1.2-26 | 3 (palette)             | 8         | Adam7      | `palette`       |
| `palette-8-magick.png`           | ImageMagick 7.1.2-26 | 3 (palette)             | 8         | no         | `palette`       |
| `palette-8-pillow.png`           | Pillow 12.3.0        | 3 (palette)             | 8         | no         | `palette`       |
| `palette-alpha-4-pillow.png`     | Pillow 12.3.0        | 3 (palette)             | 4         | no         | `palette-alpha` |
| `rgb-16-magick-adam7.png`        | ImageMagick 7.1.2-26 | 2 (truecolor)           | 16        | Adam7      | `rgb`           |
| `rgb-16-magick.png`              | ImageMagick 7.1.2-26 | 2 (truecolor)           | 16        | no         | `rgb`           |
| `rgb-8-magick-adam7.png`         | ImageMagick 7.1.2-26 | 2 (truecolor)           | 8         | Adam7      | `rgb`           |
| `rgb-8-magick.png`               | ImageMagick 7.1.2-26 | 2 (truecolor)           | 8         | no         | `rgb`           |
| `rgb-8-pillow.png`               | Pillow 12.3.0        | 2 (truecolor)           | 8         | no         | `rgb`           |
| `rgb-key-8-magick-adam7.png`     | ImageMagick 7.1.2-26 | 2 (truecolor)           | 8         | Adam7      | `rgb-key`       |
| `rgb-key-8-magick.png`           | ImageMagick 7.1.2-26 | 2 (truecolor)           | 8         | no         | `rgb-key`       |
| `rgb-key-8-pillow.png`           | Pillow 12.3.0        | 2 (truecolor)           | 8         | no         | `rgb-key`       |
| `rgba-16-magick-adam7.png`       | ImageMagick 7.1.2-26 | 6 (truecolor and alpha) | 16        | Adam7      | `rgba`          |
| `rgba-16-magick.png`             | ImageMagick 7.1.2-26 | 6 (truecolor and alpha) | 16        | no         | `rgba`          |
| `rgba-8-magick-adam7.png`        | ImageMagick 7.1.2-26 | 6 (truecolor and alpha) | 8         | Adam7      | `rgba`          |
| `rgba-8-magick.png`              | ImageMagick 7.1.2-26 | 6 (truecolor and alpha) | 8         | no         | `rgba`          |
| `rgba-8-pillow.png`              | Pillow 12.3.0        | 6 (truecolor and alpha) | 8         | no         | `rgba`          |

`engine-screenshot.png` is 240 by 240 with three `IDAT` chunks, written by the
browser engine through the package's own screenshot tool. The SHA-256 of its
pixels as 8-bit RGBA, computed with Pillow, is
`46b6cbac75486be04debefca4e7bade2cbf0cf114680347b4dd82e012147b916`.

## What no program wrote, and what covers it

- **`palette-alpha`, Adam7**: ImageMagick turns the alpha of a palette into
  all or nothing, so it cannot write the pattern; Pillow writes no interlaced
  file. `../decode.built.test.ts` builds the file by hand.
- **Color keys at 16 bits** (types 0 and 2): neither program wrote one.
  `../decode.built.test.ts` builds them by hand.

ImageMagick adds the background color to a palette and so picks a deeper one
than asked for, unless the `bKGD` chunk is excluded; the palette files here are
written with it excluded.
