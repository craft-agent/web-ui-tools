/** Shadow trees, image links, hidden actions and a contact form. */
export const CASES = [
  {
    name: "shadow-card-link-reset",
    about: "A web component whose shadow style removes the outline from its link but not from its button",
    css: `body{font:16px system-ui;margin:16px}`,
    body: `<a id="top" href="#top">Top link</a><div id="host"></div><a id="bottom" href="#bottom">Bottom link</a>`,
    script: `const root = document.getElementById('host').attachShadow({ mode: 'open' }); root.innerHTML = '<style>a:focus{outline:none}</style><button id="sh-go">Go</button> <a id="sh-more" href="#more">More</a>'`,
    stops: [
      { id: "top", shows: true, why: "keeps the browser's own ring" },
      { id: "sh-go", shows: true, why: "button inside the shadow tree keeps the ring" },
      { id: "sh-more", shows: false, why: "shadow style sets outline: none on the link" },
      { id: "bottom", shows: true, why: "keeps the browser's own ring" },
    ],
  },
  {
    name: "shadow-buttons-and-checkbox",
    about: "Shadow-tree buttons with a focus-visible halo and a checkbox with no focus style",
    css: `body{font:16px system-ui;margin:16px}`,
    body: `<a id="intro" href="#intro">Intro</a><div id="dialog-host"></div>`,
    script: `const root = document.getElementById('dialog-host').attachShadow({ mode: 'open' }); root.innerHTML = '<style>button{outline:none;padding:6px 12px}button:focus-visible{box-shadow:0 0 0 3px #06c}input{outline:none}</style><button id="a-yes">Yes</button> <button id="a-no">No</button> <label><input id="sh-chk" type="checkbox"> Remember</label>'`,
    stops: [
      { id: "intro", shows: true, why: "keeps the browser's own ring" },
      { id: "a-yes", shows: true, why: "blue halo from :focus-visible box-shadow" },
      { id: "a-no", shows: true, why: "blue halo from :focus-visible box-shadow" },
      { id: "sh-chk", shows: false, why: "checkbox with outline none and no other style" },
    ],
  },
  {
    name: "images-logo-avatar-thumb",
    about: "Image links made of inline SVG: logo with no outline, default avatar, a thumbnail that fades on focus",
    css: `body{font:16px system-ui;margin:16px} a{display:inline-block;margin-right:16px} .logo{outline:none} .thumb{outline:none} .thumb:focus svg{opacity:.45} .banner:focus{outline:none}`,
    body: `<a id="logo" class="logo" href="#"><svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#06c"/></svg></a><a id="avatar" href="#me"><svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="14" r="7" fill="#999"/><rect x="8" y="24" width="24" height="12" rx="6" fill="#999"/></svg></a><a id="thumb" class="thumb" href="#photo"><svg width="60" height="40" viewBox="0 0 60 40"><rect width="60" height="40" fill="#e07a30"/></svg></a><a id="banner" class="banner" href="#sale"><svg width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40" fill="#2a9d5c"/></svg></a>`,
    stops: [
      { id: "logo", shows: false, why: "outline none and the image does not change" },
      { id: "avatar", shows: true, why: "keeps the browser's own ring" },
      { id: "thumb", shows: true, why: "image fades to 45% opacity on focus" },
      { id: "banner", shows: false, why: "a:focus outline none and the image does not change" },
    ],
  },
  {
    name: "actions-revealed-on-focus",
    about: "Comment actions that fade in on focus-within, plus a report button that is always transparent",
    css: `body{font:16px system-ui;margin:16px} .actions{opacity:0} .actions:focus-within{opacity:1} .gone{opacity:0} button{padding:6px 12px;margin-right:6px}`,
    body: `<p>Great write-up, thanks for sharing.</p><div class="actions"><button id="reply">Reply</button><button id="like">Like</button></div><button id="report" class="gone">Report</button><p><a id="next" href="#next">Next comment</a></p>`,
    stops: [
      { id: "reply", shows: true, why: "the actions fade in and the ring is shown" },
      { id: "like", shows: true, why: "the actions fade in and the ring is shown" },
      { id: "report", shows: false, why: "opacity 0 hides the element and its ring" },
      { id: "next", shows: true, why: "keeps the browser's own ring" },
    ],
  },
  {
    name: "form-contact-underline-fields",
    about: "A contact form with underline-style fields, no outline, and a flat submit button",
    css: `body{font:16px system-ui;margin:16px} .f input[type=text],.f textarea{display:block;border:0;border-bottom:2px solid #999;outline:none;width:260px;font:inherit;margin-bottom:12px} .f input[type=checkbox]{outline:none} .f button{outline:none;background:#06c;color:#fff;border:0;padding:8px 16px} .f button:hover{background:#048}`,
    body: `<form class="f"><input id="c-name" type="text" aria-label="Your name"><textarea id="c-msg" rows="3" aria-label="Message"></textarea><label><input id="c-consent" type="checkbox"> I agree to be contacted</label><p><button id="c-send" type="button">Send</button></p></form>`,
    stops: [
      { id: "c-name", shows: true, why: "text cursor is visible although the outline is removed" },
      { id: "c-msg", shows: true, why: "text cursor is visible although the outline is removed" },
      { id: "c-consent", shows: false, why: "checkbox with outline none and no other style" },
      { id: "c-send", shows: false, why: "outline none; only hover changes the colour" },
    ],
  },
]
