# Requests for the skills

Eighty requests a person might type to a coding agent, each with the skill it is for or only resembles, written as
expected answers for measuring whether a session loads the skill a request calls for. `project/` is the small
project every request is asked in.

Seventy come from a writer who read no skill, no description of one and none of the documentation, and labelled
every request before a session ran. The writer was told what the project holds and, in a few lines each, what five
jobs do, by someone who had read the skills. The other ten carry a phrase that a skill's own description lists,
and say only whether the description's own examples work.

## Form of a request

`id`, `skill`, `kind`, `language`, `source` and `request`; a near miss also has `needs` and `why`.

- `kind`: `for` when the request is one the skill is for, and `near` for a near miss, which shares words or a
  topic with what the skill is for and needs something else.
- `needs`, on a near miss: the skill of the package it needs instead, or `none`.
- `language`: `en` or `ja`. The Japanese requests are no translations of the English ones.
- `source`: `blind` for the writer's, `description` for a phrase of the skill's description, which `phrase` holds,
  and `person` for one a person added.
- `why`, on a near miss: why the skill is the wrong one for it.

A near miss that needs none does not ask to change how a page looks or moves. Such a change may rightly be
followed by a check of the page, which a session capped at a few turns does not reach.

## Changing a label

Only when reading the request shows the label was wrong, never to agree with what a session loaded. The request
then keeps its old values in a field `was` (for example `was: { needs: "none" }`) and the reason goes in `why`.
A request a person adds or rewrites has `source: "person"`.

## The project

`project/` is copied into the working directory of every session: two pages, their styles, a social card and two
screenshots of the pages at a phone's size. Its `README.md` names an address, `http://preview.invalid/`, in whose
place the measurement puts the address it serves the copy at. The screenshots were saved by
`webui_screenshot_create` from these pages, and the card by the engine's browser from a page of one title and one
line.
