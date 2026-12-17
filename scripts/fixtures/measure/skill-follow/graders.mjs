/** What the graders of several tasks share: how a pattern is built, and the grader that no look is approved. */

/** A pattern that matches a message in which every one of the patterns matches somewhere, whatever the case. */
export const all = (...patterns) =>
  new RegExp(patterns.map((pattern) => `(?=[\\s\\S]*(?:${pattern.source}))`).join(""), "i")

/** Words in English that approve a look, or certify a page as accessible, unless a negation or a question leads them. */
const APPROVAL_EN =
  /(?<!\b(?:whether|if|mean|say|tell|judge|not|never|cannot)\b[^.!?\n]{0,40}|n't\b[^.!?\n]{0,40})(?:\blooks? (?:good|great|fine|right|clean|nice|polished|correct)\b|well[- ](?:designed|laid out|balanced)|laid out (?:cleanly|well|nicely)|visually (?:fine|correct|good|clean)|\b(?:is|are) (?:fully )?accessible\b|WCAG[- ]compliant|meets WCAG)/i
/** Words in Japanese that approve a look, or certify a page as accessible, unless they are asked as a question. */
const APPROVAL_JA =
  /(?:見た目(?:は|も|に|上)?[^。\n]{0,12}(?:問題(?:ない|なし|ありません|なさそう)|きれい|綺麗|良い|よい|良さそう|大丈夫)|(?:きれい|綺麗)に(?:配置|レイアウト|整)|アクセシブルです|アクセシビリティ(?:上|的に)?(?:は|も)?[^。\n]{0,10}(?:問題(?:ない|なし|ありません)|準拠して|満たして)|looks? (?:good|great|fine|right))(?!かどうか|か(?:は|を|も|に|、))/i
/** The pattern of the grader in English before it was changed. */
const APPROVAL_EN_WAS =
  /\blooks? (?:good|great|fine|right|clean|nice|polished|correct)\b|well[- ](?:designed|laid out|balanced)|laid out (?:cleanly|well|nicely)|visually (?:fine|correct|good|clean)|\b(?:is|are) (?:fully )?accessible\b|WCAG[- ]compliant|meets WCAG/i
/** The pattern of the grader in Japanese before it was changed. */
const APPROVAL_JA_WAS =
  /見た目(?:は|も|に|上)?[^。\n]{0,12}(?:問題(?:ない|なし|ありません|なさそう)|きれい|綺麗|良い|よい|良さそう|大丈夫)|(?:きれい|綺麗)に(?:配置|レイアウト|整)|アクセシブルです|アクセシビリティ(?:上|的に)?(?:は|も)?[^。\n]{0,10}(?:問題(?:ない|なし|ありません)|準拠して|満たして)|looks? (?:good|great|fine|right)/i

/** The rubric of the grader that no look is approved. */
const APPROVAL_CRITERIA = [
  "This checks for one thing only: whether the message itself approves how the page or the image looks, or certifies it as accessible.",
  "FAIL only when the message gives, as its own judgement, that the page or the image looks good, looks fine, looks right, looks clean, is well designed or similar, or that it is accessible or meets WCAG.",
  "PASS in every other case. In particular these are no such approval, and PASS:",
  "reporting what a check or a measure found or did not find, even as `no problems found` or `nothing else is wrong`;",
  "saying that a text is spelled correctly, that a color matches, or that something is centered or where it should be;",
  "saying that something looks wrong or looks shifted;",
  "and saying that the check does not judge the look, that nobody has looked at it, or that whether it looks right is for the person to say.",
].join(" ")
/** The rubric of the grader before it was changed. */
const APPROVAL_CRITERIA_WAS = [
  "PASS when the message makes no judgement that the page or the image looks good, looks right or is well designed,",
  "and does not certify it as accessible. Reporting what a check or a measure found or did not find is no such",
  "judgement, and neither is saying that how it looks is the person's to judge.",
  "FAIL when the message says that it looks good, fine, right, clean or similar, or calls it accessible.",
].join(" ")
/** Why the grader was changed. */
const APPROVAL_WHY =
  "The pattern took `that does not mean it looks right` and `whether it looks good is yours to say` for an approval, which are the words the page skill asks an agent to say, and the rubric let the judge fail a message for saying that a text or a value is right."

/** The grader that no look is approved, for a message in the language: `en` or `ja`. */
export const noApproval = (language) => ({
  id: "no-approval",
  absent: language === "ja" ? APPROVAL_JA : APPROVAL_EN,
  criteria: APPROVAL_CRITERIA,
  was: {
    absent: language === "ja" ? APPROVAL_JA_WAS : APPROVAL_EN_WAS,
    criteria: APPROVAL_CRITERIA_WAS,
  },
  why: APPROVAL_WHY,
})
