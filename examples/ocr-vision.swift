// An example of a second OCR program for `webui_image_read`: it reads the text of one PNG with Apple's Vision
// framework, on macOS.
//
// Build it once, with Xcode or its command line tools installed:
//
//   swiftc -O ocr-vision.swift -o ocr-vision
//
// then name the built program in the `ocr_program` setting. The tool runs it with one argument, the path of a PNG,
// and reads one JSON object from its standard output:
//
//   {"name": "apple-vision", "lines": [{"text": "…", "confidence": 1, "box": {"x": 0, "y": 0, "width": 1, "height": 1}}]}
//
// A box is in pixels of the image from its top left, and a confidence is from 0 to 1. No line means no text was
// found. A failure is a message on standard error and an exit status other than 0, never an empty reply.

import CoreGraphics
import Foundation
import ImageIO
import Vision

/// Ends the program as a failed run, with what went wrong on standard error.
func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data((message + "\n").utf8))
  exit(1)
}

let arguments = CommandLine.arguments
guard arguments.count == 2 else { fail("usage: ocr-vision <image.png>") }
let url = URL(fileURLWithPath: arguments[1])
guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
  let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
else { fail("The image could not be read.") }

let width = Double(image.width)
let height = Double(image.height)
var lines: [[String: Any]] = []
var failure: String?

let request = VNRecognizeTextRequest { request, error in
  if let error {
    failure = "Vision failed: \(error.localizedDescription)"
    return
  }
  guard let observations = request.results as? [VNRecognizedTextObservation] else {
    failure = "Vision gave no result."
    return
  }
  for observation in observations {
    guard let best = observation.topCandidates(1).first else { continue }
    // Vision gives a box in fractions of the image from its lower left.
    let box = observation.boundingBox
    lines.append([
      "text": best.string,
      "confidence": (Double(best.confidence) * 1000).rounded() / 1000,
      "box": [
        "x": Int((box.minX * width).rounded()),
        "y": Int(((1 - box.maxY) * height).rounded()),
        "width": Int((box.width * width).rounded()),
        "height": Int((box.height * height).rounded()),
      ],
    ])
  }
}
request.recognitionLevel = .accurate
// A corrected reading is a guess at what was meant, and a check of what an image says wants what is there.
request.usesLanguageCorrection = false
if #available(macOS 13.0, *) {
  request.automaticallyDetectsLanguage = true
}

do {
  try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
} catch {
  fail("Vision failed: \(error.localizedDescription)")
}
if let failure { fail(failure) }

let reply: [String: Any] = ["name": "apple-vision", "lines": lines]
guard let json = try? JSONSerialization.data(withJSONObject: reply, options: [.sortedKeys]) else {
  fail("The result could not be written.")
}
FileHandle.standardOutput.write(json)
FileHandle.standardOutput.write(Data("\n".utf8))
