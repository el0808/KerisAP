import Foundation

/// Only this owner can hand a mutable fixture to the helper. No file path
/// originates in the WebView. Each launch starts with an independent copy.
final class PracticeSession {
    private let directory: URL
    let file: URL

    init(source: URL) throws {
        let manager = FileManager.default
        let attributes = try source.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard attributes.isRegularFile == true, let size = attributes.fileSize, (1...262144).contains(size) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let data = try Data(contentsOf: source)
        guard data.count == size, let fixture = try JSONSerialization.jsonObject(with: data) as? JSONFields,
              boolean(fixture["stateful"]) == true, let generation = integer(fixture["replayGeneration"]),
              generation > 0 else { throw CocoaError(.fileReadCorruptFile) }
        directory = manager.temporaryDirectory.appendingPathComponent("keris-session-" + UUID().uuidString, isDirectory: true)
        file = directory.appendingPathComponent("mouse.json")
        try manager.createDirectory(at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        do { try data.write(to: file, options: .withoutOverwriting) }
        catch {
            try? manager.removeItem(at: directory)
            throw error
        }
    }

    func close() { try? FileManager.default.removeItem(at: directory) }
    deinit { close() }
}

struct LaunchMode {
    let demo: Bool
    let replay: URL?
    let practice: PracticeSession?

    init(_ arguments: [String], bundledFixture: URL?) throws {
        let known = ["--demo", "--replay", "--practice", "--replay-session"]
        guard !arguments.contains(where: { $0.hasPrefix("--") && $0 != "--show" && !known.contains($0) }) else {
            throw CocoaError(.fileReadInvalidFileName)
        }
        let modes = arguments.filter(known.contains)
        guard modes.count <= 1 else { throw CocoaError(.fileReadInvalidFileName) }
        demo = modes.first == "--demo"
        var source = bundledFixture
        if let mode = modes.first, ["--replay", "--replay-session"].contains(mode),
           let index = arguments.firstIndex(of: mode) {
            guard arguments.indices.contains(index + 1), !arguments[index + 1].hasPrefix("-"),
                  !arguments[index + 1].isEmpty else { throw CocoaError(.fileReadInvalidFileName) }
            source = URL(fileURLWithPath: arguments[index + 1])
        }
        if modes.first == "--practice" || modes.first == "--replay-session" {
            #if KERIS_INTERACTIVE
            guard let source else { throw CocoaError(.fileNoSuchFile) }
            let session = try PracticeSession(source: source)
            practice = session
            replay = session.file
            #else
            throw CocoaError(.featureUnsupported)
            #endif
        } else {
            practice = nil
            replay = modes.first == "--replay" ? source : nil
        }
    }
}
