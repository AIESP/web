//! Shared state for a small opt-in I²C assembly. The board supplies real pins,
//! and both of its I²C controllers address the same devices.
use super::{as5600::{self, As5600}, pca9685::{Pca9685, PwmSignal}};
use esp_periph::i2c::I2cDevice;
use std::{cell::RefCell, rc::Rc};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChipKind { Pca9685, As5600 }

#[derive(Clone, Copy, Debug)]
pub struct DevicePower {
    pub connected: bool,
    pub output_enabled: bool,
    pub logic_mv: u16,
    /// Separate load supply. Never powers the I²C device.
    pub servo_mv: u16,
}

impl DevicePower {
    fn valid(self, kind: ChipKind) -> bool {
        self.logic_mv <= 5500 && self.servo_mv <= 12000
            && (kind == ChipKind::Pca9685 || self.servo_mv == 0 && !self.output_enabled)
    }

    fn powered(self, kind: ChipKind) -> bool {
        match kind {
            ChipKind::Pca9685 => self.logic_mv >= 2300,
            ChipKind::As5600 => (3000..=3600).contains(&self.logic_mv),
        }
    }
}

#[derive(Clone, Copy)]
pub struct DeviceConfig {
    pub kind: ChipKind,
    pub address: u8,
    pub power: DevicePower,
}

impl DeviceConfig {
    fn valid(self) -> bool {
        self.power.valid(self.kind) && match self.kind {
            ChipKind::Pca9685 => (0x40..=0x77).contains(&self.address) && self.address != 0x70,
            ChipKind::As5600 => self.address == as5600::ADDRESS,
        }
    }
}

enum Chip {
    Pwm(Box<Pca9685>),
    Angle(As5600),
}

struct Device {
    config: DeviceConfig,
    chip: Chip,
}

impl Device {
    fn respond(&self) -> bool {
        self.config.power.connected && self.config.power.powered(self.config.kind)
    }
}

#[derive(Clone)]
pub struct SystemI2c(Rc<[RefCell<Device>]>);

impl SystemI2c {
    pub fn new(devices: &[DeviceConfig]) -> Option<Self> {
        let mut seen = [false; 128];
        if devices.is_empty() || devices.len() > 8 || devices.iter().any(|d| {
            !d.valid() || std::mem::replace(&mut seen[usize::from(d.address)], true)
        }) { return None; }
        Some(Self(devices.iter().map(|&config| {
            let chip = match config.kind {
                ChipKind::Pca9685 => Chip::Pwm(Box::default()),
                ChipKind::As5600 => Chip::Angle(As5600::default()),
            };
            RefCell::new(Device { config, chip })
        }).collect()))
    }

    pub fn occupies(&self, address: u8) -> bool {
        self.0.iter().any(|device| device.borrow().config.address == address)
    }

    pub fn controller_devices(&self, pins: (u8, u8)) -> impl Iterator<Item = (u8, Box<dyn I2cDevice>)> + '_ {
        (0..self.0.len()).map(move |index| {
            let address = self.0[index].borrow().config.address;
            (address, Box::new(Port { assembly: self.clone(), index, pins }) as Box<dyn I2cDevice>)
        })
    }

    pub fn set_power(&self, index: usize, power: DevicePower) -> bool {
        let Some(device) = self.0.get(index) else { return false };
        let mut device = device.borrow_mut();
        let cfg = device.config;
        if !power.valid(cfg.kind) { return false; }
        let power_lost = cfg.power.powered(cfg.kind) && !power.powered(cfg.kind);
        let disconnect = cfg.power.connected && !power.connected;
        if power_lost || disconnect {
            match &mut device.chip {
                Chip::Pwm(pwm) if power_lost => **pwm = Pca9685::default(),
                Chip::Pwm(pwm) => pwm.disconnect(),
                Chip::Angle(angle) if power_lost => angle.power_cycle(),
                Chip::Angle(angle) => angle.stop(),
            }
        }
        device.config.power = power;
        true
    }

    pub fn pwm(&self, index: usize) -> Option<[PwmSignal; 16]> {
        let device = self.0.get(index)?.borrow();
        match &device.chip {
            Chip::Pwm(pwm) => Some(pwm.outputs(device.respond() && device.config.power.output_enabled)),
            Chip::Angle(_) => None,
        }
    }

    pub fn set_angle(&self, index: usize, radians: f64, valid: bool) -> bool {
        let Some(device) = self.0.get(index) else { return false };
        match &mut device.borrow_mut().chip {
            Chip::Pwm(_) => false,
            Chip::Angle(angle) => angle.set_angle(radians, valid),
        }
    }
}

struct Port {
    assembly: SystemI2c,
    index: usize,
    pins: (u8, u8),
}

impl I2cDevice for Port {
    fn pins(&self) -> Option<(u8, u8)> { Some(self.pins) }

    fn start_address(&mut self, configured: u8, address: u8, read: bool) -> bool {
        let mut device = self.assembly.0[self.index].borrow_mut();
        if !device.respond() { return false; }
        match &mut device.chip {
            Chip::Pwm(pwm) => pwm.start(configured, address, read),
            Chip::Angle(angle) if configured == address => {
                angle.start(read);
                true
            }
            Chip::Angle(_) => false,
        }
    }

    fn write(&mut self, value: u8) -> bool {
        let mut device = self.assembly.0[self.index].borrow_mut();
        if !device.respond() { return false; }
        match &mut device.chip {
            Chip::Pwm(pwm) => pwm.write(value),
            Chip::Angle(angle) => angle.write(value),
        }
    }

    fn read(&mut self) -> u8 {
        let mut device = self.assembly.0[self.index].borrow_mut();
        if !device.respond() { return 0xff; }
        match &mut device.chip {
            Chip::Pwm(pwm) => pwm.read(),
            Chip::Angle(angle) => angle.read(),
        }
    }

    fn stop(&mut self) {
        let mut device = self.assembly.0[self.index].borrow_mut();
        if !device.respond() { return; }
        match &mut device.chip {
            Chip::Pwm(pwm) => pwm.stop(),
            Chip::Angle(angle) => angle.stop(),
        }
    }
}
