# OCR fixtures

What Tesseract printed, for the tests of the readers of its output
(`../tsv.test.ts`, `../tesseract.probe.test.ts`). Nothing here was
written by hand: each file is the standard output of one run on one machine,
from an image made for it, so the readers are checked against output that a
program other than this package's code wrote.

| Program   | Version |
| --------- | ------- |
| Tesseract | 5.5.2   |

Each `.tsv` file is what `tesseract <image> stdout --psm <mode> tsv` printed:
the header of twelve columns, then one row for the page, the blocks, the
paragraphs and the lines, and one for each word. The page of each is 1200 by
630 pixels.

| File                     | What it holds                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `words-one-line.tsv`     | one line of three words, "Hello World 123"                                                 |
| `two-lines.tsv`          | two blocks: a line of five words and a line of seven                                       |
| `sparse-three-lines.tsv` | sparse text (mode 11): three blocks, lines of five, seven and four words                   |
| `japanese.tsv`           | one line that Tesseract gives as six words: 売上, ダッ, シュ, ボー, ド and 2026 (`-l jpn`) |
| `blank.tsv`              | the header and the row of the page, and no word                                            |
| `version.stdout`         | what `tesseract --version` printed                                                         |

The runs other than the sparse one were made in automatic mode (3), and all but
the Japanese one in English.

A run that succeeds also prints on standard error (`Estimating resolution as
655`), which the tests do not keep: what a program prints there decides
nothing.
