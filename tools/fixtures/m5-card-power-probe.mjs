// Authored LX7 SRAM diagnostic. This is not the manufacturer's firmware.
// Reads physical SDA2/SCL1 gauge/charger registers, and prints their guest values.
import {createHash} from 'node:crypto';
export function m5CardPowerProbe(){
 const IRAM=0x40370000,POOL=4096,ENTRY=IRAM+POOL,GPIO=0x60004000;
 const code=[],labels=new Map(),fixups=[],literals=new Map();let unique=0;
 const emit=w=>code.push(w&0xffffff),rri=(r,s,t,n)=>emit(2|(t<<4)|(s<<8)|(r<<12)|((n&255)<<16));
 const label=n=>labels.set(n,ENTRY+code.length*3),ref=(type,name,args={})=>{fixups.push({at:code.length,type,name,...args});emit(0);};
 const li=(r,value)=>{value>>>=0;if(!literals.has(value))literals.set(value,literals.size*4);ref('literal',value,{r});};
 const store=(t,s,n=0)=>rri(6,s,t,n/4),load=(t,s,n=0)=>rri(2,s,t,n/4),addi=(t,s,n)=>rri(12,s,t,n);
 const logic=(op,r,s,t)=>emit((t<<4)|(s<<8)|(r<<12)|(op<<20));
 const jump=n=>ref('jump',n),bz=(n,r,nonzero=false)=>ref('zero',n,{r,nonzero}),beq=(n,s,t)=>ref('equal',n,{s,t});
 const write=(a,v)=>{li(3,a);li(2,v);store(2,3);};
 const output=(pin,high)=>write(GPIO+(high?8:12),1<<pin);
 const uart=text=>{for(const c of text)write(0x60000000,c.charCodeAt(0));};
 for(const pin of [1,2]){write(0x60009004+pin*4,1<<12|1<<9);write(GPIO+0x554+pin*4,256);write(GPIO+0x24,1<<pin);output(pin,true);}
 const start=()=>{output(2,true);output(1,true);output(2,false);output(1,false);};
 const stop=()=>{output(2,false);output(1,true);output(2,true);};
 const send=byte=>{for(let bit=7;bit>=0;bit--){output(2,!!(byte&(1<<bit)));output(1,true);output(1,false);}output(2,true);output(1,true);output(1,false);};
 const readByte=()=>{li(7,0);output(2,true);for(let bit=7;bit>=0;bit--){const skip='bit-'+unique++;output(1,true);li(3,GPIO+0x3c);load(4,3);li(2,4);logic(1,4,4,2);bz(skip,4);li(2,1<<bit);logic(2,7,7,2);label(skip);output(1,false);}};
 const hexByte=()=>{addi(9,7,0);for(const shift of [4,0]){const done='hex-done-'+unique++;for(let n=0;n<16;n++){const hit='hex-hit-'+unique++,next='hex-next-'+unique++;li(2,15<<shift);logic(1,4,9,2);li(2,n<<shift);beq(hit,4,2);jump(next);label(hit);uart(n.toString(16));jump(done);label(next);}label(done);}};
 const readReg=(address,reg,n)=>{start();send(address<<1);send(reg);stop();start();send(address<<1|1);for(let i=0;i<n;i++){readByte();output(2,i+1===n);output(1,true);output(1,false);hexByte();}stop();};
 uart('CARD POWER GUEST READY\n');label('poll');uart('POWER v=');readReg(0x55,8,2);uart(' soc=');readReg(0x55,0x2c,2);uart(' i=');readReg(0x55,0x0c,2);uart(' charger=');readReg(0x49,8,1);uart('\n');jump('poll');
 for(const f of fixups){const pc=ENTRY+f.at*3;if(f.type==='literal'){const d=IRAM+literals.get(f.name)-((pc+3)&~3);if(d%4||d<-262144||d>-4)throw Error('L32R range');code[f.at]=1|(f.r<<4)|(((d>>2)&65535)<<8);continue;}const d=labels.get(f.name)-(pc+4);if(f.type==='jump')code[f.at]=6|((d&0x3ffff)<<6);else if(f.type==='equal'){if(d<-128||d>127)throw Error('BEQ range');code[f.at]=7|(f.t<<4)|(f.s<<8)|(1<<12)|((d&255)<<16);}else{if(d<-2048||d>2047)throw Error('BZ range');code[f.at]=0x16|(Number(f.nonzero)<<6)|(f.r<<8)|((d&4095)<<12);}}
 const data=Buffer.alloc((POOL+code.length*3+3)&~3);for(const[v,p]of literals)data.writeUInt32LE(v,p);code.forEach((w,i)=>data.writeUIntLE(w&0xffffff,POOL+i*3,3));
 const descriptor=Buffer.alloc(256);descriptor.writeUInt32LE(0xabcd5432);descriptor.write('diagnostic-1',16);descriptor.write('m5-card-power-probe',48);createHash('sha256').update(data).digest().copy(descriptor,144);
 const end=24+8+256+8+data.length,checksumAt=Math.floor(end/16)*16+15,image=Buffer.alloc(checksumAt+33);image[0]=0xe9;image[1]=2;image[3]=0x40;image.writeUInt32LE(ENTRY,4);image.writeUInt16LE(9,12);image[23]=1;image.writeUInt32LE(0x3fc90000,24);image.writeUInt32LE(256,28);descriptor.copy(image,32);image.writeUInt32LE(IRAM,288);image.writeUInt32LE(data.length,292);data.copy(image,296);image[checksumAt]=data.reduce((s,b)=>s^b,descriptor.reduce((s,b)=>s^b,0xef));createHash('sha256').update(image.subarray(0,checksumAt+1)).digest().copy(image,checksumAt+1);return image;
}
