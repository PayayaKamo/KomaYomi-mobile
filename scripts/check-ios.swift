import Foundation
import Vision

// Reject a blank window, splash screen or startup error even when the process was launched.
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["en-US"]
let file = URL(fileURLWithPath: CommandLine.arguments[1])
try VNImageRequestHandler(url: file, options: [:]).perform([request])
let labels = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string.lowercased() }
guard labels.contains(where: { $0.contains("open project") }),
      labels.contains(where: { $0.contains("no projects yet") }) else {
    print("Waiting for the library screen.")
    exit(1)
}
print("Verified the project picker and empty library on \(file.lastPathComponent).")
