import AppKit
import IOKit

enum DeviceEvent { case connect, disconnect, receiversChanged, sleep, wake }

/// Listen for AP and receiver USB services, never mouse movement.
@MainActor
final class DeviceEvents: NSObject {
    private let send: (DeviceEvent) -> Void
    private var port: IONotificationPortRef?
    private var notifications = [io_iterator_t: DeviceEvent]()

    init(send: @escaping (DeviceEvent) -> Void) {
        self.send = send
        super.init()
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(self, selector: #selector(sleep), name: NSWorkspace.willSleepNotification, object: nil)
        center.addObserver(self, selector: #selector(wake), name: NSWorkspace.didWakeNotification, object: nil)
        guard let port = IONotificationPortCreate(kIOMainPortDefault) else { return }
        self.port = port
        IONotificationPortSetDispatchQueue(port, .main)
        for product in KerisAP.products {
            let wired = product == KerisAP.wired
            subscribe(kIOFirstMatchNotification, product: product, port: port, change: wired ? .connect : .receiversChanged)
            subscribe(kIOTerminatedNotification, product: product, port: port, change: wired ? .disconnect : .receiversChanged)
        }
    }

    @objc private func sleep() { send(.sleep) }
    @objc private func wake() { send(.wake) }

    private func subscribe(_ event: String, product: Int, port: IONotificationPortRef, change: DeviceEvent) {
        guard let matching = IOServiceMatching("IOUSBHostDevice") as NSMutableDictionary? else { return }
        matching["idVendor"] = KerisAP.vendor
        matching["idProduct"] = product
        var iterator: io_iterator_t = 0
        let context = Unmanaged.passUnretained(self).toOpaque()
        let result = IOServiceAddMatchingNotification(port, event, matching, { context, iterator in
            guard let context else { return }
            MainActor.assumeIsolated {
                let owner = Unmanaged<DeviceEvents>.fromOpaque(context).takeUnretainedValue()
                if let change = owner.notifications[iterator], owner.drain(iterator) {
                    owner.send(change)
                }
            }
        }, context, &iterator)
        guard result == KERN_SUCCESS else { return }
        // Drain the initial result to arm notifications. Startup does a separate read.
        notifications[iterator] = change
        _ = drain(iterator)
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
        for iterator in notifications.keys { IOObjectRelease(iterator) }
        notifications.removeAll()
        if let port {
            IONotificationPortDestroy(port)
            self.port = nil
        }
    }
}
