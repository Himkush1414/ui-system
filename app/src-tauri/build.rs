fn main() {
    // The product's name has one home, `productName` in tauri.conf.json.
    let conf = std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json");
    let name = conf.split("\"productName\": \"").nth(1).and_then(|s| s.split('"').next()).expect("productName");
    println!("cargo:rustc-env=APP_NAME={name}");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    // The exe's own icon: without this a new logo stayed out of it.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
