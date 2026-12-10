import type { Colors } from "./colors"
import { damaged } from "./error"
import type { PngHeader } from "./header"

/**
 * Turns the samples of one row into 8-bit RGBA. The row's samples start at `start` in `src`, it has `width` pixels, and
 * the first pixel goes to `out` at `outStart`, each next one `outStep` bytes on.
 */
type RowExpander = (
  src: Uint8Array,
  start: number,
  width: number,
  out: Uint8Array,
  outStart: number,
  outStep: number,
) => void

/** A key value no sample equals, so a color key that is not set never matches. */
const NO_KEY = -1

/** Grey and indexed colors of up to eight bits: the sample is cut from its byte, then mapped by `put`. */
function packed(depth: number, put: (out: Uint8Array, at: number, sample: number) => void): RowExpander {
  const mask = 2 ** depth - 1
  return (src, start, width, out, outStart, outStep) => {
    let at = outStart
    for (let pixel = 0, bit = 0; pixel < width; pixel++, bit += depth, at += outStep) {
      put(out, at, (src[start + (bit >> 3)]! >> (8 - depth - (bit & 7))) & mask)
    }
  }
}

/** The row expander of the header's color type and bit depth, with the file's palette and color key. */
export function rowExpanderOf(header: PngHeader, colors: Colors): RowExpander {
  const depth = header.bitDepth
  const { palette } = colors
  const [key0, key1, key2] = [colors.key?.[0] ?? NO_KEY, colors.key?.[1] ?? NO_KEY, colors.key?.[2] ?? NO_KEY]
  switch (header.colorType) {
    case 0: {
      if (depth === 16) {
        return (src, start, width, out, outStart, outStep) => {
          for (let pixel = 0, from = start, at = outStart; pixel < width; pixel++, from += 2, at += outStep) {
            const grey = src[from]!
            out[at] = out[at + 1] = out[at + 2] = grey
            out[at + 3] = ((grey << 8) | src[from + 1]!) === key0 ? 0 : 255
          }
        }
      }
      const scale = 255 / (2 ** depth - 1)
      return packed(depth, (out, at, sample) => {
        out[at] = out[at + 1] = out[at + 2] = sample * scale
        out[at + 3] = sample === key0 ? 0 : 255
      })
    }
    case 2:
      if (depth === 16) {
        return (src, start, width, out, outStart, outStep) => {
          for (let pixel = 0, from = start, at = outStart; pixel < width; pixel++, from += 6, at += outStep) {
            out[at] = src[from]!
            out[at + 1] = src[from + 2]!
            out[at + 2] = src[from + 4]!
            const keyed =
              ((src[from]! << 8) | src[from + 1]!) === key0 &&
              ((src[from + 2]! << 8) | src[from + 3]!) === key1 &&
              ((src[from + 4]! << 8) | src[from + 5]!) === key2
            out[at + 3] = keyed ? 0 : 255
          }
        }
      }
      return (src, start, width, out, outStart, outStep) => {
        for (let pixel = 0, from = start, at = outStart; pixel < width; pixel++, from += 3, at += outStep) {
          const red = src[from]!
          const green = src[from + 1]!
          const blue = src[from + 2]!
          out[at] = red
          out[at + 1] = green
          out[at + 2] = blue
          out[at + 3] = red === key0 && green === key1 && blue === key2 ? 0 : 255
        }
      }
    case 3: {
      const entries = palette.length / 4
      return packed(depth, (out, at, sample) => {
        if (sample >= entries) throw damaged("A pixel has a palette index past the palette.")
        out[at] = palette[sample * 4]!
        out[at + 1] = palette[sample * 4 + 1]!
        out[at + 2] = palette[sample * 4 + 2]!
        out[at + 3] = palette[sample * 4 + 3]!
      })
    }
    case 4: {
      const step = depth / 8
      return (src, start, width, out, outStart, outStep) => {
        for (let pixel = 0, from = start, at = outStart; pixel < width; pixel++, from += 2 * step, at += outStep) {
          const grey = src[from]!
          out[at] = out[at + 1] = out[at + 2] = grey
          out[at + 3] = src[from + step]!
        }
      }
    }
    case 6: {
      const step = depth / 8
      return (src, start, width, out, outStart, outStep) => {
        for (let pixel = 0, from = start, at = outStart; pixel < width; pixel++, from += 4 * step, at += outStep) {
          out[at] = src[from]!
          out[at + 1] = src[from + step]!
          out[at + 2] = src[from + 2 * step]!
          out[at + 3] = src[from + 3 * step]!
        }
      }
    }
  }
}
