import Foundation

/// Application releases use vMAJOR.MINOR.PATCH. Hardware firmware has a
/// separate version scheme and never participates in this check.
enum GitHubReleases {
    static let page = URL(string: "https://github.com/el0808/KerisAP/releases/latest")!
    private static let endpoint = URL(string: "https://api.github.com/repos/el0808/KerisAP/releases/latest")!
    typealias Load = @Sendable (URLRequest) async throws -> (Data, URLResponse)

    enum Result: Equatable, Sendable {
        case current, available(String), missing, limited, unavailable
    }

    private struct Release: Decodable {
        let tag_name: String
        let draft: Bool
        let prerelease: Bool
    }

    private static func components(_ value: String) -> [Int]? {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        var numbers = [Int]()
        for part in parts {
            guard part.utf8.count <= 9, let n = Int(part), n >= 0, String(n) == part else { return nil }
            numbers.append(n)
        }
        return numbers
    }

    // No cookies, credentials, disk cache or redirects to another host.
    private final class DirectOnly: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    static func latest(installed: String) async -> Result {
        await check(installed: installed) { request in
            let config = URLSessionConfiguration.ephemeral
            config.httpCookieStorage = nil
            config.urlCredentialStorage = nil
            config.urlCache = nil
            config.timeoutIntervalForResource = 16
            let session = URLSession(configuration: config)
            defer { session.invalidateAndCancel() }
            return try await session.data(for: request, delegate: DirectOnly())
        }
    }

    static func check(installed: String, load: Load) async -> Result {
        guard let local = components(installed) else { return .unavailable }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("KerisAP-macOS", forHTTPHeaderField: "User-Agent")
        do {
            let (data, response) = try await load(request)
            guard let http = response as? HTTPURLResponse, http.url == endpoint else { return .unavailable }
            switch http.statusCode {
            case 200: break
            case 404: return .missing
            case 403, 429: return .limited
            default: return .unavailable
            }
            let release = try JSONDecoder().decode(Release.self, from: data)
            guard !release.draft, !release.prerelease, release.tag_name.first == "v" else { return .unavailable }
            let latest = String(release.tag_name.dropFirst())
            guard let remote = components(latest) else { return .unavailable }
            return local.lexicographicallyPrecedes(remote) ? .available(latest) : .current
        } catch {
            return .unavailable
        }
    }
}
