/** Stylesheet resets and selector mistakes around :focus and :focus-visible. */
export const CASES = [
  {
    name: "reset-star-focus-outline-zero",
    about: "A pasted starter stylesheet that sets outline: 0 on everything focused",
    css: `*,*::before,*::after{box-sizing:border-box} *:focus{outline:0} body{font:16px system-ui;margin:16px} .tab{display:inline-block;padding:6px 12px;border:1px solid #ccc}`,
    body: `<a id="logo" href="#">Acme</a> <button id="subscribe">Subscribe</button> <div id="tab-one" class="tab" tabindex="0" role="button">Overview</div> <a id="terms" href="#terms">Terms</a>`,
    stops: [
      { id: "logo", shows: false, why: "global *:focus outline: 0, no other change" },
      { id: "subscribe", shows: false, why: "global *:focus outline: 0, no other change" },
      { id: "tab-one", shows: false, why: "global *:focus outline: 0, no other change" },
      { id: "terms", shows: false, why: "global *:focus outline: 0, no other change" },
    ],
  },
  {
    name: "reset-focus-visible-restored",
    about: "A reset removes outlines, then :focus-visible restores a blue one; a tabindex rule is more specific",
    css: `body{font:16px system-ui;margin:16px} :focus{outline:none} :focus-visible{outline:2px solid #06c;outline-offset:2px} [tabindex]:focus{outline:none} .box{display:inline-block;padding:8px;border:1px solid #ccc}`,
    body: `<p><a id="home" href="#">Home</a> <button id="buy">Buy</button> <label><input id="agree" type="checkbox"> I agree</label></p><details><summary id="more">More details</summary><p>Extra information.</p></details><p><span id="panel" class="box" tabindex="0" role="button">Open panel</span></p>`,
    stops: [
      { id: "home", shows: true, why: "blue outline from :focus-visible" },
      { id: "buy", shows: true, why: "blue outline from :focus-visible" },
      { id: "agree", shows: true, why: "blue outline from :focus-visible" },
      { id: "more", shows: true, why: "blue outline from :focus-visible" },
      {
        id: "panel",
        shows: false,
        why: "[tabindex]:focus is more specific than :focus-visible and removes the outline",
      },
    ],
  },
  {
    name: "reset-focus-visible-before-focus",
    about: "A :focus rule written after :focus-visible cancels it for everything but links",
    css: `body{font:16px system-ui;margin:16px} :focus-visible{outline:2px solid #06c} :focus{outline:none} a:focus-visible{outline:2px solid #06c}`,
    body: `<p><a id="docs" href="#docs">Docs</a> <button id="run">Run</button> <a id="source" href="#source">Source</a> <label><input id="verbose" type="checkbox"> Verbose</label></p>`,
    stops: [
      { id: "docs", shows: true, why: "a:focus-visible is more specific than :focus" },
      { id: "run", shows: false, why: "later :focus rule wins over :focus-visible at equal specificity" },
      { id: "source", shows: true, why: "a:focus-visible is more specific than :focus" },
      { id: "verbose", shows: false, why: "later :focus rule wins over :focus-visible at equal specificity" },
    ],
  },
  {
    name: "selector-not-focus-visible",
    about:
      "Buttons that hide the ring only when it is not :focus-visible, next to menu links with a plain outline reset",
    css: `body{font:16px system-ui;margin:16px} button:focus:not(:focus-visible){outline:none} .menu a{margin-right:12px;color:#036} .menu a:focus{outline:none}`,
    body: `<p><button id="open">Open</button> <button id="rename">Rename</button></p><div class="menu"><a id="m-profile" href="#profile">Profile</a><a id="m-billing" href="#billing">Billing</a></div><p><button id="logout">Log out</button></p>`,
    stops: [
      { id: "open", shows: true, why: "keyboard focus matches :focus-visible, so the ring stays" },
      { id: "rename", shows: true, why: "keyboard focus matches :focus-visible, so the ring stays" },
      { id: "m-profile", shows: false, why: "a:focus outline none with no other change" },
      { id: "m-billing", shows: false, why: "a:focus outline none with no other change" },
      { id: "logout", shows: true, why: "keyboard focus matches :focus-visible, so the ring stays" },
    ],
  },
  {
    name: "selector-toolbar-focus-within",
    about: "An editor toolbar outlined as a whole while one button has focus, and a button outside it with nothing",
    css: `body{font:16px system-ui;margin:16px} .bar{display:inline-block;padding:4px;border:1px solid #ccc} button{outline:none;padding:6px 10px;margin:0 2px} .bar:focus-within{outline:2px solid #06c}`,
    body: `<div class="bar"><button id="bold"><b>B</b></button><button id="italic"><i>I</i></button><button id="link">Link</button></div> <button id="clear">Clear</button>`,
    stops: [
      { id: "bold", shows: true, why: "doubtful: the whole toolbar is outlined, not the button itself" },
      { id: "italic", shows: true, why: "doubtful: the whole toolbar is outlined, not the button itself" },
      { id: "link", shows: true, why: "doubtful: the whole toolbar is outlined, not the button itself" },
      { id: "clear", shows: false, why: "outside the toolbar, outline none and no other change" },
    ],
  },
]
