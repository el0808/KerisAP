import Foundation

extension WindowTests {
    static func checkLinks() {
        let official = "https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/"
        func accepted(_ url: String, clicked: Bool = true, trusted: Bool = true) -> Bool {
            SupportLink.permits(URL(string: url), clicked: clicked, trustedPage: trusted)
        }
        check(accepted(official))
        check(!accepted(official, clicked: false))
        check(!accepted(official, trusted: false))
        check(!accepted(official + "?next=1"))
        check(!accepted(official.replacingOccurrences(of: "www.asus.com", with: "www.asus.com@localhost")))
        check(!accepted(official.replacingOccurrences(of: "https:", with: "http:")))
        check(!accepted("file:///etc/hosts"))
        let release = "https://github.com/el0808/KerisAP/releases/latest"
        check(accepted(release), "Expected the application release page to open")
        check(!accepted(release, clicked: false))
        check(!accepted(release, trusted: false))
        check(!accepted(release + "?url=other"))
        check(!accepted(release.replacingOccurrences(of: "KerisAP", with: "other")))
        check(!accepted(release.replacingOccurrences(of: "github.com", with: "github.com@localhost")))
        print("PASS exact ASUS and application release links only, trusted user navigation required")
    }
}
