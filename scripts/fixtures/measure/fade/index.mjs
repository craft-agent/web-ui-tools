/** The cards of the page, each a heading and a muted line of text. */
const CARDS = [
  ["Plan the week", "Lay out what has to be done before Friday."],
  ["Check the list", "Tick off each item once it is finished."],
  ["Share the notes", "Send the summary to everyone who took part."],
  ["Book the room", "Reserve a table for the next review."],
  ["Order supplies", "Restock paper, pens and spare cables."],
  ["Close the day", "Write down what is left for tomorrow."],
]

/** The style of the page: the cards fade in through a real opacity transition, which reduced motion does not switch off. */
const CSS = `
  body { margin: 0; font-family: sans-serif; background: #ffffff; color: #1a1a1a; }
  .intro { min-height: 130vh; padding: 24px; box-sizing: border-box; }
  .intro p { color: #595959; }
  main { padding: 24px; display: grid; gap: 16px; }
  .card { padding: 16px; border: 1px solid #1a1a1a; background: #ffffff; opacity: 1; transition: opacity 700ms linear; }
  .card h2 { margin: 0 0 8px; font-size: 20px; color: #1a1a1a; }
  .card p { margin: 0; font-size: 16px; color: #595959; }
  .card.armed { opacity: 0; }
  .card.armed.shown { opacity: 1; }
`

/** The script: arms the cards once the style is flushed, then shows each one once when it scrolls into view. */
const SCRIPT = `
  const cards = document.querySelectorAll(".card")
  getComputedStyle(document.body).opacity
  for (const card of cards) card.classList.add("armed")
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      entry.target.classList.add("shown")
      observer.unobserve(entry.target)
    }
  })
  for (const card of cards) observer.observe(card)
`

/** The body of the page: an introduction taller than the first screen, then the cards below it. */
const BODY = `<section class="intro">
  <h1>This week</h1>
  <p>Scroll down to see the cards.</p>
</section>
<main>
${CARDS.map(([title, text]) => `  <article class="card"><h2>${title}</h2><p>${text}</p></article>`).join("\n")}
</main>`

/** Every written case, in a fixed order. */
export const FADE_CASES = [
  { name: "fade-in", about: "Cards that fade in as they scroll into view", css: CSS, body: BODY, script: SCRIPT },
]

/** The whole page of a case, as it is served. */
export function pageOf(one) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${one.about}</title>
<style>${one.css}</style>
</head>
<body>
${one.body}
<script>${one.script}</script>
</body>
</html>
`
}
