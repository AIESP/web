//! ST7121 single-contact touch subset at 0x55. M5Tab5-UserDemo fe8aa051
//! selects FW byte 1 and uses esp_lcd_touch_st7123 for this batch; M5GFX
//! 28d47949 Touch_ST7123.inl defines the shared 16-bit register/report format.
//! Sitronix TDDI protocol V01.11 pp.5,14,17-18: idle INT high, periodic
//! reports while touched, RO capabilities, control at 2,
//! read-final-coordinate acknowledgement and active-low report INT. This
//! implements one advertised contact, with ideal 10 ms scans, not a measured
//! hardware scan rate, firmware revision, proximity, gestures or bootloader.
use esp_periph::i2c::I2cDevice;
use std::sync::{Arc,Mutex};
use super::{Io,reset_released};
const W:u16=720;
const H:u16=1280;
pub(super) struct State {
    pub powered:bool,pub ready:bool,cycle:u64,next_scan:u64,period:u64,
    x:u16,y:u16,down:bool,report:(u16,u16,bool),control:u8,low_edges:(u64,u64),
}
impl State {
    pub fn new()->Self {Self{powered:false,ready:false,cycle:0,next_scan:0,period:crate::periph::CPU_HZ/100,x:0,y:0,down:false,report:(0,0,false),control:0,low_edges:(0,0)}}
    fn reset(&mut self) {self.ready=false;self.report=(0,0,false);self.control=0;self.next_scan=self.cycle;}
    pub fn sync(&mut self,io:&esp_periph::i2c::pi4ioe5v6408::Pi4ioState) {
        let released=reset_released(io,4)&&reset_released(io,5);let low=(io.low_edges[4],io.low_edges[5]);
        if low!=self.low_edges || !released && self.powered {self.reset();}
        self.low_edges=low;self.powered=released;if !released {self.ready=false;}
    }
    pub fn update(&mut self,x:u16,y:u16,down:bool) {self.x=x.min(W-1);self.y=y.min(H-1);self.down=down;}
    pub fn advance_to(&mut self,cycle:u64) {
        self.cycle=cycle;
        // The protocol's I2C waveform keeps INT high before the first touch
        // and after release. Only held contacts and the transition from a
        // reported contact to no contact need coordinate reports. An empty
        // scan must not hold INT low before a falling-edge driver probes.
        if self.powered && self.control&2==0 && !self.ready && cycle>=self.next_scan && (self.down || self.report.2) {self.report=(self.x,self.y,self.down);self.ready=true;}
    }
    fn ack(&mut self) {self.ready=false;self.next_scan=self.cycle.saturating_add(self.period);}
}
pub(super) struct Touch {state:Arc<Mutex<State>>,io:Io,address:u16,phase:u8}
impl Touch {pub fn new(state:Arc<Mutex<State>>,io:Io)->Self{Self{state,io,address:0,phase:0}}}
impl I2cDevice for Touch {
    fn start(&mut self,read:bool)->bool {if !read {self.phase=0;}let io=self.io.lock().unwrap();let mut s=self.state.lock().unwrap();s.sync(&io);s.powered}
    fn write(&mut self,b:u8)->bool {
        let mut s=self.state.lock().unwrap();if !s.powered{return false;}
        match self.phase {0=>{self.address=u16::from(b)<<8;self.phase=1;},1=>{self.address|=u16::from(b);self.phase=2;},_=>{
            if self.address==2 {if b&1!=0{s.reset();}else{s.control=b&2;if b&2!=0{s.ready=false;}else{s.next_scan=s.cycle;}}}
            self.address=self.address.wrapping_add(1);
        }}true
    }
    fn read(&mut self)->u8 {
        let mut s=self.state.lock().unwrap();if !s.powered{return 255;}let a=self.address;self.address=self.address.wrapping_add(1);let(x,y,down)=s.report;
        let v=match a {0=>1,2=>s.control,5=>((W-1)>>8)as u8,6=>(W-1)as u8,7=>((H-1)>>8)as u8,8=>(H-1)as u8,9=>1,
            0x10=>if s.ready{8}else{0},0x14=>(x>>8)as u8|if down{0x80}else{0},0x15=>x as u8,0x16=>(y>>8)as u8,0x17=>y as u8,
            // Contact area/intensity are unavailable; valid and coordinates are
            // sufficient for the official driver. Unspecified revisions stay 0.
            _=>0};
        if a==0x1a && s.ready {s.ack();}v
    }
}
