import { compareMeasures, refusalOf, viewOfPixels, viewOfTool } from "./measure-image-compare.mjs"
import { measuresOf, paintedRaw } from "./measure-image-pixels.mjs"

/** The three ways a drawn image is held, each with the name of the side on the left and of the one on the right. */
export const WAYS = {
  tool_drawn: ["the tool", "what was drawn"],
  reader_drawn: ["the reader", "what was drawn"],
  tool_reader: ["the tool", "the reader"],
}

/** What a side that refused a file said: `code: message` for the tool, the reader's own text for the reader. */
const saidOf = (side) => (side.error?.code ? `${side.error.code}: ${side.error.message}` : String(side.error))

/** What the tool read of a file that it did not refuse, for the record: its type, size and how the file stores pixels. */
const toolRead = ({ result }) => ({
  type: result.type,
  width: result.width,
  height: result.height,
  stored: result.stored,
})

/** What the reader read of a file that it did not refuse: its mode and size. */
const readerRead = ({ mode, width, height }) => ({ mode, width, height })

/** The side of a record: what it said when it refused, else what it read. */
const sideOf = (side, read) => (side.error === undefined ? read(side) : { refused: saidOf(side) })

/**
 * The record of one file of the corpus: the `tool`'s reply (`{ result }` or `{ error }`), the `reader`'s line
 * (`{ width, height, mode, raw }` or `{ error }`) and the `raw` bytes it wrote. It has the `refusal` (nothing when
 * both read the file) and, when both read it, the `answers` of each measure with both values.
 */
export function fileRecord({ file, tool, reader, raw }) {
  const refusal = refusalOf(tool.error !== undefined, reader.error !== undefined)
  const answers = refusal ? [] : compareMeasures(viewOfTool(tool.result), measuresOf(raw, reader.width, reader.height))
  return { file, refusal, tool: sideOf(tool, toolRead), reader: sideOf(reader, readerRead), answers }
}

/**
 * The record of one drawn image (`spec`, as `DRAWN` lists it), by the same rules and with the `answers` of each way it
 * is held, `{ tool_drawn, reader_drawn, tool_reader }`: a way is nothing when one of its sides refused the file.
 */
export function drawnRecord({ spec, tool, reader, raw }) {
  const { name, form, width, height } = spec
  const drawn = measuresOf(paintedRaw(spec), width, height)
  const refusal = refusalOf(tool.error !== undefined, reader.error !== undefined)
  const read = reader.error === undefined ? measuresOf(raw, reader.width, reader.height) : null
  const toolView = tool.error === undefined ? viewOfTool(tool.result) : null
  const ways = {
    tool_drawn: toolView && compareMeasures(toolView, drawn),
    reader_drawn: read && compareMeasures(viewOfPixels(read), drawn),
    tool_reader: toolView && read && compareMeasures(toolView, read),
  }
  return { name, form, width, height, refusal, tool: sideOf(tool, toolRead), reader: sideOf(reader, readerRead), ways }
}
