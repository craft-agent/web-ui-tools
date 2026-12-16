/** Buttons: styled, ringed, reset and icon-only. */
export const CASES = [
  {
    name: "buttons-default-ring",
    about: "Styled buttons and a link that keep the browser's own focus ring",
    css: `body{font:16px system-ui;margin:16px} button{padding:8px 14px;border-radius:6px;border:1px solid #888;background:#f3f3f3;margin-right:8px} a.help{color:#036}`,
    body: `<button id="save">Save</button><button id="cancel">Cancel</button><button id="delete">Delete</button><a id="help" class="help" href="#help">Help</a>`,
    stops: [
      { id: "save", shows: true, why: "keeps the browser's own ring" },
      { id: "cancel", shows: true, why: "keeps the browser's own ring" },
      { id: "delete", shows: true, why: "keeps the browser's own ring" },
      { id: "help", shows: true, why: "keeps the browser's own ring" },
    ],
  },
  {
    name: "buttons-border-colour-on-focus",
    about: "Outlined buttons that trade the outline for a border colour; ghost buttons have no border change",
    css: `body{font:16px system-ui;margin:16px} button{border:2px solid #bbb;background:#fff;padding:8px 14px;outline:none;margin-right:8px} button:focus{border-color:#06c} button.ghost{border-color:transparent} button.ghost:focus{border-color:transparent}`,
    body: `<button id="buy">Buy now</button><button id="wishlist">Add to wishlist</button><button id="share" class="ghost">Share</button><button id="more" class="ghost">More</button>`,
    stops: [
      { id: "buy", shows: true, why: "border turns blue" },
      { id: "wishlist", shows: true, why: "border turns blue" },
      { id: "share", shows: false, why: "outline none; the ghost rule keeps the border transparent" },
      { id: "more", shows: false, why: "outline none; the ghost rule keeps the border transparent" },
    ],
  },
  {
    name: "buttons-box-shadow-ring",
    about: "Buttons that replace the outline with a box-shadow halo, one of them almost white",
    css: `body{font:16px system-ui;margin:16px;background:#fff} button{padding:8px 14px;border:1px solid #888;border-radius:6px;background:#eee;margin-right:10px;outline:none} button:focus{box-shadow:0 0 0 3px rgba(0,100,255,.55)} button.quiet:focus{box-shadow:0 0 0 3px #f6f6f6}`,
    body: `<button id="primary">Continue</button><button id="secondary">Back</button><button id="tertiary">Skip</button><button id="quiet" class="quiet">Later</button>`,
    stops: [
      { id: "primary", shows: true, why: "blue halo from box-shadow" },
      { id: "secondary", shows: true, why: "blue halo from box-shadow" },
      { id: "tertiary", shows: true, why: "blue halo from box-shadow" },
      { id: "quiet", shows: false, why: "doubtful: halo is #f6f6f6 on a white page, nearly invisible" },
    ],
  },
  {
    name: "buttons-focus-visible-and-legacy",
    about: "Buttons with a :focus-visible outline, one older button with an outline reset that wins",
    css: `body{font:16px system-ui;margin:16px} button{padding:8px 14px;margin-right:8px} button:focus-visible{outline:3px solid #e60;outline-offset:2px} .legacy:focus{outline:none}`,
    body: `<button id="add">Add</button><button id="edit">Edit</button><button id="archive">Archive</button><button id="export" class="legacy">Export</button>`,
    stops: [
      { id: "add", shows: true, why: "orange outline from :focus-visible" },
      { id: "edit", shows: true, why: "orange outline from :focus-visible" },
      { id: "archive", shows: true, why: "orange outline from :focus-visible" },
      { id: "export", shows: false, why: ".legacy:focus is more specific and sets outline: none" },
    ],
  },
  {
    name: "buttons-icon-only-svg",
    about: "Toolbar of icon buttons made of inline SVG, most with the outline removed",
    css: `body{font:16px system-ui;margin:16px} .icon{background:none;border:0;padding:6px;outline:none;border-radius:4px} .icon:hover{background:#eee} .icon.on:focus{background:#cde}`,
    body: `<button id="close" class="icon" aria-label="Close"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M4 4l12 12M16 4L4 16" stroke="#333" stroke-width="2"/></svg></button><button id="bell" class="icon" aria-label="Alerts"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M10 3a5 5 0 0 0-5 5v4l-2 3h14l-2-3V8a5 5 0 0 0-5-5z" fill="#333"/></svg></button><button id="star" class="icon on" aria-label="Favourite"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M10 2l2.4 5 5.6.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.6-.8z" fill="#c80"/></svg></button><button id="gear" class="icon" aria-label="Settings"><svg width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="none" stroke="#333" stroke-width="3"/></svg></button>`,
    stops: [
      { id: "close", shows: false, why: "outline none; only hover has a style" },
      { id: "bell", shows: false, why: "outline none; only hover has a style" },
      { id: "star", shows: true, why: "background turns light blue on focus" },
      { id: "gear", shows: false, why: "outline none; only hover has a style" },
    ],
  },
]
