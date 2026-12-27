fn main() {
    #[cfg(windows)]
    {
        if std::path::Path::new("assets/icon.ico").exists() {
            let mut res = winres::WindowsResource::new();
            res.set_icon("assets/icon.ico");
            res.set("ProductName", "STRYX Browser");
            res.set("FileDescription", "STRYX — Native Rust & WebView2 Browser");
            res.set("CompanyName", "Astral");
            res.set("LegalCopyright", "Astral — MIT License");
            if let Err(err) = res.compile() {
                println!("cargo:warning=winres skipped: {err}");
            }
        }
    }
    println!("cargo:rerun-if-changed=assets/icon.ico");
}

