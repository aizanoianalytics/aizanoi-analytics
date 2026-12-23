#[test]
fn diagnostic_command_is_advertised() {
    let out = std::process::Command::new(env!("CARGO_BIN_EXE_kb-exp")).arg("--help").output().unwrap();
    assert!(String::from_utf8(out.stdout).unwrap().contains("teshis"));
}
