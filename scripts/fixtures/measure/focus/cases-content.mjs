/** Content blocks: cards, sidebars, tables and footers. */
export const CASES = [
  {
    name: "cards-link-cards-clipped",
    about: "Link cards with the default ring, one of them inside a box that clips overflow",
    css: `body{font:16px system-ui;margin:16px;width:260px} .card{display:block;padding:14px;border:1px solid #ccc;border-radius:8px;margin-bottom:10px;color:#222;text-decoration:none} .clip{overflow:hidden;background:#eef}  .clip a{display:block;padding:14px;color:#222}`,
    body: `<a id="card-a" class="card" href="#a">Trail running guide</a><a id="card-b" class="card" href="#b">Packing checklist</a><a id="card-c" class="card" href="#c">Weather and gear</a><div class="clip"><a id="card-d" href="#d">Race calendar</a></div>`,
    stops: [
      { id: "card-a", shows: true, why: "keeps the browser's own ring" },
      { id: "card-b", shows: true, why: "keeps the browser's own ring" },
      { id: "card-c", shows: true, why: "keeps the browser's own ring" },
      { id: "card-d", shows: false, why: "doubtful: the ring sits outside the link and the parent clips it" },
    ],
  },
  {
    name: "cards-hover-styles-only",
    about: "Article cards that react to hover only, with one featured card using focus-within",
    css: `body{font:16px system-ui;margin:16px;width:300px} .card{border:1px solid #ccc;padding:12px;margin:8px 0;border-radius:8px} .card:hover{box-shadow:0 2px 8px rgba(0,0,0,.25)} .card a{outline:none;color:#036} .card.featured:focus-within{border-color:#c40;box-shadow:0 2px 8px rgba(0,0,0,.35)}`,
    body: `<div class="card"><a id="read-1" href="#1">Why we moved to Rust</a></div><div class="card"><a id="read-2" href="#2">Notes on caching</a></div><div class="card"><a id="read-3" href="#3">Release 4.2 is out</a></div><div class="card featured"><a id="read-4" href="#4">Editor's pick: queues</a></div>`,
    stops: [
      { id: "read-1", shows: false, why: "card style is hover-only; link outline is none" },
      { id: "read-2", shows: false, why: "card style is hover-only; link outline is none" },
      { id: "read-3", shows: false, why: "card style is hover-only; link outline is none" },
      { id: "read-4", shows: true, why: "card border and shadow change on focus-within" },
    ],
  },
  {
    name: "list-sidebar-categories",
    about: "A category sidebar where focus fills the link, except the current page link",
    css: `body{font:16px system-ui;margin:16px} .side{width:180px} .side a{display:block;padding:6px 10px;text-decoration:none;color:#036;outline:none} .side a:focus{background:#036;color:#fff} .side a.cur{background:#036;color:#fff}`,
    body: `<div class="side"><a id="cat-books" href="#books">Books</a><a id="cat-music" href="#music">Music</a><a id="cat-games" href="#games">Games</a><a id="cat-current" class="cur" href="#cur" aria-current="page">Toys</a></div>`,
    stops: [
      { id: "cat-books", shows: true, why: "link fills dark blue with white text" },
      { id: "cat-music", shows: true, why: "link fills dark blue with white text" },
      { id: "cat-games", shows: true, why: "link fills dark blue with white text" },
      { id: "cat-current", shows: false, why: "current link already has the focus colours" },
    ],
  },
  {
    name: "table-row-actions",
    about: "A data table with sort buttons and row links, the delete links have no outline",
    css: `body{font:16px system-ui;margin:16px} table{border-collapse:collapse} th,td{border:1px solid #ccc;padding:6px 12px} th button{font:inherit;font-weight:bold;background:none;border:0} td a{color:#036} td a.del{color:#a00;outline:0}`,
    body: `<table><tr><th><button id="sort-name">Name</button></th><th>Role</th><th>Actions</th></tr><tr><td>Ada</td><td>Admin</td><td><a id="edit-1" href="#e1">Edit</a> <a id="del-1" class="del" href="#d1">Delete</a></td></tr><tr><td>Lin</td><td>Editor</td><td><a id="edit-2" href="#e2">Edit</a> <a id="del-2" class="del" href="#d2">Delete</a></td></tr></table>`,
    stops: [
      { id: "sort-name", shows: true, why: "header button keeps the browser's own ring" },
      { id: "edit-1", shows: true, why: "keeps the browser's own ring" },
      { id: "del-1", shows: false, why: "outline: 0 and no other style" },
      { id: "edit-2", shows: true, why: "keeps the browser's own ring" },
      { id: "del-2", shows: false, why: "outline: 0 and no other style" },
    ],
  },
  {
    name: "footer-dark-weak-outlines",
    about: "A dark footer with links that keep the ring, and links whose outline is as dark as the footer",
    css: `body{font:16px system-ui;margin:0} footer{background:#222;padding:20px} footer a{color:#bbb;margin-right:16px} footer a.legal:focus{outline:2px solid #222} footer a.fine:focus{outline:1px solid #333}`,
    body: `<footer><a id="about" href="#about">About</a><a id="careers" href="#careers">Careers</a><a id="privacy" class="legal" href="#privacy">Privacy</a><a id="terms" class="fine" href="#terms">Terms</a></footer>`,
    stops: [
      { id: "about", shows: true, why: "keeps the browser's own ring, visible on dark" },
      { id: "careers", shows: true, why: "keeps the browser's own ring, visible on dark" },
      { id: "privacy", shows: false, why: "outline has exactly the footer colour" },
      { id: "terms", shows: false, why: "doubtful: 1px #333 outline on #222 is almost invisible" },
    ],
  },
]
