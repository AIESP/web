//! Cold configuration and observations for pin-routed Roller485-Lite endpoints.
use super::{bytes, Emu, MachineKind};
use esp_soc::devices::roller485::{Roller485, RollerConfig, RollerFeedback, MAX_ROLLERS};

const RECORD_SIZE: usize = 8;
const ESP32_CLOCK_HZ: u64 = 240_000_000;

fn parse(row: &[u8; RECORD_SIZE]) -> Option<RollerConfig> {
    let [tx, rx, address, flags, lo, hi, reserved0, reserved1] = *row;
    if flags > 1 || reserved0 != 0 || reserved1 != 0 {
        return None;
    }
    Some(RollerConfig {
        pins: (tx, rx),
        address,
        connected: flags == 1,
        supply_mv: u16::from_le_bytes([lo, hi]),
    })
}

/// Configure preboot. Each 8-byte record holds TX GPIO, RX GPIO, address,
/// connected boolean, supply mV LE u16, and two reserved zero bytes.
/// # Safety
/// The emulator is live/exclusive. `p` is readable for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_roller485_configure(
    e: *mut Emu,
    p: *const u8,
    len: usize,
) -> u32 {
    let e = unsafe { &mut *e };
    if e.booted
        || e.roller485.is_some()
        || len == 0
        || len > MAX_ROLLERS * RECORD_SIZE
        || !len.is_multiple_of(RECORD_SIZE)
    {
        return 1;
    }
    let MachineKind::Esp32(machine) = &mut e.m else {
        return 1;
    };
    let (records, _) = unsafe { bytes(p, len) }.as_chunks();
    let Some(config) = records.iter().map(parse).collect::<Option<Vec<_>>>() else {
        return 1;
    };
    let Some(rollers) = Roller485::new(&config, ESP32_CLOCK_HZ) else {
        return 1;
    };
    if !machine.bus.board.attach_roller485(rollers.clone()) {
        return 1;
    }
    machine.bus.attach_board_devices();
    e.roller485 = Some(rollers);
    0
}

/// Set an individual motor's line connection and supply voltage.
/// # Safety
/// The emulator is live/exclusive.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_roller485_state(
    e: *mut Emu,
    slot: u32,
    connected: u32,
    supply_mv: u32,
) -> u32 {
    let Ok(supply_mv) = u16::try_from(supply_mv) else {
        return 1;
    };
    let accepted = connected <= 1
        && unsafe { &mut *e }
            .roller485
            .as_ref()
            .is_some_and(|rollers| rollers.set_state(slot as usize, connected == 1, supply_mv));
    u32::from(!accepted)
}

/// Record independent mechanical feedback. Angle and speed use rad and rad/s.
/// # Safety
/// The emulator is live/exclusive.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_roller485_feedback(
    e: *mut Emu,
    slot: u32,
    angle_rad: f64,
    speed_rad_s: f64,
    current_a: f64,
    voltage_v: f64,
    powered: u32,
) -> u32 {
    let accepted = powered <= 1
        && unsafe { &mut *e }
            .roller485
            .as_ref()
            .is_some_and(|rollers| {
                rollers.set_feedback(
                    slot as usize,
                    RollerFeedback {
                        angle_rad,
                        speed_rad_s,
                        current_a,
                        voltage_v,
                        powered: powered == 1,
                    },
                )
            });
    u32::from(!accepted)
}

/// Write 13 f64 fields. Connection, motor supply valid, output enabled,
/// target rad/s, current limit (A), supply (V), command count, feedback valid,
/// mechanical angle (rad), speed (rad/s), current (A), terminal voltage (V), applied drive power.
/// # Safety
/// The emulator is live/exclusive. `p` is writable for 13 f64 values.
#[no_mangle]
pub unsafe extern "C" fn esp32sim_roller485_observe(e: *mut Emu, slot: u32, p: *mut f64) -> u32 {
    let Some(state) = unsafe { &mut *e }
        .roller485
        .as_ref()
        .and_then(|rollers| rollers.observe(slot as usize))
    else {
        return 1;
    };
    let bit = |v: bool| f64::from(u8::from(v));
    let feedback = state.feedback.unwrap_or_default();
    let values = [
        bit(state.connected),
        bit(state.powered),
        bit(state.enabled),
        state.target_speed_rad_s,
        state.current_limit_a,
        state.supply_voltage_v,
        f64::from(state.accepted_commands),
        bit(state.feedback.is_some()),
        feedback.angle_rad,
        feedback.speed_rad_s,
        feedback.current_a,
        feedback.voltage_v,
        bit(feedback.powered),
    ];
    for (index, value) in values.into_iter().enumerate() {
        unsafe {
            p.add(index).write_unaligned(value);
        }
    }
    0
}
