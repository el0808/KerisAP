// Only fields with an end-to-end wired restore record in tracking/main.
// Validation and replay cannot modify this list at runtime.
pub fn writable() -> &'static [&'static str] {
    &["rate", "dpi", "activeStage", "snap", "angle", "idle", "low"]
}
