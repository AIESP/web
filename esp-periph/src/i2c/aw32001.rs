//! AW32001 subset used by XiaoZhi-Card charger_aw32001@800b3bb7 (AW32001@0x49).
//! Source-derived register semantics: 01[3] charge disable;08[4:3] charge state;
//! 06 powered fixture40 (source ShippingMode(false) poll); remaining configuration
//! registers retain guest writes. No watchdog/FET timing/interrupt/analog charger.
use crate::{i2c::I2cDevice,power::PowerInput};
use std::sync::{Arc,Mutex};
pub struct Aw32001 {power:Arc<Mutex<PowerInput>>,regs:[u8;0x23],ptr:u8,address:bool}
impl Aw32001 {
 pub fn new(power:Arc<Mutex<PowerInput>>)->Self {let mut regs=[0;0x23];regs[6]=0x40;Self{power,regs,ptr:0,address:true}}
 fn register(&self,p:u8)->u8 {if p==8 {let i=*self.power.lock().expect("charger power");let charge=i.battery_present&&i.vbus_present&&i.vbus_valid&&i.charging&&self.regs[1]&8==0&&self.regs[6]&0x20==0;return if charge {if i.battery_voltage_uv<2_800_000 {1<<3}else if i.battery_level_percent>=100 {3<<3}else{2<<3}}else{0};}self.regs.get(usize::from(p)).copied().unwrap_or(0)}
}
impl I2cDevice for Aw32001 {
 fn start(&mut self,read:bool)->bool {if !read {self.address=true;}true}
 fn write(&mut self,b:u8)->bool {if self.address {self.ptr=b;self.address=false;}else {if self.ptr!=8 {if let Some(r)=self.regs.get_mut(usize::from(self.ptr)){*r=b;}}self.ptr=self.ptr.wrapping_add(1);}true}
 fn read(&mut self)->u8 {let v=self.register(self.ptr);self.ptr=self.ptr.wrapping_add(1);v}
 fn stop(&mut self) {}
}
#[cfg(test)]mod tests {use super::*;
 #[test]fn charger_status_is_gated_by_supply_and_guest_enable() {let power=Arc::new(Mutex::new(PowerInput::default()));let mut d=Aw32001::new(power.clone());assert_eq!(d.register(6),0x40);assert_eq!(d.register(8),0);{let mut p=power.lock().unwrap();p.charging=true;p.vbus_present=true;p.vbus_valid=true;p.vbus_voltage_uv=5_000_000;}assert_eq!(d.register(8),16);d.start(false);d.write(1);d.write(8);assert_eq!(d.register(8),0);d.start(false);d.write(1);d.write(0);power.lock().unwrap().battery_present=false;assert_eq!(d.register(8),0);}
}
