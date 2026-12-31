use keris_probe::ReplaySession;
use serde_json::Value;

pub fn session(fixture: &Value) -> ReplaySession {
    ReplaySession::from_fixture(&serde_json::to_vec(fixture).unwrap()).unwrap()
}

/// Drop transport padding, not meaningful zeros such as the first profile
/// selector or the high byte of a multimedia action.
pub fn writes(mouse: &ReplaySession) -> Vec<String> {
    mouse.trace()["reports"]
        .as_array()
        .unwrap()
        .iter()
        .map(|frame| frame.as_str().unwrap())
        .filter(|frame| !frame.starts_with("00 12 "))
        .map(|frame| {
            let words: Vec<_> = frame.split_ascii_whitespace().collect();
            assert_eq!(words.len(), 65);
            let payload = match &words[..3] {
                ["00", "51", "21"] => 9,
                ["00", "50", "02"] => 4,
                ["00", "50", "03"] => 3,
                _ => panic!("unexpected simulated write {frame}"),
            };
            assert!(words[payload..].iter().all(|byte| *byte == "00"));
            words[..payload].join(" ")
        })
        .collect()
}
