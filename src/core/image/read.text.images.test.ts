import { afterEach, describe, expect, mock, spyOn, test } from "bun:test"
import * as fs from "node:fs/promises"
import { readFile, realpath, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { removeTempDirs } from "../engine/engine.testing"
import { toolError } from "../page/load.testing"
import { decodePng } from "../png/decode"
import { fillBlock, flat, pixelOf, setPixel } from "./measure.testing"
import { BYTES_PER_PIXEL } from "./measure/rgba"
import { fakeOcr, type FakeOcr } from "./ocr/ocr.testing"
import { IMAGE_NAME, pngOf, writePng } from "./read.testing"
import { callText, contextOf, emptyEnv, fakeTesseract, printsJson, scratchDirs, textSetup } from "./read.text.testing"

afterEach(async () => {
  mock.restore()
  await removeTempDirs()
})

/** The paths of the images a fake Tesseract was handed. */
async function imagesHanded(fake: FakeOcr): Promise<string[]> {
  return (await fake.calls()).flatMap((call) => (call.args[0]?.endsWith(".png") ? [call.args[0]] : []))
}

describe("what an engine is handed", () => {
  test("is a PNG directly inside one directory under the temporary directory, never the file of the call", async () => {
    const fake = await fakeTesseract()
    const setup = await textSetup(fake.env)
    await callText(contextOf(setup))
    const handed = await imagesHanded(fake)
    expect(handed).toHaveLength(4)
    expect(new Set(handed.map((path) => basename(path)))).toEqual(new Set(["original.png", "foreground.png"]))
    expect(new Set(handed.map((path) => dirname(path))).size).toBe(1)
    expect(dirname(dirname(handed[0]!))).toBe(await realpath(tmpdir()))
    expect(handed).not.toContain(join(setup.cwd, IMAGE_NAME))
  })

  test("is run in that directory", async () => {
    const fake = await fakeTesseract()
    await callText(contextOf(await textSetup(fake.env)))
    const runs = (await fake.calls()).filter((call) => call.args[0]?.endsWith(".png"))
    expect(runs.map((call) => call.cwd)).toEqual(runs.map((call) => dirname(call.args[0]!)))
  })

  test("is removed when the call ends", async () => {
    const fake = await fakeTesseract()
    await callText(contextOf(await textSetup(fake.env)))
    const [handed] = await imagesHanded(fake)
    await expect(readFile(handed!)).rejects.toThrow()
    await expect(fs.stat(dirname(handed!))).rejects.toThrow()
  })

  test("is removed when the call fails", async () => {
    const fake = await fakeTesseract()
    const open = fs.open
    let scratch = ""
    spyOn(fs, "open").mockImplementation(async (path, flags, mode) => {
      if (String(path).endsWith("foreground.png")) {
        scratch = dirname(String(path))
        throw new Error("disk full")
      }
      return open(path, flags, mode)
    })
    await expect(callText(contextOf(await textSetup(fake.env)))).rejects.toThrow("disk full")
    expect(scratch).not.toBe("")
    await expect(fs.stat(scratch)).rejects.toThrow()
  })

  test("is removed when the call is aborted, and the abort rejects the call", async () => {
    const fake = await fakeTesseract({ "original-3": "exec sleep 30" })
    const controller = new AbortController()
    const ctx = { ...contextOf(await textSetup(fake.env)), signal: controller.signal }
    const outcome = callText(ctx).then(
      () => undefined,
      (error: unknown) => error,
    )
    while ((await imagesHanded(fake)).length === 0) await Bun.sleep(20)
    controller.abort()
    expect(await outcome).toMatchObject({ name: "AbortError" })
    await expect(fs.stat(dirname((await imagesHanded(fake))[0]!))).rejects.toThrow()
  })
})

describe("a call with no engine", () => {
  test("has no reading and no failure, and says the engine is missing", async () => {
    const setup = await textSetup(await emptyEnv())
    const result = await callText(contextOf(setup), { find: ["anything"] })
    expect(result.readings).toEqual([])
    expect(result.failed).toEqual([])
    expect(result.not_run).toHaveLength(1)
    expect(result.not_run[0]).toMatchObject({ engine: "tesseract", reason: "engine_missing" })
    expect(typeof result.not_run[0]?.detail).toBe("string")
  })

  test("did not look for any string", async () => {
    const setup = await textSetup(await emptyEnv())
    const result = await callText(contextOf(setup), { find: ["one", "two"] })
    expect(result.find).toEqual([
      { text: "one", found: null, in: [], searched: 0 },
      { text: "two", found: null, in: [], searched: 0 },
    ])
  })

  test("makes no directory under the temporary directory", async () => {
    const before = await scratchDirs()
    await callText(contextOf(await textSetup(await emptyEnv())))
    expect(await scratchDirs()).toEqual(before)
  })

  test("still refuses a damaged PNG", async () => {
    const setup = await textSetup(await emptyEnv())
    const whole = await pngOf(flat(4, 4, pixelOf("#000000")))
    await writeFile(join(setup.cwd, "cut.png"), whole.subarray(0, whole.length - 20))
    const error = await toolError(callText(contextOf(setup), { path: "cut.png" }))
    expect(error.code).toBe("invalid_argument")
  })
})

describe("the foreground image", () => {
  test("is made when the background covers half of the image", async () => {
    const fake = await fakeTesseract()
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.readings?.map(({ image }) => image)).toEqual(["original", "original", "foreground", "foreground"])
    expect(result.not_run).toEqual([])
  })

  test("is not made when it does not, which is said once and no engine is run on it", async () => {
    const fake = await fakeTesseract()
    const setup = await textSetup(fake.env)
    const quarters = flat(10, 10, pixelOf("#112233"))
    fillBlock(quarters, 0, 0, 10, 4, pixelOf("#445566"))
    fillBlock(quarters, 0, 4, 10, 3, pixelOf("#778899"))
    await writePng(setup.cwd, "quarters.png", quarters)
    const result = await callText(contextOf(setup), { path: "quarters.png" })
    expect(result.not_run).toEqual([{ image: "foreground", reason: "no_background" }])
    expect(result.readings?.map(({ image }) => image)).toEqual(["original", "original"])
    expect((await imagesHanded(fake)).map((path) => basename(path))).toEqual(["original.png", "original.png"])
  })

  test("is black where the foreground is, and `tolerance` changes which pixels those are", async () => {
    const setup = await textSetup(await emptyEnv())
    const image = flat(10, 10, pixelOf("#0b1f3a"))
    for (const x of [0, 1, 2, 3]) setPixel(image, x, 0, pixelOf("#0c1f3a"))
    await writePng(setup.cwd, "faint.png", image)
    const reader = await fakeOcr("reader", `cp "$1" "$dir/copy-$(basename "$1")"\n${printsJson({ lines: [] })}`)
    const ctx = contextOf({ ...setup, env: reader.env }, { ocr_program: [reader.path] })
    /** The number of black pixels of the foreground file the program was handed. */
    const blackPixels = async (): Promise<number> => {
      const { rgba } = decodePng(await readFile(join(reader.bin, "copy-foreground.png")))
      let black = 0
      for (let offset = 0; offset < rgba.length; offset += BYTES_PER_PIXEL) {
        if (rgba[offset] === 0 && rgba[offset + 1] === 0 && rgba[offset + 2] === 0) black++
      }
      return black
    }
    await callText(ctx, { path: "faint.png" })
    expect(await blackPixels()).toBe(4)
    await callText(ctx, { path: "faint.png", tolerance: 1 })
    expect(await blackPixels()).toBe(0)
  })

  test("and the original are written as RGB over white where a pixel is not opaque", async () => {
    const reader = await fakeOcr("reader", `cp "$1" "$dir/copy-$(basename "$1")"\n${printsJson({ lines: [] })}`)
    const setup = await textSetup(reader.env)
    const image = flat(4, 4, pixelOf("#000000", 0))
    setPixel(image, 0, 0, pixelOf("#ff0000"))
    await writePng(setup.cwd, "clear.png", image)
    await callText(contextOf(setup, { ocr_program: [reader.path] }), { path: "clear.png" })
    const { rgba } = decodePng(await readFile(join(reader.bin, "copy-original.png")))
    expect([...rgba.subarray(0, 4)]).toEqual([255, 0, 0, 255])
    expect([...rgba.subarray(4, 8)]).toEqual([255, 255, 255, 255])
  })
})
