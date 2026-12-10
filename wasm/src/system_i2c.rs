//! Cold ABI for opt-in, physically routed I²C assemblies.
use super::{bytes, Emu, MachineKind};
use esp_soc::devices::system_i2c::{ChipKind, DeviceConfig, DevicePower, SystemI2c};

const RECORD_SIZE: usize = 8;

fn power(flags: u32, logic_mv: u32, servo_mv: u32) -> Option<DevicePower> {
    if flags & !3 != 0 { return None; }
    Some(DevicePower {
        connected: flags & 1 != 0,
        output_enabled: flags & 2 != 0,
        logic_mv: logic_mv.try_into().ok()?,
        servo_mv: servo_mv.try_into().ok()?,
    })
}

fn parse_record(row: &[u8; RECORD_SIZE]) -> Option<DeviceConfig> {
    let [kind, address, flags, reserved, logic_lo, logic_hi, servo_lo, servo_hi] = *row;
    let kind = match kind { 1 => ChipKind::Pca9685, 2 => ChipKind::As5600, _ => return None };
    if reserved != 0 { return None; }
    Some(DeviceConfig {
        kind,
        address,
        power: power(flags.into(), u16::from_le_bytes([logic_lo, logic_hi]).into(),
            u16::from_le_bytes([servo_lo, servo_hi]).into())?,
    })
}

/// Attach one preboot configuration of 1–8 devices to an explicitly supported board.
/// Each record is 8 bytes: model (1=PCA9685, 2=AS5600), 7-bit address, flags
/// (bit 0 connected, bit 1 output enabled), zero, logic mV LE u16, V+ mV LE u16.
/// The target board determines the real pins. Returns 0 on success, 1 on refusal.
/// # Safety
/// `e` is live/exclusive, and `p` is readable for `len` bytes for this call.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_v3_i2c_configure(e: *mut Emu, p: *const u8, len: usize) -> u32 {
    let e = unsafe { &mut *e };
    if e.booted || e.system_i2c.is_some() || len == 0 || len > 8 * RECORD_SIZE
        || !len.is_multiple_of(RECORD_SIZE) { return 1; }
    let (records, _) = unsafe { bytes(p, len) }.as_chunks::<RECORD_SIZE>();
    let Some(config) = records.iter().map(parse_record).collect::<Option<Vec<_>>>()
        else { return 1; };
    let Some(assembly) = SystemI2c::new(&config) else { return 1; };
    match &mut e.m {
        MachineKind::S3(machine) => {
            if !machine.bus.board.attach_system_i2c(assembly.clone()) { return 1; }
            machine.bus.attach_board_devices();
        }
        MachineKind::Esp32(machine) => {
            if !machine.bus.board.attach_system_i2c(assembly.clone()) { return 1; }
            machine.bus.attach_board_devices();
        }
        _ => return 1,
    }
    e.system_i2c = Some(assembly);
    0
}

/// Apply connection, logic supply and (for PCA9685) OE and load supply.
/// Returns 0 on success, 1 for unknown slot or invalid state.
/// # Safety
/// `e` is live/exclusive.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_v3_i2c_state(e: *mut Emu, slot: u32, flags: u32, logic_mv: u32, servo_mv: u32) -> u32 {
    let Some(power) = power(flags, logic_mv, servo_mv) else { return 1; };
    let accepted = unsafe { &mut *e }.system_i2c.as_ref().is_some_and(|assembly| assembly.set_power(slot as usize, power));
    u32::from(!accepted)
}

/// Read 16 PCA9685 channel observations in slot order. Each triple is
/// (frequency Hz, high pulse µs, duty); all are nominal logic output values.
/// Returns 0 on success, 1 if the slot does not select a PCA9685.
/// # Safety
/// `e` is live/exclusive and `p` is writable for 48 `f64` values.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_v3_pwm_read(e: *mut Emu, slot: u32, p: *mut f64) -> u32 {
    let Some(outputs) = unsafe { &mut *e }.system_i2c.as_ref().and_then(|assembly| assembly.pwm(slot as usize))
        else { return 1; };
    for (index, signal) in outputs.into_iter().enumerate() {
        unsafe {
            p.add(index * 3).write_unaligned(signal.frequency_hz);
            p.add(index * 3 + 1).write_unaligned(signal.pulse_width_us);
            p.add(index * 3 + 2).write_unaligned(signal.duty);
        }
    }
    0
}

/// Feed a physical shaft angle to the independent encoder. `valid = 0`
/// clears detection and keeps the last valid raw word; it never controls PWM.
/// Returns 0 on success, 1 for unknown slot or invalid input.
/// # Safety
/// `e` is live/exclusive.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_v3_angle_write(e: *mut Emu, slot: u32, angle_rad: f64, valid: u32) -> u32 {
    let accepted = valid <= 1 && unsafe { &mut *e }.system_i2c.as_ref()
        .is_some_and(|assembly| assembly.set_angle(slot as usize, angle_rad, valid == 1));
    u32::from(!accepted)
}
