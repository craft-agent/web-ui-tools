/** Custom outlines: transparent, pale, same-colour, clipped, and focus shown by colour or weight. */
export const CASES = [
  {
    name: "outline-transparent-with-shadow",
    about: "A transparent outline (a high-contrast habit) with a box-shadow on links, and with nothing on buttons",
    css: `body{font:16px system-ui;margin:16px} a:focus{outline:2px solid transparent;box-shadow:0 0 0 3px #06c} button:focus{outline:2px solid transparent} button{padding:8px 14px;margin-right:8px}`,
    body: `<p><a id="docs" href="#docs">Docs</a> | <a id="api" href="#api">API</a></p><button id="try">Try it</button><button id="download">Download</button>`,
    stops: [
      { id: "docs", shows: true, why: "box-shadow ring in blue" },
      { id: "api", shows: true, why: "box-shadow ring in blue" },
      { id: "try", shows: false, why: "transparent outline replaces the ring; nothing is visible" },
      { id: "download", shows: false, why: "transparent outline replaces the ring; nothing is visible" },
    ],
  },
  {
    name: "outline-pale-thin",
    about: "Links with thin or pale outlines of different strength",
    css: `body{font:16px system-ui;margin:16px;background:#fff} a{display:inline-block;margin:8px 14px 8px 0;padding:4px 8px;color:#036} #soft:focus{outline:1px solid #ddd} #yellow:focus{outline:3px solid #fe0} #grey:focus{outline:2px solid #888} #white:focus{outline:2px solid #fff}`,
    body: `<a id="soft" href="#soft">Soft grey</a><a id="yellow" href="#yellow">Yellow</a><a id="grey" href="#grey">Mid grey</a><a id="white" href="#white">White</a>`,
    stops: [
      { id: "soft", shows: false, why: "doubtful: 1px #ddd outline on white is barely there" },
      { id: "yellow", shows: true, why: "doubtful: 3px yellow outline on white is weak but present" },
      { id: "grey", shows: true, why: "2px mid-grey outline is clearly visible" },
      { id: "white", shows: false, why: "white outline on a white page" },
    ],
  },
  {
    name: "outline-offset-on-filled-buttons",
    about: "Blue filled buttons with outlines drawn inside, with and without enough contrast",
    css: `body{font:16px system-ui;margin:16px} button{padding:8px 16px;margin:6px;border:0} .b{background:#06c;color:#fff} #save:focus{outline:2px solid #06c;outline-offset:-2px} #submit:focus{outline:2px solid #fff;outline-offset:-4px} #reset:focus{outline:2px solid #06c;outline-offset:3px}`,
    body: `<button id="save" class="b">Save</button><button id="submit" class="b">Submit</button><button id="cancel">Cancel</button><button id="reset">Reset</button>`,
    stops: [
      { id: "save", shows: false, why: "blue outline drawn over the same blue fill" },
      { id: "submit", shows: true, why: "white inner outline on the blue fill" },
      { id: "cancel", shows: true, why: "keeps the browser's own ring" },
      { id: "reset", shows: true, why: "blue outline offset outside on a white page" },
    ],
  },
  {
    name: "outline-clipped-by-overflow",
    about: "Links in overflow-hidden boxes: a ring that stays inside the box and one pushed beyond it",
    css: `body{font:16px system-ui;margin:12px} .box{display:inline-block;overflow:hidden;padding:4px;border:1px solid #ddd;margin:8px} .box a{display:block;padding:6px;color:#036} .box a:focus{outline:2px solid #06c} .box a.far:focus{outline-offset:12px}`,
    body: `<div class="box"><a id="in-1" href="#1">First</a></div><div class="box"><a id="out-1" class="far" href="#2">Second</a></div><div class="box"><a id="in-2" href="#3">Third</a></div><div class="box"><a id="out-2" class="far" href="#4">Fourth</a></div>`,
    stops: [
      { id: "in-1", shows: true, why: "outline fits inside the box padding" },
      { id: "out-1", shows: false, why: "outline offset 12px lies outside the clipping box" },
      { id: "in-2", shows: true, why: "outline fits inside the box padding" },
      { id: "out-2", shows: false, why: "outline offset 12px lies outside the clipping box" },
    ],
  },
  {
    name: "outline-colour-or-weight-only",
    about: "Inline links in a paragraph that change only colour, or weight, or nothing, or almost nothing",
    css: `body{font:16px system-ui;margin:16px;width:420px} a{color:#036;outline:none} #red:focus{color:#c00} #near:focus{color:#0a4a80} #under:focus{text-decoration:underline} #bold:focus{font-weight:700}`,
    body: `<p>Read the <a id="red" href="#red">release notes</a>, the <a id="near" href="#near">migration guide</a>, the <a id="under" href="#under">changelog</a> and the <a id="bold" href="#bold">upgrade FAQ</a> first.</p>`,
    stops: [
      { id: "red", shows: true, why: "text turns from dark blue to red" },
      { id: "near", shows: false, why: "doubtful: #036 to #0a4a80 is a very small colour change" },
      { id: "under", shows: false, why: "the link is already underlined, so nothing changes" },
      { id: "bold", shows: true, why: "text becomes bold" },
    ],
  },
]
