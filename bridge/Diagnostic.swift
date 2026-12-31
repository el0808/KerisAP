import Foundation

/// Communicate with one bounded, packaged Rust endpoint. Stage observations
/// have no page-accessible endpoint and cannot carry configuration bytes.
@main
enum Diagnostic {
    static func main() {
        let args = Array(CommandLine.arguments.dropFirst())
        if args.first == "--stage-stream" {
            let path = endpoint(args)
            while let input = try? FileHandle.standardInput.read(upToCount: 1), !input.isEmpty {
                guard input.first == 63 else { reject() } // ASCII '?'
                let hint = readStage(replay: path)
                do { try FileHandle.standardOutput.write(contentsOf: hint) }
                catch { return }
            }
            return
        }
        #if KERIS_INTERACTIVE
        if args.first == "--apply" {
            let session = args.count == 3 && args[1] == "--replay-session"
            let path = endpoint(args, option: session ? "--replay-session" : "--replay")
            let body = request()
            if session {
                guard let path else { reject() }
                print(applyReplaySession(request: body, path: path))
            } else {
                print(applySettings(request: body, replay: path))
            }
            return
        }
        #endif
        let guarded = args.first == "--inspect" && args.dropFirst(2).first == "--expected"
        guard let response = readSnapshot(arguments: args, expected: guarded ? request() : nil) else { reject() }
        print(response)
    }

    /// Keep the original JSON for Rust's duplicate-key checks. An oversized
    /// input must fail validation, even when a valid object fits in the prefix.
    static func request() -> String {
        let limit = 16 * 1024
        var data = Data()
        do {
            while data.count <= limit, let chunk = try FileHandle.standardInput.read(
                upToCount: limit + 1 - data.count), !chunk.isEmpty {
                data.append(chunk)
            }
        } catch { reject() }
        guard !data.isEmpty, let body = String(data: data, encoding: .utf8) else { reject() }
        return data.count > limit ? "" : body
    }

    /// A malformed replay option must never select a live transport.
    static func endpoint(_ args: [String], option: String = "--replay") -> String? {
        if args.count == 1 { return nil }
        guard args.count == 3, args[1] == option, !args[2].isEmpty else { reject() }
        return args[2]
    }

    static func reject() -> Never {
        fputs("Invalid operation or replay fixture.\n", stderr)
        exit(2)
    }
}
