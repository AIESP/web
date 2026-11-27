// Internal source-built protocol fixture; no Arduino/IDF application claim.
// All addresses/bits checked against ESP-IDF v5.5.1 esp32s3/register/soc:
// reg_base.h, gpio_reg.h, io_mux_reg.h, uart_reg.h, rtc_cntl_reg.h.
typedef unsigned int u32;
#define REG(a) (*(volatile u32 *)(a))
#define GPIO 0x60004000u
#define MUX 0x60009000u
#define UART 0x60000000u
#define RTC 0x60008000u
#define BIT(p) (1u<<(p))
extern unsigned char bss_start,bss_end;
// ESP-IDF app descriptor magic permits this image to be inspected by its loader.
// This is descriptive metadata, not evidence that IDF or FreeRTOS executes.
__attribute__((section(".flash.appdesc"),used))
const struct {u32 magic,secure,reserved[2];char version[32],project[32],time[16],date[16],idf[32];unsigned char sha[32];unsigned short min,max;unsigned char mmu,res3[3];u32 res2[18];} descriptor={.magic=0xabcd5432,.version="1",.project="unit-gpio-baremetal",.time="00:00:00",.date="Nov 26 2026",.idf="freestanding-registers-idf5.5.1",.max=65535,.mmu=16};
static void put(char c){while(((REG(UART+0x1c)>>16)&1023)>=120){}REG(UART)=c;}
static void text(const char *s){while(*s)put(*s++);}
static void pause_short(void){for(volatile int n=0;n<12;n++)__asm__ volatile("nop");}
static void wire(int scl,int sda){u32 high=(scl?BIT(16):0)|(sda?BIT(15):0);REG(GPIO+0x10)=high;pause_short();}
static int byte(unsigned char value){for(int b=7;b>=0;b--){int high=(value>>b)&1;wire(0,high);wire(1,high);}wire(0,1);wire(1,1);int ack=!(REG(GPIO+0x40)&BIT(15));wire(0,1);return ack;}
static void power(unsigned char reg,unsigned char value){wire(0,1);wire(1,1);wire(1,0);int ok=byte(0x6e<<1);ok&=byte(reg);ok&=byte(value);wire(0,0);wire(1,0);wire(1,1);text(ok?"PMIC_ACK\n":"PMIC_NACK\n");}
static void pulls(int up){for(int p=10;p<=11;p++)REG(MUX+4+4*p)=(1u<<9)|(1u<<12)|(up?1u<<8:1u<<7);}
static void read_pins(void){u32 value=REG(GPIO+0x3c);text("GPIO_READ G10=");put('0'+((value>>10)&1));text(" G11=");put('0'+((value>>11)&1));put('\n');}
void main(void){
    REG(RTC+0xb0)=0x50d83aa1;REG(RTC+0x98)=0;REG(RTC+0xb0)=0;
    for(unsigned char *p=&bss_start;p<&bss_end;p++)*p=0;
    REG(GPIO+0x28)=BIT(10)|BIT(11)|BIT(12);REG(GPIO+0xc)=BIT(10)|BIT(11)|BIT(12);
    for(int p=10;p<=12;p++)REG(GPIO+0x554+4*p)=0x100;
    for(int p=47;p<=48;p++){REG(GPIO+0x554+4*p)=0x100;REG(MUX+4+4*p)=(1u<<9)|(1u<<12)|(1u<<8);}
    REG(GPIO+0x10)=BIT(15)|BIT(16);REG(GPIO+0x30)=BIT(15)|BIT(16);pulls(0);
    text("GPIO_FIXTURE_BOOT\n");power(6,0x17);text("POWER_OFF ");read_pins();
    power(6,0x1f);text("POWER_ON\n");read_pins();u32 last=REG(GPIO+0x3c)&(BIT(10)|BIT(11));
#ifdef DEFAULT_RELAY
    REG(GPIO+8)=BIT(10);REG(GPIO+0x24)=BIT(10);text("RELAY_DEFAULT_HIGH\n");read_pins();
#endif
    for(;;){
        if(REG(UART+0x1c)&1023){char c=REG(UART)&255;text("CMD ");put(c);put('\n');
            switch(c){
                case 'o':power(6,0x17);break;case 'i':power(6,0x1f);break;
                case 'u':pulls(1);break;case 'd':pulls(0);break;
                case '1':REG(GPIO+8)=BIT(10);REG(GPIO+0x24)=BIT(10);break;
                case '0':REG(GPIO+0xc)=BIT(10);REG(GPIO+0x24)=BIT(10);break;
                case 'z':REG(GPIO+0x28)=BIT(10);break;
                case 'a':REG(GPIO+0x74+4*10)=4;break;case 'p':REG(GPIO+0x74+4*10)=0;break;
                case 'm':REG(GPIO+0x57c)=12;break;case 'g':REG(GPIO+0x57c)=0x100;break;
                case 'x':REG(MUX+44)=0;break;case 'y':REG(MUX+44)=(1u<<9)|(1u<<12)|(1u<<7);break;
                case 'w':REG(GPIO+8)=BIT(12);REG(GPIO+0x24)=BIT(12);break;
                case 'h':power(7,0x40);break;case 'n':power(7,0);break;case 's':power(0x0c,0xa1);break;
                case 'r':REG(RTC)|=1u<<31;break;
                default:break;
            }read_pins();last=REG(GPIO+0x3c)&(BIT(10)|BIT(11));
        }
        u32 pins=REG(GPIO+0x3c)&(BIT(10)|BIT(11));if(pins!=last){read_pins();last=pins;}
    }
}
