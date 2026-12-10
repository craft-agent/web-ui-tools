import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { fakeOcr, printFixture } from "./ocr/ocr.testing"
import { callText, contextOf, fakeTesseract, printsJson, textSetup } from "./read.text.testing"

afterEach(removeTempDirs)

/** What the original is read as in the two modes, and what the foreground is: the readings 0 to 3. */
const RUNS = {
  "original-3": printFixture("two-lines.tsv"),
  "original-11": printFixture("sparse-three-lines.tsv"),
  "foreground-3": printFixture("blank.tsv"),
  "foreground-11": printFixture("words-one-line.tsv"),
}

/** The result of a call whose fake Tesseract reads `RUNS`, looking for `find`. */
async function findIn(find: string[], runs: Record<string, string> = RUNS) {
  const fake = await fakeTesseract(runs)
  return (await callText(contextOf(await textSetup(fake.env)), { find })).find!
}

describe("find", () => {
  test("gives a string found in a reading of the original with its line, for each reading that holds it", async () => {
    expect(await findIn(["numbers are up"])).toEqual([
      {
        text: "numbers are up",
        found: true,
        in: [
          { reading: 0, lines: [1] },
          { reading: 1, lines: [1] },
        ],
        searched: 4,
      },
    ])
  })

  test("gives a string found only in a reading of the foreground", async () => {
    expect(await findIn(["hello world"])).toEqual([
      { text: "hello world", found: true, in: [{ reading: 3, lines: [0] }], searched: 4 },
    ])
  })

  test("finds a string broken over two lines, and gives both lines", async () => {
    const [entry] = await findIn(["the team numbers"])
    expect(entry?.in[0]).toEqual({ reading: 0, lines: [0, 1] })
  })

  test("finds a string across words an engine cut apart, as the Japanese fixture is", async () => {
    const [entry] = await findIn(["ダッシュボード"], { "original-3": printFixture("japanese.tsv") })
    expect(entry).toEqual({ text: "ダッシュボード", found: true, in: [{ reading: 0, lines: [0] }], searched: 4 })
  })

  test.each(["QUARTERLY REPORT", "quarterlyreport", "Qua rter ly   Re port", "\tthe\nteam "])(
    "does not mind case or white space: %j",
    async (needle) => {
      const [entry] = await findIn([needle])
      expect(entry?.found).toBe(true)
      expect(entry?.in[0]).toEqual({ reading: 0, lines: [0] })
    },
  )

  test("matches text an engine gave with spaces to a string without them, and the other way round", async () => {
    const runs = { "original-3": printFixture("japanese.tsv") }
    expect((await findIn(["売上ダッシュ"], runs))[0]?.found).toBe(true)
    expect((await findIn(["売上 ダッ シュ ボー ド 2026"], runs))[0]?.found).toBe(true)
  })

  test("normalizes by NFKC: a wide letter is its plain one", async () => {
    const [entry] = await findIn(["ＨＥＬＬＯ　ＷＯＲＬＤ"])
    expect(entry?.in).toEqual([{ reading: 3, lines: [0] }])
  })

  test("says a string no reading holds is not found, with how many readings were searched", async () => {
    expect(await findIn(["nothere"])).toEqual([{ text: "nothere", found: false, in: [], searched: 4 }])
  })

  test("keeps the strings in the caller's order, each as it was given", async () => {
    const entries = await findIn(["Zzz", "MARCH", " hello "])
    expect(entries.map(({ text, found }) => [text, found])).toEqual([
      ["Zzz", false],
      ["MARCH", true],
      [" hello ", true],
    ])
  })

  test("lists the lines of several occurrences in one reading once each, in order", async () => {
    const reader = await fakeOcr(
      "reader",
      printsJson({
        lines: [{ text: "ab ab" }, { text: "x" }, { text: "AB" }, { text: "y" }, { text: "a" }, { text: "b" }],
      }),
    )
    const setup = await textSetup(reader.env)
    const result = await callText(contextOf(setup, { ocr_program: [reader.path] }), { find: ["ab"] })
    expect(result.find).toEqual([
      {
        text: "ab",
        found: true,
        in: [
          { reading: 0, lines: [0, 2, 4, 5] },
          { reading: 1, lines: [0, 2, 4, 5] },
        ],
        searched: 2,
      },
    ])
  })

  test("is not looked for, and says so, when every run failed to read", async () => {
    const failing = {
      "original-3": "exit 1",
      "original-11": "exit 1",
      "foreground-3": "exit 1",
      "foreground-11": "exit 1",
    }
    const [entry] = await findIn(["anything"], failing)
    expect(entry).toEqual({ text: "anything", found: null, in: [], searched: 0 })
  })
})
