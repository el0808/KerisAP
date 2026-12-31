import WebKit

enum SupportLink {
    static func permits(_ url: URL?, clicked: Bool, trustedPage: Bool) -> Bool {
        let official = "https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/"
        guard clicked, trustedPage, let url else { return false }
        return url.absoluteString == official || url.absoluteString == GitHubReleases.page.absoluteString
    }
}

/// Transparent hit target above the decorative logo. Keep the page tabs,
/// traffic lights and model interactions out of this region.
private final class WindowHandle: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
}

/// Only the bundled main frame can send a request. The web layer cannot choose
/// a probe executable, its arguments, a HID command, or a file to load.
@MainActor
final class SettingsPage: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private let entry: URL
    private let monitor: DeviceMonitor?
    private let preferences: LocalPreferences?
    private let updates: AppUpdates?
    private var closed = false
    private var demo: Bool { monitor == nil }
    let web: WKWebView
    private let handle = WindowHandle()

    init(entry: URL, monitor: DeviceMonitor?, preferences: LocalPreferences? = nil, updates: AppUpdates? = nil) {
        self.entry = entry
        self.monitor = monitor
        self.preferences = preferences
        self.updates = updates
        let config = WKWebViewConfiguration()
        let windowBindings = WKUserScript(source: """
            const nativeChrome = document.createElement('style');
            nativeChrome.textContent = '.traffic i { visibility: hidden !important }';
            document.head.appendChild(nativeChrome);
            // A selected DOM input can still belong to an inactive menu-bar app.
            // Clicks only. Snapshot updates and selection changes must never activate it.
            document.addEventListener('click', event => {
                if (!event.target.closest?.('[data-do="edit"], .dpiTyped')) return;
                if (!document.activeElement?.matches('.dpiTyped')) return;
                window.webkit.messageHandlers.kerisEditor.postMessage('dpi').catch(() => {});
            });
            """, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient)
        config.userContentController.addUserScript(windowBindings)
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        web.navigationDelegate = self
        web.addSubview(handle)
        web.underPageBackgroundColor = .black
        web.allowsBackForwardNavigationGestures = false
        config.userContentController.addScriptMessageHandler(self, contentWorld: .defaultClient, name: "kerisEditor")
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
        guard !closed, message.webView === web, message.frameInfo.isMainFrame, isBundledPage(web.url),
              isBundledPage(message.frameInfo.request.url) else {
            replyHandler(nil, "Unsupported or untrusted request")
            return
        }
        if message.name == "kerisEditor" {
            guard message.world == .defaultClient, message.body as? String == "dpi",
                  let window = web.window, window.isVisible, !window.isMiniaturized else {
                replyHandler(nil, "Unavailable editor")
                return
            }
            if !NSApp.isActive { NSApp.activate(ignoringOtherApps: true) }
            if !window.isKeyWindow { window.makeKey() }
            window.makeFirstResponder(web)
            replyHandler(true, nil)
            return
        }
        guard message.name == "keris", let monitor, let body = message.body as? JSONFields else {
            replyHandler(nil, "Unsupported request")
            return
        }
        let reply: (JSONFields) -> Void = { replyHandler($0, nil) }
        if updates?.receive(body, reply: reply) == true { return }
        if preferences?.receive(body, reply: { [updates] values in
            var response = values
            if let updates {
                response["appVersion"] = updates.version
                response["appBuild"] = updates.build
            }
            reply(response)
        }) == true { return }
        if !monitor.receive(body, reply: reply) { replyHandler(nil, "Unsupported or untrusted request") }
    }

    // The page owns explicit review. Background snapshots never acknowledge
    // an interrupted save. A page without a listener can still refresh reads.
    func requestRefresh() {
        guard !closed, !web.isLoading, isBundledPage(web.url) else { monitor?.refresh(); return }
        web.evaluateJavaScript("window.dispatchEvent(new Event('keris:refresh',{cancelable:true}))") {
            [weak self] result, _ in
            guard let self, !self.closed, result as? Bool != false else { return }
            self.monitor?.refresh()
        }
    }

    func push(_ snapshot: [String: Any]) {
        guard !web.isLoading, isBundledPage(web.url) else { return }
        web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:snapshot}))",
                                arguments: ["snapshot": snapshot], in: nil, in: .page, completionHandler: nil)
    }

    func close() {
        closed = true
        web.configuration.userContentController.removeScriptMessageHandler(forName: "kerisEditor", contentWorld: .defaultClient)
        web.configuration.userContentController.removeScriptMessageHandler(forName: "keris", contentWorld: .page)
        web.navigationDelegate = nil
        web.stopLoading()
        web.removeFromSuperview()
    }
}
