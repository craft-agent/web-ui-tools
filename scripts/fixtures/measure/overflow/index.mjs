import { CASES as tablesCode } from "./cases-tables-code.mjs"
import { CASES as textForms } from "./cases-text-forms.mjs"
import { CASES as media } from "./cases-media.mjs"
import { CASES as layoutNav } from "./cases-layout-nav.mjs"
import { CASES as positioned } from "./cases-positioned.mjs"

/** Every written case, in a fixed order. */
export const OVERFLOW_CASES = [...tablesCode, ...textForms, ...media, ...layoutNav, ...positioned]

/** The whole page of a case, as it is served. */
export function pageOf(one) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
${one.meta === false ? "" : '<meta name="viewport" content="width=device-width, initial-scale=1">'}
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
