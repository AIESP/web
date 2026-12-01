#!/usr/bin/env python3
"""Retain bounded official-source investigation, not firmware binary mirrors."""
import argparse, gzip, hashlib, json, pathlib, shutil, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEST = ROOT / 'docs/platform/research/m5-chain235236-source-preparation'

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')

def digest(data):
    return hashlib.sha256(data).hexdigest()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=pathlib.Path, required=True)
    parser.add_argument('--tree-receipts', type=pathlib.Path, required=True)
    parser.add_argument('--source-receipts', type=pathlib.Path, required=True)
    args = parser.parse_args()
    tree_receipts = json.loads(args.tree_receipts.read_text())
    source_receipts = json.loads(args.source_receipts.read_text())
    assert len(tree_receipts) == 2 and len(source_receipts) == 34
    retained = []
    for original in tree_receipts + source_receipts:
        row = dict(original)
        assert row['status'] == 'fetched', row['id']
        data = (args.cache / row['file']).read_bytes()
        assert len(data) == row['bytes'] and digest(data) == row['sha256'], row['id']
        if row.get('gitBlob'):
            assert hashlib.sha1(('blob ' + str(len(data)) + '\0').encode() + data).hexdigest() == row['gitBlob'], row['id']
        if row in tree_receipts:
            value = json.loads(data)
            assert value['truncated'] is False
            packed = gzip.compress(data, mtime=0)
            filename = row['file'].replace('.raw', '.json.gz')
            (DEST / filename).write_bytes(packed)
            row['retainedArchive'] = dict(file=filename, bytes=len(packed), sha256=digest(packed),
                                          decompressedSha256=digest(data), entries=len(value['tree']))
        elif row['sourcePath'].endswith('.pdf'):
            sku, product = ('U235', 'm5stack-chain-imu-u235') if row['sourcePath'].startswith('Chain-IMU/') else ('U236', 'm5stack-chain-dlight-u236')
            filename = pathlib.Path(row['sourcePath']).name
            shutil.copyfile(args.cache / row['file'], ROOT / 'web/platform/assets' / product / filename)
            row.update(archiveName=filename, retainedFor=sku)
        else:
            row['retention'] = 'Exact HTTP identity and Git blob verified; original source text is not mirrored in public evidence.'
        retained.append(row)
    tree = json.loads((args.cache / 'internal-firmware-tree.raw').read_bytes())
    images = []
    for item in tree['tree']:
        path = item['path']
        if not path.startswith(('Chain-IMU/firmware/', 'Chain-DLight/firmware/')) or not path.endswith(('.bin', '.hex')):
            continue
        images.append(dict(sku='U235' if path.startswith('Chain-IMU/') else 'U236',
                           status='linked-not-downloaded', gitBlob=item['sha'], bytes=item['size'],
                           revision='421e922663bb4d3aad535cf8f24bd4e009fa608c',
                           url='https://raw.githubusercontent.com/m5stack/M5Chain-Series-Internal-FW/421e922663bb4d3aad535cf8f24bd4e009fa608c/' + urllib.parse.quote(path, safe='/'),
                           imageSha256=None, role='official-internal-MCU-reference', factoryRoleConfirmed=False,
                           hostEsp32BootImage=False, simulationVerified=False))
    assert len(images) == 4
    audit = dict(schemaVersion='1', scope='Exact U235/U236 official internal STM32 firmware and host driver investigation; no image mirror or execution.',
                 sources=retained, linkedImages=images,
                 firmwareIdentity=dict(target='STM32G031G8U6', sourceSoftwareVersion='0x01',
                 layout=dict(bootStart='0x08000000', bootBytes=8192, applicationStart='0x08002000', applicationBytes=49152,
                             dataStart='0x0800e000', dataBytes=8192),
                 sourceIds=['internal-firmware-Chain-IMU-code-README.md', 'internal-firmware-Chain-DLight-code-README.md']),
                 protocolPlan=dict(implemented=False, uart='115200 8N1', headerHex='aa55', tailHex='55aa',
                 length=dict(bytes=2, byteOrder='little', includes=['index', 'command', 'payload', 'checksum'], maximumFrameBytes=256),
                 checksum=dict(kind='sum8', includes=['index', 'command', 'payload'], excludes=['header', 'length', 'checksum', 'tail'],
                               note='Manufacturer field named CRC is an eight-bit additive checksum; not a polynomial CRC.'),
                 sensorRegisterAccess=dict(commandsHex=['13', '14'], route='Host UART command to MCU internal I2C; not an exposed passive I2C bus or Qwiic port'),
                 sourceIds=[r['id'] for r in retained if r.get('sourcePath', '').endswith('.pdf')]),
                 dlight=dict(documentationMeasurementPeriodsMs=[50,100,500,1000,2000],
                 fixedDriverAndProtocolMeasurementPeriodsMs=[25,50,100,500,1000,2000],
                 defaults=dict(gain=3, resolutionBits=18, conversionMs=100, measurementPeriodMs=500),
                 firmwareLuxOutputCap=2516580, luxEncoding='uint32 little endian; output cap is not a universal optical sensor accuracy range',
                 limits='Register settings and achievable cadence depend on integration time; no physical timing/accuracy verification.',
                 sourceIds=['driver-src-ChainDLight-ChainDLight.hpp', 'driver-src-ChainDLight-ChainDLight.cpp',
                            'internal-firmware-Chain-DLight-code-APP-Core-Chain_Function-light_function.c',
                            'internal-firmware-Chain-DLight-protocol-M5Stack-Chain-DLight-Protocol-V1-CN.pdf']),
                 firmwareSurvey=dict(factory='Exact official internal-MCU source and image links found; no explicit factory deployment identity proven.',
                 m5burner='Generic official documentation link does not identify an exact U235/U236 burner release.',
                 uiflow='M5Chain host driver is not a per-SKU UIFlow firmware image.',
                 xiaozhi='No per-SKU Xiaozhi image identified in the inspected exact product docs and official repositories.'),
                 requiredFutureChecks=['Correct and incorrect checksum/length, packet truncation and stale reply isolation',
                 'Per-node enumeration and direction, disconnect downstream versus upstream, power and reset',
                 'Exact sensor range/ODR/gain/resolution conversion and saturation, no direct UI-to-result injection',
                 'Guest UART packet and source-driver result verification before enabling sensor or RGB behavior'],
                 newCatalogCredit=0, primaryCredit=0, guestAcceptance=False, physicalAcceptance=False)
    known = {row['id'] for row in retained}
    assert set(audit['firmwareIdentity']['sourceIds']).issubset(known)
    assert set(audit['protocolPlan']['sourceIds']).issubset(known)
    assert set(audit['dlight']['sourceIds']).issubset(known)
    write(DEST / 'firmware-protocol-investigation.json', audit)
    print(json.dumps(dict(verifiedHttpBodies=len(retained), linkedImages=len(images), mirroredFirmwareImages=0,
                          retainedProtocolPdfs=2, primaryCredit=0)))
