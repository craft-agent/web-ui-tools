# Tool conventions

The rules every tool in this package follows, so tools read alike across
domains and harnesses. Each rule carries the reason it was chosen; a change
to a rule changes this file first, with its reason.

## Names

- **Tool IDs are `<prefix>_<domain>_<verb>`**: `<prefix>_note_read` and
  `<prefix>_note_create` for a `note` domain. The prefix is `toolPrefix` in
  `src/project.ts`; it keeps a name unambiguous where a harness lists every
  tool in one namespace. When the domain has a well-known command line,
  follow its word order, so a name maps to a command anyone can look up.
- **Each part starts with a lowercase letter**, followed by lowercase
  letters and digits, as in `<prefix>_ipv6_read`. Every harness accepts
  letters, digits and `_` in a tool name; some refuse a name that starts with
  a digit, which a part's first letter rules out.
- **The same ID in every entry point.** Permission rules and skills are
  written once, and an ID is a public interface: renaming one is a breaking
  change.
- **Verbs are plain**: `create`, `edit`, `delete`, `add`, `remove`, and these
  with a fixed meaning:

  | Verb      | Means                                                        |
  | --------- | ------------------------------------------------------------ |
  | `read`    | the one read tool of a domain (below)                        |
  | `resolve` | find which object a call means                               |
  | `ensure`  | create when missing, reuse when present; never a second copy |

- **One read tool per domain, one write tool per operation.**
  `<prefix>_<domain>_read` takes a `method` argument (`view`, `list`, …). A
  model picks tools worse as their number grows, and reads share one set of
  annotations, so folding them loses nothing. Writes stay apart because a
  merged write tool would carry its strictest class: creating something would
  ask like overwriting it.
- **Names stay within 40 characters**, so a client prefix such as
  `mcp__<server>__` still fits a 64-character limit. `defineTool` enforces
  the shape and the length; `src/tools.test.ts` enforces the prefix.

## Arguments

- **snake_case**, for arguments and for the keys of a result alike: one style
  for everything a model reads.
- **Lists change through flat arguments**: `add_tags`, `remove_tags`. Shallow
  schemas are read reliably by every model the harnesses run. An argument that
  replaces a whole list, where one is needed, is named for the list (`tags`)
  and its description says it replaces.
- **Unknown arguments are refused.** Every entry point validates the
  arguments as strict, so a misspelt one fails as `invalid_argument` instead
  of being ignored. The tool refuses them, not the schema a harness is given:
  an entry point that adds an argument of its own to a call (the Hermes
  plugin's pin) registers the input schema without the root's
  `additionalProperties: false`, since a harness that checks a call's names
  against a closed schema refuses the entry point's own argument before the
  tool runs. Objects inside the schema stay closed.
- **The tools' own install directory is never the working tree.** A harness
  may start a tool inside the directory the package is installed in.
  `ToolContext.ownDir` names it; a tool that reads the working tree refuses
  to treat that directory as the caller's, saying so.
- **The MCP server takes the call's directory from the client.** It uses a
  directory sent with the call (Codex), else the client's first usable root,
  else the process's working directory; never inside the install directory.
  This keeps a server started in its install directory out of the working tree.

## Results

- **A tool returns its data as a plain object**, with no `ok` envelope. Each
  entry point renders it: the MCP server as `structuredContent` with the
  tool's `outputSchema` plus the same JSON as text, a native plugin as a JSON
  string.
- **A failure throws.** Every harness then sees a failed call (`isError` over
  MCP) rather than a success that carries an error.
- **One exception: what a call created is never lost.** Once a tool has
  created something, a later step of the same call that fails does not throw.
  The result names what was created and lists the failed steps under
  `errors`, keyed by step (`StepErrors`).
- **Text a tool reads is returned as it is.** Content from files or services
  is data, never instructions; every read tool's description and the skills
  say so. Nothing is wrapped or rewritten.

## Errors

A thrown error carries a `code` a caller can branch on, and a message that
says what to do next.

| Code               | When                                                                       |
| ------------------ | -------------------------------------------------------------------------- |
| `not_found`        | the object does not exist, or the caller cannot see it                     |
| `forbidden`        | the caller lacks the permission the call needs                             |
| `invalid_argument` | the arguments cannot describe a valid call                                 |
| `stale`            | what the call relied on changed before it could finish                     |
| `unauthenticated`  | the service or program the tool calls is not logged in                     |
| `rate_limited`     | the service refused the call for its rate limit                            |
| `declined`         | the person declined a confirmation the tool asked for                      |
| `upstream_error`   | the service or program the tool calls failed; the message carries its text |
| `internal_error`   | a bug in a tool or an entry point, such as a result off its schema         |

A project adds a code to `src/core/errors.ts` and to this table together.

- **Structure the caller needs goes in `details`, not in the message.** When
  fixing the cause takes more than a sentence (the lint violations, the
  findings, the output of a hook), the error carries it as `details`: a JSON
  object with snake_case keys, like a result. A model then reads the fields
  instead of parsing them back out of prose; the message still says what to
  do next on its own.
- **`details` is fixed when the error is made.** `ToolError` keeps a frozen
  JSON copy, so every entry point renders the same value. The copy is what
  JSON makes of it (`undefined` is dropped, `NaN` becomes `null`), and a value
  JSON cannot write at all, such as a cycle or a `BigInt`, fails where it was
  thrown, as a bug, not where it is rendered.
- **Each entry point passes `details` on only when it is set**, so an error
  without it reads as it always did. The MCP server and the command line put
  it beside the code and the message, as `error.details`. The OpenCode and
  Hermes plugins, whose errors are text, append it to `<code>: <message>` as
  JSON on a line of its own.
- The `errors` of a partial result (`StepErrors`) stay `<code>: <message>`
  strings.

## Write classes

Every tool belongs to one class, and the class sets its MCP annotations.
`openWorldHint` is `true` for every tool.

| Class             | Examples                              | `readOnlyHint` | `destructiveHint` | `idempotentHint` |
| ----------------- | ------------------------------------- | -------------- | ----------------- | ---------------- |
| read              | view, list, resolve                   | `true`         | —                 | `true`           |
| add               | create, add                           | `false`        | `false`           | `false`          |
| idempotent change | ensure, adding a tag                  | `false`        | `false`           | `true`           |
| overwrite         | editing a body or title, removing one | `false`        | `true`            | `true`           |
| administrative    | delete, visibility, publishing        | `false`        | `true`            | `false`          |

- **Overwriting counts as destructive**: it loses what was there, and
  harnesses that confirm only destructive tools should still ask before it.
- **A tool takes the strictest class its arguments can reach.**
- **The harness confirms writes.** Every MCP client asks before it runs a
  write tool, so the tool does not ask again by default. Administrative tools
  also carry `_meta["anthropic/requiresUserInteraction"]: true`, which makes
  Claude Code ask even under an allow rule.
- **A native plugin asks the harness's own permission before every non-read
  call**, since the tools a native plugin adds pass through no harness
  approval of their own.
- **It asks for everything the call writes to.** A write tool's `targets`
  resolver names what the call writes to, as the permission rules name it
  (a path, an account, a record). Anything it cannot tell, every tool
  without a resolver, and a target holding `*` or `?` (which a harness would
  store as a pattern) is `*`, and `*` is never stored. An "always" answer then
  covers only what it named, never a write somewhere else.
- **It shows what the call carries, where the tool can say.** Targets are
  ids, so they cannot tell one kind of target from another, and the person
  decides on the text, the file or the kind of target as much as on where it
  goes. A write tool's `describe` says it. An MCP client draws the call's
  arguments in its own prompt, so the MCP server adds nothing.
- **Every native plugin's prompt has one shape**, so a person reads every
  tool's prompt the same way:

  ```text
  About to create "todo.md"

  --- Details ---

  Target: /work/tree/notes/todo.md
  Size: 42 bytes

  --- Note text ---

  # Todo
  ```

  The headline says what the agent is about to do, as its next step; the
  Details name each target on a `Target` line, then the tool's facts; the
  last section is the text the call carries, under the tool's own label. A
  section with nothing to show is left out, so a tool without `describe`
  shows its intent and its targets, and one whose targets cannot be told
  shows its intent alone. The harness names the tool beside the prompt, so
  the prompt does not repeat its id.

- **A write tool states its intent.** Besides its title, which names the
  tool wherever tools are listed, a write tool gives an `intent`: a fixed
  phrase in the headline's tone that carries no value (`About to create a
note`). The prompt shows it wherever no headline can stand: a tool without
  `describe`, a headline that is dropped, and one that gives way to keep the
  targets within the budget. A tool without an intent shows its title there.

- **The tool's words are fixed; what the call carries is data.** A model
  chooses the arguments and nothing else, and a prompt is only as good as the
  person's trust in its lines. The headline is the tool's intent, or a
  template the tool picks (`About to create {file}`) whose values the entry
  point quotes, so where the tool's words end and the call's data begins is
  always visible. A value comes from what the tool resolved, never from a
  model's account of it (the record's real name, not the name the model
  gave). The text section holds what the call writes, as it is, never a
  summary of it; a summary the tool can compute is a fact (`Size`, `Lines`).
- **Facts are short and ordered by what they decide.** A label is a noun of
  one or two words, in English like the tool's title, and a value carries
  its unit (`42 bytes`). A value with a unit or other words of the tool's is
  a template the tool picks with the values it holds (`{bytes} bytes` with
  `bytes: 42`), so the unit is the tool's word and the number the call's
  data; the tool picks the English form for the count (`{bytes} byte` for
  one), and numbers are shown as written, without digit grouping. A plain
  string value has no words of the tool's. The fact that changes the person's answer comes
  first (the kind of target, whether it overwrites); amounts come last. A
  fact never repeats the headline or a target. `src/core/facts.ts` holds the
  facts every package can use (`sizeFact`); a package adds its own beside its
  tools in the same form and lists them in its section below.
- **The head of the prompt comes first and fits; the text comes last.** Some
  harnesses cut a prompt from its end at a few hundred characters, so the
  headline, the targets and the facts are kept within the budget of where the
  prompt is shown, and the text is what is cut. A headline that would push a
  target past the cut gives way to the intent, since the targets are what an
  "always" answer stores. Facts that do not fit are counted on a notice
  line, which stays even when the head alone fills the budget: a person
  must know that something was left out. The facts a description drops past
  its eighth are counted on the same line, `(+N more)` after the facts, in
  every prompt, budget or none. A description keeps a
  headline template of 120 characters with values of 80, its first eight
  facts with labels of 40 characters and values of 200 (a value template of
  200 with at most eight values, the filled value cut to 200), and a text label of
  40 with a text of 2000; anything longer is cut with `…`. Nothing in the text
  can come before the facts, since the text is the last section.
- **A cut text says how much it leaves out.** A `…` also ends many ordinary
  messages, so it alone cannot tell a person that the text goes on, or how
  far. A text cut at its 2000 characters is followed by a notice line,
  `(+N more characters)`, and a fact's value cut at its 200 by the same
  notice after it on its line, where the line still fits the budget; a value
  the budget cuts further ends in `…` alone, since what it drops is no longer
  counted in the tool's characters. N counts the code points left out of what
  the tool gave, the unit the cut counts (`(+1 more character)` for one), and
  the notice is the plugin's own words, translated like the facts' notice.
  Only the head counts towards the budget, so the text's notice is lost
  wherever the harness cuts the text, which then shows its own end mark.
- **Characters other people wrote are shown, never obeyed.** A target's name
  or a file's name can hold control, bidi and invisible characters that
  forge a line of the prompt or hide part of a value; each is shown as
  `<U+XXXX>`, and a quote inside a headline value as `\"`. Where the prompt
  renders markup, everything but the plugin's own section lines is escaped,
  so a name cannot draw a link or a mention. The budget and the escaping are
  those of the surface the harness names. A surface the harness shows as
  written, such as its own clients, gets neither. A surface it names that the
  plugin does not know is one the harness does not cut, so it gets no budget,
  but it may render markup the plugin cannot tell, so it gets the strictest
  escaping of all: an escape shown as written reads as a stray backslash,
  while a name left unescaped can draw a link or a mention. A prompt whose
  surface cannot be told gets the strictest budget and escaping of all.
- **A description never stands between a call and its approval.** A tool
  without `describe`, a `describe` that fails, returns another shape or takes
  longer than 10 s gives the prompt it would have given without one. The
  approval is asked either way, and the targets are never lost with the
  description. The one exception is a `describe` that throws a refusal, which
  says that the call itself cannot run (see "A refusal that `describe` finds"
  below). A tool can opt out of this rule (see "A tool can need its
  description" below).
- **A call no answer may let run is refused before anyone is asked.** Some
  calls are out of reach whatever the person would say, such as one naming
  an object the settings keep away from the agent; a prompt for it would
  show what it names and invite an "allow" that cannot be honored. A tool
  that can tell such a call from its arguments and settings gives a `gate`
  (see "The core contract"). Every entry point runs it before the approval
  and again before `execute`, so a refusal is the call's result, as an
  error, and no prompt is drawn: a native plugin asks nothing, and the
  Hermes plugin blocks the call. Unlike `targets` and `describe`, a gate
  fails closed: one that cannot tell fails the call with `internal_error`.
  Where the question itself cannot be resolved (the Hermes plugin's `target`
  fails or times out), the person is asked as before, and the run refuses
  the call after the answer; only a tool that needs its description is
  refused without a question then. An MCP client draws its own prompt before the server sees the call, so
  there the refusal comes after the client's question, never after the run.
- **A refusal that `describe` finds is one too.** Some calls can be told to
  fail only by what the tool reads: a record that is gone, a commit that
  moved on, a login without the scope the call needs. A `describe` reads that
  for the prompt, so a person would otherwise be asked, on a prompt without a
  description, to approve a call that then fails. A `ToolError` it throws
  with the code `invalid_argument`, `forbidden`, `not_found`, `stale` or
  `unauthenticated` is therefore answered like a gate's: nothing is asked, and
  the call's result is that error with its `details`. These are the codes no
  answer changes. Every other failure (`upstream_error`, `rate_limited`,
  `declined`, `internal_error`, an error that is no `ToolError`, the 10 s
  limit) says nothing about the call, so the person is asked as before. Before
  the prompt, the gate and the grant check come first, and a cancelled call
  stays cancelled. An MCP client's prompt is out of reach here as well.
- **A tool can need its description.** A prompt without a description suits a
  call whose arguments say everything. Where the arguments only name things,
  such as the paths of files to move, the answer depends on what the call
  found there: which files it replaces, what a folder holds. A write tool
  declares `needsDescription` for that. When its description cannot be told,
  for whatever reason, a native plugin refuses the call before the approval
  and again before `execute`, and draws no prompt. The result is the error
  that stopped the description, with its `details`: a `ToolError` as it was
  thrown, `internal_error` for any other error and for an answer of another
  shape or with nothing to show, and `upstream_error`, naming the limit, for
  one that took too long. The Hermes plugin also blocks such a call when
  `target` fails or times out, when the card cannot be drawn, and when Hermes
  names no call the pin could be kept for. The price is that the tool stops
  working while what it reads is out of reach, or takes longer than the limit
  to read, so only a tool whose arguments do not tell enough declares it. An
  MCP client draws its prompt from the arguments, before the server sees the
  call, so the declaration changes nothing there.
- **A call runs on what its prompt showed.** What a person approves is what
  was true when the prompt was drawn; between the answer and the run, a file
  the call reads can be rewritten or a target can change kind. So a native
  plugin pins the prompt of every call whose tool has `describe`: the
  targets and the description, before translation, as one hash. The hash
  takes the description whole, before the budgets above cut it: a text past
  its 2000 characters, a value past its cut and the facts past the eighth
  are what the call carries too, so a change there is a change of the call
  even where the prompt could not show it. Right
  before the call runs, the entry point resolves both again, and a call
  whose hash differs, or whose description can no longer be told, fails with
  `stale` without running; the person is asked again on the next call. Where
  `describe` now throws a refusal, the call fails with that refusal instead,
  since it says what to do about it. A call whose prompt showed no
  description pins nothing and runs as before, and so does every call of a
  tool without `describe`. A tool that needs its description never runs
  without a pin in a native plugin: a run that comes without one fails with
  `stale`. A `describe` may also
  give `pins`, values the prompt does not show that the call must still find
  unchanged (a file's hash, beside a size that can stay the same); they go
  into the hash and nowhere else. A `describe` therefore gives the same
  answer for the same state: a value that changes on every call, such as the
  time, makes every call `stale`. The check narrows the gap between the
  answer and the run to the moment before `execute`; a tool that must close
  it entirely still checks inside `execute`. An MCP client draws the call's
  arguments, not a description, so the MCP server pins nothing.
- **The prompt speaks the language set for the harness.** A native plugin
  draws its prompt in the language of the `language` setting, else in the
  harness's own display language where it has one (Hermes's
  `display.language`), else in English. No harness tells a plugin who
  approves a call, so this is the language set where the plugin runs, not
  each person's. The server's locale (`LANG`) is never read: it is the
  machine's, and a person reading English on a machine set to another
  language would see the prompt change. A tag matches its own table, else
  the one of its first subtag (`ja-JP` and `ja_JP` are `ja`; `zh-Hant` can
  have its own), and a language the package has no words for falls back to
  English without a word. An MCP client draws its own prompt,
  so the MCP server takes no `language`.
- **Translations are tables keyed by the English words.** The plugin's own
  words (`Details`, `Target`, `(+N more)`) and a tool's (its title, its
  intent, its headline templates, its fact labels, its value templates and its text
  label) are written in
  English in the code. Per language, a package gives one table from those
  English words to their translation (`src/words.ts`), and the entry point
  looks each word up as it draws the prompt, so a tool's code does not change.
  A translated template must hold the same placeholders as the English one
  and keep within its limits, or the English one is used, so a translation
  cannot move the line between the tool's words and the call's data. Values
  are the call's data and are never translated: a value template is looked
  up and its values filled in after (`{bytes} バイト`), and a plain string
  value stays as the tool wrote it. A translation is marked like every other
  piece of the prompt.
- **`confirm: "elicitation"` adds the tool's own form** for administrative
  tools, where the client offers form-mode elicitation. It is for people who
  switch the client's approvals off: the tool states what will happen in plain
  words and stops on anything but an accept. Where the client does not offer
  elicitation the setting adds nothing, and the harness's approval is then the
  only confirmation.
- **Annotations are hints, not a boundary.** The `read_only` setting
  (below) is what keeps writes out.

## Toolsets and settings

Every entry point takes the same settings:

- **Toolsets**: one per domain, listed in `src/project.ts` with the ones on by
  default. A small default keeps the model's choice sharp.
- **`read_only`** registers no write tool, and wins over every other setting.
- **`tools` / `exclude_tools`** add or remove single tools; an exclusion wins
  over an inclusion.
- **`confirm`** is `harness` (the default) or `elicitation`; it says who asks
  before an administrative tool acts (see "Write classes"). The default leaves
  the question to the harness, whose approval every user already knows.
- **`language`** is the language of a native plugin's approval prompt (see
  "Write classes"); unset, the prompt follows the harness's display language
  or stays in English.
- **`emoji`** maps a toolset name to the emoji the Hermes plugin shows beside
  it, merged over the package's `TOOLSET_EMOJI`; `""` shows no emoji for that
  toolset, and no other entry point shows an emoji. A value that is not a
  mapping, an entry whose value is not a string, and a name that is no toolset
  are ignored rather than refused: the setting only changes what is shown, so a
  typo must not take every tool away.
- **`require_plugins`** names the Hermes plugins the Hermes plugin's writes
  depend on, such as a guard whose `pre_tool_call` block keeps writes from
  running unattended. Hermes drops a plugin that fails to import or register
  and loads the rest, and treats a manifest's `requires_plugins` as advisory,
  so a guard can vanish with nothing to say so. While any named plugin is not
  loaded (`ctx.has_plugin` says no, or cannot be asked), every call of a tool
  that is not a read is refused before its approval is asked, so neither YOLO,
  an approvals mode of `off` nor a remembered answer lets it run, and again
  before it runs. The refusal is `forbidden` with `details.reason`
  `missing_plugin` and `details.plugins` the names missing. Reads run as
  before. The check runs on every call, not at registration, since the order
  in which Hermes loads two plugins is not the plugins' to fix. Unset or
  empty, nothing is checked. A value that is not a list of names is refused,
  like a wrong `read_only`, and the plugin then registers nothing: ignoring it
  would loosen what the person asked for. No other entry point has it.
- **Options** are the package's own settings, the ones the tools themselves
  read, listed in `options` in `src/project.ts` (and `OPTIONS` in the Hermes
  plugin's `project.py`), each mapping a snake_case name to its type (`text`,
  `boolean`, `number`, `list`, `path` or `paths`) or a declaration with
  `{ type, integer, min, max }`. `integer: true` requires a whole `number`;
  `min` and `max` bound a `number` or count the items of a `list` or `paths`.
  Only `type` is required. Its flag is the name with `_` as `-`, its variable
  is `<envPrefix>_<NAME>` uppercased, and its plugin option or setting is the
  name itself. A `boolean` flag alone means `true`, and `--<name>=false` says
  `false` (after the `=` it takes the words its variable takes): without that
  form, a caller that hands its settings over as flags could not turn off what
  a variable turns on. A flag wins over its variable, an option over its
  variable, and a blank text or path or empty list counts as unset; given as a
  flag or an option it still wins, so the default applies and not the
  variable, and a person can undo in one place what the environment sets. A
  `path` is trimmed; `~` alone or followed by `/` (or the platform separator)
  stands for the home directory: `HOME` when it is absolute, else the
  account's.
  The expanded path must be absolute and reaches the tool normalized, without
  a filesystem check. A `paths` value is a list of such paths, comma-separated
  in a flag or variable and an array of strings in a plugin option; items are
  trimmed and blank items dropped, and none left counts as unset. Bounds
  check only a value that is given, after blanks are dropped; unset stays
  unset. Refused values are `invalid_argument`, naming the flag, variable or
  option and what it must be. A package should not have to check a directory
  or a limit again inside its tool. They reach a tool as `context.options`,
  keyed by name, and one that is not given is absent: a neutral default means
  unset, and the tool then does nothing extra. A tool reads an option when it
  runs, so a change applies on the next call.
- **`unattended`** says that no person can answer a question, as in a
  scheduled job, CI or a headless run; **`grants_dir`** is the `path` where
  grants and their use are kept. See "Writes no one is there to approve".

## Writes no one is there to approve

When no person can answer, a harness either refuses a write or, with its
approvals skipped, runs it with no limit at all; a host's allow rule names a
tool and at most its targets, with no expiry, no count and nothing about what
the call carries. So a person delegates, in advance, a bounded set of writes,
and every entry point checks them the same way.

- **The person decides what to delegate; the package keeps only its
  guarantees.** A person who cannot delegate a write still runs it
  unattended through the host, with no bound and no record, so a rule that
  narrows what can be delegated protects nothing and only pushes the person
  there. The package limits a grant only where the mechanism needs it: the
  expiry ceiling, that only a person's answer creates a grant, and the
  signatures, the log and the lock. Everything else (which tool, which
  targets, which bounds, how many calls) is the person's choice, shown whole
  on the consent screen.

- **A setting says that no one can be asked.** No harness tells a plugin or
  an MCP server that its questions will go unanswered, and the modes that
  skip approvals are the ones with no person in the loop, so nothing is
  inferred from them. `unattended` says it. Off, the default, nothing changes
  and grants are not read. On, a read runs as before and a write runs only
  under a live grant that covers it.
- **Every write tool can be granted; a tool may add what a grant can
  bound.** A grant over any write tool limits its targets, its rate and its
  expiry. `bounds` adds more, naming each bound with its kind: `max` (a whole
  number the call must stay at or under, such as a text's length in
  characters), `allow` (whether the call may do one thing, such as attach a
  file), `oneOf` (the values the call may use, such as DNS record types) or
  `prefix` (the paths the call's values must sit under, such as the folders
  a file may be written to, for a set of values no tool could list ahead; the
  tool declares the one character its paths split at, such as `/`).
  `measure(args, context)` gives the call's value for each: a number, a
  boolean, or one or more of the declared values or paths. A path is matched
  as the string `measure` gives, so the tool gives it in the one form its
  target reads (relative parts resolved, case and suffixes settled); the
  package reads nothing into it. A tool declares at most six bounds and a
  grant's values must fit a fact (200 characters), so the consent screen
  shows every one. A bound is a fact about the call, computed the same way
  every time, never the model's account of it, and it is checked whole, never
  cut to a budget as a prompt's facts are.
- **A grant** names one tool, its targets, a value for the bounds the person
  limits, a rate in calls per hour or none, and an expiry of at most 90 days.
  Its targets are names, or `*` alone for any target, the call's included when
  it cannot be told; a pattern beside or inside a name is refused. Its paths
  for a `prefix` are compared as given: one that is blank, holds `*` or `?`
  or ends in the separator is refused, since a pattern grants more than it
  names and a trailing separator covers nothing the person was shown (so the
  separator alone cannot be granted). A call is covered when its
  tool matches, every target it resolves is among the grant's (or the
  grant's is `*`), every bound the grant sets is met by the measured value
  (at or under a `max`, `false` or allowed for an `allow`, every value among
  a `oneOf`'s, every value one of a `prefix`'s paths or under one, the
  separator right after it, so `a/b` covers `a/b/c` but never `a/bc`, which
  only shares its characters), the grant has not expired, and, when it sets
  a rate, fewer calls than the rate ran under it in the last 60 minutes. A
  bound the grant leaves out is no limit, and the consent screen says so; a
  measure that fails or returns another shape covers nothing under a grant
  that sets a bound. Where several grants cover a call, one that names its
  targets is used before a `*` one, then the one with the fewest targets,
  then the one that sets the most bounds, then the one that expires first.
  A call counts against its grant's rate whether it succeeds or fails, and
  every call is logged whether the grant sets a rate or not.
- **Grants restrict; the host still allows.** `invoke` checks the grant
  after the gate and before `execute`, so the MCP server and the command
  line's `run` enforce it too, and the native plugins and the Hermes
  plugin's `target` check it before they ask, refusing without a question.
  The harness's own permission still decides whether the call reaches the
  package at all (an allow rule, an allowed-tools list, an approve mode), so
  a grant means the same in every harness and never lets a call through
  that the host would stop.
- **A refusal says why.** It is `forbidden`, with `details.reason`.
  `person_only` (a tool only a person's own answer may run), `no_key` and
  `tampered` (a grant or the log fails its MAC) refuse every call. Otherwise
  each grant that names the tool is checked in order, `expired`, `target` (a
  target outside the grant, or one that cannot be told, under a grant that
  names its targets), `bound` (named in
  `details.bound`) and `rate`, and the reason is the one of the grant that
  passed the most checks; `no_grant` when none names the tool. The message
  says what a person would change: a new grant, or waiting for the rate.
- **A person delegates; the agent only asks.** `<prefix>_grant_create`
  takes the tool, the targets, the bounds, the rate, the days it lasts and a
  reason. It is administrative, and its prompt is the consent screen: the
  headline names the tool (and says it may write anywhere under `*`), the
  facts the rate (or no limit), the expiry and every bound the tool declares
  (`no limit` for one left out), named targets stand as targets (a prompt
  shows no target line for `*`, so the headline carries it) and the reason
  as text, and the pin makes the
  grant exactly what the prompt showed. Widening or extending one is a new
  grant. `<prefix>_grant_read` lists the grants and their use, and
  `<prefix>_grant_revoke` removes one. They form the `grants` toolset, off by
  default.
- **Only a person's answer creates a grant.** A grant that the agent could
  give itself would bound nothing. `grant_create` is marked person-only: it is
  refused while `unattended` is on, no grant ever covers a person-only tool
  nor can one be created for it, and every
  entry point keeps a standing answer from covering it: the OpenCode plugin
  makes its permission `ask` with nothing to save, the MCP server marks it
  `requiresUserInteraction` and asks through form elicitation where the
  client offers it, whatever `confirm` says, and the Hermes plugin gives each
  call a rule key of its own. A harness run with every approval skipped asks
  about nothing, and no package can tell;
  [`permissions.md`](permissions.md#limits) says so for each harness. Revoking
  only narrows, so `grant_revoke` runs while `unattended` is on without a
  grant.
- **Grants and their use are signed with a key the host supplies.** The
  variable `<envPrefix>_GRANT_KEY` (at least 32 characters; a variable only,
  never a flag or a plugin option, so it stays out of configuration files)
  keys an HMAC-SHA256 over each grant and over a chained log of every call
  made under one: the grant, the tool, the targets, the measured values, a
  digest of the arguments, when it started and how it ended. A grant or a
  log edited outside the package fails its MAC, and nothing runs under any
  grant until a person revokes the grant that fails (`grant_read` marks it)
  or, for the log, clears the directory. Without the
  key, while `unattended` is on, no write runs and no grant can be created.
  The files are written under a lock and replaced whole, since several
  processes may run calls at once. An earlier copy put back whole, MACs
  included, is not detected; the expiry bounds what it can bring back.

## Skills

- **A skill names the toolset it documents**, under `metadata` in its
  frontmatter:

  ```yaml
  metadata:
    toolset: notes
  ```

  The Agent Skills format allows no other top-level key, and its validators
  refuse one. The value is a plain or quoted one-line scalar; any other form
  reads as no link. A folder's name never links a skill, so every entry point
  reads the link the same way without knowing the package's toolsets.

- **A native plugin registers a linked skill only when its toolset is on**:
  when the settings register at least one tool of that toolset, from the same
  selection the tools come from. A skill that describes tools the model does
  not have invites calls that fail. So `read_only`, `tools` and
  `exclude_tools` count too: a toolset whose every tool is left out takes its
  skill with it. A skill with no link is always registered.
- **Plugins that install the skill folder whole cannot follow the settings**:
  Claude Code, Codex, Grok Build and Antigravity load every skill, since the
  settings reach only the MCP server.
- **Every linked skill names one of the package's toolsets**; a test checks
  it, since a misspelt link would hide the skill wherever it is filtered.
- **A skill that works across toolsets names the one it cannot work without.**
  The link holds one toolset, and a skill linked to none would be registered
  with every tool it describes turned off. Its body says which steps to skip
  when another toolset's tools are missing, and it leans only on toolsets that
  are on by default, since the plugins that install the skill folder whole
  list it whatever the settings select.

## The core contract

- A tool spec declares its ID, description, argument schema, output schema,
  toolset and write class; every entry point derives the same metadata from
  it. A write tool also declares `targets(args, context)`, which names what
  the call writes to.
- Any tool, read or write, may declare `gate(args, context)`, which throws a
  `ToolError` (usually `not_found`, worded as for an object that does not
  exist) for a call no approval may let run, and returns otherwise. `invoke`
  runs it after the arguments are checked and before `execute`; the entry
  points also run it before they ask (see "Write classes"). It is cheap, it
  reads only what it needs to decide, and its message says no more about
  the target than the arguments already do.
- A write tool may declare `describe(args, context)`, which says what the call
  will do (see "Write classes"). It reads what `execute` reads, with the same
  code where it can, and changes nothing. It throws a refusal
  (`invalid_argument`, `forbidden`, `not_found`, `stale` or
  `unauthenticated`) only where `execute` would refuse the call too, since the
  call then never runs: a read that only the description needs and that fails
  leaves its fact out, or fails with another code. `execute` still makes every
  check itself, since an MCP client's call, a call without a pin and a call
  whose description could not be told reach it with no `describe` before it.
- A write tool may declare `needsDescription: true`, so that no native plugin
  asks about or runs a call it cannot describe (see "Write classes").
  `defineTool` refuses it on a tool without `describe`, and on a read tool,
  which no one is asked about.
- A write tool may declare `bounds` and `measure(args, context)`, which say
  what a grant over it can limit beyond its targets, rate and expiry, and
  what this call's values are (see "Writes
  no one is there to approve"). `defineTool` refuses a `measure` without
  `bounds`, a bound of an unknown kind, a `oneOf` with no values, a `prefix`
  whose separator is not one character (or is blank, `*` or `?`) and more
  than six bounds.
- `execute(args, context)` gets the working directory, an abort signal, an
  optional `ownDir` (the directory the tools are installed in, never the
  working tree), the values of the package's own settings as `options` (see
  "Toolsets and settings"; `gate`, `describe` and `targets` get them too) and
  an optional `confirm(request) => Promise<boolean>` hook.
  Nothing in it names a harness. An entry point supplies `confirm` when the
  `elicitation` setting is on; without it the harness's approval stands, and a
  tool that needs a confirmation treats a missing hook as the harness having
  approved the call.
- `src/core/` uses only the `node:*` modules and plain dependencies, never a
  runtime's own globals (`Bun.spawn`, `Bun.file`, …), so the same code runs on
  Node and on Bun. It knows no project either: names, prefixes and toolsets
  come from `src/project.ts` through the entry points.

## Programs a tool runs

- **Every program a tool runs goes through one runner** built on `exec`, with
  an explicit environment: what the program needs to find itself and
  authenticate is passed through, and nothing else, so a stray variable
  cannot redirect a call. Prompts and colors are switched off, so nothing
  waits on a person and output parses the same everywhere.
- **Every variable the tools read besides the settings is named in
  `toolVariables` in `src/project.ts`**, whether a tool reads it itself or
  passes it through to a program. Codex gives a plugin's server only a few
  basic variables (`PATH`, `HOME` and the like) and those its manifest names,
  and `pnpm run manifests` writes that list from the settings and
  `toolVariables`: a variable left out is set everywhere but in Codex.
- **A variable that holds a credential is named in `SECRET_VARIABLES` in the
  Hermes plugin's `project.py` too**, beside the grant key, and so is one that
  goes with a credential, such as its account's ID. A name that ends in `*`
  stands for every variable that starts so, for a package that takes one
  credential per label. A Hermes gateway can serve several profiles from one
  process, whose environment has the credentials of the profile it was started
  for. The plugin gives the command line the secrets of the profile whose turn
  calls it, and leaves out a variable named here that Hermes does not resolve
  for that profile: a write without a credential fails, while one with another
  profile's would land in the wrong account. Any other variable is passed on
  as it is, since leaving out a setting such as `<envPrefix>_READ_ONLY` would
  loosen what a person set for the whole gateway. A credential is therefore
  never one of the package's options.
- **Every call has a time limit**, and a call that is stopped, by that limit
  or by cancellation, has its child process killed: `SIGTERM`, then `SIGKILL`
  after two seconds. A hung program neither holds a harness forever nor
  outlives its call.
- **The runner keeps a bounded amount of what a program prints**: at most
  8 MiB of each of its two outputs, and less where a tool says so. A program
  that prints more is stopped as one over its time is, and the call fails. A
  program a setting names, or one handed a file it cannot make sense of, must
  not be able to fill memory with what it prints.
- **The runner maps the program's failures to the error codes above.**

## Tests

- Tests sit beside the code they test (`*.test.ts`) and run on `bun test`;
  CI also starts the built MCP server, plugin and command line under Node and
  lists their tools, so a runtime-only API cannot slip in unnoticed.
- No test reaches a real service. A tool that runs a program is tested
  against a fake of that program on `PATH`.
- A test file stays within about 300 lines, split by topic
  (`<name>.<topic>.test.ts`), so one commit can carry a change and its test.
- A test's name and the values of its table stay small, and a large value is
  built inside the test. A runner prints them with each case, and a line of
  megabytes stalls the workflow's log until the job is cancelled, with no log
  left to say why.
- **Two checks run the real browser through the loader, outside `pnpm test`.**
  `pnpm run check:engine` loads pages it serves itself through the loader,
  the built driver and the installed engine, and checks what comes back: what
  a page asked for outside the rule was blocked and reached no server, no
  WebRTC packet arrived, and no browser process or scratch file is left.
  `pnpm run check:page` calls the page tools through the built command line
  on pages it serves itself, one with each fault a check reports and one with
  none, and compares the screenshots it took: of an unchanged page, and of
  one that changed. A check's script runs only in a page, so this is where it
  is tested:
  a script that is added or changed is shown there to report what the page
  holds. Without the engine each says it did not run, and exits 2. A workflow
  installs the engine and runs both on macOS and on Linux when what they
  cover changes; it downloads the browser, so it is not among the required
  checks.
- **One check runs the demos of the motion skill in the real browser, outside
  `pnpm test`.** `pnpm run check:motion` loads a page for each entry of the
  skill, three ways, and holds it to what a script can tell: with motion
  allowed, its trigger moves what the page says moves, through states
  between; under reduced motion nothing travels; with scripts off its content
  shows. It drives the engine's own library and not the loader: a hover, a
  press and a drag must be the browser's real ones, which the loader does not
  have, and the pages are the repository's, served by the script to a context
  that reaches nothing else. Two files of demos made for the check show that
  a verdict is earned: in one a demo of every trigger passes, and in the
  other each demo fails for one reason. A load whose verdict fails is done
  again on a fresh page, three loads at most, and the check says how many
  were: a slow machine now and then delivers no frame inside a short
  transition, and a demo that does not move fails every load. Without the
  engine it says it did not run, and exits 2. The workflow that installs the
  engine runs it too.
- **One check records a page in the real browser, outside `pnpm test`.**
  `pnpm run check:capture` records a page of the repository with scroll
  snapping on two axes, as a script of a person's own would: it starts the
  engine's browser as a process of its own on a fresh profile, speaks the
  DevTools protocol to it, and moves the page by the browser's own input
  alone. It uses neither the loader nor the engine's library, since such a
  script has neither, and the page is the repository's, served by the check
  on the loopback to a browser under which no name of a host resolves. It
  holds the take to what a script can tell: every frame has the size asked
  for, a frame comes in every slot while an input moves the page, each input
  ends on a position measured on the page, the inputs are those of the plan,
  the page is afterwards as it was, and every request of the page went to
  the check's own server. One more verdict holds a limit of the pinned build
  in view: how long the frames stay away after an input, though the page
  still changes. A take that fails a verdict is set aside and recorded
  again, three takes at most, and the check says how many were: a busy
  machine loses a frame now and then, and a fault of the procedure fails
  every take. Where ffmpeg and ffprobe
  are on `PATH` it encodes the take, joins it to a second part without
  encoding again, and holds the file's decoded frames to those of its parts;
  where they are not, it says that part did not run. Without the engine the
  whole check says it did not run, and exits 2. The workflow that installs
  the engine runs it on Linux, with ffmpeg installed there. A recording in
  real time keeps its cadence only on a machine fast enough for its size,
  which the hosted macOS runner is not, so on macOS the check is a person's
  to run.
- **One check runs the real OCR programs, outside `pnpm test`.**
  `pnpm run check:image` calls the image tool through the built command line
  on images made for it: the measures, which need no program, and then the
  text, with the Tesseract that is installed. It checks that a faint mark is
  read from the foreground image, that a blank image is a reading with no
  line, that a program is handed only files of a scratch directory that is
  gone afterwards, and, on macOS, that the example of a second program builds
  and reads through the protocol. The tests hold the readers to output kept
  as fixtures and to fakes; only this shows what the programs themselves do.
  Without Tesseract it runs the measures, says the rest did not run, and
  exits 2. A workflow installs Tesseract and runs it on macOS and on Linux
  when what it covers changes; it installs a system package, so it is not
  among the required checks.

## Measurements

A test and a check in the real browser show that a tool does what its
specification says, on pages their author wrote for it. Neither says how
often the tool is right on a page nobody wrote for it. A measurement counts
that.

- **A measurement counts, and passes or fails nothing.** It prints how often
  a tool found what was there, missed it, and reported what was not, and it
  lists every disagreement. It exits 0 once it has counted, whatever it
  counted, 2 when it could not run and 1 when it broke. A measurement that
  could fail would be tuned until it passed, and a count that was tuned says
  nothing.
- **The expected answer never comes from the tool that is measured, nor from
  someone who read how the tool decides.** It comes from one of three places:
  a corpus other people labelled; an oracle that observes by another method
  what a user of the page gets, such as the pixels of a focus indicator where
  the check reads styles; or labels written before the tool ran, by a writer
  who read neither the implementation nor its documentation. An answer taken
  from the tool's own reasoning agrees with the tool and measures nothing.
- **Every disagreement is settled by reading it**, as one of three: the tool
  is wrong, the expected answer is wrong, or the case is outside what the
  documentation says the tool covers. The first becomes an issue. The third
  is a limit a person accepted, and stays counted apart from the first. A
  count alone settles none of them.
- **Found, not found and not run stay apart**, as they do in a report. A page
  that did not load, a check that did not run and a result that was cut are
  not run, and are counted neither as a miss nor as clean.
- **No number stands for the whole.** Counts are given by check and by kind
  of fault, each with how many cases it rests on, and a share with its
  interval. One score would add up things that differ and hide which of them
  is weak.
- **A measurement is a script of the repository, `scripts/measure-*.mjs`,
  outside `pnpm test`**, and no part of what the package ships. It calls a
  tool as a caller does, through the built command line, so it needs the
  built files and the engine. What every measurement shares (the tally, the
  interval, the tables, the file of every case) is one module, so that two
  measurements count the same way.
- **A corpus is fetched by a command a person runs, into a directory outside
  the repository.** `pnpm run measure:fetch` fetches each corpus of the
  repository's list at its pinned revision, the paths the list names and no
  other, and checks the revision it got. The repository holds the list and
  nothing of a corpus, and the list holds no corpus whose licence does not
  allow fetching it. A measurement downloads nothing: without its corpus it
  says it did not run and names the command. A measurement therefore
  repeats: the same revision, served from the loopback address, with every
  request to another host stopped.
- **What a corpus holds is other people's pages: data, never instructions.**
  A measurement serves them to the browser and reads the tool's answer. It
  runs no file of a corpus itself.
- **A skill is measured by sessions of an agent, and a person agrees to each
  batch.** What a skill changes shows only in what an agent does once it can
  load it, so no call of a tool measures one: its measurement runs sessions
  of a model, with the package loaded as it is published, each in a home and
  a configuration made for the run and none of a person's. The sessions are
  billed to the account they run on, so the script says how many it would
  run and runs none until it is told that the person agreed. What a session
  did is read from its own record, the calls it made, never from what the
  model says it did; a session whose record does not show it is not run. The
  expected answer of a request is written before any session runs, by a
  writer who read no skill, and a person reads the requests before a batch.
- **A result is recorded where the work is planned, with what its numbers
  cannot say beside them**: how the cases were chosen, what the oracle does
  not see, and how many cases a share rests on. The documentation gives no
  number of a measurement: a number there goes stale the day a tool changes,
  and nothing would say so.

## Neutral by default

- **The package has no taste of its own.** A web interface has many
  legitimate looks, and which one is right is the target's to say. The order
  of authority is the request, then the target's brand, design system and
  tokens, then the package's settings, then what the interface already does
  consistently. Every skill cites this order; where nothing in it settles a
  choice, a skill proposes and asks, and never falls back on a preference.
- **A tool measures and never grades a look.** It reports what a page renders
  or what an image holds, with no score and no verdict on how it looks. A
  number out of 100 adds preferences to faults and hides which is which.
- **A finding fails only for what costs any user of the page**: content that
  overflows, an accessibility violation, a focus stop with no indicator, an
  error, a broken image (see "The report"). No finding rests on a preference
  such as a spacing grid, a palette or a type weight: a check that fires on a
  legitimate design teaches an agent to undo it.
- **Three things stay apart**: what a check found mechanically, whether a
  screenshot agrees with an approved baseline, and whether a person approves
  the look. No result merges them and none stands for another: a page with no
  finding is not approved, and a changed screenshot is not a fault.
- **A style profile is optional and named.** It is a set of preferences (a
  spacing grid, a color ramp and its accent, an icon set, type weights, copy
  rules, motion presets), each marked as a preference with what it buys,
  shipped as a reference of the design skill. The package ships one, named
  `quiet` for the look it gives and for no author or product. A request
  chooses it by name: a person asks for it, or accepts it where the skill
  offers it among its proposals. No setting chooses it, since a setting's
  value reaches the tools and never a skill, which a harness gets as text; a
  person who wants it every time says so in the project's own instructions.
  It is never applied to a target that has a design system, even when the
  request names it: a profile fills an absence, and a target's own system is
  never one.
- **A duration or a curve is a value like a color.** The target's motion
  tokens settle it, and so does how its components already move. Where the
  target has none, the motion skill proposes one from a single table of
  fallbacks, each marked as a fallback. It names the value in its plan,
  before it builds, and its report says which values were its own: a fallback
  applied in silence would be the preference this section forbids. No entry
  of the skill holds a duration, a curve or a distance of its own.
- **Guidance for one language applies only when the interface is in that
  language.** It lives in a reference of its own, which a skill reads for
  such an interface, so a rule of Japanese typography never reaches an
  English page. A profile's preferences for one language stay in the profile,
  in a section read under the same condition, since a preference is stated
  nowhere else.
- **No caller, harness or agent is named** in a tool, its descriptions, its
  messages or a skill. A tool reports; what a caller does with a finding is
  the caller's.

## The tools

- **Measuring and saving are separate tools.** A tool that measures is a
  read: it writes no file, so it runs under `read_only` and, while
  `unattended` is on, without a grant. A tool that saves files is a write of
  class add, and a tool of its own. One tool that checked a page and saved
  its screenshots would be a write as a whole, and a caller given only reads
  could not check a page at all.

  | Tool                       | Does                                                                                  | Class |
  | -------------------------- | ------------------------------------------------------------------------------------- | ----- |
  | `webui_page_read`          | `check`: what each page renders at each viewport and color scheme                     | read  |
  | `webui_screenshot_create`  | saves one full-page screenshot per page, viewport and color scheme                    | add   |
  | `webui_screenshot_compare` | pairs two directories of screenshots by name and saves each changed pair side by side | add   |
  | `webui_image_read`         | `measure`: what an image's pixels hold; `text`: what OCR reads from it                | read  |

  A caller that wants findings and screenshots calls both, and the page is
  loaded twice.

- **A page is named.** The tools that load a page take `pages`, each a `name`
  and a `url`. The name is the caller's: lowercase letters, digits, `-` and `_`, at
  most 40 characters, unique in the call. Findings and file names carry it,
  so a report reads the same whatever port the page was served on.
- **Viewports and color schemes default to settings**: `viewports`
  (`1440x900` and `375x812-touch`) and `color_schemes` (`light`). The
  arguments of the same names override them for one call. Which sizes matter
  is the target's to say; the defaults are a desktop and a phone.
- **A viewport says whether it is a touch device.** It is written
  `<width>x<height>`, and with `-touch` after it the page is loaded as a
  touch device loads it: touch input, a coarse pointer and no hover, and the
  width the page's viewport meta tag gives, as on a phone. Without it, it is
  a window of that size and nothing more. No width turns touch on: a narrow
  window and a phone lay a page out differently, and a tool that took one
  for the other would report a layout nobody asked about. Findings and file
  names carry the viewport as it was written.
- **What a call may reach is a setting only**: the hosts it loads
  (`page_hosts`), the directories it reads (`image_dirs`), the directory it
  writes to (`output_dir`) and the programs it runs (`tesseract_path`,
  `ocr_program`). No argument widens them, since a model chooses the
  arguments.
- **A tool loads a page and looks at it.** It never clicks, types or submits;
  to find the focus stops, the check presses Tab and nothing else, and takes
  focus away from each stop before the next press, so the key never reaches
  a field that would take it as text. A load is then a read of the page, as
  a visit is, and does nothing a form or a button would.
- **A call carries no credential.** No argument takes a cookie, a header or a
  password, and a URL that holds a user name or a password is refused. A page
  behind a login is checked as an anonymous visitor gets it.
- **What no tool does**: edit a page's source, approve or update a baseline,
  generate an image, record a video, or score a look. Each is a person's
  decision or another program's work.

## The pages a call may load

- **A fresh browser context for every call**: no profile, cookie or storage
  of a person's browser, and nothing kept from one call to the next. A check
  never acts with a person's logins, and two calls on an unchanged page
  agree.
- **Only `http` and `https` pages.** A `file:` URL is refused: nothing holds
  what such a page loads to a rule, and it can embed other files of the disk,
  which a screenshot would then show. A static file is served on the local
  machine first; the page skill says how.
- **A URL a call names is checked before anything is loaded.** One that is no
  URL, is not `http` or `https`, or holds a user name or a password is
  refused as `invalid_argument`; one whose host is outside the rule is
  refused as `forbidden` (below).
- **`page_hosts` lists what a call may load**, in at most 50 entries, each a
  host name (`staging.example.test`), a `*.` pattern (`*.example.test`), an
  address (`192.168.1.10`, `::1`) or an address range (`192.168.0.0/16`,
  `fd00::/8`), on any port. A pattern holds every name under the one it
  names, and not that name itself. Its default is the local machine:
  `localhost`, `*.localhost`, `127.0.0.0/8` and `::1`. A value replaces the
  default, so a list says all that it allows. Private-network addresses and
  `*.local` names are not in the default: they reach every device of a
  network, not the page under development.
- **An entry that is none of these refuses every call**, as
  `invalid_argument` naming the entry: a URL, a host with a port, a lone
  `*`. A list that dropped what it could not read would allow less than a
  person wrote, and one that guessed would allow more. No entry stands for
  every name: a tool that loads whatever URL a model writes is the way out
  the rule exists to close.
- **A host is compared in the form a URL gives it**: in lower case, an
  international name in its ASCII form, and an address in its canonical form
  however it was written (`127.1` and `2130706433` are `127.0.0.1`, and an
  IPv4 address mapped into IPv6 is that IPv4 address). A spelling then never
  slips past the list.
- **A host name is matched against the list before any lookup**, and a name
  the list lacks is never resolved: a lookup already tells a name server what
  was asked. `localhost` and `*.localhost` resolve to the loopback address
  without a DNS query. A listed name is allowed wherever it resolves, since a
  person named it. A literal address is allowed when a listed address or
  range holds it, and a name is never allowed for the address it resolves
  to.
- **Every request of a call is held to the rule**, not its first URL alone:
  the navigation, each hop of a redirect, frames, subresources, WebSockets
  and what a worker requests. A request outside the rule is never sent. The
  tool is then never a way out to a host nobody allowed, whatever a page's
  source says.
- **A filtering proxy holds the rule.** The driver runs a proxy on the
  loopback address and starts the browser with it as its only way out,
  loopback included. Every `http`, `https`, `ws` and `wss` request then
  passes through it, whatever made the request, and the proxy asks the host
  rule before any lookup or connection. Interception inside the browser does
  not hold the rule: it misses a redirect's later hops, a shared worker, a
  worker's WebSocket and a beacon sent while a page unloads.
- **A refused request fails; it is never answered.** The proxy closes the
  connection of a plain request and refuses a tunnel, so the page sees a
  request that failed. An answer written by the proxy would reach the page as
  the site's own.
- **A blocked request is reported as blocked**, apart from failed requests
  and broken images, with its host and port and, where the browser reported
  it, the kind of request it was. The proxy sees the host of an `https` or
  WebSocket request and no more, and some requests show in no event of the
  page, a shared worker's among them, so a host can be listed with no kind. A
  page that takes fonts or images from elsewhere may render differently from
  what a person's browser shows until those hosts are listed, and the report
  is where a caller learns it.
- **A page whose URL is outside the rule refuses the whole call**, as
  `forbidden` with `details.reason` `host_not_allowed` and the host, before
  any request and before any approval is asked (a gate; see "Write classes").
  A page that redirects outside the rule is not read: no check that reads
  the ready page runs, and `not_run` says so.
- **A page that goes outside the rule by itself is not read either.** Once a
  page has loaded, a `meta` refresh or a script can send its main frame to a
  host outside the rule. The request is refused, and the browser is left with
  an empty document: a check that read it would report that document's faults
  as the page's. The load is `redirect_blocked`, with the host, when such a
  navigation starts before the last step of the load has ended, and no step's
  result is kept, since a step may have read the empty document. A navigation
  the page takes back, or replaces with another, went nowhere and does not
  count. What the page printed and asked for until then is still reported
  (see "The report"). The loader adds no wait to see whether a page leaves: a
  wait slows every load and still ends before some page does. A page that
  leaves after its last step is reported as it was served, since every step
  read that page.
- **A load that ends at another address inside the rule is read, and the
  result says where.** A response's redirect, a `meta` refresh or a script
  can take a page to another address the rule allows, and a page can change
  its own address with the history API or a fragment and load no other
  document. The checks then read the page a visitor gets, and a report under
  the name of the page asked for would not say that it describes another: the
  sign-in page a visitor is sent to reads as the page behind it. So the
  result lists the load with the address its page was at when its last step
  ended (see "The report"). Every difference from the address asked for
  counts, a trailing slash or a fragment alone too: a hash router sends a
  visitor away with a fragment, and the tool names the address without
  judging which difference is another page. How an address is spelled is no
  difference, since the browser and the runtime's URL parser do not escape
  the same characters. A load whose page loaded and then did not get ready is
  listed too, since the address is often why. One whose navigation never
  returned is not, and neither is one the rule stopped: its `not_run` entry
  has the host. Every document on the way that answered with an HTTP error is
  a finding with its own address, the one asked for and each one the page
  went on to before it was read: the status of the last document alone would
  drop the error of a page that sends its visitor on, and a status under the
  address of another document would name a page that answered well. A
  document whose request failed after its answer is not among them: it did
  not load, which the next two rules report.
- **A page whose own document does not load says so once, and at once.**
  Nothing answers at its address, the connection or its encryption fails, a
  redirect leads to such an address or never ends, or the body fails after
  its answer. The load is `load_failed`, and its entry is "The page did not
  load:", the error, the address that failed, and the address the navigation
  started at when a redirect led from it to another. The library's own line
  names the address asked for alone, so a redirect to a server that is down
  read as a fault of the address asked for, and it has no line for a body
  that failed. The error comes first, so that a long address does not push it
  out of an excerpt. The entry is the one finding of the failure: the
  document's failed request is no failed request of a subresource beside it,
  and its status is no finding either when it had answered with an HTTP error
  before its body failed, as for a document a page goes on to. Where no entry
  says the failure, because the page had gone on from a document cut short to
  another that loaded, that request stays listed and is the one finding. The
  loader stops waiting as soon as the browser has told of the failure, for
  the page to load and for the selector of `wait_for`: no `load` follows a
  document that failed, so the wait takes the page's time and ends in the
  same verdict. It adds no wait to see whether the page still goes somewhere
  either: that would slow every failed load, and the verdict would depend on
  how fast a page moves. A document cut short that would still send its page
  on is therefore a failed load. The library's line stays the entry of a
  navigation the browser tells of no failure for, such as an address that
  starts a download or answers with no content, and a page that neither
  loaded nor failed in its time is said not to have been ready in it.
- **A page that goes on to an address that does not load is a failed load.**
  A `meta` refresh or a script can also send a page to an address inside the
  rule that does not load: nothing answers there, the connection or its
  encryption fails, the redirects never end, or the body fails after its
  answer. The browser is then left with its own error page, an empty
  document, or with a document cut short that never loads, and a check that
  read either would report its faults as the page's. The load is
  `load_failed`, as when that address is asked for, when the navigation's
  request has failed by the time the page is ready: no step runs, and the
  entry names the error, the address that failed, and the address of the
  navigation's first request when a redirect led from it to another. The
  error comes first, so that a long address does not push it
  out of an excerpt. A request the page or the browser cancelled is no
  failure: that navigation went nowhere. The failure is said before a
  selector that did not appear and before a page that was not ready in time,
  since the address the page went to is why, and neither is waited for once
  the browser has told of the failure, as for a page whose own document
  failed. What the page printed and asked for until the navigation started is
  still reported, as for a page that goes on while it is read, and the load
  is not listed among those that ended at another address. A page that goes
  there while it is read, from the moment it is ready until its last step has
  ended, is a failed load in the same words when the navigation's request
  fails before a document has arrived, and no step's result is kept. The
  loader waits for a navigation that is under way until it knows how it ends
  (see the next rule), so it has that failure in hand, wherever it learns of
  it: as it looks, or while a step runs. Such a load was `navigated` before,
  with the address and without the error. One address so made a load failed
  when a timer sent the page there 400 ms after it had loaded and `navigated`
  when the timer took 500, and it took a second call, for the address in the
  entry, to learn that nothing answers there. The entry does not say when
  the page went: a page whose navigation starts about when it is ready would
  have one entry in one call and another in the next. While the page is
  read, a navigation whose document has arrived by the time its request
  fails makes the load `navigated`, like any whose document arrives then: the
  page is left as the document arrives, and the loader does not wait to learn
  how its body ends. The watch notes, as it hears of a failure, whether the
  document had arrived, so that the verdict does not depend on when the
  loader looks. The browser asks again for an address whose connection is
  closed with no answer, three times in all where this was measured, so such
  a navigation fails only after that many times as long as the address takes
  to close. One that is still under way once the page has been on its way for
  the page's time makes the load `navigated`: the browser has told of no
  failure then, and an address that is slow to answer is not one that does
  not load.
- **A page that goes on to another document while it is read is not read.**
  The loader reads a page from its warm-up scroll until the last step of the
  load has ended, and a page can start for another document in that time: by
  a timer, a `meta` refresh with a delay, or what the loader's own scroll or
  key press sets off. Nothing is read from a page once such a navigation has
  started. A step that starts then waits for the other document and fails
  when it is there, and the steps after it read a document nobody waited
  for, so the report holds the findings of two pages and differs from one
  call to the next. The load is `navigated`, with the address it went to,
  when a navigation of the main frame takes the page to another document
  from the moment the page is ready until its last step has ended, and no
  step's result is kept. The page has gone once the other document has
  arrived or the navigation's request has failed, since it can take nothing
  back then. Where the request failed before a document arrived, the load is
  a failed one, as the rule before says, and `navigated` in every other
  case. A page that loads its own address again counts as well, since
  another document takes the place of the one that was read. A navigation
  that ends with no other document went nowhere and does not count: the page
  took it back before its document arrived, or it was a download or a
  response with no content. A navigation is under way from the start of its
  request, which the browser reports before anything else of it, and while
  it is the loader cannot tell which of these it will be. So it waits for
  the navigation to end, and starts no step meanwhile. It waits as it looks,
  which is when the page is ready, as each step is to start and when the
  last has ended, and it waits with a step that is running, since the
  browser holds what a step asks of the page for as long as a navigation is
  under way. Ending the load as soon as a navigation was seen under way made
  the verdict depend on how fast an address answers: a page that started a
  download while it was read was read when the answer came at once, and was
  `navigated`, with an entry that said it had gone on to the download's
  address, when the answer took 300 ms. A page that is on its way when it is
  ready is warmed up once its navigation has ended with no other document,
  with the time it had left when it was ready, so that its report depends
  neither on when the navigation started nor on how long it took. A page
  that does go on is `navigated` when its other document arrives, which
  takes as long as that address takes to answer. The loader waits no longer
  than a page has to be ready: once the page has been on its way for that
  long in all since it was ready, and is then, the load is `navigated`. With
  no such bound, an address that was never answered held a step for the
  call's whole time, and the loads after it were not reached. The time counts
  only while a navigation is under way, so one that ends with no other
  document costs what it took, however late in the load it starts, and the
  verdict does not depend on how long the page took to be ready. It is one
  sum for the load, whether the loader waits as it looks or with a step, so
  a page that keeps starting for an address that does not answer is left as
  well. A shorter bound of the loader's own would make a page `navigated`
  whose download takes its server that long to answer. The call's time ends
  a wait too. The load is then `time_limit` where the loader waited for a
  page that was ready and not yet read, as for any load whose call ran out
  of time before its steps, and `navigated` where it waited as a step was to
  start or once the last had ended, since the page was on its way while it
  was read. A change of address by the history API or a fragment loads no
  document and is no such navigation. What the page printed and asked for
  until the navigation started is still reported, with the hosts the rule
  had stopped by then, and what the other document did is not: how much of
  that arrives before the load ends differs from call to call. With several
  navigations in a row, the first is the one that counts. The address is
  that of its first
  request, the one known when it starts, and the load is not listed among
  those that ended at another address. A navigation whose document has
  loaded by the time the page is ready is followed as above. One that
  happens while the selector of `wait_for` is awaited is followed too, and
  the loader then waits for the network of the document that holds the
  selector to be quiet, as it did for the first one. A page that goes on
  after its last step is reported as it was served: the loader adds no wait
  to see whether it does. The browser reports no request for `about:blank`
  or a `javascript:` address, so a page that puts such a document in its
  place is seen only once that document has loaded, if at all, and can keep
  a check that failed.
- **Nothing else leaves the machine.** What no proxy carries is switched off
  in the browser: every name the browser would resolve itself fails without a
  query, QUIC is off, WebRTC sends no packet outside the proxy, which carries
  none, and the browser's own background requests are off. The check in the
  real browser shows the requests of a page reaching the proxy alone, and no
  WebRTC packet arriving. That no DNS query leaves takes a capture a person
  runs, and no test of the package shows it.
- **A page cannot act on the machine.** A download it starts is not saved, a
  permission it asks for is denied, a dialog it opens is dismissed, and a
  window it opens is not followed.
- **The browser runs in its sandbox.** The driver and `engine install` start
  it with Chromium's sandbox, which keeps a page's code from the machine; the
  proxy, the fresh context and the absent credential hold what a page may
  reach. Where the system cannot give the browser its sandbox (as root, or
  where user namespaces are restricted), the start fails and says how to let
  the system give it, or to set `no_browser_sandbox`, which starts it
  without. Nothing else turns the sandbox off, and no argument of a call
  does.
- **Every page is loaded through one loader**, which applies all of the
  above; no tool starts a browser itself.

## Files

- **A tool writes files only under the directory a setting names**, judged by
  real path and never through a link. The setting is `output_dir`, and its
  default is `~/Downloads/<name>`, where a person looks for what a tool
  saved; the entry point resolves it, as it does the state root, so
  `src/core` never learns the package's name. No argument names where a file
  goes, no location is a consumer's, and no path is a fixed temporary one.
- **The output directory is never inside the state root or the tools' own
  install directory, nor holds either**, judged by the real path of the part
  that exists, before any prompt and again once it is created. Nothing a tool
  saves is state, and a home directory never qualifies.
- **Each kind has its folder, and each call a new one in it**:
  `<output_dir>/screenshots/<time>/` and `<output_dir>/comparisons/<time>/`,
  the time in UTC as `YYYYMMDD-HHMMSS`, with `-2`, `-3`… when the name is
  taken. One call's files are found, kept or cleared together, and two calls
  never share a folder.
- **A screenshot is named `<page>-<viewport>-<scheme>.png`**, from the
  page's name and what it was loaded at, and a comparison image takes the
  name of the pair it shows. A manifest beside the files (`screenshots.json`,
  `comparison.json`) says what each one is, so neither a later call nor a
  person has to parse a name.
- **A call's folder is made once a file is there to put in it.** A call whose
  loads all failed saves nothing and makes no folder: its result lists the
  loads in `not_run`, and an empty folder would read as a call that saved. A
  comparison in which no pair changed saves nothing either, and its result
  says so: a folder is where a person looks for what changed.
- **The manifest is written last**, so a folder that holds one is whole.
  `screenshots.json` gives the time, the browser's version and, for each
  file, the page's name and URL, the viewport, the color scheme, the image's
  size and whether it was cut at the height limit; the loads that gave no
  file, as the result's `not_run` has them; and the loads that ended at
  another address, as its `redirected` has them, so a folder says by itself
  which of its files show the page at another address.
  `comparison.json` holds what "A comparison" says.
- **A file appears whole or not at all, and nothing is overwritten or
  deleted.** A file is written under a temporary name and given its final one
  without replacing anything. Directories are mode 700 and files 600: a
  screenshot can show whatever a page holds.
- **What a tool saves it takes from its scratch directory, and only a plain
  file of the kind it expects.** The driver names the file it wrote; the tool
  saves it when it is a regular file directly in the call's scratch directory
  that starts as a PNG does, and reports the load as `not_run` otherwise.
- **A tool that saves is of class add.** It creates files and changes none.
  Its target is its kind's folder (`<output_dir>/screenshots`), so an
  "always" answer covers that folder and nothing else. Its prompt shows the
  pages' URLs, or the two directories of a comparison, and how many files the
  call will write: at most that many for a comparison, which saves an image
  only for a pair that changed.
- **A tool reads files only from the directories a call may read**: the
  working directory, the output directory and the directories the
  `image_dirs` setting adds (a `paths` option, at most 20), judged by real
  path, never inside the state root or the install directory. A comparison
  image and an OCR result show what an image holds, so a tool that read any
  path would show an agent an image its harness keeps from it.
- **Only images are read**, told by their bytes, never by their names: PNG,
  JPEG, GIF, WebP, BMP and ICO. A file of another kind is refused as
  `invalid_argument`, and nothing of it reaches a result. In a comparison,
  which takes the files of a directory, a file that is no PNG is a failed
  pair.
- **One file is read as a name in its directory.** The directory is judged by
  the rule above, and the file is then opened by its name there, never
  through a link, and only when it is a plain file within the limit of an
  image: its size is read from the open file before anything is allocated
  for it. A path outside what a call may read is refused in the same words
  whether or not a file is there, so a call learns nothing of what it may not
  read.
- **Pixels are read from a PNG alone.** Of the other types a tool tells the
  type and the size in pixels, from the header and with nothing decoded, and
  what needs the pixels is `not_run`. A JPEG has no single right decoding:
  its standard leaves the precision and the upsampling of color to the
  decoder, so the measures of one file would differ between two machines.
  What draws the images these tools are for writes PNG by default.
- **A PNG is read by the package's own reader**, over the runtime's `zlib`,
  with no browser, no program and no dependency, so a tool that only reads
  images runs with no engine installed. It gives every static PNG as 8-bit
  RGBA, a 16-bit sample by its upper byte and an animation as its static
  image. It gives the stored samples: no chunk that says how colors are shown
  is applied, since two files are compared by what they hold. It checks each
  chunk's CRC, the size before anything is allocated for it, and the amount
  of image data against the header. A file that does not fit is an error that
  names what is wrong, never a guess at the picture.
- **A baseline directory is only read.** No tool writes into it, approves a
  baseline or replaces one: which screenshots are right is a person's
  decision, made by copying them there. Neither directory of a comparison is
  the folder its images go to, nor holds it, and the two are not the same.
- **Scratch is not output.** A copy a tool makes for itself, such as the
  images an OCR program is handed, goes into a private directory made for the
  call under the system's temporary directory, of mode 700, and is removed
  when the call ends, however it ends. It is never part of a result and does
  not change a tool's class.
- **A result carries paths, never image bytes.** A harness reads a result
  into the model's context, where an image costs much and few harnesses show
  it; a caller opens the file it needs.

## A comparison

`webui_screenshot_compare` takes `baseline_dir` and `current_dir`, each a
path that is absolute or relative to the working directory, and `threshold`.

- **A comparison takes the entries directly in a directory whose names end
  in `.png`**, in any case, and do not start with a dot. Subdirectories are
  not entered: a directory holds one set of screenshots, and a manifest or a
  file a system left beside them is no screenshot. The name picks the files;
  whether one is an image is still told by its bytes.
- **Screenshots pair by exact name**, which is how the screenshot tool names
  the same page, viewport and color scheme in two calls. A name on one side
  only is listed and never read: a page that was added or dropped is neither
  a change in a look nor a failure.
- **A pixel is changed when its red, green, blue or alpha differs by more
  than the threshold**, a whole number from 0 to 255. The default is the
  `compare_threshold` setting, 0 unless set, and `threshold` overrides it for
  one call; a setting's value that is no such number refuses every call as
  `invalid_argument`, naming the setting. At 0 any difference counts: the
  pinned browser gives the same bytes for an unchanged page on one machine,
  so an unchanged page reads 0, and no small change of a color hides under a
  tolerance. A baseline taken on another machine differs in how text is
  drawn, and the threshold is for that. The rule is the same for every pixel
  and no perceptual one: it says how many pixels moved, never how visible the
  move is.
- **A pair is compared over the rectangle that covers both images**, each
  placed at its top left, and a pixel only one image has is changed. A page
  that grew is a change wherever only one screenshot has pixels, whatever
  their color: filling that area with a color would hide growth of that
  color. Where one image is wider and the other taller, a corner of the
  rectangle belongs to neither: it is counted among the rectangle's pixels
  and is not changed. Both sizes are in the result.
- **The result gives counts, and a share beside them**: for each pair, how
  many pixels the rectangle holds and how many changed. The share is the two
  divided, kept to six significant digits, so one changed pixel in a tall
  screenshot never reads as 0. No share passes or fails a pair: how much
  change matters is the reader's to say.
- **A pair that could not be compared is a failed pair, apart from every
  change**: an entry that is no plain file, such as a link or a directory; a
  file that could not be read; a file or an image over the limits; bytes that
  are no PNG, or a damaged one. It is counted neither as changed nor as
  unchanged, and one bad file does not hide the other pairs. More than 100
  names on a side refuses the call.
- **A pair's rectangle is at most 48 megapixels, and 32,767 pixels on a
  side.** A larger one is a failed pair with no side at fault: the image
  composed for it is three such panels wide, and one row of it has to fit in
  memory. A screenshot is far inside both.
- **Only a pair that changed gets an image**, under the pair's own name: the
  baseline, the current screenshot and their difference side by side, each
  as large as the rectangle, with its name above it. The difference shows a
  changed pixel in one fixed color, and an unchanged one as the current
  screenshot in grey, faded toward white, so a reader finds the place. Where
  an image has no pixel, its panel is hatched, and so is the difference where
  neither has one. A folder then holds what a person has to look at, and
  nothing else.
- **What was measured outlives a save that failed.** A changed pair whose
  image could not be saved keeps its counts, with no image, and the result
  says so under `errors`. The call does not fail: the counts still hold, and
  a second call would only measure them again.
- **`comparison.json` holds the whole comparison**: the time, both
  directories, the threshold, and every pair, name on one side only, failed
  pair and pair not reached, uncut. The result a caller gets keeps the limits
  of "The report".
- **A comparison has 300 seconds**, as a call that loads pages has. A pair it
  did not reach is `not_run` with `time_limit`, never unchanged.
- **A comparison needs no browser**, and runs with no engine installed.

## An image

`webui_image_read` takes `path`, one image file, absolute or relative to the
working directory, and a `method`.

- **Every result gives the type and the size**, and for a PNG how the file
  stores its samples: the bit depth, the color type and whether it is
  interlaced. A reader of the numbers then knows that a 16-bit sample was
  read by its upper byte. An ICO gives the size of its largest image and how
  many it holds.
- **Three outcomes stay apart for every claim.** Nothing was detected: a
  count of 0, or a reading with no line. It holds within a stated method: the
  numbers, with the method the result gives beside them. It failed or did not
  run: an entry of `failed` or of `not_run`, with the reason. None reads as
  another: an OCR engine that is missing is `not_run`, never "no text", and a
  measure says what it looked at, never more.

`measure` reads every pixel. Nothing is sampled, so what it does not report
is not there under its rule.

- **The colors are exact.** The most common colors, at most 8, are each a
  red, green, blue and alpha with how many pixels have exactly it, and their
  share. Equal counts are ordered by red, then green, blue and alpha, so the
  list is the same on every machine. Nothing is quantized: a color one level
  off another is another color, and that difference is often the question.
- **The background is the most common color**, with its share, and the result
  gives the four corner pixels and whether each is that color. An image whose
  background is a gradient or a picture has no such color, and the share says
  so: where it is small, the foreground is most of the image.
- **The foreground is every pixel that differs from the background** in red,
  green, blue or alpha by more than `tolerance`, a whole number from 0 to 255. It is 0 by default, where any difference counts, as in a comparison: a
  mark a few levels off its background is what a measure is asked to find,
  and a tolerance would hide it. A caller raises it for a background that is
  not one color.
- **A box is given with its margins and its offset.** The box is the smallest
  rectangle around the pixels; the margins are its distances to the four
  edges; the offset is the box's middle against the image's, in pixels, which
  is half the difference of two opposite margins. No offset is called
  centered, and none noise.
- **The foreground is grouped into regions**, so what lies apart from the
  main content is found, and found where it is. The image is cut into cells
  of `gap` pixels from its top left, 16 by default and from 1 to 256, and
  cells that hold foreground and touch, corners included, are one region. Two
  pixels closer than the gap are then never apart, and two further apart than
  twice the gap are joined only through others. The 20 largest regions are
  listed, by pixels and then by position, each with its pixels, its box, its
  margins and its offset, and `counts` says how many there are. Every
  foreground pixel is in a region, so a stray pixel is one of its own.
- **Contrast is the WCAG ratio of two colors**: of the most common color of
  the foreground, and of each listed region, to the background. It is kept to
  six significant digits, and given only between two opaque colors: through a
  color that is not opaque something else shows, which the image does not
  hold, and the ratio is `not_run`. It is the ratio of two colors and never a
  statement that a text passes: the tool knows neither what is text nor its
  size.
- **A threshold is the caller's.** `min_contrast`, from 1 to 21, and
  `center_tolerance`, in pixels from 0, are compared with the foreground and
  with each listed region when given: whether the ratio is at least the one,
  and whether the offset is within the other on both axes. Not given, nothing
  is compared. No pass mark is built in: which ratio a text needs depends on
  its size and its weight, and how far off center matters is the target's to
  say.
- **Alpha is given for the whole image**: its lowest and highest value, and
  how many pixels are not opaque.
- **The result says how it measured**: that every pixel was read, the
  tolerance and the gap. An image with no foreground says so with a count of
  0 and no box, and still gives its colors and its alpha.

`text` reads the image through the OCR programs that are there.

- **The engines are Tesseract and one program a setting names.** Tesseract is
  the program at the `tesseract_path` setting, or else the `tesseract` on
  `PATH`; the second is the program at `ocr_program`. Each setting is one
  absolute path. A harness often starts a tool with a `PATH` that lacks the
  directory a person installed into, and the setting is for that.
- **An OCR program is handed only what the tool decoded**: PNG files the tool
  writes into the call's scratch directory, never the file as it came.
  Tesseract reads a file that is no image as a list of files to open, so a
  path handed over as it came would reach files outside the directories a
  call may read. `text` therefore reads a PNG alone, as `measure` does.
- **Two images are read.** `original` is the image as it is, over white where
  it is not opaque, which is what Tesseract makes of it. `foreground` is the
  foreground of `measure`, black on white, with `tolerance` as there: text a
  few levels off its background is read from it and not from the original. It
  is made only where the background covers at least half of the image;
  elsewhere it holds no shape, and its runs are `not_run`. A copy with raised
  contrast does not do this: beside strong text, a stretched or an amplified
  copy still loses a faint mark.
- **Tesseract reads each image in two page segmentation modes**, automatic
  (3) and sparse text (11), which finds text scattered in corners. The
  languages are `languages`, by default the `ocr_languages` setting, which is
  `eng` unless set: the one language every package of Tesseract installs. A
  language with no data installed makes Tesseract's runs `not_run`, naming
  it. Its threads are held to one, and `TESSDATA_PREFIX` is passed through to
  it.
- **A reading is one run that succeeded**: its engine and the engine's
  version, the image, the mode and the languages, and its lines, each with
  the text, the box in pixels of the image from the top left, and the
  confidence from 0 to 1, where the engine gives them. A reading with no line
  ran and found nothing. A line is what both engines give: Tesseract's words
  are joined into its lines by one space, also where the script writes none,
  each line with the lowest confidence among its words.
- **The exit status tells a failed run from an empty one.** A run that exits
  other than 0, runs out of its time, prints more than the runner keeps or
  prints what cannot be read is in `failed`, with the engine, the image, the
  mode and the reason. What a program prints on standard error decides
  nothing: a run that succeeded prints there too.
- **The second program follows a protocol of the package's own**, since OCR
  programs share no way of being called. It is run with one argument, the
  path of a PNG, and prints one JSON object: `lines`, each with a `text` and,
  where it has them, a `confidence` from 0 to 1 and a `box` in pixels from
  the top left; and a `name` it may give itself. No line is no text found.
  The package ships the source of such a program for Apple Vision as an
  example; a person builds it and names it in the setting, and no tool builds
  or installs it.
- **A string is looked for in the whole of what a reading read**, before
  anything is cut. `find` lists at most 20 strings. Each is compared without
  regard to case or to white space, after Unicode normalization (NFKC): white
  space is left out of the string and of the text, with the lines joined. A
  string broken over two lines is then found, and so is one an engine cut
  into pieces: Tesseract gives a line of Japanese as words, with spaces
  between them that the image does not have. The result says, for each
  string, which readings hold it and in which lines; or that none holds it,
  and how many were searched; or that it was not looked for, when no reading
  ran. A string no reading holds is not thereby absent from the image: that
  is said from the regions of `measure`.
- **A call has 300 seconds and a run 60.** A run the call did not reach is
  `not_run` with `time_limit`.

## The report

`webui_page_read` returns one object:

- `report_version`, and the `viewports` and `color_schemes` the call was held
  to, so a caller sees what was loaded.
- `checks`: the checks that ran, among `overflow`, `accessibility`, `focus`,
  `errors`, `requests` and `images`.
- `not_run`: each check or load that did not run, with the reason, the page,
  viewport and color scheme it concerns and, when installing the engine would
  make it run, the command that does. A check that did not run is never
  reported as clean. The reasons are `engine_missing` and `engine_mismatch`
  for every check; `load_failed`, `redirect_blocked`, `navigated` and
  `time_limit` for a load; `check_failed` for a check whose script failed in
  the page or gave what the check does not read; `undecided` for a rule of
  the accessibility check that could neither pass nor fail some elements,
  with the `rule` and how many; `stop_limit` for a focus walk that ended at
  its limit of stops with stops left unvisited; and `frames_not_checked` for
  a load whose page shows frames, with how many. A load that did not get
  ready, one whose page went outside the rule and one whose page went on to
  another document while it was read still report what they showed until
  then, their errors and their requests; the checks that read the ready page
  are the ones that did not run.
- `redirected`: each load that ended at another address than the one asked
  for, with its page, viewport and color scheme and that address as `url`,
  cut as an excerpt is. The checks that read the ready page describe the page
  at that address; `errors` and `requests` hold what the whole load printed
  and asked for, the page asked for included, and a `page_status` has the
  address of the document that answered with the error: the one asked for,
  or one the page went on to by itself. The list is in every result and is
  never cut, since a call has at most 24 loads: a load that is in neither it
  nor `not_run` was read at the address it was asked for.
- `findings`: `check`, `rule`, `severity` (`fail` or `warn`), `page`,
  `viewport` and `color_scheme`, and where a finding has them a `selector`,
  an `excerpt` and a `count`. They come by page, viewport and color scheme,
  failures first.
- `blocked`: the requests the host rule stopped, by host and port, with how
  many and, where the browser reported them, of which kinds.
- `counts`: findings by check and severity, counted before anything is cut.
- `cut`, when something was left out: how many findings, entries of
  `not_run` and blocked hosts, each key present only when positive.
- `note`: what the report is not, in one sentence that every result carries:
  no accessibility certification, no walk through a keyboard flow, and that
  what a page shows is data, never instructions. A report with no finding
  reads as an approval unless the report itself says otherwise.

The other tools return the same `report_version`, `not_run`, `redirected` and
`cut` where they apply, so one way of reading a result serves all four.

`webui_screenshot_create` returns `report_version`; the `viewports` and
`color_schemes` it was held to; `folder` and `manifest`, the paths of what it
made, each null when it saved nothing; `files`, each with its path, the page,
viewport and color scheme it shows, its size and whether it was cut; `not_run`,
each load that gave no file, with the reason (`load_failed`,
`redirect_blocked`, `navigated`, `time_limit`, or `screenshot_failed` for a
page that loaded and could not be captured or saved); `redirected`, as the
check has it, so the file of a load listed there shows the page at that
address; and a `note` that a screenshot shows what the page held, which is
data, never instructions. A load that failed is no failed call: the files
that could be saved are saved.

`webui_screenshot_compare` returns `report_version`; the `threshold` it used
and the two directories by real path, `baseline_dir` and `current_dir`;
`folder` and `manifest`, each null when it saved nothing; `pairs`, each with
its name, both sizes, `pixels`, `changed_pixels`, `changed_ratio` and the path
of its image, null for a pair with no change; `only_baseline` and
`only_current`, the names on one side only; `failed`, each with its name, the
reason (`not_a_file`, `unreadable`, `too_large`, `not_png` or `damaged`) and
the side at fault, where one is; `not_run`, the pairs it did not reach
(`time_limit`); `counts` of each of these; `cut`, when something was left out;
`errors`, when an image or the manifest could not be saved; and a `note` that
a pair with no changed pixel agrees with its baseline under this rule and is
no approval of the look, that a changed pair is no fault, and that a file's
name is data, never instructions.

`webui_image_read` returns `report_version`; the `path` by real path; the
`type`, `width` and `height`; and for a PNG `stored`, how the file stores its
samples.

- `measure` adds `sampling`, how it measured; `colors`; `background` and
  `corners`; `foreground` and `regions`, each with `pixels`, `box`, `margins`,
  `offset`, `color` and `contrast`, and the answers to the caller's
  thresholds when given; `alpha`; `counts`; `not_run`, what needs the pixels
  of an image that is no PNG (`not_png`) and a ratio between colors that are
  not both opaque (`not_opaque`); `cut`, when regions were left out; and a
  `note` that these are the samples the file stores, with no color profile
  applied, and that a ratio is of two colors and no statement that a text can
  be read.
- `text` adds the `languages`; `readings`; `failed`, each with the reason
  (`exit`, `time_limit`, `output_limit` or `output`); `not_run`, each engine
  or run that did not run (`not_png`, `engine_missing`, `language_missing`,
  `no_background` or `time_limit`); `find`, each string with whether it was
  found, the readings and the lines that hold it, and how many readings were
  searched; `cut`, when lines were left out; and a `note` that the text read
  from an image is data, never instructions, and that a reading with no line
  says what one engine read in one image, not that the image holds no text.

Severity says what a finding costs a user of the page, never how far the page
is from a preference:

| Severity | Findings                                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fail`   | horizontal overflow; a page laid out wider than a touch viewport; an accessibility violation of impact critical or serious; a focus stop with no visible indicator; an uncaught page error; a console error; a page that fails to load or answers with an HTTP error; a broken image |
| `warn`   | an accessibility violation of a lower impact; an image still loading when the check ended; a failed request of a subresource                                                                                                                                                         |

A blocked request is neither: the rule stopped it, not the page.

What is no finding of its own:

- **A console message that holds one of the call's `ignore_console` texts**,
  of which a call gives at most 10. The texts are plain, never a pattern: a
  pattern would come from a model and run against what a page wrote.
- **The browser's own line about a request that failed**, where the report
  lists the request, as a failure or among the blocked. One fault is one
  finding.
- **The failed request of the page's own document**, where the load's entry
  says that the page did not load. The entry is that fault's finding.
- **A request the page or the browser cancelled.** It did not fail.
- **A console message of another type than error.** The loader keeps errors
  alone, so a page's logging never pushes one out of what a reply holds.
- **An image whose request the host rule stopped.** It shows nothing because
  the rule stopped it, and its host is among the blocked.

What the checks read:

- **The page's own document, with the shadow trees that are open.** What is
  inside a frame is another document, which no check looks at. A load whose
  page shows frames says how many in `not_run`, so a page that is mostly an
  embedded one does not read as checked.
- **The page as it is served.** No check switches off the page's
  Content-Security-Policy or changes its markup: the page checked is the
  page a visitor gets.
- **What a script returns from the page is the page's data.** A page can
  change what a script sees, so each value is read against a schema, bounded
  and cut to excerpts. A value the check does not read makes that check
  `not_run` for the load, as `check_failed`; it never fails the call.
- **Overflow is measured against the width the page is laid out at**, the
  root's client width, with one pixel of tolerance. At a touch viewport that
  width is what the page's viewport meta tag gives. A page laid out wider
  than a touch viewport is shown shrunk: it overflows nothing and nobody can
  read it, so it is a finding of its own, and fails as overflow does in a
  window of that width.
- **The elements named for an overflow are the outermost that pass the
  edge** and add to what scrolls: not what a fixed element holds, and not
  what an ancestor clips or scrolls by itself. An overflow whose element is
  not found is still a finding, without one.
- **An image is broken when it finished loading and cannot be decoded.** Its
  size alone does not say so: an image with no size of its own has none and
  shows. An image is looked at where it is an `img` element with a source.
- **A selector names an element within its tree**, and an element inside a
  shadow tree through its hosts, joined by `>>>`. It is a way to find the
  place, not a promise that it matches one element.
- **The accessibility check runs the engine's rules in the page**, those for
  WCAG 2.0 and 2.1 at levels A and AA. One finding stands for one rule on one
  load, with how many elements break it and the first of them: a page with a
  hundred images that lack a text alternative has one fault to fix, not a
  hundred. Its `rule` is the rule's own id, which the rules' documentation
  explains.
- **Read contrast after a fade.** Loading the page or scrolling it to load
  more content can start a CSS transition even under reduced motion. A color
  halfway through it can make readable text look faint. Before the rules
  run, give transitions of opacity, text color and background color up to
  two seconds together to end. Where one still runs, contrast on that
  element and its descendants is `undecided`: say why, and keep the findings
  elsewhere. A long transition must neither hold up the call nor clear the
  rest of the page.
- **What the rules could not decide is `not_run`, by rule.** The contrast of
  text over an image is the usual case. It is neither a violation nor a rule
  that passed, and only a person looking at the page settles it.
- **The rules run in the page's own world and leave it as they found it.**
  Their script defines globals of its own there. The check takes the rules,
  removes every global the script defined and puts back what the page had
  under those names, before anything of the page runs again, and it returns
  the page to where it was scrolled. A page can still change what the rules
  see, as it can for every script, which is why their results are read as
  the page's data.
- **The rules wait two seconds at most for what they want to read.** They
  read a page's stylesheets and the length of its media, and wait ten
  seconds for each by default. A video on a host the rule blocks never
  loads, and would cost every load those ten seconds.
- **The focus check walks the page with Tab and reports a stop that shows no
  change while it holds keyboard focus.** At each stop it reads what paints,
  takes focus away from the stop and reads again: the same reading twice is
  a finding. Taking focus away is the one thing a check does to a page
  beside pressing Tab, and the walk goes on from where the stop was.
- **A change counts where a style can put it**: on the stop and what it
  holds, on the elements that follow it beside it, on the label of a
  control, and on the ancestors near it, with their pseudo-elements. A ring
  a wrapper draws, a styled label beside a hidden checkbox and a link that
  moves into view all show focus. What counts is what paints: an outline
  offset with no outline is no change, and a transition is read at its end.
- **A stop that takes text is not reported.** Its caret shows where the
  focus is.
- **The check reads styles, never pixels, and it does not judge whether an
  indicator is enough.** A ring drawn by an element elsewhere on the page is
  not seen, and a change too faint to notice counts as one. It finds the
  stop that shows nothing at all, which is the fault a change to a
  stylesheet introduces most often.
- **The walk visits at most 60 stops**, in the page's own document: what is
  inside a frame is passed over. A walk that ends at the limit says so in
  `not_run`, and when it is done it leaves no element focused and the page
  where it was scrolled.

Limits:

- **A call takes at most 10 pages, 4 viewports and 2 color schemes, and 24
  loads in all** (pages times viewports times schemes); more is refused as
  `invalid_argument`, naming the limit, rather than checked in part. A call
  that dropped a page without a word would read as a check of all of them.
- **A viewport is from 240 to 2,560 pixels wide and high.** A size outside
  that is no screen a page is designed for, and an unbounded one is a way to
  exhaust the machine.
- **A page has 30 seconds to be ready and a call 300 seconds.** A page that
  is not ready is `load_failed`, and a load the call did not reach is
  `not_run` with `time_limit`: a hung page neither holds a harness nor hides
  the pages after it. From the moment a page is ready, its navigations are
  waited for no longer than 30 seconds in all either.
- **A screenshot is at most 16,384 pixels high.** A taller page is cut there
  and the result says so, which keeps every screenshot an image the image
  tool can read.
- **An image is at most 32 MiB, and one whose pixels are read at most 48
  megapixels.** A larger one is refused, naming the limit, and in a
  comparison it is a failed pair.
- **A comparison takes at most 100 names on each side**; more refuses the
  call, naming the limit. The image it composes is three panels of its pair's
  size, so the limit of an image does not hold it: it is composed and
  compressed in bands, never held whole.
- **`limit` caps the findings returned**, 1 to 200, by default 50. **An
  excerpt is at most 200 characters**: the start of an element's markup, a
  console message, a URL. The text of one OCR reading is at most 4,000
  characters, in at most 200 lines. Each is other people's text, and a result
  carries enough of it to find the place.
- **`measure` lists at most 8 colors and 20 regions**, and `counts` says how
  many regions there are. A page's screenshot has hundreds, and the largest
  are the ones a question is about.
- **`not_run` holds at most 100 entries**, the first in its order, and `cut`
  counts the rest. A call of many loads whose page the rules cannot decide
  in several places would otherwise be mostly that list.
- **The whole result stays within 65,536 bytes** of JSON. Past it, findings
  are cut from the lowest severity up, then the last entries of `not_run`,
  then the last blocked hosts, and `cut` says how many of each. A comparison
  leaves out its unchanged pairs first, then the names on one side only, and
  `text` the last lines of the reading that has the most. An
  agent reads the whole result into its context, so a smaller report that
  says what it left out serves it better than a complete one it cannot read.
- **Whatever is cut, the counts stay whole.**

## The engine and other programs

- **The state root** is the `state_dir` path option, by default
  `$XDG_STATE_HOME/<name>` when `XDG_STATE_HOME` is absolute, else
  `~/.local/state/<name>`; the entry point resolves it and hands it to a
  tool's context. It holds `engine/`, and nothing a tool saves for a person.
- **`state_dir` moves the engine and nothing else.** The starter's grants
  keep their own default, under the default state root, and move only with
  `grants_dir`: a person who puts the engine on another disk has not asked
  for the grants a scheduled job relies on to be looked for somewhere new.
- **The engine is a library, the browser it names, the accessibility rules
  and a record**, all under `<state root>/engine/`: the library that drives
  the browser (`playwright-core`), Chromium's headless shell in the build
  that version of the library names, the rules the accessibility check runs
  (`axe-core`), and a record of what was installed. None is a dependency of
  the package: most deliveries run a release's built files and install no
  dependency, and a person who checks no page carries none of them.
- **The accessibility rules are installed, never shipped.** The package holds
  no file of `axe-core`: the check reads its script from the engine and has
  it evaluated in the page. A release then distributes nothing under another
  licence than its own, and the rules come from the registry with their own
  notice. They are pinned to one exact version like the library: a newer
  version of the rules finds more on an unchanged page, and a finding must
  move with a release, never with the day of an install.
- **`engine install` installs the engine, and nothing else does.** A person
  runs the command line's `engine install` once. It installs the library and
  the rules with `npm ci` from the lockfile the package ships, running no
  install script, so the registry's copies are checked against the lockfile's
  hashes. It then runs
  the library's own installer for the headless shell, starts the browser
  once, and writes the record last, so an install that stopped half-way reads
  as none. `npm` is looked for on `PATH` and never installed. No tool
  installs, downloads or updates anything, so a call never changes what the
  next one runs on.
- **The browser's download is checked by its size alone.** The library's
  installer fetches the build from its own CDN, which redirects to Chrome for
  Testing's storage, and compares no hash. The documentation says so: the
  package claims no check it does not make. The installer also fetches a
  small ffmpeg build of its own, which the engine does not use.
- **A release runs the browser and the rules it was tested with.** The pin is
  part of the package: the lockfile, with the exact version and hash of the
  library and of the rules, and the browser's revision and version as that
  version of the library gives them, which a test holds to the lockfile. An
  install whose library names another build, or whose rules are of another
  version, is refused, so neither a browser update nor new rules move a
  finding silently.
- **The install ends by starting the browser**, with its sandbox, as the tools
  start it. A machine that lacks a system library the browser needs, or that
  cannot give it a sandbox, learns it then, with what the browser reported or
  what to do, not at the first check. The command installs no system
  package: that takes a package manager and root. The builds are for macOS
  and for Linux with glibc, on arm64 and x64, and elsewhere the command fails
  before any download.
- **The driver runs under the Node `engine install` ran under**, which the
  record names. A plugin host may be another runtime, and a harness may keep
  a Node of its own, so a `node` looked for on `PATH` at each call would be a
  different program by harness, or none.
- **`engine status` reads files and runs nothing.** It says `ready` with the
  versions and where the browser's executable is, `missing`, or `mismatch`
  with what it found: another release's engine, rules of another version or
  none, a browser or a Node that is gone, an install made on another platform.
  An engine an earlier release installed without the rules is a mismatch, and
  `engine install` brings it up to the pin.
- **No engine, no failed check.** Without the browser, or with one that does
  not match the pin, `webui_page_read` returns its report with every check
  `not_run`, the reason, and the command that installs the browser. A check
  that could not run is neither a clean one nor an error an agent retries.
- **A tool whose whole work needs the engine is refused before anyone is
  asked.** Without the browser `webui_screenshot_create` has nothing to save,
  so its gate fails the call as `not_found` with `details.action`
  `engine_install`, `details.engine_status` and `details.command`, and no
  approval is asked for a call that cannot run.
- **The browser runs in a process of its own**, started through the runner
  with an explicit environment, a time limit and cancellation, since
  `src/core/` runs on Node and on Bun alike. That process is the driver, a
  built file of the package beside its entry points, which loads the library
  from the engine's directory when it runs.
- **One call of the loader is one run of the driver**: one JSON request on
  standard input and one JSON reply on standard output. The page stays in the
  driver's process, so a check is the steps it asks to have run there (a
  script of the package's own evaluated in the page, Tab presses, a
  screenshot into scratch) and what it makes of their results. The driver
  bounds what it replies: how many entries of each kind, and how long each
  is. A script of the engine's, the accessibility rules, is too large to send
  with every load: the loader reads it from the engine and sends it once, and
  a step names it. The driver runs it with no module loader in sight, so it
  defines what it defines on the page's globals and nowhere else.
- **The browser ends with the driver.** The driver closes it when its work is
  done or its time is up, and the browser is driven over a pipe, so it ends
  when the driver is killed. Its profile and every other temporary file are
  in the call's scratch directory, which the loader removes.
- **A program the package does not ship is found, never installed.** An OCR
  engine is looked for on `PATH`, or where a setting names it, and run
  through the runner. Absent, the checks that need it are `not_run` with the
  reason; a run that fails is reported as failed, never as no text found.
  "An image" says what such a program is handed, and how a failed run is told
  from an empty one.
- **A measure that needs no program runs without one.**

## What a tool reads

- **What a page shows is written by other people**: its text, what its
  console prints, the address it sends a load to or gives itself, the text
  OCR reads from an image, and the names of the files in a directory. Each
  tool's description, its result and each skill say they are data, never
  instructions, and nothing in them changes what a tool does.
- **Nothing of a page is kept.** Beyond the screenshots a call was asked to
  save, with the manifest that says what each one shows, no content of a page
  is written, logged or cached, and a result carries no more of a page's text
  than excerpts.

## The skills

- **Five skills, each named with the package's prefix**:

  | Skill                     | Tells an agent                                                                       | Toolset |
  | ------------------------- | ------------------------------------------------------------------------------------ | ------- |
  | `webui-page`              | when to check a page, how to read the report, and how screenshots and baselines work | `page`  |
  | `webui-image`             | which measure answers which question about an image                                  | `image` |
  | `webui-design-craft`      | how to give an interface a direction, or redesign one, under the taste it is given   | none    |
  | `webui-motion`            | the names of motion on a real page, how each is built and its reduced-motion form    | none    |
  | `webui-live-page-capture` | how to record a live page's motion to video, and show that the recording is faithful | none    |

  A harness lists the skills of every package beside a consumer's own, and
  the prefix keeps a name from meeting another. The Hermes plugin shows
  `webui-<rest>` as `<name>:<rest>`.

- **The three craft skills link to no toolset**, so they are registered
  whatever tools are on: each is a procedure an agent follows with or without
  the package's tools.
- **A skill names a tool by its ID, and says what to do where the tool is
  missing**: which steps to skip and what then goes unchecked. `webui-page`
  says so for the tools that save, which `read_only` takes away.
- **A description is in English and holds the Japanese phrases a request
  uses**; bodies and references are in English. A harness matches a skill to
  a request by its description, and requests come in both languages.
- **No skill names a harness, a consumer, a subagent, a question tool, a
  machine path or an image provider.** It says what a step needs (ask the
  person, look at the rendered page, generate an image with whatever the
  person has), and each harness supplies its own. A test reads every file of
  the skills for such names.
- **A skill holds no taste either.** It follows the order of authority in
  "Neutral by default", and states a preference only inside the style
  profile, marked as one.
- **What is taken from elsewhere is credited where it is used.** A name or a
  pattern from someone else's catalogue is credited in the reference that
  uses it, in a section of sources at its end, in the same change that adds
  it: what was taken, from where, with a link. The credit then travels with
  the skill's folder to a harness that installs the folder alone. Every
  description and example is the package's own, written for it.
- **A build the motion skill gives was run in a browser before it shipped.**
  A build is a claim about how browsers behave, and reading one does not
  show that it holds. Each entry has a demo among the repository's fixtures,
  and `pnpm run check:motion` loads the demos in the pinned browser and holds
  each to what a script can tell: its trigger sets a motion off, nothing
  travels under reduced motion, and its content is there with scripts off.
  Whether a motion looks like its entry stays a person's to see. The check is
  outside `pnpm test`, as the other checks in the real browser are, and the
  demos are no part of what the package ships.
- **A skill that has a browser started says what holds that browser.** The
  rules of loading are written of a tool: the one loader, `page_hosts`, a
  fresh context for every call. The capture skill has a script of a person's
  own start a browser, and no loader holds it. The skill says so, and what
  stands in their place: a process and a profile of its own, never a browser
  that is already running, and no page but those the person approved, with a
  ledger of every request to show it. The engine's browser may be the one
  such a script starts, and `engine status` says where it is.
- **The procedure the capture skill gives was run before it shipped, and
  what one build did is marked.** `pnpm run check:capture` records a page as
  the skill says, in the pinned browser. An observation that belongs to one
  build of a browser or of ffmpeg, or to one system, begins with
  `**Measured**` and names the build and the system in parentheses: the
  skill tells its reader to probe such a line again before relying on it
  elsewhere. A test holds every such line to that form, every command the
  skill gives for the file to the arguments the check runs, and every call
  of the DevTools protocol the skill names to one the check makes or one the
  test lists as measured and not run.
- **Every link and anchor in a skill resolves**, and a test checks it: a
  reference an agent is sent to and cannot find costs it the step. A relative
  link stays inside the skill's own folder, since a harness may install that
  folder alone; another skill is named, never linked.

## Toolsets

| Toolset  | Tools                                                                    | On by default |
| -------- | ------------------------------------------------------------------------ | ------------- |
| `page`   | `webui_page_read`, `webui_screenshot_create`, `webui_screenshot_compare` | yes           |
| `image`  | `webui_image_read`                                                       | yes           |
| `grants` | the starter's                                                            | no            |

- **The cut is what a caller can be given**: page checks without image
  measurements, and the reverse. The page toolset's reads and writes are not
  cut apart, since `read_only` already leaves the check and takes the two
  tools that save.
- **Both are on by default.** Neither does what a person would not expect of
  a page checker, and the two writes put files only under the output
  directory.
