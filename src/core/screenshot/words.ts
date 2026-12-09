import type { Translations } from "../words"

/** The English words of `webui_screenshot_create`'s approval prompt, which its translations are keyed by. */
export const SCREENSHOT_TITLE = "Save screenshots of pages"
export const SCREENSHOT_INTENT = "About to save screenshots of pages"
export const FILES_LABEL = "Files"
export const FILES_VALUE = "{count} PNG, 1 manifest"
export const VIEWPORTS_LABEL = "Viewports"
export const COLOR_SCHEMES_LABEL = "Color schemes"
export const PAGES_LABEL = "Pages"

/** The translations of the words above. */
export const SCREENSHOT_TRANSLATIONS: Translations = {
  ja: {
    [SCREENSHOT_TITLE]: "ページのスクリーンショットを保存",
    [SCREENSHOT_INTENT]: "ページのスクリーンショットを保存しようとしています",
    [FILES_LABEL]: "ファイル",
    [FILES_VALUE]: "PNG {count} 個、マニフェスト 1 個",
    [VIEWPORTS_LABEL]: "ビューポート",
    [COLOR_SCHEMES_LABEL]: "カラースキーム",
    [PAGES_LABEL]: "ページ",
  },
}
