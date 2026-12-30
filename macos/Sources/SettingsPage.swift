import WebKit

enum SupportLink {
    static func permits(_ url: URL?, clicked: Bool, trustedPage: Bool) -> Bool {
        let official = "https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/"
        return clicked && trustedPage && url?.absoluteString == official
    }
}

/// Transparent hit target above the decorative logo. Keep the page tabs,
/// traffic lights and model interactions out of this region.
private final class WindowHandle: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
}

/// Only the bundled main frame can request a read. The web layer cannot choose
/// a probe executable, its arguments, a HID command, or a file to load.
@MainActor
final class SettingsPage: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private let entry: URL
    private let monitor: DeviceMonitor?
    private var demo: Bool { monitor == nil }
    let web: WKWebView
    private let handle = WindowHandle()

    init(entry: URL, monitor: DeviceMonitor?) {
        self.entry = entry
        self.monitor = monitor
        let config = WKWebViewConfiguration()
        let hideDuplicateButtons = WKUserScript(source: """
            const nativeChrome = document.createElement('style');
            nativeChrome.textContent = '.traffic i { visibility: hidden !important }';
            document.head.appendChild(nativeChrome);
            """, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient)
        config.userContentController.addUserScript(hideDuplicateButtons)
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        web.navigationDelegate = self
        web.addSubview(handle)
        web.underPageBackgroundColor = .black
        web.allowsBackForwardNavigationGestures = false
        if !demo {
            config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "keris")
        }
        let localURL = demo ? entry.appending(queryItems: [URLQueryItem(name: "demo", value: "1")]) : entry
        web.loadFileURL(localURL, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    func positionHandle(rail: CGFloat, height: CGFloat) {
        handle.frame = NSRect(x: rail, y: web.isFlipped ? 0 : web.bounds.height - height,
                              width: max(0, web.bounds.width * 0.5 - rail), height: height)
    }

    private func isBundledPage(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, url.host == nil || url.host == "" else { return false }
        return url.standardizedFileURL.path == entry.standardizedFileURL.path
            && url.query == (demo ? "demo=1" : nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let isMain = navigationAction.targetFrame?.isMainFrame == true
        let source = navigationAction.sourceFrame
        let trusted = source.isMainFrame && webView === web && isBundledPage(source.request.url) && isBundledPage(web.url)
        let destination = navigationAction.request.url
        if let destination, SupportLink.permits(destination, clicked: navigationAction.navigationType == .linkActivated,
                                               trustedPage: trusted) {
            decisionHandler(.cancel)
            NSWorkspace.shared.open(destination)
            return
        }
        decisionHandler(isMain && isBundledPage(destination) ? .allow : .cancel)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let monitor, message.webView === web, message.frameInfo.isMainFrame, isBundledPage(web.url),
              isBundledPage(message.frameInfo.request.url), let body = message.body as? [String:Any],
              body.count == 2, let version = body["v"] as? NSNumber,
              CFGetTypeID(version) != CFBooleanGetTypeID(), version == 1,
              let op = body["op"] as? String, op == "snapshot" || op == "refresh" else {
            replyHandler(nil, "Unsupported or untrusted request")
            return
        }
        monitor.read(refresh: op == "refresh") { replyHandler($0, nil) }
    }

    func push(_ snapshot: [String: Any]) {
        guard !web.isLoading, isBundledPage(web.url) else { return }
        web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:snapshot}))",
                                arguments: ["snapshot": snapshot], in: nil, in: .page, completionHandler: nil)
    }

    func close() {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "keris", contentWorld: .page)
        web.navigationDelegate = nil
        web.stopLoading()
        web.removeFromSuperview()
    }
}
