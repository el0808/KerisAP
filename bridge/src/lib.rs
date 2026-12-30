//! Only the bundled diagnostic executable calls this binding. The device
//! module enforces the exact two read scopes and isolates file replay.
uniffi::setup_scaffolding!();

#[uniffi::export]
fn read_snapshot(arguments: Vec<String>) -> Option<String> {
    keris_probe::run(&arguments).ok().map(|value| value.to_string())
}
