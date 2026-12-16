/**
 * Compares and crops PNGs inside a blank page of the engine's browser, with the browser's own decoder: the package's
 * decoder is not used to measure the package. Like the functions of `measure-focus-page.mjs`, the two functions that
 * run in the page stand alone.
 */

/**
 * In the page: counts the pixels of the image `focused` that differ from `after`, from `before` (when it is not
 * null) and from both, and gives the smallest `[x, y, width, height]` around the pixels that decide: those that
 * differ from both when there is a `before`, else from `after`. Gives null when the images differ in size.
 */
const compareIn = async ([focused, after, before]) => {
  const pixelsOf = async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext("2d", { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, bitmap.width, bitmap.height)
  }
  const [one, two, three] = await Promise.all([
    pixelsOf(focused),
    pixelsOf(after),
    before === null ? null : pixelsOf(before),
  ])
  const same = (other) => other === null || (other.width === one.width && other.height === one.height)
  if (!same(two) || !same(three)) return null
  const mine = new Uint32Array(one.data.buffer)
  const next = new Uint32Array(two.data.buffer)
  const previous = three === null ? null : new Uint32Array(three.data.buffer)
  const counts = { after: 0, before: previous === null ? null : 0, both: previous === null ? null : 0 }
  let left = one.width
  let top = one.height
  let right = -1
  let bottom = -1
  for (let at = 0; at < mine.length; at += 1) {
    const afterDiffers = mine[at] !== next[at]
    const beforeDiffers = previous !== null && mine[at] !== previous[at]
    if (afterDiffers) counts.after += 1
    if (beforeDiffers) counts.before += 1
    if (afterDiffers && beforeDiffers) counts.both += 1
    if (previous === null ? !afterDiffers : !(afterDiffers && beforeDiffers)) continue
    const x = at % one.width
    const y = (at - x) / one.width
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }
  return { ...counts, box: right < 0 ? null : [left, top, right - left + 1, bottom - top + 1] }
}

/** In the page: the rectangle `[x, y, width, height]` of the image, as a PNG in base64. */
const cropIn = async ([base64, [x, y, width, height]]) => {
  const bytes = Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext("2d").drawImage(bitmap, x, y, width, height, 0, 0, width, height)
  const cropped = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer())
  // Bytes go to `String.fromCharCode` in chunks, since one call takes only so many arguments.
  const CHUNK = 0x8000
  let text = ""
  for (let at = 0; at < cropped.length; at += CHUNK) text += String.fromCharCode(...cropped.subarray(at, at + CHUNK))
  return btoa(text)
}

/** Opens the blank page the images are compared in, in a context of its own; kept for the whole run. */
export async function openDiffer(browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto("about:blank")
  return {
    /**
     * `{ after, before, both, box }` for the buffers (`before` may be null), or null when their sizes differ. When
     * no pixel differs from `after` and from `before`, the page is not asked.
     */
    async compare(focused, after, before) {
      const unchanged = focused.equals(after) && (before === null || focused.equals(before))
      if (unchanged)
        return { after: 0, before: before === null ? null : 0, both: before === null ? null : 0, box: null }
      const images = [focused, after, before].map((one) => (one === null ? null : one.toString("base64")))
      return page.evaluate(compareIn, images)
    },
    /** The rectangle `[x, y, width, height]` of the PNG buffer, as a PNG buffer. */
    async crop(image, rectangle) {
      return Buffer.from(await page.evaluate(cropIn, [image.toString("base64"), rectangle]), "base64")
    },
    close: () => context.close().catch(() => {}),
  }
}
