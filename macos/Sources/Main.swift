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
        let demo = args.contains("--demo")
        var replay: URL?
        if let index = args.firstIndex(of: "--replay") {
            guard !demo, args.indices.contains(index + 1) else {
                fputs("Supply --demo or --replay <fixture>\n", stderr)
                exit(2)
            }
            replay = URL(fileURLWithPath: args[index + 1])
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let host = AppDelegate(entry: page, demo: demo,
                               probe: Bundle.main.url(forAuxiliaryExecutable: "keris-probe"), replay: replay)
        app.delegate = host
        withExtendedLifetime(host) { app.run() }
    }
}
