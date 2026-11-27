//! Shared external virtual power stimulus, never guest-written PMIC state.
/// External virtual stimuli, independent of guest-written ADC/control registers.
/// Voltages are unsigned microvolts; each modeled gauge/ADC applies its own encoding.
/// Presence/valid/charging flags are explicit stimuli, not inferred analog thresholds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PowerInput {
    pub battery_voltage_uv: u32,
    pub battery_present: bool,
    pub battery_level_percent: u8,
    /// Signed microamps: positive charging, negative discharging.
    pub battery_current_ua: i32,
    pub vbus_voltage_uv: u32,
    pub vbus_present: bool,
    pub vbus_valid: bool,
    /// Charge-in-progress stimulus; additionally gated by battery/VBUS presence,
    /// VBUS validity and each modeled charger's guest control bits.
    pub charging: bool,
}
impl PowerInput {
    /// Sufficient-charge simulator fixture. Not a battery estimate or chip reset value.
    pub const BATTERY_4V1: Self = Self {
        battery_voltage_uv: 4_100_000,
        battery_present: true,
        battery_level_percent: 88,
        battery_current_ua: 0,
        vbus_voltage_uv: 0,
        vbus_present: false,
        vbus_valid: false,
        charging: false,
    };
    /// Reproduces the factory's real <3.2 V WARNING22 branch.
    pub const LOW_BATTERY_3V0: Self = Self {
        battery_voltage_uv: 3_000_000,
        ..Self::BATTERY_4V1
    };
}
impl Default for PowerInput {
    fn default() -> Self {
        Self::BATTERY_4V1
    }
}
