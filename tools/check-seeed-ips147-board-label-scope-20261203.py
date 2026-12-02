#!/usr/bin/env python3
"""Check original STEP board-layer labels without inferring shipment revision or connector MPN."""
import argparse,hashlib,json,pathlib,re
p=argparse.ArgumentParser();p.add_argument('--asset-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);a=p.parse_args();read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();r=read(a.evidence/'source-scope-receipt.json');raw=(a.asset_root/'source.stp').read_bytes();assert sha(raw)==r['sourceCADsha256'];s=raw.decode('utf-8');actual=[]
for m in re.finditer(r"#(\d+)\s*=\s*PRODUCT\s*\((.*?)\);",s,re.S):
 names=re.findall(r"'((?:[^']|'')*)'",m.group(2))
 if names and 'XIAO ESP32S3 Plus_V1.1_250724' in names[0]:actual.append({'entity':'#'+m.group(1),'productId':names[0],'productName':names[1],'originalSTEPEntity':m.group(0)})
assert actual==r['actualBoardLayerProducts'] and len(actual)==8
for suffix in ['PCB','copper','pad','via','silkscreen','silkscreen (1)','soldermask','soldermask (1)']:assert any(x['productId']=='XIAO ESP32S3 Plus_V1.1_250724_'+suffix for x in actual)
assert "PRODUCT('XIAO-ESP32S3-Plus','XIAO-ESP32S3-Plus'" in s
assert r['scope']['boardLayerLabelAndOriginalPCBMemberCorrespondenceSupported'] is True
assert all(r['scope'][k] is False for k in ['shipmentRevisionCertified','connectorShippedMPNCertified','nativeThicknessEqualsPCBDesignCertified','geometryErrorInferredFromAssemblyNodeName','newGPUClaimed'])
print(json.dumps({'sourceCADsha256':sha(raw),'originalBoardLayerPRODUCTs':8,'scopeVerified':True,'geometryChanges':0,'KBchanges':0,'newGPU':False}))
