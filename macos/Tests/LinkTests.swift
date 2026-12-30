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
        print("PASS exact ASUS support link only, trusted user navigation required")
    }
}
