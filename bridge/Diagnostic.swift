import Foundation

// Keep the blocking HID call outside the menu process. Both the CLI diagnostic
// and the application use this same generated binding and device allowlist.
@main
enum Diagnostic {
    static func main() {
        guard let response = readSnapshot(arguments: Array(CommandLine.arguments.dropFirst())) else {
            fputs("Invalid read operation or replay fixture.\n", stderr)
            exit(2)
        }
        print(response)
    }
}
