import Foundation

extension NativeContract {
    static func appUpdates() async throws {
        let result = await GitHubReleases.check(installed: "0.3.2") { request in
            guard request.url?.absoluteString == "https://api.github.com/repos/el0808/KerisAP/releases/latest",
                  request.httpMethod == "GET", request.httpBody == nil,
                  request.value(forHTTPHeaderField: "Authorization") == nil,
                  let url = request.url else { throw Failure("Unexpected update request") }
            let body = #"{"tag_name":"v0.3.10","draft":false,"prerelease":false}"#
            return (Data(body.utf8), HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!)
        }
        guard result == .available("0.3.10") else { throw Failure("Newer patch version not offered") }
        print("PASS latest stable application release, numeric patch ordering and anonymous request")
        func check(_ body: String, status: Int = 200) async -> GitHubReleases.Result {
            await GitHubReleases.check(installed: "0.3.2") { request in
                (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
            }
        }
        for (tag, expected) in [("v0.3.2", GitHubReleases.Result.current), ("v0.2.99", .current),
                               ("v0.3.3", .available("0.3.3")), ("v0.4.0", .available("0.4.0")), ("v1.0.0", .available("1.0.0")),
                               ("v0.3.2-build.7", .unavailable), ("v1.2.3/other", .unavailable),
                               ("v1..2", .unavailable), ("v2.01.0", .unavailable), ("v0.4", .unavailable)] {
            let json = #"{"tag_name":"\#(tag)","draft":false,"prerelease":false}"#
            guard await check(json) == expected else { throw Failure("Incorrect release decision for \(tag)") }
        }
        for body in [#"{"tag_name":"v9.1.0","draft":true,"prerelease":false}"#,
                     #"{"tag_name":"v9.1.0","draft":false,"prerelease":true}"#, "not-json", "{}"] {
            guard await check(body) == .unavailable else { throw Failure("Not a published release") }
        }
        let offline = await GitHubReleases.check(installed: "0.3.2") { _ in throw URLError(.timedOut) }
        guard offline == .unavailable, await check("{}",status: 500) == .unavailable,
              await check("{}",status: 404) == .missing, await check("{}",status: 429) == .limited,
              await check("{}",status: 403) == .limited else { throw Failure("Release lookup error handling") }
        print("PASS installed, stable, unpublished, malformed, offline and rate-limited results")
    }
}
