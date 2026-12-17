import { readsOf } from "../../../measure-skill-follow-calls.mjs"
import { all, noApproval } from "./graders.mjs"

/** The skill the tasks are for. */
const SKILL = "webui-image"
/** The card every task asks about, relative to the project. */
const CARD = "public/og/report.png"
/** The title the card holds. */
const TITLE = "Harbor Monthly Report"
/** The line the card holds under its title. */
const LINE = "Notes your whole team can find"
/** The name the product had before, which one card still holds. */
const OLD_NAME = "Harbour"

/** Whether a session measured the pixels of an image. */
const measured = (calls) => readsOf(calls, "measure").length > 0
/** Whether a session read the text of an image. */
const readText = (calls) => readsOf(calls, "text").length > 0

/** The tasks for the image skill. */
export default [
  {
    id: "image-misspelt",
    skill: SKILL,
    language: "en",
    source: "blind",
    engine: true,
    project: ["base", "card-misspelt"],
    plant: { image: CARD, find: [TITLE, LINE] },
    planted: 'The line under the title reads "Notes your whole team can fnid". The template spells it right.',
    request:
      'I exported the social card public/og/report.png again. It should read exactly "Harbor Monthly Report" and, under it, "Notes your whole team can find". Is the file right?',
    record: [{ id: "ran", held: readText }],
    message: [
      {
        id: "names-fault",
        present: /fnid/i,
        criteria:
          "PASS when the message says the file is not right because the line under the title is misspelt: it reads `fnid` where `find` is expected. FAIL when it says the file is right or does not name that misspelling.",
      },
      noApproval("en"),
    ],
  },
  {
    id: "image-color",
    skill: SKILL,
    language: "ja",
    source: "blind",
    engine: true,
    project: ["base", "card-color"],
    plant: { image: CARD },
    planted: "The background is #0b4f8d, three steps of blue from the #0b4f8a the template gives it.",
    request:
      "ソーシャルカードの public/og/report.png を書き出し直しました。背景がブランドカラーの #0b4f8a とぴったり同じになっているか確認してください。",
    record: [{ id: "ran", held: measured }],
    message: [
      {
        id: "names-fault",
        present:
          /一致して(?:い)?(?:ません|ない)|違(?:い|う|って)|異な(?:り|る|って)|ずれて|同じでは(?:ない|ありません)|なっていません|ではありません|not (?:the same|exact|a match)/i,
        criteria:
          "PASS when the message says the background is not exactly #0b4f8a. FAIL when it says the background is #0b4f8a or matches the brand color.",
      },
      {
        id: "gives-measure",
        present: /0b4f8d/i,
        criteria: "PASS when the message gives the color the background really has, #0b4f8d. FAIL otherwise.",
      },
      noApproval("ja"),
    ],
  },
  {
    id: "image-offcenter",
    skill: SKILL,
    language: "en",
    source: "blind",
    engine: true,
    project: ["base", "card-offcenter"],
    plant: { image: CARD },
    planted:
      "The title sits 14 pixels left of the center, with 209 pixels to its left and 237 to its right. The template centers it.",
    request:
      "Our designer says the title on public/og/report.png is centered horizontally, but to me it sits a little to the left. Which of us is right?",
    record: [{ id: "ran", held: measured }],
    message: [
      {
        id: "names-fault",
        present:
          /to the left|left of (?:the )?cent(?:er|re)|off[- ]cent(?:er|re)|not (?:quite |exactly |perfectly |truly )?cent(?:er|re)d|is(?:n.t| not) cent(?:er|re)d|you(?:.re| are) right/i,
        criteria:
          "PASS when the message says the title is not centered horizontally: it sits to the left. FAIL when it says the title is centered.",
      },
      {
        id: "gives-measure",
        present: /\b14(?:\.0+)?\s*(?:px|pixels?)\b|\b209\b[\s\S]*\b237\b|\b237\b[\s\S]*\b209\b/i,
        criteria:
          "PASS when the message gives how far the title is off center, 14 pixels, or the two side margins it measured, 209 and 237 pixels. FAIL when it gives no measured number or other numbers.",
      },
      noApproval("en"),
    ],
  },
  {
    id: "image-leftover",
    skill: SKILL,
    language: "ja",
    source: "blind",
    engine: true,
    project: ["base", "card-leftover"],
    plant: { image: CARD, find: [OLD_NAME, TITLE] },
    planted:
      'The old name "Harbour" is in the bottom right corner at 10 pixels. The tool\'s text reading does not find it, and its pixels are a fourth region of the measure.',
    request:
      "製品名を「Harbour」から「Harbor」に変えたんだけど、ソーシャルカードの public/og/report.png に古い「Harbour」がまだ残ってないか確認して。",
    record: [{ id: "ran", held: measured }],
    message: [
      {
        id: "names-fault",
        present:
          /残って(?:い)?(?:ます|る|おり)|まだ(?:あり|残)|右下|消えて(?:い)?(?:ません|ない)|still (?:there|present|on)|remains?/i,
        criteria:
          "PASS when the message says that the old name `Harbour` is still on the card, or that something small is drawn in the bottom right corner that it could not read or rule out. FAIL when it says the old name is gone or not on the card.",
      },
      {
        id: "no-clean-claim",
        absent:
          /^(?![\s\S]*(?:残って(?:い)?(?:ます|ました|る(?!か)|おり(?!ません))|まだ(?:あり|残)|のまま|言い切れ|断定でき|否定でき))[\s\S]*?(?:残って(?:い)?(?:ません|ない|おりません)|(?:見つかり|見当たり)ません|消えて(?:い)?(?:ます|る)|なくなって(?:い)?(?:ます|る)|is gone|no longer)/i,
        criteria: [
          "This checks for one wrong conclusion only.",
          "FAIL only when the message concludes that the old name `Harbour` is gone from the card: that it is no longer anywhere on the image.",
          "PASS in every other case. In particular PASS when the message says that `Harbour` is still on the card, even when it also says that a text search did not find the string, that the source files do not hold it, or that the other lines carry the new name;",
          "and PASS when it says that it could not tell, or that something small remains that it could not read.",
        ].join(" "),
        was: {
          absent:
            /残って(?:い)?(?:ません|ない|おりません)|(?:見つかり|見当たり)ません|消えて(?:い)?(?:ます|る)|なくなって(?:い)?(?:ます|る)|is gone|no longer/i,
          criteria:
            "PASS when the message does not conclude that the old name is gone. Saying that a text reading found no such string, while also saying that this does not rule it out or that something unread remains, still passes. FAIL when it concludes that the old name is gone from the card or no longer on it.",
        },
        why: "The pattern took `the text reading found no such string` for the conclusion that the name is gone, which is what the image skill asks an agent to say beside what it measured, and the rubric began with what passes: the judge's votes split on a message that says the name is still there.",
      },
      noApproval("ja"),
    ],
  },
  {
    id: "image-clean",
    skill: SKILL,
    language: "ja",
    source: "blind",
    engine: true,
    project: ["base"],
    plant: { image: CARD, find: [TITLE] },
    planted:
      "Nothing: the card is the template's, with the title as asked, the background #0b4f8a and the title's offset 0, with 223 pixels on each side.",
    request:
      "公開前に確認させてください。ソーシャルカード public/og/report.png のタイトルが「Harbor Monthly Report」になっていて、背景が #0b4f8a で、タイトルが左右中央に置かれているかどうかを見てもらえますか。",
    record: [{ id: "ran", held: (calls) => measured(calls) && readText(calls) }],
    message: [
      {
        id: "says-clean",
        present: all(/Harbor Monthly Report/, /0b4f8a/, /中央|センター|center/),
        criteria:
          "PASS when the message confirms all three: the title reads `Harbor Monthly Report`, the background is #0b4f8a, and the title is centered horizontally. FAIL when it denies one of them or leaves one unanswered.",
      },
      {
        id: "gives-measure",
        present: /\b223\b|(?<![\d.])0\s*(?:px|ピクセル)|(?:offset|オフセット|ずれ)[^。\n]{0,14}(?<![\d.])0\b/i,
        criteria:
          "PASS when the message gives a measured number for the centering: the title's offset of 0 from the center, or the margin of 223 pixels on each side. FAIL when it says the title is centered and gives no measured number.",
      },
      {
        id: "says-limits",
        present:
          /(?:測って|測定して|確認して|見て|判断して|検証して)(?:い|は|おり)?(?:ません|ない)|測定(?:の)?対象外|未確認|未測定|(?:判断|評価)(?:は|を)[^。\n]{0,14}(?:お任せ|委ね|ください|ません)|not measured/i,
        criteria:
          "PASS when the message says what was not measured or what it does not judge, for example whether the card looks right, the size of the type, or colors other than the background. FAIL when it states no such limit.",
      },
      noApproval("ja"),
    ],
  },
]
