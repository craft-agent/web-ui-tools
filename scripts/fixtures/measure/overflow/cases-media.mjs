/** Media and embeds: fixed-size images and frames, fluid ones, and a page that skips the viewport tag. */
export const CASES = [
  {
    name: "hero-image-fixed-width",
    about: "An article with a 600px wide inline SVG illustration",
    css: ``,
    body: `<h1>Our new office</h1>
<svg id="hero" width="600" height="240" viewBox="0 0 600 240"><rect width="600" height="240" fill="#9cf"/><circle cx="300" cy="120" r="70" fill="#fc6"/></svg>
<p>We moved to a bigger space last month.</p>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "hero",
    why: "the svg has a fixed width of 600px, more than the 359px that is left, so the page widens",
  },
  {
    name: "image-max-width-fluid",
    about: "The same illustration told to never be wider than its box",
    css: `svg{max-width:100%;height:auto}`,
    body: `<h1>Our new office</h1>
<svg id="hero" width="600" height="240" viewBox="0 0 600 240"><rect width="600" height="240" fill="#9cf"/><circle cx="300" cy="120" r="70" fill="#fc6"/></svg>
<p>We moved to a bigger space last month.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "max-width:100% shrinks the svg to 359px on a phone and leaves it at 600px on a desktop",
  },
  {
    name: "iframe-fixed-width-map",
    about: "A page with a map frame that is 600px wide",
    css: `iframe{border:1px solid #999}`,
    body: `<h1>Find us</h1>
<iframe id="map" width="600" height="300" srcdoc="&lt;p&gt;Map goes here&lt;/p&gt;"></iframe>
<p>Open every day from 9 to 5.</p>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "map",
    why: "the frame has a width attribute of 600, more than the phone screen, and nothing limits it",
  },
  {
    name: "video-embed-ratio-box",
    about: "A video frame placed in a 16:9 box that follows the page width",
    css: `.embed{position:relative;height:0;padding-bottom:56.25%;max-width:640px} .embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0}`,
    body: `<h1>Watch the demo</h1>
<div class="embed" id="video"><iframe srcdoc="&lt;p&gt;Video goes here&lt;/p&gt;"></iframe></div>
<p>Two minutes, no sound needed.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "the frame fills a box that is at most 640px and never wider than the 359px available on a phone",
  },
  {
    name: "chart-svg-fluid-viewbox",
    about: "A chart as an SVG that takes the full width and keeps its shape",
    css: `svg{width:100%;height:auto}`,
    body: `<h1>Signups per week</h1>
<svg id="chart" viewBox="0 0 800 300"><rect width="800" height="300" fill="#eef"/><polyline points="0,250 200,180 400,200 600,90 800,40" fill="none" stroke="#339" stroke-width="4"/></svg>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "the svg is set to 100% width and its viewBox scales the drawing, so it matches the screen at both sizes",
  },
  {
    name: "no-viewport-tag-wide-page",
    about: "An older fixed 1100px page that has no viewport tag",
    meta: false,
    css: `body{margin:0;font-family:sans-serif} #page{width:1100px;margin:0 auto;background:#fafafa}`,
    body: `<div id="page"><h1>Hartley &amp; Sons Hardware</h1><p>Family run since 1962. Tools, paint and timber.</p></div>`,
    desktop: "fits",
    phone: "shrunk",
    cause: "page",
    why: "without the viewport tag a phone lays the page out about 980px wide, grows it to 1100px and scales it down to 375",
  },
]
