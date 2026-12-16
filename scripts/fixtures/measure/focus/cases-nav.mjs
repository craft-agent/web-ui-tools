/** Navigation: menus, skip links, breadcrumbs and pagination. */
export const CASES = [
  {
    name: "nav-links-outline-removed",
    about: "Navigation links whose outline is removed, with nothing in its place",
    css: `body{font:16px system-ui;margin:16px} nav a{color:#036;margin-right:14px} nav a:focus{outline:none}`,
    body: `<nav><a id="home" href="#">Home</a><a id="docs" href="#docs">Docs</a><a id="pricing" href="#pricing">Pricing</a><a id="contact" href="#contact">Contact</a></nav>`,
    stops: [
      { id: "home", shows: false, why: "outline: none on a:focus and no other change" },
      { id: "docs", shows: false, why: "outline: none on a:focus and no other change" },
      { id: "pricing", shows: false, why: "outline: none on a:focus and no other change" },
      { id: "contact", shows: false, why: "outline: none on a:focus and no other change" },
    ],
  },
  {
    name: "nav-underline-on-focus",
    about: "Menu links that swap the outline for an underline, except a call-to-action link",
    css: `body{font:16px system-ui;margin:16px} nav a{text-decoration:none;color:#222;padding:8px} nav a:focus{outline:none;text-decoration:underline} nav a.cta{background:#e8f0fe} nav a.cta:focus{text-decoration:none}`,
    body: `<nav><a id="shop" href="#shop">Shop</a><a id="journal" href="#journal">Journal</a><a id="about" href="#about">About</a><a id="help" href="#help">Help</a><a id="signup" class="cta" href="#signup">Sign up</a></nav>`,
    stops: [
      { id: "shop", shows: true, why: "underline appears on focus" },
      { id: "journal", shows: true, why: "underline appears on focus" },
      { id: "about", shows: true, why: "underline appears on focus" },
      { id: "help", shows: true, why: "underline appears on focus" },
      { id: "signup", shows: false, why: "the more specific rule cancels the underline; outline is none" },
    ],
  },
  {
    name: "nav-dark-bar-same-colour-outline",
    about: "A dark navigation bar where the focus outline has the colour of the bar",
    css: `body{font:16px system-ui;margin:0} nav{background:#1a1a1a;padding:8px} nav a{display:inline-block;color:#ddd;padding:10px 14px;text-decoration:none} nav a:focus{outline:2px solid #1a1a1a} nav a.alt:focus{outline:2px solid #fff}`,
    body: `<nav><a id="overview" href="#overview">Overview</a><a id="reports" href="#reports">Reports</a><a id="team" href="#team">Team</a><a id="settings" class="alt" href="#settings">Settings</a></nav>`,
    stops: [
      { id: "overview", shows: false, why: "outline has the same colour as the bar behind it" },
      { id: "reports", shows: false, why: "outline has the same colour as the bar behind it" },
      { id: "team", shows: false, why: "outline has the same colour as the bar behind it" },
      { id: "settings", shows: true, why: "white outline on the dark bar" },
    ],
  },
  {
    name: "nav-skip-links",
    about: "Skip links hidden off screen, one of which comes into view on focus",
    css: `body{font:16px system-ui;margin:16px} .skip{position:absolute;left:-9999px;top:0} .skip.main:focus{left:8px;top:8px;background:#ff0;color:#000;padding:6px 10px} nav a{margin-right:12px}`,
    body: `<a id="skip-main" class="skip main" href="#content">Skip to content</a><a id="skip-search" class="skip" href="#search">Skip to search</a><nav><a id="home" href="#">Home</a><a id="blog" href="#blog">Blog</a></nav><main id="content"><p>Welcome to the site.</p></main>`,
    stops: [
      { id: "skip-main", shows: true, why: "moves into view with a yellow background" },
      { id: "skip-search", shows: false, why: "stays off screen, so nothing visible marks it" },
      { id: "home", shows: true, why: "keeps the browser's own ring" },
      { id: "blog", shows: true, why: "keeps the browser's own ring" },
    ],
  },
  {
    name: "nav-breadcrumbs-and-pages",
    about: "Breadcrumbs with no focus style next to pagination links that fill with colour",
    css: `body{font:16px system-ui;margin:16px} .crumbs a{color:#036;outline:0} .pages{margin-top:16px} .pages a{padding:4px 10px;text-decoration:none;color:#036;outline:0} .pages a:focus{background:#036;color:#fff}`,
    body: `<div class="crumbs"><a id="crumb-home" href="#">Home</a> / <a id="crumb-shop" href="#shop">Shop</a> / Shoes</div><div class="pages"><a id="page-1" href="#p1">1</a><a id="page-2" href="#p2">2</a><a id="page-next" href="#p3">Next</a></div>`,
    stops: [
      { id: "crumb-home", shows: false, why: "outline: 0 and nothing else changes" },
      { id: "crumb-shop", shows: false, why: "outline: 0 and nothing else changes" },
      { id: "page-1", shows: true, why: "background fills with dark blue and text turns white" },
      { id: "page-2", shows: true, why: "background fills with dark blue and text turns white" },
      { id: "page-next", shows: true, why: "background fills with dark blue and text turns white" },
    ],
  },
]
