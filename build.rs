fn main() {
    #[cfg(windows)]
    {
        if std::path::Path::new("assets/icon.ico").exists() {
            let ver = env!("CARGO_PKG_VERSION");
            let mut res = winres::WindowsResource::new();
            res.set_icon("assets/icon.ico");
            res.set("ProductName", "STRYX Browser");
            res.set("FileDescription", "STRYX Browser — Native Rust & WebView2");
            res.set("CompanyName", "Astral");
            res.set("LegalCopyright", "Astral — MIT License");
            res.set("FileVersion", ver);
            res.set("ProductVersion", ver);
            if let Err(err) = res.compile() {
                println!("cargo:warning=winres skipped: {err}");
            }
        }
    }
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=Cargo.toml");
}
