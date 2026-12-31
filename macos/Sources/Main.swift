import AppKit

@main
@MainActor
enum Main {
    static func main() {
        let args = CommandLine.arguments
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") else {
            fputs("Missing bundled Web/index.html\n", stderr)
            exit(1)
        }
        let fixture = Bundle.main.url(forResource: "advanced", withExtension: "json")
        guard let mode = try? LaunchMode(Array(args.dropFirst()), bundledFixture: fixture) else {
            fputs("Use one of --demo, --replay <file>, --practice, --replay-session <file>\n", stderr)
            exit(2)
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let host = AppDelegate(entry: page, demo: mode.demo,
                               probe: Bundle.main.url(forAuxiliaryExecutable: "keris-probe"),
                               replay: mode.replay, practice: mode.practice, updates: AppUpdates.bundled())
        app.delegate = host
        withExtendedLifetime(host) { app.run() }
    }
}
