//! Only the bundled diagnostic calls these bindings. Explicit compile-time
//! features keep the original reader independent of the configuration path.
uniffi::setup_scaffolding!();

#[uniffi::export]
fn read_snapshot(arguments: Vec<String>, expected: Option<String>) -> Option<String> {
    let reading = match expected {
        Some(input) => keris_probe::inspect_expected(&arguments, &input),
        None => keris_probe::run(&arguments),
    };
    reading.ok().map(|value| value.to_string())
}

/// The two-byte hint is never used as a confirmed snapshot or a write target.
#[uniffi::export]
fn read_stage(replay: Option<String>) -> Vec<u8> {
    keris_probe::stage::sample(replay.as_deref())
        .unwrap_or([0, 0])
        .to_vec()
}

#[cfg(feature = "interactive")]
#[uniffi::export]
fn apply_settings(request: String, replay: Option<String>) -> String {
    keris_probe::apply(&request, replay.as_deref())
}

#[cfg(feature = "interactive")]
#[uniffi::export]
fn apply_replay_session(request: String, path: String) -> String {
    keris_probe::apply_replay_session(&request, &path)
}
