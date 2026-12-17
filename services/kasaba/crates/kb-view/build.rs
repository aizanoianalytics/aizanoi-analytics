use std::{env, fs, path::PathBuf, process::Command};

const GNU: &str = "x86_64-pc-windows-gnu";
// miniquad 0.4.11: yalnız kullanılan Windows IME girişleri. DLL Windows'a aittir.
const IMM: &str = "LIBRARY IMM32.dll
EXPORTS
ImmGetCompositionStringW
ImmAssociateContextEx
ImmAssociateContext
ImmCreateContext
ImmSetCompositionWindow
ImmSetCandidateWindow
ImmGetOpenStatus
ImmSetOpenStatus
ImmGetContext
ImmReleaseContext
";

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if env::var("TARGET").unwrap() != GNU || env::var("HOST").unwrap() != GNU {
        return;
    }
    println!("cargo:rerun-if-env-changed=LIBRARY_PATH");
    println!("cargo:rerun-if-env-changed=PATH");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let rustc = env::var_os("RUSTC").unwrap();
    // Sadece dosya aramak yerine Cargo'nun bağlayıcısıyla sistem desteğini sına.
    let src = out.join("imm_probe.rs");
    fs::write(&src, "fn main() {}").unwrap();
    let mut probe = Command::new(&rustc);
    if let Ok(linker) = env::var("RUSTC_LINKER") {
        probe.arg(format!("-Clinker={linker}"));
    }
    if let Ok(flags) = env::var("CARGO_ENCODED_RUSTFLAGS") {
        probe.args(flags.split('\x1f').filter(|s| !s.is_empty()));
    }
    let result = probe
        .arg(src)
        .args(["-l", "imm32", "--out-dir"])
        .arg(&out)
        .output()
        .expect("imm32 bağlama denemesi");
    if result.status.success() {
        return;
    }
    let error = String::from_utf8_lossy(&result.stderr);
    assert!(error.contains("-limm32"), "Bağlayıcı denemesi: {error}");
    let sysroot = Command::new(rustc)
        .args(["--print", "sysroot"])
        .output()
        .unwrap();
    assert!(sysroot.status.success());
    let lld = PathBuf::from(String::from_utf8(sysroot.stdout).unwrap().trim())
        .join("lib/rustlib")
        .join(GNU)
        .join("bin/rust-lld.exe");
    fs::write(out.join("imm.def"), IMM).unwrap();
    let status = Command::new(lld)
        .current_dir(&out)
        .args([
            "-flavor",
            "link",
            "/lib",
            "/def:imm.def",
            "/machine:x64",
            "/out:libimm32.a",
        ])
        .status()
        .expect("imm32 eksik; rust-lld.exe bulunamadı");
    assert!(status.success(), "libimm32.a üretilemedi: {error}");
    println!("cargo:rustc-link-search=native={}", out.display());
}
