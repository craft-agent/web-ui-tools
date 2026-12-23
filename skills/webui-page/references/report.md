# The page report, rule by rule

What each rule of `webui_page_read` `check` means and where to look, and what
to do with each reason of `not_run`. A finding says what broke, never how the
page should look.

## The rules

| Check           | Rule                         | Severity         | What was found                                                   |
| --------------- | ---------------------------- | ---------------- | ---------------------------------------------------------------- |
| `overflow`      | `horizontal_overflow`        | `fail`           | content wider than the width the page is laid out at             |
| `overflow`      | `layout_wider_than_viewport` | `fail`           | at a touch viewport, a page laid out wider than it, shown shrunk |
| `accessibility` | the rule's id in axe-core    | `fail` or `warn` | the elements that break one rule                                 |
| `focus`         | `no_focus_indicator`         | `fail`           | a stop Tab reaches that shows no change while it holds focus     |
| `errors`        | `page_error`                 | `fail`           | an error the page did not catch                                  |
| `errors`        | `console_error`              | `fail`           | a console message of type error                                  |
| `requests`      | `page_failed`                | `fail`           | the page did not get ready                                       |
| `requests`      | `page_status`                | `fail`           | the page answered with an HTTP error                             |
| `requests`      | `subresource_status`         | `warn`           | a subresource answered with an HTTP error                        |
| `requests`      | `subresource_failed`         | `warn`           | a subresource's request failed                                   |
| `images`        | `image_broken`               | `fail`           | an image finished loading and cannot be shown                    |
| `images`        | `image_loading`              | `warn`           | an image was still loading when the check ended                  |

### `overflow`

- `horizontal_overflow` names each element that causes it by its `selector`
  and the start of its markup, the outermost only: fix that one and what it
  holds follows. Look at what keeps it from fitting: a fixed or minimum
  width, content that cannot wrap or shrink, or a position past the edge.
  What a fixed element holds, and what an ancestor clips or scrolls by
  itself, causes none.
- `layout_wider_than_viewport` is found at a touch viewport only. A page
  without a viewport meta tag is laid out about 980 pixels wide on a phone
  and shown shrunk; so is one whose tag gives a fixed width. Look at the
  page's `<meta name="viewport">`.

A page can pass at one viewport and fail at another: read the finding's
`viewport` before looking for the cause.

### `accessibility`

The rules are those of [axe-core](https://github.com/dequelabs/axe-core) for
WCAG 2.0 and 2.1 at levels A and AA. One finding stands for one rule on one
load: its `rule` is the rule's id (`image-alt`, `color-contrast`,
`button-name`), its `count` how many elements break it, and its `selector`
and `excerpt` the first of them. Fix every element the rule matches, not the
first alone, and check again to see the count fall to none. A rule whose
impact axe-core gives as critical or serious fails, and any other warns.
axe-core's
[list of rules](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
says what each id asks for.

### `focus`

The check walks the page with Tab, at most 60 stops, and takes focus away
from each stop to compare. `no_focus_indicator` is a stop where nothing that
paints differs between holding focus and not: on the stop and what it holds,
on the elements that follow it, on the label of a control, or on the three
ancestors nearest to it. The usual cause is a style that turns the outline
off and puts nothing in its place. A field that takes text is not reported,
since its caret shows the focus.

The check reads styles, not pixels. It does not see a ring drawn by an
element elsewhere on the page, and it does not judge whether an indicator is
enough: a change too faint to notice counts as one.

### `errors`

`page_error` is an error the page did not catch, and `console_error` a
console message of type error; the `excerpt` is the start of the message. A
message `ignore_console` holds is left out, and so is the browser's own line
about a request the report already lists.

### `requests`

`page_failed` and `page_status` concern the page itself: it did not get
ready, or it answered with an HTTP error. Is it served at that address, and
does `wait_for` name something the page shows? The other two concern what
the page loads. A request the page itself cancelled is not reported, and one
`page_hosts` stopped is in `blocked`, not here.

### `images`

An image is an `img` element with a source. `image_broken` is one that
finished loading and cannot be shown, so a missing image is two findings:
its request's status, and the image. `image_loading` is one still loading
when the check ended. An image marked `loading="lazy"` that has not loaded is
left alone, and an image whose request `page_hosts` stopped is neither.

## What did not run

A check that did not run is not clean. Say what went unchecked when the
reason cannot be cleared.

| Reason                              | What did not run                                                                                                        | What to do                                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `engine_missing`, `engine_mismatch` | every check                                                                                                             | give the person the command in `action`, which installs the browser; run it only when they ask                          |
| `load_failed`                       | the checks that read the ready page, for a page that did not get ready                                                  | read that load's `requests` findings; see that the page is served and that `wait_for` names what it shows               |
| `redirect_blocked`                  | the checks that read the ready page, for a page that redirected to a host outside `page_hosts` or went to one by itself | read `detail` for the host the page went to, such as a sign-in elsewhere; the person decides whether to allow that host |
| `time_limit`                        | a load the call did not reach in its 300 seconds                                                                        | call again with fewer pages                                                                                             |
| `check_failed`                      | one check on one load: its script failed in the page, or gave no reading                                                | call once more; when it stays, name the check and the load as unchecked                                                 |
| `undecided`                         | one accessibility rule on one load: some elements could neither pass nor fail                                           | a person looks, as at text over an image; name the rule and the page                                                    |
| `stop_limit`                        | the stops past the 60 a focus walk visits on one load                                                                   | say that the walk ended at 60 stops and the rest went unchecked                                                         |
| `frames_not_checked`                | what is inside the frames a page shows, with how many                                                                   | check a frame's own address as a page of its own, where its host is allowed                                             |

A page that did not get ready, and one that went to a host outside
`page_hosts`, still report the errors and requests they showed until then.
`not_run` holds at most 100 entries, and `cut` counts the rest.
