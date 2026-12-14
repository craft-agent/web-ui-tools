"""The reader of the image measurement: it decodes PNG files with Pillow and draws images for it, and decides nothing.

Run as `python3 -I scripts/measure-image-pillow.py <command> ...`:

    version                       print one JSON line with the versions of Python and of Pillow
    decode <out dir> <file> ...   write each file's pixels as raw 8-bit RGBA into <out dir>, one JSON line a file
    draw <out dir>                read a JSON list of images on standard input, save each as <out dir>/<name>.png

Every line printed is one JSON object. A file or an image that fails gives `{"error": ...}` and the run goes on.
"""

from __future__ import annotations

import json
import os
import platform
import sys
from typing import Any

import PIL
from PIL import Image

#: The channels of a raw pixel: red, green, blue and alpha, a byte each.
CHANNELS = 4
#: The alpha of a pixel that is not transparent.
OPAQUE = 255
#: The mode Pillow gives a 16-bit grey image, whose conversion clips instead of taking the upper byte.
GREY16_MODE = "I;16"
#: How many bytes a 16-bit sample takes.
SAMPLE_BYTES = 2

#: The commands this program answers to.
USAGE = "usage: measure-image-pillow.py version | decode <out dir> <file>... | draw <out dir>"


def say(record: dict[str, Any]) -> None:
    """Prints one JSON object on a line of its own."""
    print(json.dumps(record, ensure_ascii=False), flush=True)


def reason(error: BaseException) -> str:
    """The first line of what an error says, led by its kind."""
    text = str(error).strip().splitlines()
    return f"{type(error).__name__}: {text[0]}" if text else type(error).__name__


def grey16_rgba(image: Image.Image) -> bytes:
    """Turns a 16-bit grey image into 8-bit RGBA by the upper byte of each sample.

    A transparency key is a full 16-bit sample, and a pixel is transparent where its sample is exactly it.
    """
    samples = image.tobytes()  # `I;16` is stored little-endian: the upper byte is the second of a pair
    low, high = samples[0::SAMPLE_BYTES], samples[1::SAMPLE_BYTES]
    key = image.info.get("transparency")
    out = bytearray(len(high) * CHANNELS)
    for channel in range(3):
        out[channel::CHANNELS] = high
    if key is None:
        out[3::CHANNELS] = bytes([OPAQUE]) * len(high)
    else:
        out[3::CHANNELS] = bytes(0 if (lo | hi << 8) == key else OPAQUE for lo, hi in zip(low, high))
    return bytes(out)


def rgba_bytes(image: Image.Image) -> bytes:
    """The image's samples as raw 8-bit RGBA, with no chunk that says how colors are shown applied."""
    if image.mode == GREY16_MODE:
        return grey16_rgba(image)
    return image.convert("RGBA").tobytes()


def decode_one(path: str, out_dir: str, index: int) -> dict[str, Any]:
    """Decodes one file and writes its raw bytes into the directory, or says why Pillow refuses it."""
    try:
        with Image.open(path) as image:
            image.load()
            mode = image.mode
            width, height = image.size
            raw = rgba_bytes(image)
    except Exception as error:  # Pillow raises many kinds; every one is a refusal
        return {"file": path, "error": reason(error)}
    target = os.path.join(out_dir, f"{index:05d}.rgba")
    with open(target, "wb") as handle:
        handle.write(raw)
    return {"file": path, "width": width, "height": height, "mode": mode, "raw": target}


def decode(out_dir: str, files: list[str]) -> None:
    """Prints one line for each file."""
    os.makedirs(out_dir, exist_ok=True)
    for index, path in enumerate(files):
        say(decode_one(path, out_dir, index))


def clipped(box: list[int], width: int, height: int) -> tuple[int, int, int, int] | None:
    """A box as `x, y, width, height` made the corners `left, top, right, bottom` inside the image, or nothing."""
    x, y, w, h = box
    left, top, right, bottom = max(x, 0), max(y, 0), min(x + w, width), min(y + h, height)
    return (left, top, right, bottom) if right > left and bottom > top else None


def painted(image: Image.Image, spec: dict[str, Any], value_of: Any) -> Image.Image:
    """Paints the ground, then each part in order; a later part covers an earlier one and nothing is blended."""
    width, height = image.size
    image.paste(value_of(spec["ground"]), (0, 0, width, height))
    for part in spec["parts"]:
        box = clipped(part["box"], width, height)
        if box is not None:
            image.paste(value_of(part["color"]), box)
    return image


def palette_image(spec: dict[str, Any]) -> tuple[Image.Image, dict[str, Any]]:
    """A palette image of the spec's colors in the order they are first met, and the options its save needs."""
    colors: list[tuple[int, ...]] = []
    for color in [spec["ground"], *(part["color"] for part in spec["parts"])]:
        if tuple(color) not in colors:
            colors.append(tuple(color))
    if len(colors) > 256:
        raise ValueError("a palette holds 256 colors at most")
    image = Image.new("P", (spec["width"], spec["height"]))
    image.putpalette([channel for color in colors for channel in color[:3]])
    painted(image, spec, lambda color: colors.index(tuple(color)))
    alphas = bytes(color[3] for color in colors)
    options = {"transparency": alphas} if any(alpha < OPAQUE for alpha in alphas) else {}
    return image, options


def grey16_image(spec: dict[str, Any]) -> Image.Image:
    """A 16-bit grey image; each color is one 16-bit sample."""
    width, height = spec["width"], spec["height"]
    buffer = bytearray(width * height * SAMPLE_BYTES)

    def fill(box: tuple[int, int, int, int], sample: int) -> None:
        left, top, right, bottom = box
        row = sample.to_bytes(SAMPLE_BYTES, "little") * (right - left)
        for y in range(top, bottom):
            start = (y * width + left) * SAMPLE_BYTES
            buffer[start : start + len(row)] = row

    fill((0, 0, width, height), spec["ground"])
    for part in spec["parts"]:
        box = clipped(part["box"], width, height)
        if box is not None:
            fill(box, part["color"])
    return Image.frombytes(GREY16_MODE, (width, height), bytes(buffer))


def image_of(spec: dict[str, Any]) -> tuple[Image.Image, dict[str, Any]]:
    """The image a spec describes in its form, and the options its save needs."""
    form, size = spec["form"], (spec["width"], spec["height"])
    if form == "palette":
        return palette_image(spec)
    if form == "grey16":
        return grey16_image(spec), {}
    modes = {
        "rgb8": ("RGB", lambda c: (c[0], c[1], c[2])),
        "rgba8": ("RGBA", lambda c: (c[0], c[1], c[2], c[3])),
        "grey8": ("L", lambda c: c[0]),
        "grey-alpha8": ("LA", lambda c: (c[0], c[3])),
        "bilevel": ("1", lambda c: OPAQUE if c[0] else 0),
    }
    if form not in modes:
        raise ValueError(f"unknown form {form}")
    mode, value_of = modes[form]
    return painted(Image.new(mode, size), spec, value_of), {}


def draw_one(spec: dict[str, Any], out_dir: str) -> dict[str, Any]:
    """Draws and saves one image, or says why it could not."""
    try:
        image, options = image_of(spec)
        target = os.path.join(out_dir, f"{spec['name']}.png")
        image.save(target, format="PNG", **options)
    except Exception as error:  # a bad spec or a refusal of the save is told, and the next image goes on
        return {"name": spec.get("name"), "error": reason(error)}
    return {"name": spec["name"], "form": spec["form"], "width": spec["width"], "height": spec["height"], "file": target}


def draw(out_dir: str) -> None:
    """Reads the list of images on standard input and prints one line for each."""
    os.makedirs(out_dir, exist_ok=True)
    for spec in json.load(sys.stdin):
        say(draw_one(spec, out_dir))


def main(argv: list[str]) -> int:
    """Runs the command; gives the exit status."""
    command, rest = (argv[0], argv[1:]) if argv else ("", [])
    if command == "version":
        say({"python": platform.python_version(), "pillow": PIL.__version__})
    elif command == "decode" and rest:
        decode(rest[0], rest[1:])
    elif command == "draw" and len(rest) == 1:
        draw(rest[0])
    else:
        print(USAGE, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
