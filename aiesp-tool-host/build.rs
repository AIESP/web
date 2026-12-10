use std::{env, fs, path::PathBuf};

fn main() {
    let path = "../web/platform/catalog/products.json";
    println!("cargo:rerun-if-changed={path}");
    let repository = fs::read(path).expect("AIESP product catalog");
    let catalog: serde_json::Value = serde_json::from_slice(&repository).expect("AIESP product catalog JSON");
    let items = catalog["items"].as_array().expect("AIESP product catalog items");
    let mut devices = String::from("&[\n");
    use std::fmt::Write;
    for item in items {
        let chip = match item["chip"].as_str() {
            Some("esp32") => "Esp32",
            Some("esp32s3") => "Esp32s3",
            _ => continue,
        };
        let runtime = &item["runtime"];
        if !matches!(runtime["status"].as_str(), Some("partial" | "diagnostic" | "supported"))
            || !runtime["flashMb"].as_u64().is_some_and(|size| size >= 4)
        {
            continue;
        }
        let id = item["id"].as_str().expect("Product ID");
        let board = runtime["board"].as_str().expect("Runtime board");
        writeln!(devices, "    ({id:?}, {board:?}, BuildChip::{chip}),").expect("Device entry");
    }
    devices.push_str("]\n");
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo build output directory"));
    fs::write(out.join("build-devices.rs"), devices).expect("Trusted build device table");
}
