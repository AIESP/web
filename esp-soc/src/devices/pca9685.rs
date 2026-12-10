//! Nominal internal-clock PWM as seen at PCA9685 outputs.
//! NXP PCA9685 rev. 4, §§7.1–7.6: https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf

const LED0: u8 = 0x06;
const LED15_END: u8 = 0x45;
const ALL_LED: u8 = 0xfa;
const PRESCALE: u8 = 0xfe;
const SLEEP: u8 = 0x10;
const AI: u8 = 0x20;
const EXTCLK: u8 = 0x40;
const RESTART: u8 = 0x80;
const OCH: u8 = 0x08;
const INVRT: u8 = 0x10;
const FULL: u8 = 0x10;
const COUNTS: u16 = 4096;
const OSC_HZ: f64 = 25_000_000.0;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PwmSignal {
    pub frequency_hz: f64,
    pub pulse_width_us: f64,
    pub duty: f64,
}

#[derive(Clone, Copy, Default)]
enum Transfer {
    #[default]
    Idle,
    Pointer,
    Data,
    ResetRequest,
    ResetOnStop,
}

pub struct Pca9685 {
    mode1: u8,
    mode2: u8,
    addresses: [u8; 4],
    prescale: u8,
    pwm_regs: [[u8; 4]; 16],
    pwm_latched: [[u8; 4]; 16],
    dirty: [u8; 16],
    all_channels_pending: bool,
    pointer: u8,
    transfer: Transfer,
}

impl Default for Pca9685 {
    fn default() -> Self {
        let off = [[0, 0, 0, FULL]; 16];
        Self {
            mode1: SLEEP | 1,
            mode2: 4,
            addresses: [0xe2, 0xe4, 0xe8, 0xe0],
            prescale: 0x1e,
            pwm_regs: off,
            pwm_latched: off,
            dirty: [0; 16],
            all_channels_pending: false,
            pointer: 0,
            transfer: Transfer::Idle,
        }
    }
}

impl Pca9685 {
    pub(super) fn start(&mut self, address: u8, target: u8, read: bool) -> bool {
        if target == 0 {
            if read { return false; }
            self.transfer = Transfer::ResetRequest;
            return true;
        }
        let selector = [8, 4, 2, 1];
        let alias = self.addresses.iter().zip(selector).any(|(&value, bit)| {
            self.mode1 & bit != 0 && value >> 1 == target
        });
        if target != address && !alias { return false; }
        self.transfer = if read { Transfer::Data } else { Transfer::Pointer };
        true
    }

    pub(super) fn write(&mut self, value: u8) -> bool {
        match self.transfer {
            Transfer::ResetRequest if value == 0x06 => self.transfer = Transfer::ResetOnStop,
            Transfer::ResetRequest | Transfer::ResetOnStop | Transfer::Idle => {
                self.transfer = Transfer::Idle;
                return false;
            }
            Transfer::Pointer => {
                self.pointer = value;
                self.transfer = Transfer::Data;
                if !valid_register(value) { return false; }
            }
            Transfer::Data => {
                if !valid_register(self.pointer) { return false; }
                self.write_register(self.pointer, value);
                self.advance_pointer();
            }
        }
        true
    }

    pub(super) fn read(&mut self) -> u8 {
        let value = match self.pointer {
            0 => self.mode1,
            1 => self.mode2,
            r @ 2..=5 => self.addresses[usize::from(r - 2)],
            r @ LED0..=LED15_END => {
                let register = usize::from(r - LED0);
                self.pwm_regs[register / 4][register % 4]
            }
            PRESCALE => self.prescale,
            _ => 0,
        };
        self.advance_pointer();
        value
    }

    pub(super) fn stop(&mut self) {
        if matches!(self.transfer, Transfer::ResetOnStop) {
            *self = Self::default();
            return;
        }
        if self.mode2 & OCH == 0 || self.all_channels_pending {
            for channel in 0..16 {
                if self.dirty[channel] != 0 { self.latch(channel); }
            }
        }
        self.all_channels_pending = false;
        self.transfer = Transfer::Idle;
    }

    pub(super) fn disconnect(&mut self) {
        // The logic rail can remain live while the assembly is disconnected.
        // Abandon the in-flight transfer; no phantom STOP or reset is supplied.
        self.transfer = Transfer::Idle;
        self.dirty.fill(0);
        self.all_channels_pending = false;
    }

    fn advance_pointer(&mut self) {
        if self.mode1 & AI != 0 {
            // Table 4. Each of the two register ranges rolls over to MODE1.
            self.pointer = match self.pointer {
                LED15_END | PRESCALE => 0,
                other => other.wrapping_add(1),
            };
        }
    }

    fn write_register(&mut self, register: u8, value: u8) {
        match register {
            0 => {
                let was_awake = self.mode1 & SLEEP == 0;
                let extclk = self.mode1 & EXTCLK | if !was_awake { value & EXTCLK } else { 0 };
                let mut restart = self.mode1 & RESTART;
                if was_awake && value & SLEEP != 0 && self.pwm_latched.iter().any(|pwm| active_counts(*pwm) > 0) {
                    restart = RESTART;
                }
                if value & (SLEEP | RESTART) == RESTART { restart = 0; }
                self.mode1 = value & 0x3f | extclk | restart;
            }
            1 => self.mode2 = value & 0x1f,
            2..=5 => self.addresses[usize::from(register - 2)] = value & 0xfe,
            LED0..=LED15_END => {
                let index = usize::from(register - LED0);
                self.write_pwm(index / 4, index % 4, value);
            }
            ALL_LED..=0xfd => {
                self.all_channels_pending = true;
                let index = usize::from(register - ALL_LED);
                for (pwm, dirty) in self.pwm_regs.iter_mut().zip(&mut self.dirty) {
                    pwm[index] = pwm_byte(index, value);
                    *dirty |= 1 << index;
                }
            }
            PRESCALE if self.mode1 & SLEEP != 0 => self.prescale = value.max(3),
            _ => {}
        }
    }

    fn write_pwm(&mut self, channel: usize, index: usize, value: u8) {
        self.pwm_regs[channel][index] = pwm_byte(index, value);
        self.dirty[channel] |= 1 << index;
        if self.mode2 & OCH != 0 && self.dirty[channel] == 0x0f { self.latch(channel); }
    }

    fn latch(&mut self, channel: usize) {
        self.pwm_latched[channel] = self.pwm_regs[channel];
        self.dirty[channel] = 0;
        self.mode1 &= !RESTART;
    }

    /// Cold observation. Only an alternating pulse has frequency and width.
    /// Static high is reported as duty 1, with zero frequency and width.
    pub(super) fn outputs(&self, output_enabled: bool) -> [PwmSignal; 16] {
        if !output_enabled || self.mode1 & (SLEEP | EXTCLK | RESTART) != 0 {
            return [PwmSignal::default(); 16];
        }
        let counter_hz = OSC_HZ / (f64::from(self.prescale) + 1.0);
        self.pwm_latched.map(|pwm| {
            let counts = active_counts(pwm);
            let high = if self.mode2 & INVRT != 0 { COUNTS - counts } else { counts };
            let duty = f64::from(high) / f64::from(COUNTS);
            if high == 0 || high == COUNTS {
                PwmSignal { duty, ..PwmSignal::default() }
            } else {
                PwmSignal {
                    frequency_hz: counter_hz / f64::from(COUNTS),
                    pulse_width_us: f64::from(high) / counter_hz * 1e6,
                    duty,
                }
            }
        })
    }
}

fn valid_register(register: u8) -> bool {
    matches!(register, 0..=LED15_END | ALL_LED..=PRESCALE)
}

fn pwm_byte(index: usize, value: u8) -> u8 {
    if index.is_multiple_of(2) { value } else { value & 0x1f }
}

fn active_counts([on_lo, on_hi, off_lo, off_hi]: [u8; 4]) -> u16 {
    if off_hi & FULL != 0 { return 0; }
    if on_hi & FULL != 0 { return COUNTS; }
    let on = u16::from_le_bytes([on_lo, on_hi & 0x0f]);
    let off = u16::from_le_bytes([off_lo, off_hi & 0x0f]);
    off.wrapping_sub(on) & (COUNTS - 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(d: &mut Pca9685, addr: u8, data: &[u8]) {
        assert!(d.start(0x40, addr, false));
        for &value in data { assert!(d.write(value)); }
        d.stop();
    }

    #[test]
    fn pwm_latches_on_stop_with_wrapping_counter_and_prescale() {
        let mut d = Pca9685::default();
        write(&mut d, 0x40, &[PRESCALE, 121]);
        write(&mut d, 0x40, &[0, AI | 1]);
        assert_eq!(d.outputs(true)[0], PwmSignal::default());
        assert!(d.start(0x40, 0x40, false));
        // ON 4000, OFF 212 -> 308 counts across the wrap.
        for value in [LED0, 0xa0, 0x0f, 212, 0] { assert!(d.write(value)); }
        assert_eq!(d.outputs(true)[0], PwmSignal::default());
        d.stop();
        let result = d.outputs(true)[0];
        assert!((result.frequency_hz - 50.0288166).abs() < 1e-6);
        assert!((result.pulse_width_us - 1503.04).abs() < 1e-8);
        assert_eq!(result.duty, 308.0 / 4096.0);
        assert_eq!(d.outputs(false), [PwmSignal::default(); 16]);
        write(&mut d, 0x40, &[PRESCALE, 3]);
        assert_eq!(d.outputs(true)[0], result, "prescale write is inert while awake");
        write(&mut d, 0x40, &[LED0 + 3, FULL]);
        assert_eq!(d.outputs(true)[0], PwmSignal::default());
    }

    #[test]
    fn aliases_ack_latching_and_software_reset_only_after_stop() {
        let mut d = Pca9685::default();
        write(&mut d, 0x70, &[0, AI | 1]);
        write(&mut d, 0x40, &[1, OCH | 4]);
        assert!(d.start(0x40, 0x40, false));
        for value in [LED0, 0, 0, 0, 1] { assert!(d.write(value)); }
        assert_eq!(d.outputs(true)[0].duty, 1.0 / 16.0);
        d.stop();
        assert!(!d.start(0x40, 0, true));
        assert!(d.start(0x40, 0, false));
        assert!(d.write(6));
        assert!(!d.write(6));
        d.stop();
        assert_eq!(d.outputs(true)[0].duty, 1.0 / 16.0);
        write(&mut d, 0x40, &[0xfd, FULL]);
        assert_eq!(d.outputs(true)[0], PwmSignal::default());
        write(&mut d, 0x00, &[6]);
        assert_eq!(d.outputs(true), [PwmSignal::default(); 16]);
        assert!(!d.start(0x40, 0x41, false));
    }
}
