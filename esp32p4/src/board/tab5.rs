//! M5Stack Tab5 C145, explicit ILI9881C + GT911 and ST7121 profiles. Manufacturer
//! M5Tab5-UserDemo fe8aa051 BSP: SDA31/SCL32, PI4IO 43/44, LCD_RST=P4,
//! TP_RST=P5, BL22, touch INT23. ST7123 remains unsupported. The shared
//! transport does not substitute the selected panel/touch identity. Analog charging, C6, camera/audio,
//! RTC/IMU/current monitors, USB host and card wiring remain outside this subset.
use esp_periph::i2c::{I2cDevice, gt911::{Gt911, Gt911State}, pi4ioe5v6408::{Pi4ioe5v6408, Pi4ioState}};
use esp_soc::{BoardModel, board::BoardEdge, pins::PinRoutes, devices::i2c_bitbang::I2cBitBang};
use std::sync::{Arc, Mutex};
mod st7121;
#[derive(Clone,Copy,PartialEq)] enum Batch {Ili9881c,St7121}
enum TouchState {Gt911(Arc<Mutex<Gt911State>>),St7121(Arc<Mutex<st7121::State>>)}
const W: usize = 720;
const H: usize = 1280;
type Io = Arc<Mutex<Pi4ioState>>;
fn reset_released(s: &Pi4ioState, pin: u8) -> bool { s.powered && s.drive(pin).unwrap_or_else(|| s.input() & (1 << pin) != 0) }
struct Touch { inner:Gt911, state:Arc<Mutex<Gt911State>>, io:Io, low_edges:u64 }
impl I2cDevice for Touch {
    fn start(&mut self, r:bool) -> bool {
        let io = self.io.lock().unwrap(); let mut t = self.state.lock().unwrap();
        if self.low_edges != io.low_edges[5] { t.ready = false; self.low_edges = io.low_edges[5]; }
        t.powered = reset_released(&io,5); if !t.powered { t.ready = false; }
        drop(t); drop(io); self.inner.start(r)
    }
    fn write(&mut self,b:u8)->bool {self.inner.write(b)}
    fn read(&mut self)->u8 {self.inner.read()}
    fn stop(&mut self) {self.inner.stop();}
}
pub struct Tab5 {
    pub io1:Io, pub io2:Io, touch_state:TouchState,batch:Batch,
    pixels:Vec<u16>, frames:u64, version:u64, page:u8, sleeping:bool, on:bool,
    colmod:u8, colmod_written:bool, madctl:u8, reset:bool, reset_edges:u64, link:bool, backlight:bool, gpio_backlight:Option<bool>, fresh:bool,
    cycle:u64, irq:bool, edges:Vec<BoardEdge>,i2c:I2cBitBang,levels:[bool;2],
}
impl Default for Tab5 {fn default()->Self {Self::new()}}
impl Tab5 {
    pub fn new()->Self {Self::with_batch(Batch::Ili9881c)}
    /// ST7121 only: the BSP detects firmware byte 1, not ST7123 byte 3.
    pub fn st7121()->Self {Self::with_batch(Batch::St7121)}
    fn with_batch(batch:Batch)->Self {
        let touch_state=match batch {
            Batch::Ili9881c=>{let s=Arc::new(Mutex::new(Gt911State::new(W as u16,H as u16,crate::periph::CPU_HZ/100)));s.lock().unwrap().powered=false;TouchState::Gt911(s)},
            Batch::St7121=>TouchState::St7121(Arc::new(Mutex::new(st7121::State::new())))};
        Self {io1:Arc::new(Mutex::new(Pi4ioState::default())),io2:Arc::new(Mutex::new(Pi4ioState::default())),touch_state,batch,
            pixels:vec![0;W*H],frames:0,version:0,page:0,sleeping:true,on:false,colmod:0x66,colmod_written:false,madctl:0,reset:true,reset_edges:0,link:false,backlight:false,gpio_backlight:None,fresh:false,cycle:0,irq:true,edges:Vec::new(),i2c:I2cBitBang::new(),levels:[true;2]}
    }
    fn visible(&self)->bool {self.on && !self.sleeping && !self.reset && self.link && self.backlight && self.fresh}
    fn reset_panel(&mut self) {self.page=0;self.sleeping=true;self.on=false;self.colmod=0x66;self.colmod_written=false;self.madctl=0;self.fresh=false;self.version=self.version.wrapping_add(1);}
    fn sync_resets(&mut self) {
        let io=self.io1.lock().unwrap();let reset=!reset_released(&io,4);let low=io.low_edges[4];let tp=reset_released(&io,5);drop(io);
        if low!=self.reset_edges || reset && !self.reset {self.reset_panel();}
        if reset!=self.reset {self.version=self.version.wrapping_add(1);}
        self.reset=reset;self.reset_edges=low;
        match &self.touch_state {TouchState::Gt911(s)=>{let mut t=s.lock().unwrap();if !tp{t.ready=false;}t.powered=tp;},TouchState::St7121(s)=>{let io=self.io1.lock().unwrap();s.lock().unwrap().sync(&io);}}
    }
    fn update_backlight(&mut self,on:bool) {if self.backlight!=on{self.backlight=on;self.version=self.version.wrapping_add(1);}}
}
impl BoardModel for Tab5 {
    fn name(&self)->&'static str {match self.batch{Batch::Ili9881c=>"m5stack-tab5",Batch::St7121=>"m5stack-tab5-st7121"}}
    fn uses_gpio_routes(&self)->bool {true}
    fn gpio_waveform_at(&mut self,cycle:u64,routes:PinRoutes<'_>) {
        self.cycle=cycle;self.sync_resets();self.gpio_backlight=routes.software_output(22);
        // A peripheral route returns None here. GPIO writes on SDA/SCL must
        // not overwrite a valid LEDC level; the clock query below owns PWM.
        if let Some(on)=self.gpio_backlight{self.update_backlight(on);}
        // Linux a378170a i2c-gpio uses direction_input (release) and
        // direction_output(0) on SDA31/SCL32. Peripheral matrix outputs
        // are not GPIO clocks. The same endpoint instances serve both paths.
        let scl=routes.software_output(32)!=Some(false);let sda=self.i2c.drive(scl,routes.software_output(31)!=Some(false));
        for (i,(pin,level)) in [(31,sda),(32,scl)].into_iter().enumerate(){if self.levels[i]!=level{self.levels[i]=level;self.edges.push(BoardEdge{cycle,pin,level});}}
    }
    fn i2c_devices(&mut self)->Vec<(u8,u8,Box<dyn I2cDevice>)> {
        // Build one physical bus, then adapt it to either hardware controller.
        // GPIO bit-banging during Linux handoff must see the same pointers,
        // report acknowledgement and expander state as the boot shim.
        self.i2c.clear();
        self.i2c.attach(0x43,Box::new(Pi4ioe5v6408::new(self.io1.clone())));
        self.i2c.attach(0x44,Box::new(Pi4ioe5v6408::new(self.io2.clone())));
        let (address,touch):(u8,Box<dyn I2cDevice>)=match &self.touch_state {
            TouchState::Gt911(s)=>(0x14,Box::new(Touch{inner:Gt911::new(s.clone()),state:s.clone(),io:self.io1.clone(),low_edges:self.io1.lock().unwrap().low_edges[5]})),
            TouchState::St7121(s)=>(0x55,Box::new(st7121::Touch::new(s.clone(),self.io1.clone())))};
        self.i2c.attach(address,touch);
        (0..2).flat_map(|bus|self.i2c.controller_devices(Some((31,32))).into_iter().map(move |(address,device)|(bus,address,device))).collect()
    }
    fn advance_to(&mut self,cycle:u64) {
        self.cycle=cycle;self.sync_resets();let irq=match &self.touch_state {
            TouchState::Gt911(s)=>{let mut t=s.lock().unwrap();t.advance_to(cycle);!t.powered || !t.ready},
            TouchState::St7121(s)=>{let mut t=s.lock().unwrap();t.advance_to(cycle);!t.powered || !t.ready}};
        if self.irq!=irq{self.irq=irq;self.edges.push(BoardEdge{cycle,pin:23,level:irq});}
    }
    fn advance_inputs_with_clock(&mut self,cycle:u64,clock:&dyn Fn(u8)->Option<(f64,u32)>) {
        self.advance_to(cycle);let on=self.gpio_backlight.unwrap_or_else(||clock(22).is_some_and(|(hz,duty)|hz>0.0 && duty!=0));self.update_backlight(on);
    }
    fn take_edges(&mut self)->Vec<BoardEdge> {std::mem::take(&mut self.edges)}
    fn input_levels(&self)->Vec<(u8,bool)> {vec![(23,self.irq),(31,self.levels[0]),(32,self.levels[1])]}
    fn touch(&mut self,x:u16,y:u16,down:bool) {match &self.touch_state {TouchState::Gt911(s)=>s.lock().unwrap().update(x,y,down),TouchState::St7121(s)=>s.lock().unwrap().update(x,y,down)}}
    fn dsi_packet(&mut self,vc:u8,kind:u8,payload:&[u8])->Vec<u8> {
        self.sync_resets();if vc!=0 || self.reset || payload.is_empty(){return Vec::new();}
        let cmd=payload[0];let args=&payload[1..];
        // Page unlock belongs to the selected controller. Vendor commands and
        // reads cannot overlap base DCS while a nonzero page is selected.
        if matches!(kind,0x05|0x15|0x39) && args.len()==3 {
            let page=match self.batch {Batch::Ili9881c if cmd==0xff && args[..2]==[0x98,0x81]=>Some(args[2]),Batch::St7121 if cmd==0x60 && args[..2]==[0x71,0x21]=>Some(args[2]),_=>None};
            if let Some(page)=page {self.page=page;return Vec::new();}
        }
        if self.page!=0{return Vec::new();}
        if kind==0x06 {return match cmd{0x0a=>vec![if self.on{4}else{0}|if !self.sleeping{0x10}else{0}],0x0b=>vec![self.madctl],0x0c=>if self.batch==Batch::Ili9881c || self.colmod_written{vec![self.colmod]}else{Vec::new()},_=>Vec::new()};}
        if !matches!(kind,0x05|0x15|0x39){return Vec::new();}
        match cmd {0x01=>self.reset_panel(),0x10=>self.sleeping=true,0x11=>self.sleeping=false,0x28=>self.on=false,0x29=>self.on=true,
            0x36=>if let Some(&v)=args.first(){self.madctl=v;},0x3a=>if let Some(&v)=args.first(){self.colmod=v;self.colmod_written=true;},_=>{}}
        self.version=self.version.wrapping_add(1);Vec::new()
    }
    fn dsi_link(&mut self,enabled:bool) {self.sync_resets();if !enabled{self.fresh=false;}
        if self.link!=enabled{self.link=enabled;self.version=self.version.wrapping_add(1);}}
    fn lcd_frame(&mut self,w:u32,h:u32,bytes:&[u8]) {
        self.sync_resets();if self.reset || !self.link || w as usize!=W || h as usize!=H || bytes.len()!=W*H*2 || (self.batch==Batch::Ili9881c || self.colmod_written) && self.colmod&0x70!=0x50{return;}
        // Shim a378170a vendored esp_lcd_st7121.c, SHA256
        // f6e5454fdcca02bf5a71cf67c6ae16e74f4abb95093c5ab98fcfd8500a04a6fa:
        // init emits no COLMOD; tab5_display.c uses bits_per_pixel=16 and
        // in_color_format=RGB565. The official BSP uses the same path.
        // The bridge has already normalized the video payload here;
        // do not invent an unknown ST reset COLMOD readback to admit it.
        let (mx,my)=match self.batch{Batch::Ili9881c=>(0x40,0x80),Batch::St7121=>(1,2)};
        for (i,b) in bytes.as_chunks::<2>().0.iter().enumerate() {
            let (mut x,mut y)=(i%W,i/W);if self.madctl&mx!=0{x=W-1-x;}
            if self.madctl&my!=0{y=H-1-y;}
            let mut px=u16::from_le_bytes([b[0],b[1]]);if self.madctl&8!=0{px=px&0x7e0|(px&31)<<11|(px>>11&31);}self.pixels[y*W+x]=px;
        }
        self.fresh=true;self.frames=self.frames.wrapping_add(1);self.version=self.version.wrapping_add(1);
    }
    fn display(&self)->Option<(u32,u32,Vec<u16>,u64)> {Some((W as u32,H as u32,if self.visible(){self.pixels.clone()}else{vec![0;W*H]},self.version))}
    fn gram(&self)->Option<(Vec<u16>,usize,usize)> {Some((self.pixels.clone(),W,H))}
    fn display_version(&self)->u64 {self.version}
    fn display_frames(&self)->u64 {self.frames}
    fn report(&self)->String {format!("[tab5] {} batch, {} DMA frames; DSI={} LCDreset={} on={} sleep={} BL={}. other panel variants, analog power/charging, C6/radio, CSI/audio, RTC/IMU/INA226, SD/USB host unverified or unimplemented; no factory/hardware acceptance",match self.batch{Batch::Ili9881c=>"ILI9881C+GT911",Batch::St7121=>"ST7121 (touch FW1, single contact)"},self.frames,self.link,self.reset,self.on,self.sleeping,self.backlight)}
}

#[cfg(test)] mod tests {
    use super::*;
    fn io_write(io:&mut Pi4ioe5v6408,reg:u8,value:u8) {assert!(io.start(false));assert!(io.write(reg));assert!(io.write(value));io.stop();}
    fn release_resets(b:&Tab5)->Pi4ioe5v6408 {let mut io=Pi4ioe5v6408::new(b.io1.clone());for (r,v) in [(13,0x30),(11,0x30),(5,0x20),(7,0),(3,0x20)]{io_write(&mut io,r,v);}io}
    fn read_touch(d:&mut dyn I2cDevice,reg:u16,n:usize)->Vec<u8> {assert!(d.start(false));for b in reg.to_be_bytes(){assert!(d.write(b));}assert!(d.start(true));let out=(0..n).map(|_|d.read()).collect();d.stop();out}
    #[test]
    fn gpio_i2c_writes_preserve_valid_pwm_and_absent_pwm_never_keeps_stale_backlight() {
        let mut b=Tab5::st7121();let mut gpio=esp_periph::Gpio::with_pins(57);let mut mux=esp_periph::RegRam::new();
        gpio.enable=1<<22;gpio.func_out_sel[22]=126;mux.write(4+4*22,1<<12|1<<9);
        b.gpio_waveform_at(0,crate::periph::GPIO_PINS.routes(&gpio,&mux));b.advance_inputs_with_clock(1,&|_|Some((5000.0,19648)));assert!(b.backlight);
        for cycle in 2..6 {b.gpio_waveform_at(cycle,crate::periph::GPIO_PINS.routes(&gpio,&mux));assert!(b.backlight,"unrelated GPIO callbacks do not replace LEDC with false GPIO drive");}
        b.advance_inputs_with_clock(6,&|_|None);assert!(!b.backlight,"stopped/unrouted/unsupported PWM cannot keep a previous true level");
        gpio.func_out_sel[22]=256;gpio.out=1<<22;b.gpio_waveform_at(7,crate::periph::GPIO_PINS.routes(&gpio,&mux));b.advance_inputs_with_clock(8,&|_|None);assert!(b.backlight,"actual GPIO high is independent of an absent PWM route");
        gpio.out=0;b.gpio_waveform_at(9,crate::periph::GPIO_PINS.routes(&gpio,&mux));assert!(!b.backlight);
    }
    #[test]
    fn profiles_preserve_their_sourced_identity_addresses_and_memory() {
        for (name,addr) in [("m5stack-tab5",0x14),("m5stack-tab5-st7121",0x55)] {
            let mut b=crate::board::make_board(name).unwrap();assert_eq!(b.name(),name);assert_eq!(crate::board::m5_memory_mib(name),Some((16,32)));
            let devices=b.i2c_devices();for bus in [0,1] {let addresses:Vec<_>=devices.iter().filter(|(id,_,_)|*id==bus).map(|(_,a,_)|*a).collect();assert_eq!(addresses,vec![0x43,0x44,addr]);}
            assert!(devices.iter().all(|(_,_,d)|d.pins()==Some((31,32))));
        }
        assert!(crate::board::make_board("m5stack-tab5-st7123").is_none());
    }
    #[test]
    fn st7121_report_end_read_acknowledges_press_release_and_both_reset_nets() {
        let mut b=Tab5::st7121();let mut io=release_resets(&b);let mut devices=b.i2c_devices();let d=&mut *devices.iter_mut().find(|(bus,a,_)|*bus==0&&*a==0x55).unwrap().2;
        assert_eq!(read_touch(d,0,1),[1]);assert_eq!(read_touch(d,5,5),[2,0xcf,4,0xff,1]);
        b.touch(9999,9999,true);b.advance_to(1);assert!(b.input_levels().contains(&(23,false)));
        assert_eq!(read_touch(d,0x10,1),[8]);assert_eq!(read_touch(d,0x14,6),[0x82,0xcf,4,0xff,0,0]);b.advance_to(2);assert!(b.input_levels().contains(&(23,false)),"partial coordinate read does not ack");
        assert_eq!(read_touch(d,0x1a,1),[0]);b.advance_to(3);assert!(b.input_levels().contains(&(23,true)));assert_eq!(read_touch(d,0x10,1),[0]);
        b.touch(30,40,false);b.advance_to(2+crate::periph::CPU_HZ/100);assert_eq!(read_touch(d,0x10,1),[8]);assert_eq!(read_touch(d,0x14,7),[0,30,0,40,0,0,0]);b.advance_to(3+crate::periph::CPU_HZ/100);assert!(b.input_levels().contains(&(23,true)));
        // RO identity must survive writes, unlike a permissive register file.
        assert!(d.start(false));for byte in [0,0,3]{assert!(d.write(byte));}assert_eq!(read_touch(d,0,1),[1]);
        io_write(&mut io,5,0);assert!(!d.start(true),"TP reset removes ACK");io_write(&mut io,5,0x20);assert!(d.start(true));assert_eq!(read_touch(d,0x10,1),[0]);
        io_write(&mut io,3,0x30);assert!(!d.start(true),"combined ST chip is also held by LCD reset");io_write(&mut io,3,0x20);assert_eq!(read_touch(d,0,1),[1]);
        assert!(b.take_edges().iter().any(|e|e.pin==23&&!e.level));
    }
    #[test]
    fn panel_pages_madctl_colmod_and_visibility_are_specific_to_the_selected_batch() {
        for mut b in [Tab5::new(),Tab5::st7121()] {
            let _io=release_resets(&b);let unlock=match b.batch{Batch::Ili9881c=>vec![0xff,0x98,0x81,3],Batch::St7121=>vec![0x60,0x71,0x21,0xa4]};
            b.dsi_packet(0,0x39,&unlock);for p in [vec![0x11],vec![0x29],vec![0x3a,0x55],vec![0x36,0xff]]{b.dsi_packet(0,0x39,&p);}
            assert!(b.sleeping);assert!(!b.on);assert_eq!(b.madctl,0);assert!(!b.colmod_written);assert!(b.dsi_packet(0,6,&[0x0a]).is_empty());
            let mut wrong=if b.batch==Batch::St7121{vec![0xff,0x98,0x81,0]}else{vec![0x60,0x71,0x21,0]};b.dsi_packet(0,0x39,&wrong);assert_ne!(b.page,0);
            wrong=unlock;wrong[3]=0;b.dsi_packet(0,0x39,&wrong);b.dsi_packet(0,5,&[0x11]);b.dsi_packet(0,5,&[0x29]);b.dsi_packet(0,0x15,&[0x3a,0x55]);assert_eq!(b.dsi_packet(0,6,&[0x0c]),[0x55]);
            b.dsi_link(true);b.update_backlight(true);let mut frame=vec![0;W*H*2];frame[..2].copy_from_slice(&0xf800u16.to_le_bytes());
            let mirror=if b.batch==Batch::St7121{3}else{0xc0};b.dsi_packet(0,0x15,&[0x36,mirror]);b.lcd_frame(W as u32,H as u32,&frame);assert_eq!(b.display().unwrap().2[W*H-1],0xf800);
            b.dsi_packet(0,5,&[0x28]);assert!(b.display().unwrap().2.iter().all(|p|*p==0));b.dsi_packet(0,5,&[0x29]);b.dsi_packet(0,5,&[0x10]);assert!(b.display().unwrap().2.iter().all(|p|*p==0));b.dsi_packet(0,5,&[0x11]);
            b.advance_inputs_with_clock(99,&|_|Some((0.0,1)));assert!(b.display().unwrap().2.iter().all(|p|*p==0));
            b.advance_inputs_with_clock(100,&|_|Some((5000.0,0)));assert!(b.display().unwrap().2.iter().all(|p|*p==0));b.advance_inputs_with_clock(101,&|_|Some((5000.0,1)));assert_eq!(b.display().unwrap().2[W*H-1],0xf800);
            let before=b.display_frames();b.dsi_packet(0,0x15,&[0x3a,0x66]);b.lcd_frame(W as u32,H as u32,&frame);assert_eq!(b.display_frames(),before,"unsupported explicit pixel format cannot publish a 565 frame");
            b.dsi_link(false);b.dsi_link(true);assert!(b.display().unwrap().2.iter().all(|p|*p==0));
        }
    }
    #[test]
    fn st7121_default_vendor_sequence_accepts_normalized_dpi_without_invented_colmod() {
        let mut b=Tab5::st7121();let _io=release_resets(&b);b.dsi_packet(0,5,&[1]);for page in [0xa2,0xa3,0xa4,0]{b.dsi_packet(0,0x39,&[0x60,0x71,0x21,page]);}
        b.dsi_packet(0,5,&[0x11]);b.dsi_packet(0,5,&[0x29]);assert!(b.dsi_packet(0,6,&[0x0c]).is_empty(),"unknown reset COLMOD is not fabricated");
        b.dsi_link(true);b.update_backlight(true);let frame=vec![0x55;W*H*2];b.lcd_frame(W as u32,H as u32,&frame);assert_eq!(b.display_frames(),1);assert_eq!(b.display().unwrap().2[100],0x5555);
    }
    #[test]
    fn link_recovery_requires_a_complete_fresh_frame_and_backlight_does_not_create_one() {
        let mut b=Tab5::new();let mut io=Pi4ioe5v6408::new(b.io1.clone());
        for (reg,value) in [(13,0x30),(11,0x30),(5,0x20),(7,0),(3,0x20)] {assert!(io.start(false));assert!(io.write(reg));assert!(io.write(value));}
        for (cmd,args) in [(0x3a,vec![0x55]),(0x11,vec![]),(0x29,vec![])] {let mut p=vec![cmd];p.extend(args);b.dsi_packet(0,if p.len()==1{5}else{0x15},&p);}
        b.update_backlight(true);b.dsi_link(true);let mut pixels=vec![0;W*H*2];for p in pixels.as_chunks_mut::<2>().0 {*p=[0x1f,0];}
        b.lcd_frame(W as u32,H as u32,&pixels);assert_eq!(b.display().unwrap().2[721],0x001f);assert_eq!(b.display_frames(),1);
        b.dsi_link(false);b.dsi_link(true);b.update_backlight(false);b.update_backlight(true);b.lcd_frame(W as u32,H as u32,&pixels[..pixels.len()-2]);
        assert!(b.display().unwrap().2.iter().all(|p|*p==0),"restored link and invalid DMA length cannot revive retained pixels");assert_eq!(b.display_frames(),1);
        for p in pixels.as_chunks_mut::<2>().0 {*p=[0,0xf8];}b.lcd_frame(W as u32,H as u32,&pixels);assert_eq!(b.display().unwrap().2[721],0xf800);assert_eq!(b.display_frames(),2);
        b.update_backlight(false);b.update_backlight(true);assert_eq!(b.display().unwrap().2[721],0xf800,"backlight alone reveals the last complete active-link frame");
    }
}
