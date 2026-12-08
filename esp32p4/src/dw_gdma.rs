//! DesignWare AXI DMAC, P4 ESP-IDF v5.5.3 dw_gdma_reg.h / dw_gdma_ll.h.
//! Four channels, 64-byte LLIs, direct blocks and source/destination reload.
//! Memory-to-DSI is paced by the configured DPI frame; CSI/ISP and shadow mode refuse.
use esp_periph::{Device, RegRam, WriteEffect};
use esp_periph::sdmmc::SdmmcMemory;
pub const MAX_FRAME_BYTES: usize = 16 * 1024 * 1024;
// One host service may fetch at most this much pixel payload. Unspent guest
// cycle credit stays in the channel, including when a large tick spans frames.
pub const MAX_SERVICE_BYTES: usize = 256 * 1024;
const CHANNELS: usize = 4;
const MAX_ITEMS: usize = 1024;
// IDF v5.5.3 components/hal/esp32p4/include/hal/dw_gdma_ll.h channel events.
const SRC_ERR: u32 = 1 << 5;
const DST_ERR: u32 = 1 << 6;
const LLI_ERR: u32 = 1 << 9;
const INVALID: u32 = 1 << 13;
#[derive(Clone, Copy)]
struct Block { src: u32, count: u32, next: u32, ctl_hi: u32, lli: u32, len: usize, done: usize, width: u32 }
#[derive(Default)]
struct Channel { block: Option<Block>, reload: Option<Block>, out: Vec<u8>, credit: u128, items: usize }
pub struct DwGdma {
    ram: RegRam, enabled: u32, suspended: u32, disable_requested: bool, channels: [Channel; CHANNELS],
    pub transfers: u64, pub errors: u64,
}
impl Default for DwGdma { fn default() -> Self { Self::new() } }
impl DwGdma {
    pub fn new() -> Self {
        let mut ram = RegRam::new(); ram.write(8, 842018858);
        for ch in 0..CHANNELS {
            let b = 0x100 * (ch as u32 + 1); ram.write(b + 0x18, 2 << 8 | 2 << 11); ram.write(b + 0x24, 0x6001b);
            // dw_gdma_struct.h: channel event generation and propagation reset enabled.
            ram.write(b + 0x80, 0xffff_ffff); ram.write(b + 0x90, 0xffff_ffff);
        }
        Self { ram, enabled: 0, suspended: 0, disable_requested: false, channels: std::array::from_fn(|_| Channel::default()), transfers: 0, errors: 0 }
    }
    pub fn pending(&self) -> bool { self.enabled & !self.suspended != 0 && self.ram.read(0x10) & 1 != 0 }
    fn event(&mut self, ch: usize, events: u32) {
        let b = (ch as u32 + 1) * 0x100;
        self.ram.write(b + 0x88, self.ram.read(b + 0x88) | (events & self.ram.read(b + 0x80)));
    }
    fn fail(&mut self, ch: usize, error: u32) { self.errors = self.errors.wrapping_add(1); self.complete(ch, error); }
    fn complete(&mut self, ch: usize, events: u32) {
        self.enabled &= !(1 << ch); self.suspended &= !(1 << ch);
        self.channels[ch] = Channel::default(); self.event(ch, events | 1 << 30);
        if self.enabled == 0 && self.disable_requested { self.ram.write(0x10, self.ram.read(0x10) & !1); self.disable_requested = false; }
    }
    fn load_block(&mut self, ch: usize, mem: &mut impl SdmmcMemory, expected: usize) -> Result<Block, u32> {
        let b = (ch as u32 + 1) * 0x100;
        let cfg = self.ram.read(b + 0x20); let flow = self.ram.read(b + 0x24);
        if flow & 7 != 1 || flow & ((1 << 4) | (3 << 12)) != 0 { return Err(DST_ERR); }
        // src/dst MULTBLK_TYPE: contiguous=0, reload=1, shadow=2, linked=3.
        // IDF v5.5.3 dw_gdma_types.h / dw_gdma_ll_channel_set_*_multi_block_type.
        let mode = cfg & 0xf;
        if !matches!(mode, 0 | 5 | 15) { return Err(INVALID); }
        if mode == 5 { if let Some(block) = self.channels[ch].reload { return Ok(block); } }
        let lli = if mode == 15 { self.ram.read(b + 0x28) & !0x3f } else { 0 };
        let (src, dst, count, next, ctl, ctl_hi) = if mode == 15 {
            if lli == 0 || self.ram.read(b + 0x2c) != 0 { return Err(LLI_ERR); }
            let mut data = [0; 64]; mem.read(lli, &mut data).map_err(|_| LLI_ERR)?;
            let w = |i: usize| u32::from_le_bytes(data[i..i + 4].try_into().unwrap());
            if w(4) != 0 || w(12) != 0 || w(28) != 0 { return Err(LLI_ERR); }
            (w(0), w(8), w(16) & 0x3f_ffff, w(24) & !0x3f, w(32), w(36))
        } else {
            if self.ram.read(b + 4) != 0 { return Err(SRC_ERR); }
            if self.ram.read(b + 12) != 0 { return Err(DST_ERR); }
            (self.ram.read(b), self.ram.read(b + 8), self.ram.read(b + 0x10) & 0x3f_ffff, 0, self.ram.read(b + 0x18), self.ram.read(b + 0x1c))
        };
        if mode == 15 && ctl_hi & (1 << 31) == 0 { return Err(INVALID); }
        // Memory port 1, incrementing source; DSI port 0, fixed destination.
        if ctl & 1 == 0 || ctl & 1 << 4 != 0 { return Err(SRC_ERR); }
        if dst != crate::dsi::PIXEL_SINK || ctl & (1 << 2) != 0 || ctl & (1 << 6) == 0 { return Err(DST_ERR); }
        let (sw, dw) = (ctl >> 8 & 7, ctl >> 11 & 7);
        if sw > 3 || dw > 3 { return Err(INVALID); }
        let len = (count as usize + 1) << sw;
        if !len.is_multiple_of(1 << dw) || self.channels[ch].out.len().checked_add(len).is_none_or(|n| n > MAX_FRAME_BYTES || n > expected) { return Err(INVALID); }
        self.ram.write(b, src); self.ram.write(b + 8, dst); self.ram.write(b + 0x10, count);
        self.ram.write(b + 0x18, ctl); self.ram.write(b + 0x1c, ctl_hi); self.ram.write(b + 0x30, 0);
        if mode == 15 { self.ram.write(b + 0x28, next | (self.ram.read(b + 0x28) & 1)); }
        let block = Block { src, count, next, ctl_hi, lli, len, done: 0, width: sw };
        if mode == 5 { self.channels[ch].reload = Some(block); }
        Ok(block)
    }
    /// Only guest time supplies transfer credit. Register reads never move SAR.
    /// The DSI bridge's DPI timing supplies the average byte rate; individual AXI
    /// bursts, FIFO occupancy and blanking-phase fetches are not cycle calibrated.
    /// A caller may drain another completed reload frame by calling with cycles=0.
    pub fn service_dsi(&mut self, mem: &mut impl SdmmcMemory, expected: usize, cycles: u64, frame_cycles: u64) -> Option<Vec<u8>> {
        if !self.pending() || expected == 0 || expected > MAX_FRAME_BYTES || frame_cycles == 0 { return None; }
        let ch = (self.enabled & !self.suspended).trailing_zeros() as usize;
        let b = (ch as u32 + 1) * 0x100;
        self.channels[ch].credit = self.channels[ch].credit.saturating_add(u128::from(cycles) * expected as u128);
        let mut budget = MAX_SERVICE_BYTES;
        loop {
            let mut block = match self.channels[ch].block.take() {
                Some(block) => block,
                None => match self.load_block(ch, mem, expected) { Ok(block) => block, Err(error) => { self.fail(ch, error); return None; } },
            };
            let quantum = 1usize << block.width;
            let available = (self.channels[ch].credit / u128::from(frame_cycles)).min(usize::MAX as u128) as usize;
            let n = available.min(block.len - block.done).min(budget) / quantum * quantum;
            if n != 0 {
                let Some(src) = block.src.checked_add(block.done as u32) else { self.fail(ch, SRC_ERR); return None; };
                if src.checked_add(n as u32).is_none() { self.fail(ch, SRC_ERR); return None; }
                let at = self.channels[ch].out.len(); self.channels[ch].out.resize(at + n, 0);
                if mem.read(src, &mut self.channels[ch].out[at..]).is_err() { self.fail(ch, SRC_ERR); return None; }
                block.done += n; budget -= n; self.channels[ch].credit -= n as u128 * u128::from(frame_cycles);
                self.ram.write(b, block.src + block.done as u32); self.ram.write(b + 0x30, (block.done >> block.width) as u32);
            }
            if block.done < block.len { self.channels[ch].block = Some(block); return None; }
            if block.lli != 0 {
                // VALID is consumed only at completion; ISR restores it through
                // the uncached alias (IDF v5.5.3 esp_hw_support/dma/dw_gdma.c).
                if mem.write(block.lli + 36, &(block.ctl_hi & !(1 << 31)).to_le_bytes()).is_err()
                    || mem.write(block.lli + 48, &(block.count + 1).to_le_bytes()).is_err() { self.fail(ch, 1 << 10); return None; }
            }
            if block.ctl_hi & (1 << 26) != 0 { self.event(ch, 1); }
            let mode = self.ram.read(b + 0x20) & 0xf;
            let last = mode == 0 || block.ctl_hi & (1 << 30) != 0;
            let full = self.channels[ch].out.len() == expected;
            if last || full {
                if !full { self.fail(ch, INVALID); return None; }
                let data = std::mem::take(&mut self.channels[ch].out); self.channels[ch].items = 0;
                self.transfers = self.transfers.wrapping_add(1);
                if last { self.complete(ch, 2 | 1 << 3 | 1 << 4); }
                else if mode == 5 {
                    // Capture the reload template at enable, not the live SAR.
                    self.ram.write(b, block.src); self.ram.write(b + 0x30, 0); self.channels[ch].items = 0;
                } else if block.next == 0 { self.fail(ch, LLI_ERR); return None; }
                else { self.ram.write(b + 0x28, block.next | 1); }
                return Some(data);
            }
            self.channels[ch].items += 1;
            if self.channels[ch].items >= MAX_ITEMS || mode != 15 || block.next == 0 { self.fail(ch, LLI_ERR); return None; }
            self.ram.write(b + 0x28, block.next | 1);
        }
    }
    fn interrupt_status(&self) -> u32 {
        if self.ram.read(0x10) & 2 == 0 { return 0; }
        (0..CHANNELS).fold(0, |mask, ch| { let b = (ch as u32 + 1) * 0x100; mask | if self.ram.read(b + 0x88) & self.ram.read(b + 0x90) != 0 { 1 << ch } else { 0 } })
    }
}
impl Device for DwGdma {
    fn read(&mut self, off: u32) -> u32 { match off { 0x18 => self.enabled | self.suspended << 16, 0x1c | 0x58 => 0, 0x30 => self.interrupt_status(), _ => self.ram.read(off) } }
    fn write(&mut self, off: u32, v: u32) -> WriteEffect {
        match off {
            0 | 8 | 0x30 => {},
            // dw_gdma_ll_enable_controller: disabling waits for all active
            // channels to terminate; it does not stop a block midway.
            0x10 => { self.disable_requested = v & 1 == 0 && self.ram.read(0x10) & 1 != 0 && self.enabled != 0; self.ram.write(off, v | u32::from(self.disable_requested)); }
            0x18 => {
                let en = v >> 8 & 0xf;
                for ch in 0..CHANNELS {
                    let bit = 1 << ch;
                    if en & bit != 0 {
                        if v & bit == 0 { if self.enabled & bit != 0 { self.complete(ch, 0); } }
                        else if self.enabled & bit == 0 { self.channels[ch] = Channel::default(); self.enabled |= bit; self.suspended &= !bit; }
                    }
                }
                let sus = v >> 24 & 0xf; let old = self.suspended;
                self.suspended = ((old & !sus) | ((v >> 16) & sus)) & self.enabled;
                for ch in 0..CHANNELS { if self.suspended & !old & (1 << ch) != 0 { self.event(ch, 1 << 28 | 1 << 29); } }
            }
            0x1c => { let abort = v & (v >> 8) & self.enabled & 0xf; for ch in 0..CHANNELS { if abort & (1 << ch) != 0 { self.complete(ch, 1 << 31); } } }
            0x58 if v & 1 != 0 => *self = Self::new(),
            o if (0x100..0x500).contains(&o) && o & 0xff == 0x98 => { let raw = o - 0x10; self.ram.write(raw, self.ram.read(raw) & !v); }
            o if (0x100..0x500).contains(&o) && matches!(o & 0xff, 0x30 | 0x34 | 0x88 | 0x8c) => {},
            // The register slave refuses SAR/DAR/LLP/config writes on an enabled
            // channel, dw_gdma_struct.h SLVIF_WRONCHEN_ERR bit 19. Event masks
            // and interrupt clear stay writable while the engine runs.
            o if (0x100..0x500).contains(&o) && o & 0xff < 0x80 && self.enabled & (1 << (o / 0x100 - 1)) != 0 => self.event((o / 0x100 - 1) as usize, 1 << 19),
            _ => self.ram.write(off, v),
        }
        WriteEffect::NONE
    }
    fn irq_sources(&self) -> u64 { u64::from(self.interrupt_status() != 0) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use riscv_rv32::bus::Fault;
    const SRC: u32 = 0x400;
    const LLI: u32 = 0x100;
    const CTL: u32 = 1 | 1 << 6 | 3 << 8 | 3 << 11;
    struct Memory { bytes: Vec<u8>, read_bytes: usize }
    impl Memory {
        fn new() -> Self { let mut bytes = vec![0; 0x1000]; for i in 0..64 { bytes[SRC as usize + i] = i as u8; } Self { bytes, read_bytes: 0 } }
        fn word(&mut self, at: u32, v: u32) { self.bytes[at as usize..at as usize + 4].copy_from_slice(&v.to_le_bytes()); }
        fn lli(&mut self, at: u32, src: u32, bytes: u32, next: u32, hi: u32) {
            for (o, v) in [(0, src), (8, crate::dsi::PIXEL_SINK), (16, bytes / 8 - 1), (24, next), (32, CTL), (36, hi)] { self.word(at + o, v); }
        }
    }
    impl SdmmcMemory for Memory {
        fn read(&mut self, addr: u32, out: &mut [u8]) -> Result<(), Fault> {
            let start = addr as usize; let end = start.checked_add(out.len()).ok_or(Fault::Unmapped)?;
            out.copy_from_slice(self.bytes.get(start..end).ok_or(Fault::Unmapped)?); self.read_bytes += out.len(); Ok(())
        }
        fn write(&mut self, addr: u32, data: &[u8]) -> Result<(), Fault> {
            let start = addr as usize; let end = start.checked_add(data.len()).ok_or(Fault::Unmapped)?;
            self.bytes.get_mut(start..end).ok_or(Fault::Unmapped)?.copy_from_slice(data); Ok(())
        }
    }
    fn dma(mode: u32) -> DwGdma {
        let mut d = DwGdma::new();
        for (o,v) in [(0x10,3),(0x100,SRC),(0x108,crate::dsi::PIXEL_SINK),(0x110,7),(0x118,CTL),(0x120,mode),(0x124,1),(0x128,LLI|1),(0x180,u32::MAX),(0x190,2),(0x18,0x101)] { d.write(o,v); }
        d
    }
    #[test]
    fn dsi_progress_reads_only_elapsed_bytes_and_publishes_whole_frame() {
        let mut m = Memory::new(); let mut d = dma(0);
        assert!(d.service_dsi(&mut m,64,500,1000).is_none());
        assert_eq!(d.read(0x100),SRC+32); assert_eq!(d.read(0x130),4); assert_eq!(m.read_bytes,32);
        for _ in 0..100 { assert_eq!(d.read(0x100),SRC+32); assert!(d.service_dsi(&mut m,64,0,1000).is_none()); }
        assert_eq!(m.read_bytes,32,"reads and zero-time services do not fetch ahead");
        m.bytes[SRC as usize..SRC as usize+64].fill(0xee);
        let frame = d.service_dsi(&mut m,64,500,1000).unwrap();
        assert_eq!(&frame[..32],&(0..32).collect::<Vec<u8>>()); assert_eq!(&frame[32..],&[0xee;32]);
        assert_eq!(d.read(0x100),SRC+64); assert_eq!(d.read(0x130),8); assert_eq!(d.read(0x18)&1,0);
        assert!(d.service_dsi(&mut m,64,5000,1000).is_none()); assert_eq!(d.transfers,1);
    }
    #[test]
    fn dsi_lli_stops_for_interrupt_and_software_rearm_restores_stream() {
        let mut m = Memory::new(); m.lli(LLI,SRC,64,0,3<<30);
        let mut d = dma(15); assert!(d.service_dsi(&mut m,64,500,1000).is_none());
        assert_eq!(d.read(0x100),SRC+32); assert_eq!(d.read(0x128),1,"LLP points to the next item while this item runs"); assert_eq!(d.irq_sources(),0);
        assert!(d.service_dsi(&mut m,64,500,1000).is_some()); assert_eq!(d.read(0x18)&1,0);
        assert_eq!(u32::from_le_bytes(m.bytes[LLI as usize+36..LLI as usize+40].try_into().unwrap())>>31,0);
        assert_eq!(u32::from_le_bytes(m.bytes[LLI as usize+48..LLI as usize+52].try_into().unwrap()),8);
        assert_eq!(d.irq_sources(),1); assert_eq!(d.read(0x30)&1,1);
        assert!(d.service_dsi(&mut m,64,10000,1000).is_none(),"MIE/ISR absence cannot create a second frame");
        d.write(0x198,2); assert_eq!(d.irq_sources(),0); assert_ne!(d.read(0x188)&(1<<30),0,"W1C clears only its mask");
        m.word(LLI+36,3<<30); d.write(0x128,LLI|1); d.write(0x18,0x101);
        assert!(d.service_dsi(&mut m,64,0,1000).is_none()); assert_eq!(d.read(0x100),SRC,"new LLI resets the live SAR");
        assert!(d.service_dsi(&mut m,64,1000,1000).is_some()); assert_eq!(d.transfers,2);
    }
    #[test]
    fn dsi_reload_wraps_with_no_isr_or_lli_and_preserves_cycle_remainder() {
        let mut m = Memory::new(); let mut d = dma(5); d.write(0x190,0);
        assert!(d.service_dsi(&mut m,64,750,1000).is_none()); assert_eq!(d.read(0x100),SRC+48);
        assert!(d.service_dsi(&mut m,64,500,1000).is_some()); assert_eq!(d.read(0x100),SRC);
        assert!(d.service_dsi(&mut m,64,0,1000).is_none()); assert_eq!(d.read(0x100),SRC+16);
        for _ in 0..3 { assert!(d.service_dsi(&mut m,64,1000,1000).is_some()); assert!(d.service_dsi(&mut m,64,0,1000).is_none()); }
        assert_eq!(d.transfers,4); assert_eq!(d.read(0x18)&1,1); assert_eq!(d.irq_sources(),0); assert_eq!(d.errors,0);
    }
    #[test]
    fn dsi_large_elapsed_and_max_frame_respect_byte_budget_and_keep_credit() {
        let bytes = MAX_FRAME_BYTES; let mut m = Memory { bytes: vec![0; SRC as usize+bytes], read_bytes: 0 }; let mut d = dma(5);
        d.write(0x18,0x100); d.write(0x110,(bytes/8-1) as u32); d.write(0x190,0); d.write(0x18,0x101);
        assert!(d.service_dsi(&mut m,bytes,u64::MAX,1).is_none());
        assert_eq!(m.read_bytes,MAX_SERVICE_BYTES); assert_eq!(d.read(0x100),SRC+MAX_SERVICE_BYTES as u32); assert_eq!(d.transfers,0);
        for i in 1..bytes/MAX_SERVICE_BYTES {
            let before = m.read_bytes; let frame = d.service_dsi(&mut m,bytes,0,1);
            assert_eq!(m.read_bytes-before,MAX_SERVICE_BYTES);
            if i+1 == bytes/MAX_SERVICE_BYTES { assert_eq!(frame.unwrap().len(),bytes); } else { assert!(frame.is_none()); }
        }
        assert_eq!(d.transfers,1); assert_eq!(d.read(0x100),SRC); assert!(d.pending());
        let before = m.read_bytes; assert!(d.service_dsi(&mut m,bytes,0,1).is_none()); assert_eq!(m.read_bytes-before,MAX_SERVICE_BYTES);
        assert_eq!(d.read(0x100),SRC+MAX_SERVICE_BYTES as u32,"unspent elapsed credit drains without inventing time");
    }
    #[test]
    fn dsi_tab5_reload_sar_wraps_at_programmed_dpi_rate_without_interrupts() {
        // tsuyoshi-otake/m5stack-tab5-linux a378170a, tab5_display.c:
        // ST7121 720x1280, total 802x1524, requested 70 MHz; IDF v5.5.3
        // mipi_dsi_hal_host_dpi_calculate_divider rounds 240/70 to 3 => 80 MHz.
        let bytes = 720*1280*2; let period = 802*1524*crate::periph::CPU_HZ/80_000_000;
        let mut m = Memory { bytes: vec![0; SRC as usize+bytes], read_bytes: 0 }; let mut d = dma(5);
        d.write(0x18,0x100); d.write(0x110,(bytes/8-1) as u32); d.write(0x190,0); d.write(0x18,0x101);
        let mut last = SRC; let mut wraps = 0; let mut moved = 0;
        for _ in 0..600*4 {
            let _ = d.service_dsi(&mut m,bytes,crate::periph::CPU_HZ/4000,period);
            let _ = d.service_dsi(&mut m,bytes,0,period);
            let now = d.read(0x100); if now != last { moved += 1; }
            if now < last && (last-now) as usize > bytes/2 { wraps += 1; } last = now;
        }
        assert_eq!(d.transfers,39); assert_eq!(wraps,39); assert!(moved>2300); assert_eq!(d.errors,0); assert_eq!(d.irq_sources(),0);
    }
    #[test]
    fn dsi_linked_blocks_preserve_partial_frame_and_writeback_each_item() {
        let mut m = Memory::new(); m.lli(LLI,SRC,32,LLI+64,1<<31|1<<26); m.lli(LLI+64,SRC+32,32,0,3<<30);
        let mut d = dma(15); assert!(d.service_dsi(&mut m,64,500,1000).is_none());
        assert_eq!(d.read(0x100),SRC+32); assert_eq!(d.read(0x128),1); assert_eq!(d.read(0x188)&1,1);
        let frame = d.service_dsi(&mut m,64,500,1000).unwrap(); assert_eq!(frame,(0..64).collect::<Vec<u8>>()); assert_eq!(d.transfers,1);
    }
    #[test]
    fn dsi_suspend_disable_abort_and_reset_discard_no_completed_frame() {
        let mut m = Memory::new(); let mut d = dma(5);
        assert!(d.service_dsi(&mut m,64,250,1000).is_none()); d.write(0x18,0x1010000);
        assert!(d.service_dsi(&mut m,64,1000,1000).is_none()); assert_eq!(d.read(0x100),SRC+16); assert_eq!(d.read(0x18),0x10001);
        d.write(0x18,0x1000000); assert!(d.service_dsi(&mut m,64,250,1000).is_none()); assert_eq!(d.read(0x100),SRC+32);
        d.write(0x100,SRC+128); assert_eq!(d.read(0x100),SRC+32); assert_ne!(d.read(0x188)&(1<<19),0,"enabled channel refuses SAR writes");
        d.write(0x1c,0x101); assert_eq!(d.read(0x18),0); assert_ne!(d.read(0x188)&(1<<31),0); assert!(d.service_dsi(&mut m,64,1000,1000).is_none());
        d.write(0x58,1); assert_eq!(d.read(0x188),0); assert_eq!(d.read(0x18),0); assert_eq!(d.transfers,0);
        d = dma(5); assert!(d.service_dsi(&mut m,64,250,1000).is_none()); d.write(0x18,0x100);
        assert_eq!(d.read(0x18),0); assert_eq!(d.read(0x188)&(1<<31),0); assert!(d.service_dsi(&mut m,64,1000,1000).is_none());
    }
    #[test]
    fn dsi_controller_disable_finishes_active_channel_before_gating() {
        let mut m = Memory::new(); let mut d = dma(0);
        assert!(d.service_dsi(&mut m,64,500,1000).is_none()); d.write(0x10,2);
        assert_eq!(d.read(0x10),3); assert!(d.service_dsi(&mut m,64,500,1000).is_some()); assert_eq!(d.read(0x10),2);
        d.write(0x100,SRC); d.write(0x18,0x101); assert!(d.service_dsi(&mut m,64,1000,1000).is_none()); assert_eq!(d.read(0x100),SRC);
        d.write(0x10,3); assert!(d.service_dsi(&mut m,64,1000,1000).is_some());
    }
    #[test]
    fn dsi_errors_stop_without_publishing_and_interrupt_masks_are_independent() {
        for (mode,src,error) in [(0,0xffff_fff8,SRC_ERR),(0,0x1000,SRC_ERR),(10,SRC,INVALID),(15,SRC,INVALID)] {
            let mut m = Memory::new(); m.lli(LLI,SRC,64,0,0); let mut d = dma(mode);
            d.write(0x18,0x100); d.write(0x100,src); d.write(0x190,error); d.write(0x18,0x101);
            assert!(d.service_dsi(&mut m,64,1000,1000).is_none()); assert_eq!(d.transfers,0); assert_eq!(d.errors,1); assert_eq!(d.read(0x18)&1,0);
            assert_ne!(d.read(0x188)&error,0); assert_eq!(d.irq_sources(),1);
            d.write(0x10,1); assert_eq!(d.irq_sources(),0); d.write(0x10,3); d.write(0x198,error); assert_eq!(d.irq_sources(),0);
        }
        let mut m = Memory::new(); let mut d = dma(0); d.write(0x180,0); assert!(d.service_dsi(&mut m,64,1000,1000).is_some()); assert_eq!(d.read(0x188),0);
    }
}
