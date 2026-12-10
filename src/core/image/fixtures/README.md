# Image fixtures

Files of the image types whose pixels no tool reads, for the tests of the
reader that tells a file's type and its size (`../kind.fixtures.test.ts`).
None comes from a third party's test suite: each was generated on one machine
from a pattern of the generating command's own, by ImageMagick or Pillow, so
the reader is checked against headers that programs other than this package's
code wrote. A PNG is not here: `../../png/fixtures/` holds those.

| Program     | Version           |
| ----------- | ----------------- |
| ImageMagick | 7.1.2-26 Q16-HDRI |
| Pillow      | 12.3.0            |

Before a file was kept, `file` and the other program were asked for its type
and its size, and both gave what the name says.

## File names

`<type>-<program>[-<variant>]-<size>.<extension>`. The size is
`<width>x<height>`, and for an ICO the sides of the square images it holds.

| File                               | What it is                                                             |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `jpeg-magick-13x7.jpg`             | baseline (`SOF0`), three components                                    |
| `jpeg-magick-progressive-13x7.jpg` | progressive (`SOF2`)                                                   |
| `jpeg-pillow-13x7.jpg`             | baseline                                                               |
| `jpeg-pillow-progressive-13x7.jpg` | progressive                                                            |
| `jpeg-pillow-grey-13x7.jpg`        | baseline, one component                                                |
| `gif-magick-13x7.gif`              | `GIF89a`                                                               |
| `gif-pillow-13x7.gif`              | `GIF87a`                                                               |
| `webp-magick-lossy-13x7.webp`      | a `VP8 ` chunk                                                         |
| `webp-pillow-lossy-13x7.webp`      | a `VP8 ` chunk                                                         |
| `webp-magick-lossless-13x7.webp`   | a `VP8L` chunk                                                         |
| `webp-pillow-lossless-13x7.webp`   | a `VP8L` chunk                                                         |
| `webp-pillow-alpha-13x7.webp`      | a `VP8X` chunk: lossy with alpha                                       |
| `bmp-magick-core-13x7.bmp`         | the 12-byte header of OS/2 1.x, with 16-bit sizes                      |
| `bmp-magick-v3-13x7.bmp`           | the 40-byte header                                                     |
| `bmp-pillow-13x7.bmp`              | the 40-byte header                                                     |
| `bmp-magick-13x7.bmp`              | the 124-byte header                                                    |
| `ico-magick-32.ico`                | one image of 32, stored as a bitmap                                    |
| `ico-pillow-bmp-16-32.ico`         | two images, 16 and 32, stored as bitmaps                               |
| `ico-pillow-png-16-32-48.ico`      | three images, 16, 32 and 48, stored as PNG                             |
| `ico-pillow-256.ico`               | one image of 256, whose entry gives its sides as 0, as the format says |

## How they were made

ImageMagick, for each `<format>` and its options:

```sh
magick -size 13x7 gradient:'#336699-#ffcc00' -strip <options> <file>
```

with `-quality 90` for JPEG and `-interlace Plane` for the progressive one,
`-quality 80` or `-define webp:lossless=true` for WebP, `BMP2:` and `BMP3:`
before the file's name for the two older headers, and a size of `32x32` for
the ICO.

Pillow, from an image whose pixel at `(x, y)` is
`(x * 19 % 256, y * 33 % 256, (x + y) * 11 % 256)`, with an alpha of
`x * 40 % 256` where the file has one: `save` with `quality=90` and
`progressive=True` for JPEG, after `convert("L")` for the grey one; after
`convert("P", palette=Image.ADAPTIVE, colors=16)` for GIF; `quality=80` or
`lossless=True` for WebP; `sizes=[...]` for ICO, with `bitmap_format="bmp"`
for the one stored as bitmaps. The ICO of 256 is one flat color.
