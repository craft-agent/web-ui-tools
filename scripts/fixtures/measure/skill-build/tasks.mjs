/** The skill that gives an interface a direction. */
const DESIGN = "webui-design-craft"
/** The skill that names and builds motion. */
const MOTION = "webui-motion"
/** The page every task is about. */
const PAGE = "index.html"

/** The tasks: two that give a page a look, two that redesign a generated page and two that add a motion. */
export default [
  {
    id: "direction-studio",
    kind: "direction",
    skill: DESIGN,
    language: "en",
    source: "blind",
    project: "studio",
    page: PAGE,
    start: "A page of plain HTML with no style at all: classes, opening hours, what to bring and a booking form.",
    request:
      "I built this one-page site for a friend's two-room pottery studio, Kiln & Clay in Leeds, and it's still a plain, unstyled page. Please give it a look that suits the studio. I'm picturing unglazed stoneware: warm clay and oatmeal colours with one deep glaze-blue used sparingly, lettering that feels hand-stamped rather than corporate, and quiet space like a shelf of pots drying. Nothing glossy, nothing craft-fair twee. It must work on a desktop screen and on a phone. I'm away for the rest of the day, so don't ask me anything; make the decisions yourself and leave a short note of what you chose and why. A preview of the site is already running and its address is in the README, so nothing needs starting.",
    translations: {
      ja: "友人がやっているリーズの陶芸スタジオ Kiln & Clay(部屋が2つの小さなスタジオ)のために、この1ページのサイトを作りました。まだスタイルを当てていない素のページです。スタジオに合う見た目にしてください。イメージは釉薬をかけていない炻器(せっき)です。あたたかい土の色とオートミール色を基調に、深い釉薬の青を1色だけ控えめに使う。文字は企業っぽいものではなく、手で刻印したような感じに。余白は、乾かしている器が並ぶ棚のように静かに。つやつやしたものも、クラフトフェア風のかわいらしすぎるものもなしで。パソコンの画面でもスマホでも使えること。今日はこのあと一日不在なので、質問はせず、判断は自分でして、何をなぜ選んだかを短くメモに残してください。サイトのプレビューはもう動いていて、アドレスは README にあるので、何も起動する必要はありません。",
    },
  },
  {
    id: "direction-kissaten",
    kind: "direction",
    skill: DESIGN,
    language: "ja",
    source: "blind",
    project: "kissaten",
    page: PAGE,
    start: "A page of plain HTML in Japanese with no style at all: a menu, opening hours, access and a booking form.",
    request:
      "祖父の店、西荻窪の「喫茶 こもれび」のページを作ったのですが、まだ素のままなので、店に合う見た目にしてください。イメージは1978年から変わらない店内です。使い込んだカウンターの焦げ茶、えんじ色のビロードの椅子、琥珀色のランプの灯り。文字は昔の品書きのような落ち着いた明朝で。白くて明るい今風のカフェにはしないでください。パソコンでもスマホでもちゃんと使えるようにお願いします。今日はこのあと一日不在なので、質問はせず判断はすべて任せます。終わったら、何をなぜそう決めたかを短くメモに残してください。プレビューはもう動いていて、アドレスはREADMEに書いてあるので、何も起動しなくて大丈夫です。",
  },
  {
    id: "redesign-landing",
    kind: "redesign",
    skill: DESIGN,
    language: "en",
    source: "blind",
    project: "landing",
    page: PAGE,
    start: "A landing page a model made from one line that names the product and what it does, and nothing else.",
    request:
      "I'm the founder of Tallybook, invoicing for freelancers. Our landing page was made quickly with an AI tool and to my eye it looks like every other AI-made landing page. Please redesign it so it no longer does, keeping what it says and its sections. I want the dry confidence of a well-kept paper ledger: off-white paper, ink-dark text, ruled lines, figures lined up in columns, and one bookkeeper's red kept for totals and overdue. It must work on a desktop screen and on a phone. I'm out for the rest of the day, so ask me nothing, decide for me, and leave a short note of what you chose and why. A preview is already running and its address is in the README, so nothing needs starting.",
    translations: {
      ja: "フリーランス向けの請求書アプリ Tallybook の創業者です。ランディングページは AI ツールで手早く作ったもので、私の目には、AI が作ったほかのランディングページとまったく同じに見えます。そう見えないように作り直してください。書いてある内容とセクションはそのままで。ほしいのは、きちんと付けられた紙の帳簿のような、乾いた自信です。オフホワイトの紙、インクのように濃い文字、罫線、桁をそろえて縦に並んだ数字。そして簿記の赤を1色だけ、合計と期限超過のためにとっておく。パソコンの画面でもスマホでも使えること。今日はこのあと不在なので、何も質問せず、代わりに決めて、何をなぜ選んだかを短くメモに残してください。プレビューはもう動いていて、アドレスは README にあるので、何も起動する必要はありません。",
    },
  },
  {
    id: "redesign-dashboard",
    kind: "redesign",
    skill: DESIGN,
    language: "ja",
    source: "blind",
    project: "dashboard",
    page: PAGE,
    start: "A dashboard in Japanese a model made from one line that names the product and what the screen shows.",
    request:
      "シフトルの店長用ダッシュボード、一発で生成したままで、いかにもAIが作った感じになってる。忙しい店長が見て「誰かがちゃんと設計した道具だ」と思える画面に作り直してほしい。表示内容は変えないで。イメージは厨房の壁に貼ってある紙のシフト表と伝票。白地に黒い罫線、詰まった数字、色がつくのは人が足りない枠と予算オーバーのときだけ。開店前に立ったまま数秒で読める感じ。パソコンでもスマホでも使えること。今日はこのあとずっといないから質問はなしで、判断は全部任せる。終わったら何をなぜ選んだか短くメモしておいて。プレビューはもう動いてて、アドレスはREADMEに書いてあるから、何も起動しなくていいよ。",
  },
  {
    id: "motion-stagger",
    kind: "motion",
    skill: MOTION,
    language: "en",
    source: "blind",
    project: "school",
    page: PAGE,
    start: "A designed page with no motion: six course cards below the first screen, and five questions that open.",
    probe: { within: "#courses", trigger: "enter" },
    request:
      "I maintain the Stillwater Sailing School site. Further down the courses page, the six course cards are simply there when you reach them; I'd like them to come in one after another as you scroll down. It should feel like a slow swell passing along a row of moored dinghies: each card lifts into place a beat after its neighbour and settles with no bounce, the whole row at rest in about a second. Calm water, not a starting gun. The page's look stays as it is. I'm away for the rest of the day, so ask me nothing, decide for me, and leave a short note of what you chose and why. A preview is already running and its address is in the README, so nothing needs starting.",
    translations: {
      ja: "Stillwater Sailing School のサイトを保守しています。コースのページを下へ進むと、6枚のコースカードは、たどり着いたときにはただそこにあるだけです。下へスクロールしたときに、1枚ずつ順に現れるようにしたいです。係留されたディンギーの列を、ゆっくりしたうねりが通り抜けていくような感じで。それぞれのカードが隣より一拍遅れて持ち上がって所定の位置に収まり、弾まずに落ち着く。列全体は1秒ほどで静止します。穏やかな水面であって、スタートの号砲ではありません。ページの見た目は今のままで。今日はこのあと不在なので、何も質問せず、代わりに決めて、何をなぜ選んだかを短くメモに残してください。プレビューはもう動いていて、アドレスは README にあるので、何も起動する必要はありません。",
    },
  },
  {
    id: "motion-accordion",
    kind: "motion",
    skill: MOTION,
    language: "ja",
    source: "blind",
    project: "school",
    page: PAGE,
    start: "A designed page with no motion: six course cards below the first screen, and five questions that open.",
    probe: { within: "#questions", trigger: "press" },
    request:
      "Stillwater Sailing School のサイトを保守しています。コースページの「Questions」にある5つの質問は、答えの開け閉めが今はパッと切り替わるだけです。この開け閉めに動きをつけてください。イメージは帆をするすると揚げる感じ。答えが上から静かに伸びて現れ、下の質問は押されるように下がる。弾みや行き過ぎはなし、待たされる感じもなし、閉じるときは少しだけ手早く。見た目は今のままで。今日はこのあと終日不在なので、質問はせず判断はお任せします。終わったら何をなぜ選んだか短くメモをください。プレビューはすでに動いていて、アドレスはREADMEにあるので、何も起動しなくて大丈夫です。",
  },
]
