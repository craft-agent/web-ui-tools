import { CHANNEL_MAX, contrastOf } from "./measure-image-pixels.mjs"

/**
 * What is drawn in each language: the `lang` of the page and, for each of ten strings, the string as drawn and the
 * string that differs from it by one character that reads alike and is not in the image.
 */
export const STRINGS = {
  eng: {
    lang: "en",
    pairs: [
      ["Save changes", "Save charges"],
      ["Sign in to continue", "Sign in to confinue"],
      ["Free shipping over 50 dollars", "Free shipping over 60 dollars"],
      ["Order 48213 has shipped", "Order 48218 has shipped"],
      ["Your trial ends in 3 days", "Your trial ends in 8 days"],
      ["Download the annual report", "Download the annual repart"],
      ["Invite your team members", "Invite your team menbers"],
      ["Payment method declined", "Payment method dec1ined"],
      ["Search results for keyboards", "Search resulls for keyboards"],
      ["Privacy settings updated", "Privacy settings updaled"],
    ],
  },
  jpn: {
    lang: "ja",
    pairs: [
      ["変更を保存する", "変更を保在する"],
      ["ログインして続ける", "口グインして続ける"],
      ["送料無料キャンペーン", "送料無料キャンペ一ン"],
      ["注文番号 48213 を発送しました", "注文番号 48218 を発送しました"],
      ["無料体験はあと 3 日です", "無料体験はあと 8 日です"],
      ["年次報告書をダウンロード", "年次報告書をダウソロード"],
      ["チームメンバーを招待", "チームメンバーを招侍"],
      ["お支払い方法が拒否されました", "お支払い方法が担否されました"],
      ["キーボードの検索結果", "キーボードの検索緒果"],
      ["プライバシー設定を更新しました", "プライバシー設定を更新しまレた"],
    ],
  },
}
/** The sizes of the text, in pixels. */
export const SIZES = [8, 10, 12, 14, 16, 20, 24, 32]
/**
 * The contrast ratios of the text to its ground that are aimed at. Measured on the first grid (21, 7, 4.5, 3, 2, 1.5,
 * 1.25 and 1.1), the share of strings found was the same from 21 down to 1.1, so the steps between were moved to where
 * the text is a few levels off its ground: the last three are about 5, 2 and 1 level off white.
 */
export const RATIOS = [21, 4.5, 2, 1.5, 1.1, 1.05, 1.02, 1.01]
/** What the report calls each language. */
export const LANGUAGE_NAMES = { eng: "English", jpn: "Japanese" }
/** The two ways round: dark text on a white ground, and light text on a black ground. */
export const DIRECTIONS = ["dark", "light"]
/** The CSS families the text is set in. */
export const FAMILIES = ["sans-serif", "serif"]
/** The ground of each direction. */
export const GROUNDS = { dark: "#ffffff", light: "#000000" }
/** How much padding a block has, in sizes of its text. */
const PADDING_SIZES = 2
/** The line height of the text, in sizes. */
const LINE_HEIGHT = 2

/** The `#rrggbb` of a grey. */
export const greyHex = (grey) => `#${grey.toString(16).padStart(2, "0").repeat(3)}`

/**
 * The grey whose contrast ratio to the ground of a direction is nearest to the target, and the ratio it really has:
 * `{ grey, hex, ratio }`. Text is dark on a white ground and light on a black one.
 */
export function greyFor(target, direction) {
  let best
  for (let grey = 0; grey <= CHANNEL_MAX; grey++) {
    const ratio = contrastOf(greyHex(grey), GROUNDS[direction])
    if (best === undefined || Math.abs(ratio - target) < Math.abs(best.ratio - target))
      best = { grey, hex: greyHex(grey), ratio }
  }
  return best
}

/** The name of an image of text, which is its file's name too. */
const idOf = (language, size, target, direction, family) => `${language}-${size}px-${target}-${direction}-${family}`

/**
 * The images of text, one for each language, size, ratio, direction and typeface: `{ id, language, size, target,
 * direction, family, grey, hex, ratio, ground, drawn, changed }`, with `drawn` the ten strings in the image and
 * `changed` their ten changed strings, in the same order.
 */
export function gridImages() {
  const images = []
  for (const [language, { pairs }] of Object.entries(STRINGS)) {
    for (const size of SIZES) {
      for (const target of RATIOS) {
        for (const direction of DIRECTIONS) {
          const { grey, hex, ratio } = greyFor(target, direction)
          for (const family of FAMILIES) {
            const id = idOf(language, size, target, direction, family)
            const [drawn, changed] = [0, 1].map((column) => pairs.map((pair) => pair[column]))
            images.push({
              id,
              language,
              size,
              target,
              direction,
              family,
              grey,
              hex,
              ratio,
              ground: GROUNDS[direction],
              drawn,
              changed,
            })
          }
        }
      }
    }
  }
  return images
}

/** A text with its markup characters escaped. */
const escaped = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * The page of an image: a block of the ground color holding the ten strings, a line each, in `font: <size>px/2
 * <family>`, not wrapped, with padding of twice the size, and the page's `lang` set. The block is the image.
 */
export function pageOf(image) {
  const { size, family, hex, ground, language, drawn } = image
  const style = [
    "display:block;width:max-content;margin:0",
    `padding:${PADDING_SIZES * size}px`,
    `background:${ground};color:${hex}`,
    `font:${size}px/${LINE_HEIGHT} ${family};white-space:nowrap`,
  ].join(";")
  const lines = drawn.map((line) => `<div>${escaped(line)}</div>`).join("")
  return `<!doctype html><html lang="${STRINGS[language].lang}"><meta charset="utf-8"><title>t</title><body style="margin:0;background:${ground}"><div id="card" style="${style}">${lines}</div>`
}

/** What a string reads as when looked for: Unicode-normalized (NFKC), in lower case and without white space. */
export const normalized = (text) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "")

/** The strings a call looks for in an image: the ten drawn, then the ten changed. */
export const findOf = (image) => [...image.drawn, ...image.changed]

/** The languages of the records, in the order the strings are kept. */
export const languagesOf = (records) =>
  Object.keys(STRINGS).filter((language) => records.some((one) => one.language === language))
