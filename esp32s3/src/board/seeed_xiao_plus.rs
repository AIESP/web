//! Seeed Studio XIAO ESP32-S3 Plus V1.1 (SKU 102010671), no display.
//! XIAO schematic V1.1_250724 and Robot Board V1.0 U3, linked at
//! https://wiki.seeedstudio.com/xiao_robot_kit_getting_started/#resources.
//! Only expose latched LEDC on D1/D2, D19/D18, D15/D9/D0/D8. A carrier
//! and any actuators belong to the project, never to the bare controller.
use esp_soc::board::{BoardModel,VirtualCycle};

const PINS:[u8;8]=[2,3,11,12,42,8,1,7];
const MAX_JS_INTEGER:u64=(1<<53)-1;

#[derive(Default)]
pub struct XiaoPlus {
    cycle:VirtualCycle,
    version:u64,
    pwm:[Option<(f64,u32)>;PINS.len()],
}

impl BoardModel for XiaoPlus {
    fn name(&self)->&'static str {"seeed-xiao-esp32s3-plus"}
    fn input_levels(&self)->Vec<(u8,bool)> {vec![(0,true)]}
    fn named_pin(&self,name:&str)->Option<u8> {
        match name {"boot"|"g0"=>Some(0),_=>None}
    }
    fn uses_gpio_pwm(&self)->bool {true}
    fn gpio_pwm_at(&mut self,cycle:VirtualCycle,pwm:&dyn Fn(u8)->Option<(f64,u32)>) {
        self.cycle=cycle;
        let next=PINS.map(|pin|pwm(pin).filter(|(hz,duty)|hz.is_finite() && *hz>0.0 && *hz<=crate::periph::CPU_HZ as f64 && *duty<=65535));
        if next!=self.pwm {self.pwm=next;self.version=self.version.saturating_add(1);}
    }
    fn motion_snapshot(&self)->Option<String> {
        // An unrouted/paused timer is not the same as a driven zero duty.
        let routes=PINS.iter().zip(self.pwm).filter_map(|(pin,value)| {
            let (hz,duty)=value?;
            Some(format!("[{pin},{hz},{duty}]"))
        }).collect::<Vec<_>>().join(",");
        Some(format!("{{\"type\":\"xiao-plus-ledc\",\"version\":{},\"cycle\":{},\"clockHz\":{},\"routes\":[{routes}]}}",
            self.version.min(MAX_JS_INTEGER),self.cycle.min(MAX_JS_INTEGER),crate::periph::CPU_HZ))
    }
    fn report(&self)->String {
        format!("[{}] BOOT G0; routed LEDC observations={}; no onboard motor, encoder or IMU",self.name(),self.version)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn cold_pwm_only_tracks_verified_outputs_and_distinguishes_open_inputs() {
        let mut b=super::super::make_board("seeed-xiao-esp32s3-plus").unwrap();
        assert_eq!(b.input_levels(),[(0,true)]);
        assert_eq!(b.named_pin("boot"),Some(0));
        assert!(b.display().is_none()&&b.i2c_devices().is_empty()&&b.flight_motor_pwm().is_none());
        let route=|pin|match pin {2=>Some((20000.0,32000)),3=>Some((20000.0,0)),42=>Some((50.0,4915)),
            9=>Some((100.0,500)),1=>Some((f64::NAN,1)),8=>Some((50.0,65536)),_=>None};
        b.gpio_pwm_at(100,&route);
        let snapshot=b.motion_snapshot().unwrap();
        assert!(snapshot.contains("\"routes\":[[2,20000,32000],[3,20000,0],[42,50,4915]]"));
        b.gpio_pwm_at(200,&route);
        assert!(b.motion_snapshot().unwrap().contains("\"version\":1,\"cycle\":200"));
        b.gpio_pwm_at(210,&|_|None);
        assert!(b.motion_snapshot().unwrap().contains("\"routes\":[]"));
    }
}
