#!/usr/bin/env python3
"""Declare sourced mechanical buses missing from selected exact-SKU hosts.

Conductor numbering follows the official compatibility data, not model-local X.
This only enables interface browsing; it does not attach a guest bus or infer
the compatibility of a particular base, host revision or driver.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / 'web/platform'


def main():
    path = PLATFORM / 'catalog/products.json'
    catalog = json.loads(path.read_text())
    official = json.loads((PLATFORM / 'catalog/accessory-official-pinmaps.json').read_text())
    specs = [
        ('product_atom_define.json', {'C008', 'C008-B', 'C123', 'C124', 'C126'}, 'ATOMIC-9P', 'atomic-bus', 9),
        ('product_stick_define.json', {'K016-C', 'K016-P'}, 'M5Stick-HAT-8P', 'hat-bus', 8),
        ('product_core_define.json', set(official['normalized']['product_core_define.json']['skuRecords']), 'M-BUS', 'm5-bus', 30),
    ]
    changed = []
    for dataset, skus, connector, port_id, count in specs:
        source = next(s for s in official['sources'] if s['id'] == dataset)
        for product in catalog['items']:
            if product.get('manufacturer') != 'M5Stack' or product['sku'] not in skus:
                continue
            record = official['normalized'][dataset]['skuRecords'][product['sku']]
            bus = record['effectiveHostPinsWithFixedFallback']['bus']
            assert set(bus) == {str(i) for i in range(1, count + 1)}, 'Incomplete or changed source numbering'
            sid = 'official-accessory-bus-pinmap'
            pins = []
            for number, pin in sorted(bus.items(), key=lambda pair: int(pair[0])):
                signal = pin['signal'] or 'UNKNOWN'
                match = re.fullmatch(r'G(\d+)', signal)
                pins.append({'number': int(number), 'name': signal, **({'gpio': int(match[1])} if match else {}),
                             **({'function': pin['function']} if pin.get('function') else {})})
            ports = product['interfaces']
            existing = next((p for p in ports if p['id'] == port_id or p.get('type') == connector), None)
            # Atom Matrix already declares this physical 9-pin header under its
            # original stable id. Preserve that identity and its original pins.
            if existing is None:
                existing = next((p for p in ports if p.get('external') and p.get('id') == 'expansion' and len(p.get('pins', [])) == count), None)
            if existing:
                existing['type'] = connector
                existing['pinMapReference'] = {'sourceId': sid, 'pins': pins, 'numbering': 'Official compatibility bus numbering; not a 3D insertion view'}
                existing['sourceIds'] = list(dict.fromkeys(existing.get('sourceIds', []) + [sid]))
            else:
                ports.append({'id': port_id, 'name': 'ATOMIC 底部扩展总线' if count == 9 else 'Stick HAT 扩展排针' if count == 8 else 'M-BUS 2×15 扩展总线',
                              'type': connector, 'external': True, 'pins': pins, 'sourceIds': [sid],
                              'notes': '按精确 SKU 的官方兼容资料登记。编号不是模型局部针序；不据此启用 3D 连线或固件路由。底座黑名单、信号复用、供电方向和机械干涉另行核对。'})
            if not any(s.get('id') == sid for s in product['sources']):
                product['sources'].append({**source, 'id': sid, 'title': f'M5Stack exact-SKU accessory bus pin data: {product["sku"]}',
                                           'checkedAt': source['fetchedAt'][:10], 'kind': 'official-compatibility-pin-data'})
            changed.append(product['id'])
    # A separately audited revision such as Core2 v1.3 already has its own
    # complete 30-pin M-Bus map. Normalize only its mechanical browsing label;
    # never replace that revision's pins with an older template's GPIOs.
    for product in catalog['items']:
        if product.get('manufacturer') != 'M5Stack':
            continue
        for port in product['interfaces']:
            if port.get('external') and len(port.get('pins', [])) == 30 and re.search(r'm[-5]?bus|m5-bus', port['id'] + ' ' + port.get('name', ''), re.I):
                if port['type'] != 'M-BUS':
                    port['type'] = 'M-BUS'
                    changed.append(product['id'])
    catalog['revision'] = '2026-11-26-accessory-host-ports'
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n')
    print('Source-backed external bus declarations:', ', '.join(changed))


if __name__ == '__main__':
    main()
