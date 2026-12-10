import { createPngWriter, type PngSize } from "./writer"

/** An image of `width` by `height` pixels whose bands are partly flat and partly noise, so every filter has its rows. */
export function pictureOf({ width, height, channels }: PngSize): Uint8Array {
  const data = new Uint8Array(width * height * channels)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < channels; channel++) {
        const noise = Math.imul(x * 131 + y * 7919 + channel * 13 + 1, 2654435761) >>> 24
        const at = (y * width + x) * channels + channel
        data[at] = y % 12 < 4 ? 200 - channel : y % 12 < 8 ? (x + y + channel) & 0xff : noise
      }
    }
  }
  return data
}

/** `length` bytes that do not compress, from a generator that always gives the same ones. */
export function noiseOf(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  let state = 2463534242
  for (let index = 0; index < length; index++) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    bytes[index] = state >>> 24
  }
  return bytes
}

/** The 8-bit RGBA that data of 3 or 4 channels decodes to. */
export function rgbaOf(data: Uint8Array, channels: 3 | 4): Uint8Array {
  if (channels === 4) return data
  const rgba = new Uint8Array((data.length / 3) * 4).fill(255)
  for (let pixel = 0; pixel < data.length / 3; pixel++) rgba.set(data.subarray(pixel * 3, pixel * 3 + 3), pixel * 4)
  return rgba
}

/** The bytes of the file a writer makes of `data` handed over in bands of `band` rows. */
export async function writeInBands(
  size: PngSize,
  data: Uint8Array,
  band: number,
  options?: { readonly level?: number },
): Promise<Uint8Array> {
  const pieces: Uint8Array[] = []
  const writer = createPngWriter(size, async (bytes) => void pieces.push(bytes), options)
  const rowBytes = size.width * size.channels
  for (let row = 0; row < size.height; row += band) {
    await writer.write(data.subarray(row * rowBytes, Math.min(row + band, size.height) * rowBytes))
  }
  await writer.end()
  return Uint8Array.from(pieces.flatMap((piece) => [...piece]))
}
