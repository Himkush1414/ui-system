//! The watchdog says who it is, like the app: name, maker, version and icon
//! under Properties > Details. A program without them looks like something to hide.
fn main() {
    // Name and maker have one home, tauri.conf.json.
    let path = "../app/src-tauri/tauri.conf.json";
    println!("cargo:rerun-if-changed={path}");
    println!("cargo:rerun-if-changed=../app/src-tauri/icons/icon.ico");
    let conf: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).expect(path)).expect("tauri.conf.json");
    let text = |v: &serde_json::Value| v.as_str().expect("a text in tauri.conf.json").to_string();
    let name = text(&conf["productName"]);
    let mut r = tauri_winres::WindowsResource::new();
    r.set_icon("../app/src-tauri/icons/icon.ico")
        .set("ProductName", &name)
        .set("FileDescription", &format!("{name} watchdog: puts Windows back"))
        .set("CompanyName", &text(&conf["bundle"]["publisher"]))
        .set("LegalCopyright", &text(&conf["bundle"]["copyright"]))
        .set("OriginalFilename", "ui-system-watchdog.exe");
    r.compile().expect("the watchdog's details");
}
