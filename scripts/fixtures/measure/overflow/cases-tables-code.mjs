/** Tables, code blocks and docs layouts: wide data that is or is not given its own scroller. */
export const CASES = [
  {
    name: "pricing-table-fixed-width",
    about: "A pricing table with a fixed width and no scroller around it",
    css: `table{width:720px;border-collapse:collapse} th,td{border:1px solid #ccc;padding:8px;text-align:left}`,
    body: `<h1>Pricing</h1>
<p>Pick the plan that fits your team.</p>
<table id="plans"><tr><th>Plan<th>Seats<th>Storage<th>Price</tr>
<tr><td>Starter<td>3<td>10 GB<td>$9</tr><tr><td>Team<td>20<td>200 GB<td>$49</tr></table>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "plans",
    why: "the table is 720px wide and nothing wraps it, so at 375 the page is as wide as the table",
  },
  {
    name: "table-in-own-scroller",
    about: "The same kind of wide table, inside a box that scrolls sideways by itself",
    css: `.scroll{overflow-x:auto} table{width:720px;border-collapse:collapse} th,td{border:1px solid #ccc;padding:8px}`,
    body: `<h1>Release history</h1>
<div class="scroll" id="history"><table><tr><th>Version<th>Date<th>Author<th>Notes</tr>
<tr><td>2.4.0<td>2026-03-02<td>R. Alvarez<td>Faster search</tr><tr><td>2.3.1<td>2026-01-19<td>M. Chen<td>Fixes</tr></table></div>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "the 720px table lives in an overflow-x:auto box, so only that box moves; the page stays 375 wide",
  },
  {
    name: "pre-long-line-unwrapped",
    about: "A code sample with one long line and nothing to scroll it",
    css: `pre{font:14px/1.4 monospace;background:#f4f4f4;padding:8px}`,
    body: `<h1>Create a project</h1>
<p>Run this from your terminal:</p>
<pre id="snippet">curl --request POST --header "Content-Type: application/json" --data '{"name":"demo","plan":"team","seats":12}' /v1/projects</pre>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "snippet",
    why: "the pre keeps its line unbroken (about 1000px of monospace) and has overflow visible, so the page gets wider on a phone",
  },
  {
    name: "pre-own-scroller",
    about: "The same long code line in a block that scrolls by itself",
    css: `pre{font:14px/1.4 monospace;background:#f4f4f4;padding:8px;overflow-x:auto}`,
    body: `<h1>Create a project</h1>
<p>Run this from your terminal:</p>
<pre id="snippet">curl --request POST --header "Content-Type: application/json" --data '{"name":"demo","plan":"team","seats":12}' /v1/projects</pre>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "overflow-x:auto makes the pre the scroller; the long line moves inside it and the page stays 375 wide",
  },
  {
    name: "table-fixed-layout-wrapping",
    about: "A full-width table with fixed layout whose cells break long words",
    css: `table{width:100%;table-layout:fixed;border-collapse:collapse} th,td{border:1px solid #ccc;padding:4px;overflow-wrap:anywhere}`,
    body: `<h1>HTTP headers</h1>
<table id="headers"><tr><th>Name<th>Example<th>Purpose</tr>
<tr><td>Authorization<td>Bearer abcdefghijklmnopqrstuvwxyz<td>Identifies the caller</tr>
<tr><td>Accept-Language<td>en-GB,en;q=0.9<td>Preferred languages</tr></table>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "table-layout:fixed keeps the table at 100% and overflow-wrap:anywhere lets the long words break, so nothing sticks out",
  },
  {
    name: "card-clips-wide-table",
    about: "A card with hidden overflow around a wide table, so the table is cut off",
    css: `.card{overflow:hidden;border:1px solid #ccc;border-radius:6px} table{width:700px;border-collapse:collapse} td,th{padding:8px;border-bottom:1px solid #ddd}`,
    body: `<h1>Usage this month</h1>
<div class="card" id="usage"><table><tr><th>Project<th>Requests<th>Errors<th>Latency<th>Cost</tr>
<tr><td>Website<td>120,400<td>12<td>84 ms<td>$18</tr></table></div>`,
    desktop: "fits",
    phone: "cut",
    cause: "usage",
    why: "the 700px table sits in a box that is 359px wide and clips it, so the right columns are lost and the page cannot move",
  },
  {
    name: "docs-flex-pre-min-content",
    about: "A docs layout with a sidebar and a content column holding a long code line, without min-width 0",
    css: `.docs{display:flex;gap:16px} aside{flex:none;width:200px;background:#eee} main{flex:1} pre{overflow:auto;font:14px monospace;background:#f4f4f4}`,
    body: `<div class="docs" id="docs"><aside><b>Guide</b><br>Intro<br>Install</aside>
<main><h1>Install</h1><pre>npm install --save-dev example-toolkit example-toolkit-plugin-extras example-toolkit-reporter-html</pre></main></div>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "docs",
    why: "a flex item cannot shrink below its content, and the pre's unbroken line (about 800px) counts as that content even with overflow:auto, so the column grows past 375",
  },
  {
    name: "docs-flex-pre-min-width-zero",
    about: "The same docs layout, with min-width 0 on the content column",
    css: `.docs{display:flex;gap:16px} aside{flex:none;width:200px;background:#eee} main{flex:1;min-width:0} pre{overflow:auto;font:14px monospace;background:#f4f4f4}`,
    body: `<div class="docs" id="docs"><aside><b>Guide</b><br>Intro<br>Install</aside>
<main><h1>Install</h1><pre>npm install --save-dev example-toolkit example-toolkit-plugin-extras example-toolkit-reporter-html</pre></main></div>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "min-width:0 lets the column shrink to what is left of 359px, and the pre scrolls inside it",
  },
]
