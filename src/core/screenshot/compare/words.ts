import type { Translations } from "../../words"

/** The English words of `webui_screenshot_compare`'s approval prompt, which its translations are keyed by. */
export const COMPARE_TITLE = "Compare screenshots with a baseline"
export const COMPARE_INTENT = "About to compare screenshots with a baseline"
export const COMPARE_FILES_VALUE = "at most {count} PNG, 1 manifest"
export const BASELINE_LABEL = "Baseline"
export const CURRENT_LABEL = "Current"
export const THRESHOLD_LABEL = "Threshold"

/** The translations of the words above; the `Files` label is the screenshot tool's. */
export const COMPARE_TRANSLATIONS: Translations = {
  ja: {
    [COMPARE_TITLE]: "スクリーンショットを基準と比較",
    [COMPARE_INTENT]: "スクリーンショットを基準と比較しようとしています",
    [COMPARE_FILES_VALUE]: "PNG 最大 {count} 個、マニフェスト 1 個",
    [BASELINE_LABEL]: "基準",
    [CURRENT_LABEL]: "現在",
    [THRESHOLD_LABEL]: "しきい値",
  },
}
