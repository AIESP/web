#!/usr/bin/env python3
"""Context-recovered054 actual whole-scene CPU camera wrapper; not old bytes."""
from pathlib import Path
p=Path(__file__).with_name('render-accessory-review.py');s=p.read_text();marker="    if data.get('expanded'):";assert s.count(marker)==1
s=s.replace(marker,"""    extra54={
      'm5stack-module-rca-m125':[('rca-mouth-original','original',(-1,0,.04)),('rca-mouth-gold','gold',(-1,-.15,.12)),('rca-other-ports-original','original',(0,-1,.04)),('rca-lower-mbus','original',(0,0,-1))],
      'm5stack-module-fan-v11-m013':[('fan-outlet-original','original',(-1,0,0)),('fan-label-gold','gold',(1,0,.05)),('fan-inlet-original','original',(0,0,1)),('fan-rear-original','original',(0,0,-1)),('fan-side-hole-guides','original',(0,-1,0)),('fan-lower-mbus','original',(0,0,-1))],
      'm5stack-module-lan-v12-k012b':[('lan-main-front','original',(0,0,1)),('lan-main-ports','gold',(-1,-1,.15)),('lan-two-adapters','original',(0,0,1))],
      'm5stack-module-qrcode-m145':[('qr-optics-original','original',(0,1,.02)),('qr-grove-gold','gold',(-1,0,.05)),('qr-engine-original','original',(0,0,-1)),('qr-dc-original','original',(0,-1,.05)),('qr-lower-mbus','original',(0,0,-1))],
      'm5stack-base-dmx-m128':[('dmx-main-front','original',(0,0,1)),('dmx-female-original','original',(1,0,0)),('dmx-male-original','original',(-1,0,0)),('dmx-kit-back','original',(0,-1,.05)),('dmx-kit-male','gold',(-1,0,0)),('dmx-kit-female','original',(1,0,0)),('dmx-kit-unknown','purple-clear',(0,1,0)),('dmx-installed-board-unknown','expanded',(0,-1,0)),('dmx-installed-board-unknown-purple','purple-clear',(0,-1,0)),('dmx-main-unknown-purple','purple-clear',(0,0,-1)),('dmx-terminal-original','original',(0,-1,0)),('dmx-terminal-gold','gold',(0,-1,.05))],
    }
    views += extra54.get(data['id'],[])
"""+marker)
marker='        point_camera(camera,review_center,direction)';assert s.count(marker)==1
s=s.replace(marker,"""        focuses={
          'rca-mouth-original':((-.029,0,.00645),.047),'rca-mouth-gold':((-.029,0,.00645),.047),'rca-other-ports-original':((.003,-.027,.009),.050),'rca-lower-mbus':((.0201,0,.0078),.048),
          'fan-outlet-original':((-.027,0,.0033),.060),'fan-label-gold':((.027,.0067,.0033),.060),'fan-inlet-original':((-.00975,.00125,.0066),.026),'fan-rear-original':((-.00975,.00125,.0026),.036),'fan-side-hole-guides':((0,-.027,.0033),.060),'fan-lower-mbus':((.0193,0,.0012),.048),
          'lan-main-front':((0,0,.0225),.073),'lan-main-ports':((-.010,-.012,.013),.075),'lan-two-adapters':((.049,0,.001),.062),
          'qr-optics-original':((0,.027,.0093),.043),'qr-grove-gold':((-.027,0,.0104),.061),'qr-engine-original':((0,.014,.002),.046),'qr-dc-original':((0,-.027,.0066),.060),'qr-lower-mbus':((.0188,0,.0078),.048),
          'dmx-main-front':((0,0,.027),.076),'dmx-female-original':((.027,.0048,.0147),.045),'dmx-male-original':((-.027,.0048,.0147),.045),
          'dmx-kit-back':((.065,.031,.017),.065),'dmx-kit-male':((.038,.045,.017),.045),'dmx-kit-female':((.092,.045,.017),.045),'dmx-kit-unknown':((.065,.0315,.017),.064),'dmx-installed-board-unknown':((0,.0167,.0147),.056),'dmx-installed-board-unknown-purple':((0,.0167,.0147),.056),'dmx-main-unknown-purple':((0,0,.026),.076),'dmx-terminal-original':((0,-.027,.022),.040),'dmx-terminal-gold':((0,-.027,.022),.040),
        }
        if view in focuses:
            focus,scale=focuses[view];review_center=Vector(focus);camera_data.ortho_scale=scale
"""+marker);exec(compile(s,str(p),'exec'))
