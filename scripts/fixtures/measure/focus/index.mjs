import { CASES as nav } from "./cases-nav.mjs"
import { CASES as buttons } from "./cases-buttons.mjs"
import { CASES as forms } from "./cases-forms.mjs"
import { CASES as widgets } from "./cases-widgets.mjs"
import { CASES as content } from "./cases-content.mjs"
import { CASES as resets } from "./cases-resets.mjs"
import { CASES as outlines } from "./cases-outlines.mjs"
import { CASES as misc } from "./cases-misc.mjs"

/** Every written case, in a fixed order. */
export const FOCUS_CASES = [...nav, ...buttons, ...forms, ...widgets, ...content, ...resets, ...outlines, ...misc]

/** The whole page of a case, as it is served. */
export function pageOf(one) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${one.about}</title>
<style>${one.css}</style>
</head>
<body>
${one.body}
${one.script ? `<script>${one.script}</script>` : ""}
</body>
</html>
`
}
