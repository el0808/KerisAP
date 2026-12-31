fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|s| s == "--inspect")
        && args.get(2).is_some_and(|s| s == "--expected")
    {
        println!("{}", keris_probe::inspect_expected(&args, &request()?)?);
        return Ok(());
    }
    #[cfg(feature = "interactive")]
    if args.first().is_some_and(|x| x == "--apply") {
        let reply = match args.as_slice() {
            [_] => keris_probe::apply(&request()?, None),
            [_, flag, path] if flag == "--replay" && !path.is_empty() => {
                keris_probe::apply(&request()?, Some(path))
            }
            [_, flag, path] if flag == "--replay-session" && !path.is_empty() => {
                keris_probe::apply_replay_session(&request()?, path)
            }
            _ => return Err("invalid --apply arguments".into()),
        };
        println!("{reply}");
        return Ok(());
    }
    println!("{}", keris_probe::run(&args)?);
    Ok(())
}

fn request() -> std::io::Result<String> {
    use std::io::Read;
    let mut request = String::new();
    std::io::stdin()
        .take(keris_probe::REQUEST_LIMIT as u64 + 1)
        .read_to_string(&mut request)?;
    Ok(request)
}
