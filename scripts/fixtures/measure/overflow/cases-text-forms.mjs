/** Text and forms: unbreakable words, big headlines, fixed-width fields. */
export const CASES = [
  {
    name: "long-token-no-wrap",
    about: "A paragraph holding one very long unbroken order code",
    css: ``,
    body: `<h1>Order confirmed</h1>
<p id="ref">Your reference: ORD20261214ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ORD20261214ABCDEFGH</p>
<p>We have emailed you a receipt.</p>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "ref",
    why: "the code has no break opportunity and is about 700px wide, so the paragraph's text sticks out past 375",
  },
  {
    name: "long-token-wraps-anywhere",
    about: "The same long code in a paragraph that may break anywhere",
    css: `p{overflow-wrap:anywhere}`,
    body: `<h1>Order confirmed</h1>
<p id="ref">Your reference: ORD20261214ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ORD20261214ABCDEFGH</p>
<p>We have emailed you a receipt.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "overflow-wrap:anywhere breaks the code over several lines, so the text stays inside the 359px box",
  },
  {
    name: "headline-big-single-word",
    about: "A landing page headline in 64px type with one long word",
    css: `h1{font-size:64px;line-height:1.1}`,
    body: `<h1 id="title">Internationalization</h1>
<p>Ship your product to every market with one toolkit.</p>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "title",
    why: "the single word is about 650px wide at 64px and cannot wrap, so it passes 375",
  },
  {
    name: "headline-clamped-size",
    about: "The same headline with a size that follows the screen width",
    css: `h1{font-size:clamp(1.5rem,7vw,4rem);line-height:1.1}`,
    body: `<h1 id="title">Internationalization</h1>
<p>Ship your product to every market with one toolkit.</p>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "at 375 the type is about 26px, so the word is around 300px wide, and at 1440 it is 64px and about 650px wide",
  },
  {
    name: "title-ellipsis-single-line",
    about: "A list of article titles cut with an ellipsis instead of wrapping",
    css: `ul{list-style:none;padding:0} .title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`,
    body: `<h1>Latest articles</h1>
<ul id="articles"><li class="title">How we cut our build times from twenty minutes to under three, and what we learned on the way</li>
<li class="title">A gentle introduction to database indexes and why your query is still slow</li></ul>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "nowrap text with overflow:hidden inside a block as wide as the screen is trimmed in its own box; the page does not grow",
  },
  {
    name: "signup-fixed-width-input",
    about: "A newsletter form whose email field is 420px wide",
    css: `input[type=email]{width:420px;padding:8px;font-size:16px}`,
    body: `<h1>Stay in the loop</h1>
<form id="signup"><label>Email<br><input type="email" name="email" placeholder="you@example.com"></label>
<button>Subscribe</button></form>`,
    desktop: "fits",
    phone: "scrolls",
    cause: "signup",
    why: "the field is 420px plus padding, wider than the 359px form, so the page widens on a phone",
  },
  {
    name: "form-inputs-border-box-full",
    about: "A contact form whose fields are full width with padding and border-box sizing",
    css: `input,textarea{width:100%;box-sizing:border-box;padding:10px;font-size:16px;margin:4px 0 12px}`,
    body: `<h1>Contact us</h1>
<form id="contact"><label>Name<input name="name"></label><label>Email<input type="email" name="email"></label>
<label>Message<textarea name="msg" rows="4"></textarea></label><button>Send</button></form>`,
    desktop: "fits",
    phone: "fits",
    cause: null,
    why: "border-box makes the padding part of the 100%, so each field is exactly as wide as the form",
  },
]
