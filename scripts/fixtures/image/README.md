# Images for `check:image`

The images `pnpm run check:image` measures and reads through the built command
line, with the OCR programs that are installed. Each was drawn on one machine
by ImageMagick 7.1.2-26, the text in Geist, a typeface under the SIL Open Font
License. The check copies them into a temporary directory first: a tool reads
no file inside the directory the tools are installed in, which in a checkout is
the repository.

| File        | What it holds                                                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `block.png` | 200 × 100, `#0b1f3a`, a block of `#ffffff` 80 × 40 at (60, 30) and one pixel of `#ff0000` at (5, 7): the image whose measures are known by hand |
| `card.png`  | 1200 × 630, `#0b1f3a`, "Dashboard" in white in the middle, and "oldbrand preview" in `#0f2542` in the lower right corner, 4 to 8 levels off     |
| `clear.png` | 900 × 240, transparent, "Hello World 123" in white                                                                                              |
| `blank.png` | 1200 × 630 of `#0b1f3a` and nothing else                                                                                                        |

```sh
magick -size 200x100 xc:'#0b1f3a' +antialias -fill '#ffffff' -draw 'rectangle 60,30 139,69' \
  -fill '#ff0000' -draw 'point 5,7' -strip -depth 8 -define png:color-type=2 block.png
magick -size 1200x630 xc:'#0b1f3a' -font Geist-Bold.otf -fill '#ffffff' -pointsize 96 -gravity center \
  -annotate 0 'Dashboard' -font Geist-Regular.otf -fill '#0f2542' -pointsize 28 -gravity southeast \
  -annotate +24+18 'oldbrand preview' -strip -depth 8 -define png:color-type=2 card.png
magick -size 900x240 xc:none -font Geist-Bold.otf -fill '#ffffff' -pointsize 72 -gravity center \
  -annotate 0 'Hello World 123' -strip -depth 8 -define png:color-type=6 clear.png
magick -size 1200x630 xc:'#0b1f3a' -strip -depth 8 -define png:color-type=2 blank.png
```
