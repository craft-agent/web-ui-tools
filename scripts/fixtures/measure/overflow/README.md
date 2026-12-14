# Overflow cases

Forty small pages with the answer a person would find, written as expected answers for measuring a check for
horizontal overflow (content wider than the screen).

Their writer read neither the check, its tests, its documentation nor the program that measures it, and
labelled every page before either ran. The labels come from the pages and from how Chromium lays pages out.

## Form of a case

`name`, `about`, `css`, `body`, optional `script` and `meta`, then `desktop`, `phone`, `cause` and `why`.
`pageOf` in `index.mjs` makes the page. `desktop` is a 1440x900 window; `phone` is 375x812 with touch.

- `fits`: nothing is wider than the screen; a box that scrolls by itself inside the page still counts.
- `scrolls`: something is wider and the page as a whole can be moved sideways to reach it.
- `cut`: something is wider and the page cannot be moved sideways, so it is lost.
- `shrunk` (phone only): the phone shows the page scaled down, as for a page with no viewport tag.

`cause` is the `id` of the outermost element below the body that is too wide or whose content is; `null` when
both sizes fit. A `why` that starts with `doubtful:` marks an answer its writer was not sure of.

## Changing a label

Only when reading the page shows the label was wrong, never to agree with a program. The case then keeps its
old values in a field `was` (for example `was: { phone: "cut" }`) and the reason goes in `why`.
