pub mod hidapi_backend;
pub mod lock;
pub mod state;

use squire_core::transport::Transport;

/// One HID collection (macOS) or node (Linux) as `--list` shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    /// USB product id.
    pub product_id: u16,
    /// USB interface number (-1 when unknown).
    pub interface: i32,
    /// Linux: (usage page, usage) of every top-level collection of the node.
    pub collections: Option<Vec<(u16, u16)>>,
    /// macOS: the collection's usage page.
    pub usage_page: u16,
    /// macOS: the collection's usage.
    pub usage: u16,
    /// The product string.
    pub name: String,
    /// The path the transport opens.
    pub path: String,
}

/// A transport of this system that can also list what it sees (`--list`).
pub trait SystemTransport: Transport {
    /// Every HID collection or node of `vendor_id`, any product. Sends nothing.
    fn list(&self, vendor_id: u16) -> Vec<Listed>;
}

