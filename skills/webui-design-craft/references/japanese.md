# An interface in Japanese

Read this file only where the interface is in Japanese: its strings are
Japanese, or a Japanese version was asked for. For an interface in any other
language none of it applies.

It holds what to check under any brand. It gives no size, no line height and
no family: those are the target's, or are proposed with the direction, and
the preferences of the profile `quiet` for Japanese text are a section of
[profile-quiet.md](profile-quiet.md#japanese-text), read only where the
request chose the profile.

Keep the language as it is. Translate nothing, and change no register,
unless asked.

## What the target settles

Read these from the target before the copy and the type passes, and list
what it leaves open, as for any other choice:

- **The families**: which Japanese family the interface uses, beside which
  Latin one, and what follows them in the stack.
- **The sizes, the line heights and the tracking** of Japanese text, where
  they differ from those of Latin text.
- **The register**: です・ます or である, how polite, and whether a label is a
  noun or a sentence.
- **The notation**: which words are written in kanji and which in kana, how
  loanwords end (ユーザー or ユーザ), whether digits and Latin letters are
  half-width, and whether a space stands between Japanese and Latin words.
- **The formats**: dates (2026年3月4日 or 2026/03/04), currency (円 or ¥),
  and large numbers (万 and 億, or digits alone).

Many teams keep such rules in a guide of their own. Ask for it. Where there
is none, follow what the interface already does consistently, and propose
and ask about the rest.

## What to check

Each is checked on the screen as rendered, at each width.

- **The page says that it is Japanese.** The root element carries
  `lang="ja"`.
  - Why: many kanji share a code with a Chinese character of another shape.
    Without the language a browser may draw the Chinese shape, and may break
    lines by other rules.
  - Holds when: the attribute is there, and the kanji have the shapes of a
    Japanese font.
- **Japanese glyphs come from a face chosen for them.** A stack that names
  only a Latin family leaves kana and kanji to whatever each system has.
  - Why: the text then differs in weight and width from one system to the
    next, and from the Latin beside it.
  - Holds when: the stack names a Japanese family and what follows it, and
    the font the browser reports for a Japanese line is the one meant, on
    each system looked at.
- **No weight and no slant that the browser made up.** A Japanese family
  often has few weights, and almost none has an italic.
  - Why: a bold made by thickening fills in the kanji of many strokes, and a
    slant made by shearing is no Japanese form.
  - Holds when: each weight the styles ask for is in the family, and no
    Japanese text is set italic. With `font-synthesis: none`, what was made
    up falls back to the plain face and can be seen.
- **The line height fits the script.** Kana and kanji fill their box, where
  Latin letters leave room above and below.
  - Why: a paragraph at a line height set for Latin text reads as one dark
    block.
  - Holds when: the lines of a paragraph can be followed, and the value is
    the target's for Japanese text, or one the person approved.
- **The lines are not too long.**
  - Why: in a long line of full-width characters the eye loses the start of
    the next.
  - Holds when: text read at length keeps a measure the eye returns from, at
    the widest width as at the narrowest.
- **Lines break where the language allows.** No line starts with 。 、 ） or
  」, none ends with （ or 「, and a heading does not leave one character,
  or half a word, alone on its last line.
  - Why: a mark at the wrong end of a line reads as a mistake, and a word
    cut in two is read twice.
  - Holds when: every heading and every label was read at each width. A
    browser keeps most marks in place by itself, and more strictly where the
    page's language is set. A break inside a phrase is corrected by
    `word-break: auto-phrase` where the browser has it, and otherwise by
    marking where a line may break.
- **No tracking borrowed from Latin text.**
  - Why: drawn together, as large Latin headings often are, kana and kanji
    touch. Set wide, as Latin capitals often are, a word falls into single
    characters.
  - Holds when: no Japanese text has a tracking under zero, and none has
    the wide tracking of a label in capitals.
- **Marks that stand together do not leave a hole.** A full-width mark
  carries half a character of space, so two in a row, or one at the start of
  a line, look like a gap.
  - Why: the gap reads as a missing character.
  - Holds when: headings with brackets and with marks in a row were looked
    at. Whether such space is drawn in is the target's choice.
- **Digits and Latin letters are written one way.** Not ３名 beside 12名.
  - Why: the two widths read as two kinds of number, and they do not line
    up.
  - Holds when: one width is used across the interface, and the space
    between Japanese and Latin words follows one rule.
- **Small text is still open.**
  - Why: a kanji of many strokes closes up at a size where a Latin letter is
    still clear.
  - Holds when: the smallest Japanese text was read at a phone's width, on a
    screen of ordinary density, and is at least the target's smallest size
    where it has one.
- **Nothing is cut off or pushed out.** A Japanese string is not the length
  of the English one it stands for, and it does not wrap at spaces.
  - Why: a button's label is cut, a tab wraps to a second line, a table
    grows wider than the screen.
  - Holds when: each width was looked at. Where `webui_page_read` is
    available, its check reports content wider than the viewport.
- **One register and one notation.** Not です・ます on one screen and である
  on the next, and not ユーザー beside ユーザ.
  - Why: a change of register reads as a change of speaker.
  - Holds when: the strings follow the target's rules, or the one way the
    person chose.
- **Words that fit any product are a sign in Japanese as in any language.**
  「あらゆる業務を次のステージへ」 says as little as its English
  counterparts.
  - Why: having read it, the reader still does not know what the product
    does.
  - Holds when: the sentence would be false under a competitor's name.

## Sources

- The rules for where a Japanese line may break, and for the space that
  marks carry, are described in the W3C's
  [Requirements for Japanese Text Layout](https://www.w3.org/TR/jlreq/).
- Why a page names its language, and what a browser does with it, is in the
  W3C's
  [Why use the language attribute?](https://www.w3.org/International/questions/qa-lang-why),
  and the criterion is
  [3.1.1 Language of Page](https://www.w3.org/TR/WCAG22/#language-of-page),
  level A, of the Web Content Accessibility Guidelines 2.2.
- `line-break` and `word-break` are defined in
  [CSS Text Level 3](https://www.w3.org/TR/css-text-3/#line-break-property),
  the value `auto-phrase` in
  [CSS Text Level 4](https://www.w3.org/TR/css-text-4/#valdef-word-break-auto-phrase),
  and `font-synthesis` in
  [CSS Fonts Level 4](https://www.w3.org/TR/css-fonts-4/#font-synthesis).
