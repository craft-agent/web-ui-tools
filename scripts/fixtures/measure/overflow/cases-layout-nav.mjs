/** Page layout and navigation: fixed minimums, grids, rows of cards, menus and viewport units. */
export const CASES = [
  {
    name: "app-min-width-1600",
    about: "A dashboard with a minimum width of 1600px",
    css: `#app{min-width:1600px;background:#f0f4f8;padding:12px}`,
    body: `<main id="app"><h1>Operations dashboard</h1><p>Orders today: 1,284. Open tickets: 37.</p></main>`,
    desktop: "scrolls",
    phone: "scrolls",
    cause: "app",
    why: "the main area is at least 1600px wide, wider than both the 1440 window and the 375 screen",
  },
  {
    name: "top-menu-no-wrap",
    about: "A top menu of eight links that stay on one line",
    css: `#menu{display:flex;gap:20px;list-style:none;margin:0;padding:0;white-space:nowrap}`,
    body: `<nav id="topnav"><ul id="menu"><li>Home<li>Products<li>Pricing<li>Docs<li>Blog<li>Careers<li>Support<li>Contact</ul></nav>
<h1>Welcome</h1><p>Everything you need to run your shop.</p>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "topnav",
    why: "the links total about 700px with their gaps and cannot wrap, so the menu is wider than 375",
  },
  {
    name: "gallery-four-fixed-columns",
    about: "A photo grid with four columns of 200px",
    css: `.gallery{display:grid;grid-template-columns:repeat(4,200px);gap:12px} .gallery div{height:120px;background:#bcd}`,
    body: `<h1>Gallery</h1>
<div class="gallery" id="gallery"><div>1</div><div>2</div><div>3</div><div>4</div><div>5</div><div>6</div></div>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "gallery",
    why: "four fixed columns need 836px, so the grid is wider than the phone screen",
  },
  {
    name: "gallery-auto-fit-columns",
    about: "A photo grid whose columns fill the width and never go under 200px",
    css: `.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px} .gallery div{height:120px;background:#bcd}`,
    body: `<h1>Gallery</h1>
<div class="gallery" id="gallery"><div>1</div><div>2</div><div>3</div><div>4</div><div>5</div><div>6</div></div>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "min(100%,200px) caps the minimum at the box width, so the columns drop to one on a phone and spread on a desktop",
  },
  {
    name: "cards-row-no-shrink",
    about: "A row of four cards that cannot shrink or wrap",
    css: `.row{display:flex;gap:12px} .card{flex:0 0 220px;border:1px solid #ccc;padding:8px}`,
    body: `<h1>Featured</h1>
<div class="row" id="featured"><div class="card">Tent</div><div class="card">Stove</div><div class="card">Boots</div><div class="card">Pack</div></div>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "featured",
    why: "four cards of 220px (plus padding and gaps) need over 900px and flex-wrap is off, so the row passes 375",
  },
  {
    name: "chips-own-scroller",
    about: "A strip of category chips that scrolls sideways by itself",
    css: `.chips{display:flex;gap:8px;overflow-x:auto} .chips a{flex:none;border:1px solid #999;border-radius:16px;padding:4px 12px}`,
    body: `<h1>Browse</h1>
<div class="chips" id="categories"><a>Cameras</a><a>Laptops</a><a>Headphones</a><a>Phones</a><a>Tablets</a><a>Watches</a><a>Speakers</a></div>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "the chips are wider than 359px but sit in an overflow-x:auto strip, so only the strip moves",
  },
  {
    name: "wide-menu-hidden-on-phone",
    about: "A 900px wide desktop menu that a media query removes on small screens",
    css: `#wide-nav{display:flex;gap:40px;width:900px} @media (max-width:600px){#wide-nav{display:none}}`,
    body: `<nav id="wide-nav"><a>Shop</a><a>Journal</a><a>About</a><a>Stores</a></nav>
<h1>Autumn collection</h1><p>Warm layers for cold mornings.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "on the phone the menu is display:none and takes no space; on the desktop it is 900px, less than 1440",
  },
  {
    name: "banner-100vw-with-margin",
    about: "A banner set to 100vw wide on a page that keeps the default body margin",
    css: `.banner{width:100vw;background:#fde;padding:12px 0}`,
    body: `<div class="banner" id="banner">Free delivery on orders over $50</div>
<h1>Spring sale</h1><p>Up to 40% off garden tools.</p>`,
    desktop: "scrolls",
    phone: "scrolls",
    cause: "banner",
    why: "the banner is as wide as the screen but starts 8px in because of the body margin, so it ends 8px past the edge at both sizes",
  },
  {
    name: "banner-100vw-no-margin",
    about: "A banner set to 100vw wide on a page with no body margin",
    css: `body{margin:0} .banner{width:100vw;background:#fde;padding:12px 0;text-align:center}`,
    body: `<div class="banner" id="banner">Free delivery on orders over $50</div>
<h1>Spring sale</h1><p>Up to 40% off garden tools.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "the page is short with no vertical scrollbar, so 100vw equals the page width and the banner just fills it",
  },
]
