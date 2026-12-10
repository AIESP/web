//! Opt-in UART/RS485 Roller485-Lite speed-control subset. The pin route, wire
//! rate, target registers, and measured motor feedback are separate.
use std::{cell::RefCell, f64::consts::TAU, rc::Rc};

use crate::uart::{UartInput, UartRoute};

pub const BAUD: u32 = 115_200;
pub const MAX_ROLLERS: usize = 8;
const MIN_MV: u16 = 6000;
const MAX_MV: u16 = 16000;
const LIMIT_CENTI_MA: u32 = 120_000;
const MAX_CENTI_RPM: i32 = 2_100_000_000;
const SPEED_MODE: u8 = 1;

#[derive(Clone, Copy)]
pub struct RollerConfig {
    pub pins: (u8, u8),
    pub address: u8,
    pub connected: bool,
    pub supply_mv: u16,
}

#[derive(Clone, Copy, Default)]
pub struct RollerFeedback {
    pub angle_rad: f64,
    pub speed_rad_s: f64,
    pub current_a: f64,
    pub voltage_v: f64,
    pub powered: bool,
}

impl RollerFeedback {
    fn valid(self) -> bool {
        [
            self.angle_rad,
            self.speed_rad_s,
            self.current_a,
            self.voltage_v,
        ]
        .into_iter()
        .all(f64::is_finite)
            && (0.0..=f64::from(MAX_MV) / 1000.0).contains(&self.voltage_v)
    }

    fn centi_rpm(self) -> i32 {
        (self.speed_rad_s * 6000.0 / TAU).round() as i32
    }
    fn centi_degrees(self) -> i32 {
        ((self.angle_rad.to_degrees() * 100.0).round() as i32).clamp(-MAX_CENTI_RPM, MAX_CENTI_RPM)
    }
    fn centi_ma(self) -> i32 {
        (self.current_a * 100_000.0).round() as i32
    }
}

#[derive(Clone, Copy)]
pub struct RollerObservation {
    pub connected: bool,
    pub powered: bool,
    pub enabled: bool,
    pub target_speed_rad_s: f64,
    pub current_limit_a: f64,
    pub supply_voltage_v: f64,
    pub accepted_commands: u32,
    pub feedback: Option<RollerFeedback>,
}

struct Roller {
    config: RollerConfig,
    enabled: bool,
    centi_rpm: i32,
    limit_centi_ma: u32,
    accepted: u32,
    feedback: Option<RollerFeedback>,
}

impl Roller {
    fn new(config: RollerConfig) -> Self {
        Self {
            config,
            enabled: false,
            centi_rpm: 0,
            limit_centi_ma: 0,
            accepted: 0,
            feedback: None,
        }
    }

    fn powered(&self) -> bool {
        (MIN_MV..=MAX_MV).contains(&self.config.supply_mv)
    }
    fn responds(&self) -> bool {
        self.config.connected && self.powered()
    }
    fn voltage_v(&self) -> f64 {
        f64::from(self.config.supply_mv) / 1000.0
    }

    fn observe(&self) -> RollerObservation {
        RollerObservation {
            connected: self.config.connected,
            powered: self.powered(),
            enabled: self.enabled,
            target_speed_rad_s: f64::from(self.centi_rpm) * TAU / 6000.0,
            current_limit_a: f64::from(self.limit_centi_ma) / 100_000.0,
            supply_voltage_v: self.voltage_v(),
            accepted_commands: self.accepted,
            feedback: self.feedback,
        }
    }

    // M5Stack Roller485 protocol V1, speed mode configuration and readback.
    // The official STM32 firmware handles exact packets after the UART idle gap.
    fn request(&mut self, bytes: &[u8]) -> Option<Packet> {
        let [command, address, data @ .., checksum] = bytes else {
            return None;
        };
        if *address != self.config.address || crc8(&bytes[..bytes.len() - 1]) != *checksum {
            return None;
        }
        let mut answer = Packet::new(command.checked_add(0x10)?, *address, bytes.len() == 4);
        match (*command, data) {
            (0x00, [enable @ 0..=1, ..]) if bytes.len() == 15 => {
                self.enabled = *enable == 1;
                answer.bytes[4] = *enable;
            }
            (0x01, [SPEED_MODE, ..]) if bytes.len() == 15 => answer.bytes[4] = SPEED_MODE,
            (0x20, [rpm0, rpm1, rpm2, rpm3, ma0, ma1, ma2, ma3, ..]) if bytes.len() == 15 => {
                self.centi_rpm = i32::from_le_bytes([*rpm0, *rpm1, *rpm2, *rpm3])
                    .clamp(-MAX_CENTI_RPM, MAX_CENTI_RPM);
                self.limit_centi_ma = i32::from_le_bytes([*ma0, *ma1, *ma2, *ma3])
                    .unsigned_abs()
                    .min(LIMIT_CENTI_MA);
                answer.bytes[4..8].copy_from_slice(&self.centi_rpm.to_le_bytes());
                answer.bytes[8..12].copy_from_slice(&self.limit_centi_ma.to_le_bytes());
            }
            (0x40, [0]) => {
                let feedback = self.feedback.unwrap_or_default();
                answer.bytes[4..8].copy_from_slice(&feedback.centi_rpm().to_le_bytes());
                answer.bytes[8..12].copy_from_slice(&feedback.centi_degrees().to_le_bytes());
                answer.bytes[12..16].copy_from_slice(&feedback.centi_ma().to_le_bytes());
                answer.bytes[16] = SPEED_MODE;
                answer.bytes[17] = u8::from(self.enabled);
            }
            (0x41, [0]) => {
                let volts = self
                    .feedback
                    .map_or_else(|| self.voltage_v(), |sample| sample.voltage_v);
                answer.bytes[4..8].copy_from_slice(&((volts * 100.0).round() as i32).to_le_bytes());
                // Nominal internal temperature. Encoder-mode counter and RGB configuration
                // retain their default values in this speed-only model.
                answer.bytes[8..12].copy_from_slice(&25i32.to_le_bytes());
                answer.bytes[17] = 100;
            }
            _ => return None,
        }
        self.accepted = self.accepted.saturating_add(1);
        answer.finish();
        Some(answer)
    }
}

fn crc8(bytes: &[u8]) -> u8 {
    let mut crc = 0;
    for byte in bytes {
        crc ^= byte;
        for _ in 0..8 {
            crc = (crc >> 1) ^ if crc & 1 != 0 { 0x8c } else { 0 };
        }
    }
    crc
}

struct Packet {
    bytes: [u8; 20],
    len: usize,
}

impl Packet {
    fn new(command: u8, address: u8, read: bool) -> Self {
        let mut bytes = [0; 20];
        bytes[..4].copy_from_slice(&[0xaa, 0x55, command, address]);
        Self {
            bytes,
            len: if read { 20 } else { 17 },
        }
    }

    fn finish(&mut self) {
        self.bytes[self.len - 1] = crc8(&self.bytes[2..self.len - 1]);
    }
}

struct Reply {
    packet: Packet,
    slot: usize,
    sent: usize,
    next_byte_at: u64,
}

#[derive(Default)]
struct Request {
    bytes: [u8; 15],
    len: usize,
    end_at: u64,
}

struct Line {
    pins: (u8, u8),
    request: Request,
    reply: Option<Reply>,
}

impl Line {
    fn request_deadline(&self, byte_cycles: u64) -> Option<u64> {
        (self.request.len > 0).then(|| self.request.end_at.saturating_add(byte_cycles))
    }

    fn settle(&mut self, cycle: u64, byte_cycles: u64, devices: &mut [Roller]) {
        let Some(deadline) = self.request_deadline(byte_cycles) else {
            return;
        };
        if cycle < deadline {
            return;
        }
        let request = std::mem::take(&mut self.request);
        if ![4, 15].contains(&request.len) {
            return;
        }
        let address = request.bytes[1];
        let Some((slot, device)) = devices.iter_mut().enumerate().find(|(_, device)| {
            device.config.pins == self.pins && device.config.address == address && device.responds()
        }) else {
            return;
        };
        if let Some(packet) = device.request(&request.bytes[..request.len]) {
            self.reply = Some(Reply {
                packet,
                slot,
                sent: 0,
                next_byte_at: deadline.saturating_add(byte_cycles),
            });
        }
    }

    fn transmit(&mut self, cycle: u64, byte_cycles: u64, byte: u8) {
        // A transmit during device turnaround or reply collides on the half-duplex line.
        if self.reply.take().is_some() {
            return;
        }
        if let Some(slot) = self.request.bytes.get_mut(self.request.len) {
            *slot = byte;
        }
        self.request.len = (self.request.len + 1).min(self.request.bytes.len() + 1);
        self.request.end_at = self.request.end_at.max(cycle).saturating_add(byte_cycles);
    }

    fn receive(&mut self, cycle: u64, byte_cycles: u64) -> Option<UartInput> {
        let reply = self.reply.as_mut()?;
        if cycle < reply.next_byte_at {
            return None;
        }
        let elapsed = (cycle - reply.next_byte_at) / byte_cycles;
        let count = (elapsed.saturating_add(1).min(reply.packet.len as u64) as usize)
            .min(reply.packet.len - reply.sent);
        let end = reply.sent + count;
        let input = UartInput::new(
            self.pins.1,
            BAUD,
            reply.packet.bytes[reply.sent..end].to_vec(),
        );
        reply.sent = end;
        reply.next_byte_at = reply
            .next_byte_at
            .saturating_add(byte_cycles * count as u64);
        if end == reply.packet.len {
            self.reply = None;
        }
        Some(input)
    }

    fn next_deadline(&self, byte_cycles: u64) -> Option<u64> {
        self.request_deadline(byte_cycles)
            .or_else(|| self.reply.as_ref().map(|reply| reply.next_byte_at))
    }
}

struct Fleet {
    byte_cycles: u64,
    last_cycle: u64,
    devices: Vec<Roller>,
    lines: Vec<Line>,
}

impl Fleet {
    fn advance(&mut self, cycle: u64) {
        // SoC timing may reset without resetting the externally powered motors.
        if cycle < self.last_cycle {
            for line in &mut self.lines {
                line.request = Request::default();
                line.reply = None;
            }
        }
        self.last_cycle = cycle;
    }
}

#[derive(Clone)]
pub struct Roller485(Rc<RefCell<Fleet>>);

impl Roller485 {
    pub fn new(config: &[RollerConfig], clock_hz: u64) -> Option<Self> {
        if config.is_empty() || config.len() > MAX_ROLLERS || clock_hz == 0 {
            return None;
        }
        let mut lines: Vec<Line> = Vec::new();
        for (index, device) in config.iter().enumerate() {
            let (tx, rx) = device.pins;
            if tx >= 64
                || rx >= 64
                || tx == rx
                || device.supply_mv > MAX_MV
                || config[..index]
                    .iter()
                    .any(|prior| prior.pins == device.pins && prior.address == device.address)
            {
                return None;
            }
            if !lines.iter().any(|line| line.pins == device.pins) {
                if lines.iter().any(|line| {
                    [line.pins.0, line.pins.1]
                        .into_iter()
                        .any(|pin| pin == tx || pin == rx)
                }) {
                    return None;
                }
                lines.push(Line {
                    pins: device.pins,
                    request: Request::default(),
                    reply: None,
                });
            }
        }
        Some(Self(Rc::new(RefCell::new(Fleet {
            byte_cycles: clock_hz.saturating_mul(10).div_ceil(u64::from(BAUD)),
            last_cycle: 0,
            devices: config.iter().copied().map(Roller::new).collect(),
            lines,
        }))))
    }

    pub fn permits_routes(&self, accept: impl Fn((u8, u8)) -> bool) -> bool {
        self.0.borrow().lines.iter().all(|line| accept(line.pins))
    }

    pub fn transmit(&self, cycle: u64, route: UartRoute, byte: u8) {
        if !route.matches_baud(BAUD) {
            return;
        }
        let mut fleet = self.0.borrow_mut();
        fleet.advance(cycle);
        let Fleet {
            byte_cycles,
            lines,
            devices,
            ..
        } = &mut *fleet;
        for line in lines
            .iter_mut()
            .filter(|line| route.transmits_on(line.pins.0))
        {
            line.settle(cycle, *byte_cycles, devices);
            line.transmit(cycle, *byte_cycles, byte);
        }
    }

    pub fn receive(&self, cycle: u64) -> Vec<UartInput> {
        let mut fleet = self.0.borrow_mut();
        fleet.advance(cycle);
        let Fleet {
            byte_cycles,
            lines,
            devices,
            ..
        } = &mut *fleet;
        lines
            .iter_mut()
            .filter_map(|line| {
                line.settle(cycle, *byte_cycles, devices);
                line.receive(cycle, *byte_cycles)
            })
            .collect()
    }

    pub fn next_deadline(&self) -> Option<u64> {
        let fleet = self.0.borrow();
        fleet
            .lines
            .iter()
            .filter_map(|line| line.next_deadline(fleet.byte_cycles))
            .min()
    }

    pub fn observe(&self, slot: usize) -> Option<RollerObservation> {
        self.0.borrow().devices.get(slot).map(Roller::observe)
    }

    pub fn set_state(&self, slot: usize, connected: bool, supply_mv: u16) -> bool {
        if supply_mv > MAX_MV {
            return false;
        }
        let mut fleet = self.0.borrow_mut();
        let Some(device) = fleet.devices.get_mut(slot) else {
            return false;
        };
        let old_power = device.powered();
        device.config.connected = connected;
        if device.config.supply_mv != supply_mv {
            device.config.supply_mv = supply_mv;
            // The next model sample can refine terminal voltage.
            if let Some(feedback) = &mut device.feedback {
                feedback.voltage_v = f64::from(supply_mv) / 1000.0;
            }
        }
        let powered = device.powered();
        if old_power && !powered {
            *device = Roller {
                accepted: device.accepted,
                ..Roller::new(device.config)
            };
        }
        if !connected || !powered {
            for line in &mut fleet.lines {
                if line.reply.as_ref().is_some_and(|reply| reply.slot == slot) {
                    line.reply = None;
                }
            }
        }
        true
    }

    pub fn set_feedback(&self, slot: usize, feedback: RollerFeedback) -> bool {
        if !feedback.valid() {
            return false;
        }
        let mut fleet = self.0.borrow_mut();
        let Some(device) = fleet.devices.get_mut(slot) else {
            return false;
        };
        if device.powered() {
            device.feedback = Some(feedback);
        }
        true
    }
}
