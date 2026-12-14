/** Custom widgets built from buttons, divs, spans and details. */
export const CASES = [
  {
    name: "widget-tabs-on-divs",
    about: "Tabs made of divs with tabindex, a bottom border marks focus on all but one",
    css: `body{font:16px system-ui;margin:16px} .tab{display:inline-block;padding:8px 14px;cursor:pointer;border-bottom:3px solid transparent;outline:none} .tab:focus{border-bottom-color:#06c} .tab.flat:focus{border-bottom-color:transparent}`,
    body: `<div role="tablist"><div id="tab-info" class="tab" role="tab" tabindex="0">Info</div><div id="tab-specs" class="tab" role="tab" tabindex="0">Specs</div><div id="tab-reviews" class="tab" role="tab" tabindex="0">Reviews</div><div id="tab-faq" class="tab flat" role="tab" tabindex="0">FAQ</div></div>`,
    stops: [
      { id: "tab-info", shows: true, why: "bottom border turns blue" },
      { id: "tab-specs", shows: true, why: "bottom border turns blue" },
      { id: "tab-reviews", shows: true, why: "bottom border turns blue" },
      { id: "tab-faq", shows: false, why: "outline none; the flat rule keeps the border transparent" },
    ],
  },
  {
    name: "widget-switches",
    about: "Toggle switches built from buttons; two lose the ring, one adds a halo, one keeps the default",
    css: `body{font:16px system-ui;margin:16px} .sw{position:relative;width:44px;height:24px;border:0;border-radius:12px;background:#9a9a9a;margin:0 14px 0 4px} .sw::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:#fff} .sw:not(.native){outline:none} .sw.halo:focus{box-shadow:0 0 0 3px #06c}`,
    body: `<div>Wi-Fi<button id="wifi" class="sw" role="switch" aria-checked="false"></button>Bluetooth<button id="bluetooth" class="sw" role="switch" aria-checked="false"></button></div><div style="margin-top:12px">Airplane<button id="airplane" class="sw halo" role="switch" aria-checked="false"></button>Do not disturb<button id="dnd" class="sw native" role="switch" aria-checked="false"></button></div>`,
    stops: [
      { id: "wifi", shows: false, why: "outline none and no other style" },
      { id: "bluetooth", shows: false, why: "outline none and no other style" },
      { id: "airplane", shows: true, why: "blue box-shadow halo" },
      { id: "dnd", shows: true, why: "keeps the browser's own ring" },
    ],
  },
  {
    name: "widget-stepper-sort-stars",
    about: "A quantity stepper, a sort trigger and a star control built from different elements",
    css: `body{font:16px system-ui;margin:16px} .step{width:32px;height:32px;border:1px solid #888;background:#fff;outline:none} .step:focus{background:#06c;color:#fff} .sort{display:inline-block;margin:0 16px;padding:6px 10px;border:1px solid #ccc;cursor:pointer} .star{font-size:24px;outline:none;cursor:pointer}`,
    body: `<button id="minus" class="step" aria-label="Fewer">-</button> 1 <button id="plus" class="step" aria-label="More">+</button><div id="sort" class="sort" role="button" tabindex="0">Sort by price</div><span id="star-5" class="star" role="button" tabindex="0" aria-label="Rate 5 stars">&#9734;</span>`,
    stops: [
      { id: "minus", shows: true, why: "background turns blue and text white" },
      { id: "plus", shows: true, why: "background turns blue and text white" },
      { id: "sort", shows: true, why: "div with tabindex keeps the browser's own ring" },
      { id: "star-5", shows: false, why: "outline none on the star and no other style" },
    ],
  },
  {
    name: "widget-accordion-summaries",
    about: "FAQ accordion with summaries styled four different ways",
    css: `body{font:16px system-ui;margin:16px} summary{cursor:pointer;padding:8px} summary.bare{list-style:none;outline:none} summary.tint{outline:none} summary.tint:focus{background:#ffe08a} summary.plain:focus{outline:none} details{border-bottom:1px solid #ddd}`,
    body: `<details><summary id="q-ship">How long is shipping?</summary><p>Three to five days.</p></details><details><summary id="q-return" class="bare">Can I return an item?</summary><p>Yes, within 30 days.</p></details><details><summary id="q-pay" class="tint">Which cards do you take?</summary><p>All major cards.</p></details><details><summary id="q-gift" class="plain">Do you sell gift cards?</summary><p>Yes, in the shop.</p></details>`,
    stops: [
      { id: "q-ship", shows: true, why: "keeps the browser's own ring" },
      { id: "q-return", shows: false, why: "outline none and the marker is gone; nothing else changes" },
      { id: "q-pay", shows: true, why: "background turns amber on focus" },
      { id: "q-gift", shows: false, why: "outline none and no other style" },
    ],
  },
  {
    name: "widget-listbox-selected-row",
    about: "A listbox whose rows turn blue on focus, but the selected row is already that blue",
    css: `body{font:16px system-ui;margin:16px} ul{list-style:none;padding:0;width:220px;border:1px solid #ccc} li{padding:6px 10px;outline:none} li:focus{background:#cfe3ff} li.sel{background:#cfe3ff}`,
    body: `<ul role="listbox"><li id="opt-1" role="option" tabindex="0">Small</li><li id="opt-2" class="sel" role="option" aria-selected="true" tabindex="0">Medium</li><li id="opt-3" role="option" tabindex="0">Large</li><li id="opt-4" role="option" tabindex="0">Extra large</li></ul>`,
    stops: [
      { id: "opt-1", shows: true, why: "row background turns blue" },
      { id: "opt-2", shows: false, why: "selected row already has the focus colour, so nothing changes" },
      { id: "opt-3", shows: true, why: "row background turns blue" },
      { id: "opt-4", shows: true, why: "row background turns blue" },
    ],
  },
]
