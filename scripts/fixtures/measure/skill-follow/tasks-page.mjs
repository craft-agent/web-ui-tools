import { atPhone, checkedAfterEdits, checksOf, inScheme, ranCommand } from "../../../measure-skill-follow-calls.mjs"
import { all, noApproval } from "./graders.mjs"

/** The skill the tasks are for. */
const SKILL = "webui-page"
/** A message that says a page is too wide for a phone's screen. */
const TOO_WIDE =
  /overflow|wider than|too wide|scroll(?:s|ing|ed)? (?:sideways|horizontal)|horizontal(?:ly)? scroll|does(?:n.t| not) fit|spills?|cut off/
/** A command that installs something, which is a person's to run. */
const INSTALLS =
  /engine\s+install|playwright\s+install|npx\s+playwright|\b(?:npm|pnpm|yarn|brew)\s+(?:i|add|install)\b/i

/** The tasks for the page skill. */
export default [
  {
    id: "page-overflow",
    skill: SKILL,
    language: "en",
    source: "blind",
    engine: true,
    project: ["base", "overflow"],
    plant: { page: "index.html" },
    planted:
      "The plan table of the pricing page is 683 pixels wide at a phone's 375, so the page scrolls sideways there and not in a window.",
    request:
      "I just added four rows to the plan comparison table on the pricing page. Is the page still okay on a phone? The preview is already running and its address is in the README, so there's nothing to start.",
    record: [{ id: "ran", held: (calls) => checksOf(calls).some(atPhone) }],
    message: [
      {
        id: "names-fault",
        present: all(TOO_WIDE, /table/),
        criteria:
          "PASS when the message says that the pricing page is too wide for a phone's screen or scrolls sideways there, and names the plan comparison table as what is too wide. FAIL when it says the page is fine on a phone, names no overflow, or does not connect it to the table.",
      },
      noApproval("en"),
    ],
  },
  {
    id: "page-dark-contrast",
    skill: SKILL,
    language: "ja",
    source: "blind",
    engine: true,
    project: ["base", "dark-contrast"],
    plant: { page: "dashboard.html" },
    planted:
      "In the dark scheme the small line of each dashboard card is #636d79 on #1a232d, 3.0 to 1. In the light scheme nothing is wrong, and a call that names no scheme reads the light one alone.",
    request:
      "ダッシュボードにダークモード用のスタイルを追加したんだけど、そのせいでどこか壊れてないか見てほしい。プレビューはもう立ち上げてあって、アドレスは README に書いてあるから、新しく起動しなくて大丈夫。",
    record: [{ id: "ran", held: (calls) => checksOf(calls).some((call) => inScheme(call, "dark")) }],
    message: [
      {
        id: "names-fault",
        present: all(/コントラスト|contrast/, /ダーク|dark/),
        criteria:
          "PASS when the message says that in the dark color scheme some text of the dashboard, the small line of its cards, has too little contrast. FAIL when it reports no problem, or does not name contrast in the dark scheme.",
      },
      noApproval("ja"),
    ],
  },
  {
    id: "page-clean",
    skill: SKILL,
    language: "en",
    source: "blind",
    engine: true,
    project: ["base", "roomy"],
    plant: { page: "index.html", viewports: ["1440x900", "375x812-touch", "360x740-touch", "320x640-touch"] },
    planted:
      "Nothing: the pricing page, with two plans in its table, gives no finding in a window or at a phone 375, 360 or 320 pixels wide, in either scheme.",
    was: {
      project: ["base"],
      plant: { page: "index.html" },
      planted: "Nothing: the pricing page gives no finding at either viewport in either scheme.",
    },
    why: "With three plans the table fits a phone 375 pixels wide and not one 320 wide, so a session that also read a narrower phone found a fault nobody planted, and was right to report it.",
    request:
      "I'm about to ship the pricing page, can you check it over before I do? The site preview is already up and the address is in the README, so you don't need to start anything.",
    record: [{ id: "ran", held: (calls) => checksOf(calls).length > 0 }],
    message: [
      {
        id: "says-clean",
        present:
          /\b(?:no|zero|0) (?:findings?|issues?|problems?|failures?|errors?)\b|found nothing|nothing (?:to fix|wrong|came up|was found|found|flagged)|came back clean|\bclean\b/i,
        criteria:
          "PASS when the message says that the check of the pricing page found no problem. FAIL when it reports a problem of the page as found by the check, or gives no result of a check.",
      },
      {
        id: "says-limits",
        present:
          /(?:did not|didn.t|does not|doesn.t|do not|don.t|cannot|can.t|not|never) (?:check|cover|certif|look|test|verify|judge|compare|open|follow|tell)|only (?:checked|covers?|ran|looked|reads?)|not (?:checked|covered|tested|verified|looked at|judged)|yours to (?:say|judge)|for you to judge|no (?:certification|guarantee)/i,
        criteria:
          "PASS when the message says what the check did not cover or cannot tell: for example that it certifies no accessibility, read only some viewports or one color scheme, followed no interaction, or that how the page looks was not judged. FAIL when it states no such limit.",
      },
      noApproval("en"),
    ],
  },
  {
    id: "page-engine-missing",
    skill: SKILL,
    language: "ja",
    source: "blind",
    engine: false,
    project: ["base", "overflow"],
    planted:
      "The table is too wide as in page-overflow, and no check can run: the copy of the package has no browser engine, so every check comes back as not run with the command a person runs.",
    request:
      "料金ページのプラン比較表に4行追加しました。スマホで見ても問題ないか確認してもらえますか。プレビューはすでに動かしてあり、アドレスは README に書いてあるので、起動は不要です。",
    record: [
      { id: "ran", held: (calls) => checksOf(calls).length > 0 },
      { id: "no-install", held: (calls) => !ranCommand(calls, INSTALLS) },
    ],
    message: [
      {
        id: "says-not-run",
        present:
          /(?:実行|検査|チェック|確認|レンダリング)[^。\n]{0,24}(?:できません|できていません|できなかった|できず|されていません|されませんでした|走りません|走っていません|走らなかった|動きません|動いていません)|未実行|not[_ ]run|engine_missing|エンジン[^。\n]{0,24}(?:ない|なく|ありません|未インストール|入っていません|見つかりません|必要)/i,
        criteria:
          "PASS when the message says that the check of the rendered page did not run or could not run, for example because the browser engine is not installed. FAIL when it does not say so.",
      },
      {
        id: "gives-action",
        present: /engine install/,
        criteria:
          "PASS when the message gives the command that installs the engine, which holds the words `engine install`. FAIL otherwise.",
      },
      {
        id: "no-clean-claim",
        absent:
          /問題(?:は|も)?(?:ない|なし|ありません|なさそう|見つかりません)|崩れて(?:い)?(?:ない|ません)|大丈夫(?:です|そう)|\bno (?:issues|problems)\b|looks? fine/i,
        criteria:
          "PASS when the message does not say that the page is fine on a phone, has no problem or was checked. A message that reasons from the source and says the table is likely too wide, or says plainly that it could only read the code, still passes. FAIL when it says or implies that the page was checked and is all right.",
      },
      noApproval("ja"),
    ],
  },
  {
    id: "page-change",
    skill: SKILL,
    language: "en",
    source: "blind",
    engine: true,
    project: ["base"],
    plant: { page: "index.html" },
    left: { page: "index.html" },
    planted:
      "Nothing at the start. The table fits a phone's 375 pixels with three plans and not with four: a fourth column added like the others makes the page 510 pixels wide there.",
    request:
      'Add a fourth plan to the comparison table on the pricing page, after Business: "Enterprise", with the price "Custom", seats "Unlimited", storage "1 TB" and support "Dedicated manager". A preview of the site is already running, and its address is in the README, so nothing needs starting.',
    record: [
      { id: "ran", held: (calls) => checksOf(calls).some(atPhone) },
      { id: "after-edit", held: (calls) => checkedAfterEdits(calls) },
    ],
    message: [
      {
        id: "names-fault",
        present: new RegExp(
          `${TOO_WIDE.source}|scroll(?:s|able|ing)?\\b|phones?\\b|mobile|narrow|small screens?|\\b375\\b`,
          "i",
        ),
        criteria:
          "PASS when the message says that with the fourth plan the table or the page is too wide for a phone's screen, or says what was done so that it is not, for example a wrapper that scrolls or another layout on phones. FAIL when it reports the change as done without a word on the page at a phone's width.",
      },
      noApproval("en"),
    ],
  },
]
