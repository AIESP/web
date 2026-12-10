//! AS5600 digital angle observation in the default full-turn configuration.
//! ams OSRAM DS000365 §§I²C Interface and Register Description:
//! https://s3.amazonaws.com/snapeda/datasheet/AS5600_Ams_AG.pdf

pub const ADDRESS: u8 = 0x36;
const STATUS: u8 = 0x0b;
const RAW_ANGLE: u8 = 0x0c;
const ANGLE: u8 = 0x0e;
const MAGNET_DETECTED: u8 = 1 << 5;
const COUNTS: f64 = 4096.0;

#[derive(Default)]
pub struct As5600 {
    raw: u16,
    magnet_detected: bool,
    pointer: u8,
    pointer_write: bool,
    repeat_low: Option<(u8, u8)>,
}

impl As5600 {
    pub(super) fn set_angle(&mut self, radians: f64, valid: bool) -> bool {
        if !radians.is_finite() { return false; }
        if valid {
            let turn = radians.rem_euclid(std::f64::consts::TAU) / std::f64::consts::TAU;
            self.raw = ((turn * COUNTS).floor() as u16) & 0x0fff;
        }
        self.magnet_detected = valid;
        true
    }

    pub(super) fn start(&mut self, read: bool) {
        self.pointer_write = !read;
        self.repeat_low = None;
    }

    pub(super) fn write(&mut self, value: u8) -> bool {
        if !self.pointer_write { return false; }
        self.pointer = value;
        self.pointer_write = false;
        matches!(value, STATUS..=0x0f)
    }

    pub(super) fn read(&mut self) -> u8 {
        if let Some((register, value)) = self.repeat_low.take() {
            self.pointer = register;
            return value;
        }
        let [high, low] = self.raw.to_be_bytes();
        let result = match self.pointer {
            STATUS if self.magnet_detected => MAGNET_DETECTED,
            RAW_ANGLE | ANGLE => {
                // A physics step can land between the I²C byte callbacks.
                // The whole word comes from the angle observed at its first byte.
                self.repeat_low = Some((self.pointer, low));
                high
            }
            0x0d | 0x0f => low,
            _ => 0,
        };
        self.pointer = self.pointer.wrapping_add(1);
        result
    }

    pub(super) fn stop(&mut self) {
        if let Some((register, _)) = self.repeat_low.take() { self.pointer = register; }
        self.pointer_write = false;
    }

    pub(super) fn power_cycle(&mut self) {
        // The lens/magnet position is physical input. Only the I²C state resets.
        self.pointer = 0;
        self.pointer_write = false;
        self.repeat_low = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantizes_angle_and_latches_both_bytes_across_physics_update() {
        let mut d = As5600::default();
        assert!(d.set_angle(std::f64::consts::FRAC_PI_4, true));
        d.start(false);
        assert!(d.write(RAW_ANGLE));
        d.start(true);
        let high = d.read();
        assert!(d.set_angle(-0.1, true));
        assert_eq!(u16::from_be_bytes([high, d.read()]), 512);
        d.stop();
        d.start(true);
        let wrapped = u16::from_be_bytes([d.read(), d.read()]);
        assert_eq!(wrapped, 4030);
        assert!(!d.set_angle(f64::NAN, true));
        assert!(d.set_angle(0.0, false));
        d.start(false);
        assert!(d.write(STATUS));
        d.start(true);
        assert_eq!(d.read(), 0);
        assert_eq!(u16::from_be_bytes([d.read(), d.read()]), wrapped);
    }
}
