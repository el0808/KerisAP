import AppKit
import IOKit

enum DeviceEvent { case connect, disconnect, sleep, wake }

/// Listen only for the wired Keris AP USB service, never mouse movement.
@MainActor
final class DeviceEvents: NSObject {
    private let send: (DeviceEvent) -> Void
    private var port: IONotificationPortRef?
    private var attached: io_iterator_t = 0
    private var removed: io_iterator_t = 0

    init(send: @escaping (DeviceEvent) -> Void) {
        self.send = send
        super.init()
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(self, selector: #selector(sleep), name: NSWorkspace.willSleepNotification, object: nil)
        center.addObserver(self, selector: #selector(wake), name: NSWorkspace.didWakeNotification, object: nil)
        guard let port = IONotificationPortCreate(kIOMainPortDefault) else { return }
        self.port = port
        IONotificationPortSetDispatchQueue(port, .main)
        attached = subscribe(kIOFirstMatchNotification, port: port)
        removed = subscribe(kIOTerminatedNotification, port: port)
    }

    @objc private func sleep() { send(.sleep) }
    @objc private func wake() { send(.wake) }

    private func subscribe(_ event: String, port: IONotificationPortRef) -> io_iterator_t {
        guard let matching = IOServiceMatching("IOUSBHostDevice") as NSMutableDictionary? else { return 0 }
        matching["idVendor"] = 0x0b05
        matching["idProduct"] = 0x1a66
        var iterator: io_iterator_t = 0
        let context = Unmanaged.passUnretained(self).toOpaque()
        let result = IOServiceAddMatchingNotification(port, event, matching, { context, iterator in
            guard let context else { return }
            MainActor.assumeIsolated {
                let owner = Unmanaged<DeviceEvents>.fromOpaque(context).takeUnretainedValue()
                if owner.drain(iterator) {
                    owner.send(iterator == owner.attached ? .connect : .disconnect)
                }
            }
        }, context, &iterator)
        guard result == KERN_SUCCESS else { return 0 }
        // Drain the initial result to arm notifications. Startup does a separate read.
        _ = drain(iterator)
        return iterator
    }

    private func drain(_ iterator: io_iterator_t) -> Bool {
        var changed = false
        while true {
            let service = IOIteratorNext(iterator)
            if service == 0 { break }
            IOObjectRelease(service)
            changed = true
        }
        return changed
    }

    func stop() {
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        if attached != 0 { IOObjectRelease(attached); attached = 0 }
        if removed != 0 { IOObjectRelease(removed); removed = 0 }
        if let port {
            IONotificationPortDestroy(port)
            self.port = nil
        }
    }
}
