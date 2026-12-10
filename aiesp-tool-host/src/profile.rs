use serde::{Deserialize, Serialize};

pub const SDK_VERSION: &str = "v5.5.3";
pub const COMPILER_VERSION: &str = "esp-14.2.0_20251107";
pub const FLASH_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum BuildChip { Esp32, Esp32s3 }

impl BuildChip {
    pub const fn target(self) -> &'static str {
        match self { Self::Esp32 => "esp32", Self::Esp32s3 => "esp32s3" }
    }

    pub const fn id(self) -> &'static str {
        match self { Self::Esp32 => "esp-idf-v5.5.3-esp32", Self::Esp32s3 => "esp-idf-v5.5.3-esp32s3" }
    }

    pub fn from_target(target: &str) -> Option<Self> {
        [Self::Esp32, Self::Esp32s3].into_iter().find(|chip| chip.target() == target)
    }

    pub fn from_id(id: &str) -> Option<Self> {
        [Self::Esp32, Self::Esp32s3].into_iter().find(|chip| chip.id() == id)
    }

    pub const fn boot_offset(self) -> usize {
        match self { Self::Esp32 => 0x1000, Self::Esp32s3 => 0 }
    }

    // ESP-IDF v5.5.3 components/bootloader_support/include/esp_app_format.h.
    pub fn matches_image(self, image: &[u8]) -> bool {
        let chip_id = match self { Self::Esp32 => [0, 0], Self::Esp32s3 => [9, 0] };
        image.len() >= 24 && image[0] == 0xe9 && image[12..14] == chip_id
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct BuildDevice {
    pub product_id: String,
    pub board: String,
    pub chip: BuildChip,
}

impl BuildDevice {
    pub fn is_trusted(&self) -> bool {
        let products: &[(&str, &str, BuildChip)] = include!(concat!(env!("OUT_DIR"), "/build-devices.rs"));
        products.iter().any(|&(id, board, chip)| self.product_id == id && self.board == board && self.chip == chip)
    }
}
