use esp_soc::{
    devices::roller485::{Roller485, RollerConfig, RollerFeedback, BAUD},
    uart::UartRoute,
};

const CLOCK_HZ: u64 = 240_000_000;
const CHARACTER: u64 = (CLOCK_HZ * 10).div_ceil(BAUD as u64);

fn device(address: u8, pins: (u8, u8)) -> RollerConfig {
    RollerConfig {
        pins,
        address,
        connected: true,
        supply_mv: 12000,
    }
}

fn route(tx: u8, rx: u8) -> UartRoute {
    UartRoute::new(2, 1 << tx, Some(rx), Some(BAUD))
}

fn crc8(data: &[u8]) -> u8 {
    data.iter().fold(0, |state, byte| {
        (0..8).fold(state ^ byte, |crc, _| (crc >> 1) ^ (0x8c * (crc & 1)))
    })
}

fn frame(command: u8, id: u8, data: &[u8], len: usize) -> Vec<u8> {
    let mut bytes = vec![0; len];
    bytes[0..2].copy_from_slice(&[command, id]);
    bytes[2..2 + data.len()].copy_from_slice(data);
    bytes[len - 1] = crc8(&bytes[..len - 1]);
    bytes
}

fn exchange(fleet: &Roller485, cycle: u64, on: UartRoute, request: &[u8]) -> Vec<u8> {
    for &byte in request {
        fleet.transmit(cycle, on, byte);
    }
    fleet
        .receive(cycle + 40 * CHARACTER)
        .into_iter()
        .flat_map(|packet| packet.data)
        .collect()
}

#[test]
fn vendor_frame_and_wire_deadlines() {
    let fleet = Roller485::new(&[device(0, (32, 33))], CLOCK_HZ).unwrap();
    // M5Stack V1 manual's motor-on example. 15-byte input, 17-byte output incl. AA55.
    let request = [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x68];
    let connected = route(32, 33);
    for byte in request {
        fleet.transmit(0, connected, byte);
    }
    assert_eq!(fleet.next_deadline(), Some(16 * CHARACTER));
    assert!(fleet.receive(15 * CHARACTER).is_empty());
    assert!(fleet.receive(16 * CHARACTER).is_empty());
    assert_eq!(fleet.next_deadline(), Some(17 * CHARACTER));
    let mut first = fleet.receive(17 * CHARACTER);
    assert_eq!(first[0].pin, 33);
    assert_eq!(first[0].baud, BAUD);
    assert_eq!(first[0].data, [0xaa]);
    first.extend(fleet.receive(33 * CHARACTER));
    assert_eq!(
        first.into_iter().flat_map(|r| r.data).collect::<Vec<_>>(),
        [0xaa, 0x55, 0x10, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x9a]
    );
    assert!(fleet.observe(0).unwrap().enabled);
    assert!(fleet.next_deadline().is_none());
}

#[test]
fn faults_are_isolated_from_motor_power_and_other_addresses() {
    let fleet = Roller485::new(
        &[
            device(1, (32, 33)),
            device(2, (14, 13)),
            device(1, (14, 13)),
        ],
        CLOCK_HZ,
    )
    .unwrap();
    assert!(Roller485::new(&[device(1, (32, 33)), device(1, (32, 33))], CLOCK_HZ).is_none());
    let right = route(32, 33);
    let left = route(14, 13);
    let write = frame(0x00, 1, &[1], 15);
    assert_eq!(exchange(&fleet, 0, right, &write).len(), 17);
    assert_eq!(exchange(&fleet, 1_000_000, left, &write).len(), 17);
    let bad_checksum = [0x40, 2, 0, 0];
    let unknown = frame(0xff, 2, &[0], 4);
    assert!(exchange(&fleet, 2_000_000, left, &bad_checksum).is_empty());
    assert!(exchange(&fleet, 3_000_000, left, &unknown).is_empty());
    assert!(exchange(&fleet, 4_000_000, right, &frame(0x40, 2, &[0], 4)).is_empty());
    assert!(exchange(&fleet, 5_000_000, route(26, 33), &frame(0x40, 1, &[0], 4)).is_empty());
    assert!(exchange(
        &fleet,
        6_000_000,
        UartRoute::new(2, 1 << 32, Some(33), Some(9600)),
        &frame(0x40, 1, &[0], 4)
    )
    .is_empty());

    assert!(fleet.set_state(0, false, 12000));
    assert!(fleet.observe(0).unwrap().enabled);
    assert!(exchange(&fleet, 7_000_000, right, &frame(0x40, 1, &[0], 4)).is_empty());
    assert_eq!(
        exchange(&fleet, 8_000_000, left, &frame(0x40, 1, &[0], 4)).len(),
        20
    );
    assert!(fleet.set_state(0, true, 0));
    assert!(!fleet.observe(0).unwrap().enabled);
    assert!(exchange(&fleet, 9_000_000, right, &frame(0x40, 1, &[0], 4)).is_empty());
    assert!(fleet.set_state(0, true, 12000));
    let response = exchange(&fleet, 10_000_000, right, &frame(0x40, 1, &[0], 4));
    assert_eq!(response.len(), 20);
    assert_eq!(response[17], 0);
}

#[test]
fn speed_target_and_feedback_are_independent() {
    let fleet = Roller485::new(&[device(1, (32, 33))], CLOCK_HZ).unwrap();
    let line = route(32, 33);
    let [r, c] = [-1749i32, i32::MIN].map(i32::to_le_bytes);
    let response = exchange(&fleet, 0, line, &frame(0x20, 1, &[r, c].concat(), 15));
    assert_eq!(response[4..8], r);
    assert_eq!(response[8..12], 120_000i32.to_le_bytes());
    assert!(!fleet.observe(0).unwrap().enabled);
    assert_eq!(
        exchange(&fleet, 1_000_000, line, &frame(0x40, 1, &[0], 4))[4..8],
        [0; 4]
    );
    assert!(fleet.set_feedback(
        0,
        RollerFeedback {
            angle_rad: 0.75,
            speed_rad_s: -0.5,
            current_a: 0.095,
            voltage_v: 11.8,
            powered: true,
        }
    ));
    let response = exchange(&fleet, 2_000_000, line, &frame(0x40, 1, &[0], 4));
    assert_eq!(response[4..8], (-477i32).to_le_bytes());
    assert_eq!(response[8..12], 4297i32.to_le_bytes());
    assert_eq!(response[12..16], 9500i32.to_le_bytes());
    let volts = exchange(&fleet, 3_000_000, line, &frame(0x41, 1, &[0], 4));
    assert_eq!(volts[4..8], 1180i32.to_le_bytes());
}
