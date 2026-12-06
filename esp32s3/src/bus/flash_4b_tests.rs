use super::*;

const SPI1: u32 = 0x6000_2000;

fn sticky_bus() -> SocBus {
    let mut bus=SocBus::new(32<<20,0,[0;6]);
    bus.board=crate::board::make_board("seeed-reterminal-sticky").unwrap();
    bus.attach_board_devices();
    assert_eq!(bus.periph.spi1.jedec,[0xef,0x40,0x19]);
    bus
}

// Every register and the execution trigger go through the actual SoC MMIO path,
// including its drain of SpiMem.dirty into note_written/page-version tracking.
fn command(bus:&mut SocBus,op:u8,address:u32,data:&[u8],read:bool)->u32 {
    for (off,value) in [
        (0x34,2),(0x18,(1<<31)|(1<<30)|if read {1<<28}else{0}|if data.is_empty(){0}else{1<<27}),
        (0x1c,31<<26),(0x20,(7<<28)|u32::from(op)),(0x04,address),
        (0x28,31),(0x24,(data.len().max(1)*8-1) as u32),
    ] {bus.write32(SPI1+off,value).unwrap();}
    for (i,chunk) in data.chunks(4).enumerate() {
        let mut word=[0;4];word[..chunk.len()].copy_from_slice(chunk);
        bus.write32(SPI1+0x58+i as u32*4,u32::from_le_bytes(word)).unwrap();
    }
    bus.write32(SPI1,1<<18).unwrap();
    bus.read32(SPI1+0x58).unwrap()
}

fn outside_backing(op:u8) {
    let mut bus=sticky_bus();bus.flash[0x1ff0000]=0x42;bus.flash[0xff0000]=0x24;
    let flash=bus.flash.clone();let versions=bus.page_ver.clone();
    for address in [0xffff0000,32<<20,u32::MAX] {
        command(&mut bus,0x06,0,&[],false);
        command(&mut bus,op,address,if op==0x12 {&[0,0,0,0]}else{&[]},false);
        assert!(bus.flash==flash,"out-of-backing command {op:02x} at {address:08x} must not mutate or wrap Flash");
        assert_eq!(bus.page_ver,versions,"no physical write means no page invalidation");
        assert!(bus.periph.spi1.dirty.is_empty(),"SoC drained the dirty queue");
        assert_eq!(bus.periph.spi1.status&2,0,"existing WEL consumption is retained");
        assert_eq!(command(&mut bus,0x13,address,&[],true),u32::MAX);
    }
}

#[test]
fn winbond_4b_mmio_program_outside_backing_is_ignored() {outside_backing(0x12);}
#[test]
fn winbond_4b_mmio_sector_erase_outside_backing_is_ignored() {outside_backing(0x21);}
#[test]
fn winbond_4b_mmio_block_erase_outside_backing_is_ignored() {outside_backing(0xdc);}

#[test]
fn winbond_4b_mmio_high_program_and_erase_keep_low_bank_and_other_versions() {
    let mut bus=sticky_bus();let high=0x15c0000;let low=high&0xffffff;
    bus.flash[low..low+0x10000].fill(0x5a);
    command(&mut bus,0x12,high as u32,&[0x12,0x34,0x56,0x78],false);
    assert_eq!(command(&mut bus,0x13,high as u32,&[],true),0x78563412);
    for (op,size) in [(0x21,0x1000),(0xdc,0x10000)] {
        bus.flash[high..high+size].fill(0);
        let before=bus.page_ver.clone();let first=bus.ver_base[SRC_FLASH as usize] as usize+(high>>VPAGE_SHIFT);
        command(&mut bus,op,high as u32,&[],false);
        assert!(bus.flash[high..high+size].iter().all(|&b|b==255));
        assert!(bus.flash[low..low+0x10000].iter().all(|&b|b==0x5a));
        let last=first+((size-1)>>VPAGE_SHIFT);
        for (i,(&old,&new)) in before.iter().zip(&bus.page_ver).enumerate() {
            assert_eq!(new,if (first-1..=last).contains(&i){old.wrapping_add(1)}else{old},"version index {i}");
        }
    }
}

#[test]
fn winbond_4b_mmio_program_clips_at_real_backing_end() {
    let mut bus=sticky_bus();let end=bus.flash.len();
    let before=bus.page_ver.clone();let last=bus.ver_base[SRC_FLASH as usize] as usize+((end-1)>>VPAGE_SHIFT);
    command(&mut bus,0x12,(end-2)as u32,&[0x12,0x34,0x56,0x78],false);
    assert_eq!(&bus.flash[end-2..],&[0x12,0x34]);assert!(bus.flash[..end-2].iter().all(|&b|b==255));
    for (i,(&old,&new)) in before.iter().zip(&bus.page_ver).enumerate() {
        assert_eq!(new,if i==last{old.wrapping_add(1)}else{old},"last-byte clip must not invalidate the next memory pool, index {i}");
    }
}
