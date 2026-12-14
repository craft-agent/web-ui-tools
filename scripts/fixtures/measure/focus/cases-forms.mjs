/** Form controls: native fields, resets and custom checkboxes. */
export const CASES = [
  {
    name: "form-login-outline-none",
    about: "A sign-in form whose inputs have the outline removed",
    css: `body{font:16px system-ui;margin:16px} input{outline:none} input[type=text],input[type=password]{border:1px solid #999;padding:6px;display:block;margin-bottom:8px}`,
    body: `<form><input id="email" type="text" aria-label="Email"><input id="password" type="password" aria-label="Password"><label><input id="remember" type="checkbox"> Remember me</label><p><button id="sign-in" type="button">Sign in</button></p></form>`,
    stops: [
      { id: "email", shows: true, why: "text cursor is visible although the outline is removed" },
      { id: "password", shows: true, why: "text cursor is visible although the outline is removed" },
      { id: "remember", shows: false, why: "checkbox with outline none and no other style" },
      { id: "sign-in", shows: true, why: "button keeps the browser's own ring" },
    ],
  },
  {
    name: "form-border-highlight",
    about: "Text field and select that change border colour on focus; a checkbox in the same form has nothing",
    css: `body{font:16px system-ui;margin:16px} input,select{outline:none} input[type=text],select{border:1px solid #bbb;padding:6px;margin-right:8px} input[type=text]:focus,select:focus{border-color:#06c}`,
    body: `<form><input id="name" type="text" aria-label="Name"><select id="country" aria-label="Country"><option>Canada</option><option>Japan</option><option>Spain</option></select><label><input id="subscribe" type="checkbox"> Subscribe</label> <button id="send" type="button">Send</button></form>`,
    stops: [
      { id: "name", shows: true, why: "border turns blue and the text cursor shows" },
      { id: "country", shows: true, why: "border turns blue" },
      { id: "subscribe", shows: false, why: "outline none; the border rule does not apply to a checkbox" },
      { id: "send", shows: true, why: "button keeps the browser's own ring" },
    ],
  },
  {
    name: "form-global-reset-settings",
    about: "A settings form under a global rule that removes every focus outline",
    css: `body{font:16px system-ui;margin:16px} *:focus{outline:none} label{display:block;margin-bottom:10px}`,
    body: `<form><label>Theme <select id="theme"><option>Light</option><option>Dark</option></select></label><label><input id="notify" type="checkbox"> Notifications</label><label>Volume <input id="volume" type="range"></label><button id="apply" type="button">Apply</button></form>`,
    stops: [
      { id: "theme", shows: false, why: "global outline: none, no other style" },
      { id: "notify", shows: false, why: "global outline: none, no other style" },
      { id: "volume", shows: false, why: "global outline: none, the slider thumb does not change" },
      { id: "apply", shows: false, why: "global outline: none, no other style" },
    ],
  },
  {
    name: "form-custom-checkbox-hidden-input",
    about: "Custom checkboxes drawn on a span, with the real input hidden; only some show focus",
    css: `body{font:16px system-ui;margin:16px} .sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);opacity:0} label{display:block;margin-bottom:8px} span::before{content:"";display:inline-block;width:16px;height:16px;border:2px solid #555;margin-right:8px;vertical-align:-3px} .fancy input:focus + span::before{outline:2px solid #06c;outline-offset:2px}`,
    body: `<label class="fancy"><input id="opt-email" class="sr" type="checkbox"><span>Email updates</span></label><label class="fancy"><input id="opt-sms" class="sr" type="checkbox"><span>Text messages</span></label><label><input id="opt-post" class="sr" type="checkbox"><span>Postal mail</span></label><label><input id="opt-call" class="sr" type="checkbox"><span>Phone calls</span></label>`,
    stops: [
      { id: "opt-email", shows: true, why: "the drawn box gets a blue outline" },
      { id: "opt-sms", shows: true, why: "the drawn box gets a blue outline" },
      { id: "opt-post", shows: false, why: "input is invisible and the drawn box has no focus rule" },
      { id: "opt-call", shows: false, why: "input is invisible and the drawn box has no focus rule" },
    ],
  },
  {
    name: "form-fieldset-focus-within",
    about: "A fieldset that highlights while one of its radios has focus, next to a plain group",
    css: `body{font:16px system-ui;margin:16px} fieldset{margin-bottom:12px;border:2px solid #ccc} input[type=radio]{outline:none} .hl:focus-within{border-color:#06c;background:#eaf2ff}`,
    body: `<fieldset class="hl"><legend>Size</legend><label><input type="radio" name="size" value="s"> S</label> <label><input id="size-m" type="radio" name="size" value="m" checked> M</label> <label><input type="radio" name="size" value="l"> L</label></fieldset><fieldset><legend>Shipping</legend><label><input id="ship-std" type="radio" name="ship" value="std" checked> Standard</label> <label><input type="radio" name="ship" value="fast"> Express</label></fieldset><label><input id="gift" type="checkbox"> Gift wrap</label> <button id="place-order" type="button">Place order</button>`,
    stops: [
      { id: "size-m", shows: true, why: "fieldset border and background change on focus-within" },
      { id: "ship-std", shows: false, why: "radio outline none and its group has no focus-within style" },
      { id: "gift", shows: true, why: "checkbox keeps the browser's own ring" },
      { id: "place-order", shows: true, why: "button keeps the browser's own ring" },
    ],
  },
]
