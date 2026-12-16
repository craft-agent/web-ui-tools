# Focus-visible cases

Expected answers for measuring a keyboard-focus check. Each case is a small page
and a label for every Tab stop: when the stop has focus, can a sighted person see
that it does (WCAG 2.2 SC 2.4.7)? The reference browser is a current Chromium at
1440x900 and at 375x812 with touch emulation; a label must hold in both.

The writer of these cases read neither the check, its tests, its documentation
nor the program that measures it, and labelled every stop before either ran.

## Form of a case

`{ name, about, css, body, script?, stops }`. `name` is lowercase letters, digits
and hyphens, and is the page's file name. `pageOf` in `index.mjs` wraps `css`,
`body` and `script` into the served page; no other stylesheet exists. `stops`
lists every Tab stop in Tab order as `{ id, shows, why }`. `why` beginning with
`doubtful:` marks a stop where either answer could be argued.

## Changing a label

Only when reading the page shows the label was wrong. Never to agree with a
program. The stop then keeps its old value in a field `was`, and `why` gives the
reason for the change.

`bun test scripts/fixtures/measure/focus/cases.test.mjs` holds the set to its
form without a browser.
