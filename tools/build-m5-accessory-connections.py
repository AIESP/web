#!/usr/bin/env python3
"""Build conservative connection plans; never enable a new guest peripheral.

Supply ranges [5,5] below denote a documented nominal 5 V match, not a measured
operating tolerance. Missing logic tolerances deliberately remain unknown. Pin
IDs identify conductors by wire color, NOT local-X ordering in a 3D socket.
"""
import copy
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / 'web/platform'


def read(path):
    return json.loads(path.read_text())


def reviewed_sensor_plan(entry, knowledge):
    """Read only the five individually reviewed external I2C fact contracts.

    Pull-up observations are retained for review, not converted to guaranteed
    logic tolerances or an assumption that a 5 V module runs on Qwiic power.
    """
    reviewed = {'U001-C': [0x44, 0x70], 'U103': [0x62], 'U104': [0x62],
                'U169': [0x77], 'U199': [0x11]}
    if entry.get('sku') not in reviewed:
        return None
    facts = {fact['id']: fact for fact in knowledge['facts']}
    interface = facts['host-interface']
    pullups = facts['published-i2c-pullups']
    value = interface['value']
    expected_pins = {'black': 'GND', 'red': '5V', 'yellow': 'SDA', 'white': 'SCL'}
    if (interface.get('basis') != 'official' or pullups.get('basis') != 'official' or
            value.get('protocol') != 'I2C' or value.get('addresses') != reviewed[entry['sku']] or
            value.get('pins') != expected_pins or value.get('voltageV') != 5):
        raise ValueError(f"Reviewed circuit facts changed for {entry['sku']}; review rather than infer a new map")
    source_map = {source['id']: source for source in knowledge['sources']}
    refs = list(dict.fromkeys(interface['sourceIds'] + pullups['sourceIds']))
    receipts = []
    for sid in refs:
        source = source_map[sid]
        if source.get('status') != 'fetched' or not source.get('url', '').startswith('https://'):
            raise ValueError(f"Circuit {entry['sku']} lacks its fetched source {sid}")
        receipts.append({**source, 'id': entry['id'] + '-circuit-' + sid})
    refs = [source['id'] for source in receipts]
    signals = {'black': 'gnd', 'red': 'vcc', 'yellow': 'sda', 'white': 'scl'}
    definition = {'id': entry['id'], 'catalogId': entry['id'], 'sku': entry['sku'], 'name': entry['name'],
                  'ports': [{'id': 'in', 'direction': 'in', 'connector': 'HY2.0-4P',
                             'protocols': ['i2c'], 'supplyRangeV': [5, 5],
                             'pins': [{'id': color, 'signal': signal} for color, signal in signals.items()],
                             'sourceIds': refs}],
                  'device': {'protocol': 'i2c', 'addresses': value['addresses'], 'sourceIds': refs},
                  'circuitObservations': {'publishedPullups': copy.deepcopy(pullups['value']),
                                          'logicTolerance': 'unknown', 'physicalPin1Orientation': 'unknown',
                                          'nominalSupplyV': 5, 'supplyTolerance': 'unknown'},
                  'simulation': {'status': 'unavailable'}, 'sourceIds': refs,
                  'notes': '逐SKU核对外部I2C地址、逐色功能及标称5V供电。图纸上拉记录独立保留，不把上拉电压当作收发容限；不能据此认证Qwiic供电、并联上拉或电流预算。地址检查仍覆盖PaHub自身和多路器可能选通路径。未实现传感器协议、客体路由或已连接3D线缆。'}
    return definition, receipts


def append_reviewed_sensor_plans(catalog, definitions, sources):
    known = {d.get('catalogId', d['id']) for d in definitions}
    for entry in catalog['accessories']:
        if entry['id'] in known or entry.get('sku') not in {'U001-C', 'U103', 'U104', 'U169', 'U199'}:
            continue
        definition, receipts = reviewed_sensor_plan(entry, read(PLATFORM / entry['knowledgeUrl'].removeprefix('./')))
        definitions.append(definition)
        sources.extend(receipts)


MOTION_REVIEW = {
    'U230': (['BMI270', 'BMM350', 'SPA06-003'], [0x14, 0x76], True),
    'U231': (['BMM350'], [0x14], False),
    'U228': (['BMI270'], [], True),
    'U229': (['BMI270', 'BMM350'], [0x14], True),
    'U185': (['STHS34PF80'], [0x5A], False),
}


def reviewed_motion_plan(entry, knowledge):
    """Keep unselected BMI270 straps unknown while checking fixed occupants."""
    if entry.get('sku') not in MOTION_REVIEW:
        return None
    population, fixed, switched = MOTION_REVIEW[entry['sku']]
    population, fixed = list(population), list(fixed)
    facts = {fact['id']: fact for fact in knowledge['facts']}
    active, footprint, rails = [facts[key] for key in ('active-sensors', 'address-footprint', 'rails')]
    address = footprint['value']
    rail = rails['value']
    switch = address.get('selectable')
    expected_switch = {'chip': 'BMI270', 'switch0': 0x68, 'switch1': 0x69, 'schematicDefault': 0x68}
    if (any(fact.get('basis') != 'official' for fact in (active, footprint, rails)) or
            active['value'] != population or address.get('fixed') != fixed or
            address.get('singleSharedBus') is not True or address.get('internalHub') is not False or
            switch != (expected_switch if switched else None) or rail.get('grovePowerV') != 5 or
            rail.get('signalPullupV') != 3.3 or rail.get('sourceWireMap') !=
            {'black': 'GND', 'red': '5V', 'yellow': 'SDA', 'white': 'SCL'}):
        raise ValueError(f"Reviewed motion circuit changed for {entry['sku']}")
    reviewed_facts = [active, footprint, rails, facts['population-scope'], facts['source-symbol-pin-map']]
    if switched:
        reviewed_facts.append(facts['switch-reference'])
        switch_fact = facts['switch-reference']['value']
        if (any(switch_fact.get(key) != expected_switch[key] for key in ('switch0', 'switch1', 'schematicDefault')) or
                switch_fact.get('userPosition') != 'unspecified' or switch_fact.get('affectsSecondaryAddresses') is not False):
            raise ValueError(f"Switch/source population contract changed for {entry['sku']}")
    if any(fact.get('basis') != 'official' for fact in reviewed_facts):
        raise ValueError(f"Motion facts need individual official evidence for {entry['sku']}")
    source_map = {source['id']: source for source in knowledge['sources']}
    receipts = []
    for sid in dict.fromkeys(sid for fact in reviewed_facts for sid in fact['sourceIds']):
        source = source_map[sid]
        if source.get('status') != 'fetched' or not source.get('url', '').startswith('https://'):
            raise ValueError(f"Motion circuit {entry['sku']} lacks fetched evidence {sid}")
        receipts.append({**source, 'id': entry['id'] + '-motion-' + sid})
    refs = [source['id'] for source in receipts]
    d = {'id': entry['id'], 'catalogId': entry['id'], 'sku': entry['sku'], 'name': entry['name'],
         'ports': [{'id': 'in', 'direction': 'in', 'connector': 'HY2.0-4P', 'protocols': ['i2c'],
                    'supplyRangeV': [5, 5], 'pins': [{'id': color, 'signal': signal} for color, signal in
                    [('black', 'gnd'), ('red', 'vcc'), ('yellow', 'sda'), ('white', 'scl')]], 'sourceIds': refs}],
         'device': {'protocol': 'i2c', 'addresses': fixed, 'addressesComplete': not switched, 'sourceIds': refs},
         'circuitObservations': {'activePopulation': population, 'addressFootprint': copy.deepcopy(address), 'rails': copy.deepcopy(rail),
                                 'populationScope': facts['population-scope']['value'], 'logicTolerance': 'unknown',
                                 'physicalPin1Orientation': 'unknown'},
         'simulation': {'status': 'unavailable'}, 'sourceIds': refs,
         'notes': '逐SKU器件、固定地址及外部针色有来源；同壳CAD不代表相同器件配置。开关位置未选择时保留地址不完整，但已知固定地址冲突仍报告。图纸上拉不是逻辑容限；本规划不改变3D开关、不发I2C命令、不实现客体协议。'}
    if switched:
        d['addressOptions'] = [{'id': f'bmi270-{position}', 'name': f'BMI270 0x{value:02X}（地址位{position}）',
                                'addresses': [*fixed, value], 'sourceIds': refs} for position, value in [(0, 0x68), (1, 0x69)]]
        d['circuitObservations']['schematicDefaultOptionId'] = 'bmi270-0'
    return d, receipts


def append_reviewed_motion_plans(catalog, definitions, sources):
    known = {d.get('catalogId', d['id']) for d in definitions}
    for entry in catalog['accessories']:
        if entry['id'] in known or entry.get('sku') not in MOTION_REVIEW:
            continue
        definition, receipts = reviewed_motion_plan(entry, read(PLATFORM / entry['knowledgeUrl'].removeprefix('./')))
        definitions.append(definition)
        sources.extend(receipts)


BYTE_DEFAULTS = {'U191': 0x46, 'U192': 0x47}
BYTE_CONTINUATION = 'Two sockets are a passive continuation of the same I2C SDA/SCL/5V/GND nets, not independent buses. Shared bus address/pullup/capacitance and power budget apply to every chained node; ordinary Grove hub fans out the same nets. Isolate same-address devices with PCA9548A channels or readdress one at a time.'


def reviewed_byte_plan(entry, knowledge):
    """The local MCU consumes an address; the second Grove is passive copper."""
    if entry.get('sku') not in BYTE_DEFAULTS:
        return None
    address = BYTE_DEFAULTS[entry['sku']]
    facts = {fact['id']: fact for fact in knowledge['facts']}
    external = facts['external-port']['value']
    if (external != {'protocol': 'I2C', 'default7BitAddress': f'0x{address:02X}', 'powerV': 5, 'ports': 2,
                     'connector': 'HY2.0-4P', 'wireRoles': {'black': 'GND', 'red': '5V', 'yellow': 'SDA', 'white': 'SCL'}} or
            facts['controller']['value'] != 'STM32G031G8U6' or facts['topology-plan']['value'] != BYTE_CONTINUATION):
        raise ValueError(f"Reviewed Byte topology changed for {entry['sku']}")
    selected = [facts[key] for key in ('external-port', 'controller', 'topology-plan', 'schematic-observation', 'i2c-address-plan')]
    if any(fact.get('basis') != 'official' for fact in selected):
        raise ValueError('Byte continuation needs individually reviewed official facts')
    source_map = {source['id']: source for source in knowledge['sources']}
    receipts = []
    for sid in dict.fromkeys(sid for fact in selected for sid in fact['sourceIds']):
        source = source_map[sid]
        if source.get('status') != 'fetched' or not source.get('url', '').startswith('https://'):
            raise ValueError(f"Byte circuit {entry['sku']} lacks fetched evidence {sid}")
        receipts.append({**source, 'id': entry['id'] + '-continuation-' + sid})
    refs = [source['id'] for source in receipts]
    pins = [{'id': color, 'signal': signal} for color, signal in [('black', 'gnd'), ('red', 'vcc'), ('yellow', 'sda'), ('white', 'scl')]]
    definition = {'id': entry['id'], 'catalogId': entry['id'], 'sku': entry['sku'], 'name': entry['name'] + ' · 默认地址规划',
                  'ports': [{'id': 'in', 'name': 'Grove（规划入口）', 'direction': 'in', 'connector': 'HY2.0-4P', 'protocols': ['i2c'], 'pins': copy.deepcopy(pins), 'supplyRangeV': [5, 5], 'sourceIds': refs},
                            {'id': 'out', 'name': '另一 Grove（同网续接）', 'direction': 'out', 'connector': 'HY2.0-4P', 'protocols': ['i2c'], 'pins': copy.deepcopy(pins), 'voltageV': 5, 'sourceIds': refs}],
                  'device': {'protocol': 'i2c', 'addresses': [address], 'sourceIds': refs},
                  'bridge': {'kind': 'passive', 'upstreamPortId': 'in', 'downstreamPortIds': ['out'], 'pinMaps': {'out': {pin['id']: pin['id'] for pin in pins}}, 'sourceIds': refs},
                  'circuitObservations': {'portRoles': 'Electrically equivalent sockets; in/out are planning roles, not physical J1/J2 or a calibrated mating view.',
                                          'schematic': facts['schematic-observation']['value'], 'logicTolerance': 'unknown', 'physicalPin1Orientation': 'unknown',
                                          'addressAssumption': 'Documented factory-default address; MCU readdressing range/register/persistence are not implemented.'},
                  'simulation': {'status': 'unavailable'}, 'sourceIds': refs,
                  'notes': '两个Grove同网，MCU自身占默认I2C地址；第二口不增加总线或改变地址。不是UART Chain转发器，不能从预留UART线路推定外部能力。入口/出口仅为规划角色，两个实口电气对等，未确定3D逐针方位，未开放电缆或客体协议。上拉3.3V记录不等于逻辑容限，Grove标称供电5V；改地址需精确固件协议，当前只规划默认配置。'}
    return definition, receipts


def append_reviewed_byte_plans(catalog, definitions, sources):
    known = {d.get('catalogId', d['id']) for d in definitions}
    for entry in catalog['accessories']:
        if entry['id'] in known or entry.get('sku') not in BYTE_DEFAULTS:
            continue
        definition, receipts = reviewed_byte_plan(entry, read(PLATFORM / entry['knowledgeUrl'].removeprefix('./')))
        definitions.append(definition)
        sources.extend(receipts)


def reviewed_power_source_plan(entry, knowledge):
    """U125 is a buck output, never an inferred 5 V host-powered load."""
    if entry.get('sku') != 'U125':
        return None
    facts = {fact['id']: fact for fact in knowledge['facts']}
    interface = facts.get('grove-interface', {})
    boundaries = facts.get('electrical-boundaries', {})
    expected = {'protocol': 'DC-buck-power-output', 'black': 'GND', 'red': '5V OUTPUT',
                'yellow': 'NC', 'white': 'NC', 'i2c': False, 'passThrough': False}
    selected = [facts.get('identity', {}), interface, boundaries]
    value = boundaries.get('value', {})
    if (any(fact.get('basis') != 'official' or not fact.get('sourceIds') for fact in selected) or
            facts.get('identity', {}).get('value') != {'sku': 'U125', 'controller': 'ME3116AM6G'} or
            interface.get('value') != expected or value.get('inputV') != [6, 24] or value.get('outputV') != 5 or
            value.get('grove') != {key: expected[key] for key in ('black', 'red', 'yellow', 'white')}):
        raise ValueError('U125 supply direction/circuit changed; review the source instead of inferring a load')
    source_map = {source['id']: source for source in knowledge['sources']}
    receipts = []
    for sid in dict.fromkeys(sid for fact in selected for sid in fact['sourceIds']):
        source = source_map.get(sid, {})
        digest = source.get('sha256', '')
        if (source.get('status') != 'fetched' or not source.get('url', '').startswith('https://') or
                len(digest) != 64 or any(c not in '0123456789abcdef' for c in digest) or
                not isinstance(source.get('bytes'), int) or source['bytes'] <= 0 or not source.get('fetchedAt')):
            raise ValueError(f'U125 supply direction lacks a fetched acquisition receipt: {sid}')
        receipts.append({**source, 'id': entry['id'] + '-power-' + sid})
    refs = [source['id'] for source in receipts]
    definition = {'id': entry['id'], 'catalogId': entry['id'], 'sku': 'U125', 'name': entry['name'] + ' · 电源输出边界',
                  'ports': [{'id': 'in', 'name': 'Grove 5V输出（禁止并接主机电源）', 'direction': 'in',
                             'connector': 'HY2.0-4P', 'powerRole': 'source', 'voltageV': 5, 'protocols': [],
                             'pins': [{'id': color, 'signal': signal} for color, signal in
                                      [('black', 'gnd'), ('red', 'vcc'), ('yellow', 'not-connected'), ('white', 'not-connected')]],
                             'sourceIds': refs}],
                  'circuitObservations': {'powerCircuit': copy.deepcopy(value), 'physicalPin1Orientation': 'unknown',
                                          'treeRole': 'in is a planning attachment role, not electrical power input',
                                          'reversePowerPath': 'unmodeled', 'powerSelection': 'unmodeled'},
                  'simulation': {'status': 'unavailable'}, 'sourceIds': refs,
                  'notes': 'U125从DC6–24V产生Grove红线5V输出，黄白NC；不是5V受电负载、I2C器件或Hub。in仅为规划树挂载角色。与已供电主机或被动Hub并接返回供电源冲突；未知主机供电时仍不能批准反向供电。未实现断电供电配置、选择/防倒灌电路、降压动态、热/功耗或客体路由；不创建已连接3D线缆。'}
    return definition, receipts


def append_reviewed_power_source_plans(catalog, definitions, sources):
    known = {d.get('catalogId', d['id']) for d in definitions}
    for entry in catalog['accessories']:
        if entry['id'] in known or entry.get('sku') != 'U125':
            continue
        definition, receipts = reviewed_power_source_plan(entry, read(PLATFORM / entry['knowledgeUrl'].removeprefix('./')))
        definitions.append(definition)
        sources.extend(receipts)


def reviewed_mux_address_options(definition, entry, knowledge):
    """Express a configured PaHub address without inventing switch positions."""
    if entry.get('sku') != 'U040-B-V21':
        return None
    facts = {fact['id']: fact for fact in knowledge['facts']}
    identity = facts.get('identity', {})
    address = facts.get('mux-address', {})
    if (definition.get('sku') != entry['sku'] or definition.get('catalogId', definition['id']) != entry['id'] or
            definition.get('bridge', {}).get('kind') != 'i2c-mux' or definition['bridge'].get('muxAddress') != 0x70 or
            len(definition['bridge'].get('downstreamPortIds', [])) != 6 or
            identity.get('basis') != 'official' or address.get('basis') != 'official' or
            identity.get('value') != {'sku': 'U040-B-V21', 'controller': 'PCA9548AP'} or
            address.get('value') != {'default': '0x70', 'range': ['0x70', '0x77'], 'selection': '3-bit DIP switch'}):
        raise ValueError('Reviewed PaHub v2.1 identity/address contract changed; review instead of inferring switches')
    source_map = {source['id']: source for source in knowledge['sources']}
    receipts = []
    refs = list(dict.fromkeys(identity.get('sourceIds', []) + address.get('sourceIds', [])))
    if not identity.get('sourceIds') or not address.get('sourceIds'):
        raise ValueError('PaHub address options need individual identity and address sources')
    for sid in refs:
        source = source_map.get(sid, {})
        digest = source.get('sha256', '')
        if (source.get('status') != 'fetched' or not source.get('url', '').startswith('https://') or
                len(digest) != 64 or any(c not in '0123456789abcdef' for c in digest) or
                not isinstance(source.get('bytes'), int) or source['bytes'] <= 0 or not source.get('fetchedAt')):
            raise ValueError(f'PaHub address setting lacks a fetched source: {sid}')
        receipts.append({**source, 'id': entry['id'] + '-mux-address-' + sid})
    refs = [source['id'] for source in receipts]
    result = copy.deepcopy(definition)
    result['addressOptions'] = [{'id': f'mux-{value:02x}', 'name': f'PaHub I²C 地址 0x{value:02X}',
                                 'target': 'mux', 'muxAddress': value, 'sourceIds': refs} for value in range(0x70, 0x78)]
    result.setdefault('circuitObservations', {})['muxAddressSelection'] = {
        'documentedDefault': 0x70, 'configuredAddressOptions': list(range(0x70, 0x78)),
        'physicalDipPositionEncoding': 'unknown', 'switchMovementOrQuery': 'unimplemented',
        'channelSelectionContract': 'unchanged; hardware permits multi-channel bitmasks'}
    note = ' 所选地址只表达本实例已配置的PCA9548A控制地址，不移动或查询3D/实物DIP、不写客体寄存器；具体ON/OFF位形未推断。未另选时仍采用原0x70默认。多通道位图、下游地址占用及未知逻辑容限保持原检查。'
    if note not in result.get('notes', ''):
        result['notes'] = result.get('notes', '') + note
    return result, receipts


def append_reviewed_mux_options(catalog, definitions, sources):
    entries = {entry['id']: entry for entry in catalog['accessories']}
    for index, definition in enumerate(definitions):
        if definition.get('sku') != 'U040-B-V21':
            continue
        entry = entries[definition.get('catalogId', definition['id'])]
        definitions[index], receipts = reviewed_mux_address_options(definition, entry, read(PLATFORM / entry['knowledgeUrl'].removeprefix('./')))
        sources.extend(receipts)


def append_coverage_drafts(catalog, definitions, hosts, sources, audits):
    """Index real catalog interfaces without turning them into circuit facts.

    These drafts deliberately contain no interpreted pin/function/voltage map.
    Their original declarations remain inspectable under interfaceAudit. A CAD
    model, a compatible-looking connector or a support label is not a route.
    """
    scope_file = ROOT / 'docs/platform/research/m5-accessory-resource-scope-20261126.json'
    excluded = set(read(scope_file)['newStandaloneModelExcludedSkus']) if scope_file.exists() else set()
    records = {sku: item for item in audits for sku in item['skus']}
    used_sources = {s['id'] for s in sources}

    def references(entry, requested=()):
        knowledge_path = PLATFORM / entry.get('knowledgeUrl', '').removeprefix('./')
        knowledge = read(knowledge_path) if knowledge_path.is_file() else {}
        candidates = knowledge.get('sources', []) + entry.get('sources', [])
        explicit = [s for s in candidates if s.get('id') in requested]
        primary = next((s for s in candidates if s.get('status') == 'fetched' and 'docs.m5stack.com' in s.get('url', '') and '/compatible/' not in s['url']), None)
        primary = primary or next((s for s in candidates if s.get('status') == 'fetched'), None)
        primary = primary or next(iter(candidates), None)
        selected = ([primary] if primary else []) + explicit
        result = []
        for source in selected:
            if not source.get('url', '').startswith('https://'):
                continue
            sid = 'draft-source-' + hashlib.sha256((entry['id'] + '|' + source.get('id', '') + '|' + source['url']).encode()).hexdigest()[:24]
            if sid not in used_sources:
                # A bare catalog link remains linked; do not invent a fetch.
                copied = {**source, 'id': sid}
                if not copied.get('status'):
                    copied['status'] = 'linked'
                sources.append(copied)
                used_sources.add(sid)
            if sid not in result:
                result.append(sid)
        return result

    known = {d.get('catalogId', d['id']) for d in definitions}
    for entry in catalog['accessories']:
        if entry['id'] in known or entry.get('sku') in excluded or not entry.get('visual', {}).get('modelUrl'):
            continue
        refs = references(entry)
        connector = entry.get('connector', {}).get('type')
        incoming = {'id': 'in', 'direction': 'in', 'protocols': [], 'pins': [], 'sourceIds': refs,
                    'interfaceAudit': copy.deepcopy(entry.get('connector', {}))}
        if connector in {'HY2.0-4P', 'ATOMIC-9P', 'M5Stick-HAT-8P', 'M5Stick-HAT2-16P', 'M-BUS',
                         'JST-SH-4P', 'HT3.96-4P', 'MX1.25-4P', 'HC1.25-4PLT', 'XT30-2+2', 'BTB0.408-24PLBDR-M41'}:
            incoming['connector'] = connector
        elif connector == 'Qwiic':
            incoming['connector'] = 'JST-SH-4P'
        definition = {'id': entry['id'], 'catalogId': entry['id'], 'sku': entry.get('sku'),
                      'name': entry['name'] + ' · 接口草稿', 'ports': [incoming], 'coverageDraft': True,
                      'sourceIds': refs, 'simulation': {'status': 'unavailable'},
                      'notes': '仅索引已收录型号用于规划草稿。连接器声明来自目录；未把原始针表解释为总线、供电或转发电路。此草稿不会挂载客体或创建已连接3D线缆。'}
        audit = records.get(entry.get('sku'), {})
        external = audit.get('externalHostProtocol')
        # This exact field was manually reviewed as external Chain transport;
        # discovery keywords or an internal sensor UART are not sufficient.
        if isinstance(external, dict) and external.get('value') == 'Chain UART cascade':
            incoming['protocols'] = ['chain']
            definition['ports'].append({**incoming, 'id': 'out', 'direction': 'out'})
            definition['bridge'] = {'kind': 'chain', 'upstreamPortId': 'in', 'downstreamPortIds': ['out'], 'sourceIds': refs}
            definition['device'] = {'protocol': 'chain', 'sourceIds': refs}
            definition['notes'] += ' 文档确认双UART Chain节点；逐端针序和转发映射仍为空，不能据此认为电气或协议模拟已完成。'
        definitions.append(definition)

    families = {'HY2.0-4P', 'ATOMIC-9P', 'M5Stick-HAT-8P', 'M5Stick-HAT2-16P', 'M-BUS', 'Qwiic', 'JST-SH-4P'}
    headers = {'pin-header', '2.54mm', '2.54mm-14P', '2.54mm 2x8 female header', '2x9-2.54mm', '2.54mm-6P', '2.54mm-16P', '2x15-2.54mm', '2x8-2.54mm', '2.54mm-15P',
               '2.54mm-solder-pad', 'castellated'}
    # These catalog labels describe an exposed function or a broad connector
    # name, not an audited mating footprint. Keep the declaration, no alias.
    broad_interfaces = {'GPIO', 'I2C', 'UART', 'Grove', 'Grove-I2C', 'RS485', 'CAN', 'BTB', '2-pin terminal'}
    exact_connectors = families | {'HT3.96-4P', 'MX1.25-4P', 'HC1.25-4PLT', 'XT30-2+2', 'BTB0.408-24PLBDR-M41'}
    for entry in catalog['products']:
        interfaces = [i for i in entry.get('interfaces', []) if i.get('external') is True and
                      (i.get('type') in families | headers | exact_connectors | broad_interfaces or i.get('type', '').startswith('FPC'))]
        if not interfaces:
            continue
        existing_ports = {p['id'] for h in hosts if h.get('productId') == entry['id'] or h['id'] == entry['id'] for p in h['ports']}
        if all(i['id'] in existing_ports for i in interfaces):
            continue
        ports = []
        for interface in interfaces:
            refs = references(entry, interface.get('sourceIds', []))
            port = {'id': interface['id'], 'direction': 'out', 'protocols': [], 'pins': [], 'sourceIds': refs,
                    'interfaceAudit': copy.deepcopy(interface),
                    'notes': '物理接口草稿；原始目录针表在interfaceAudit保留。未知复用、供电方向、有效电平、负载和转发能力不从类型或品牌推断。'}
            if interface['type'] in exact_connectors:
                port['connector'] = 'JST-SH-4P' if interface['type'] == 'Qwiic' else interface['type']
            ports.append(port)
        hosts.append({'id': entry['id'] + ':physical-draft', 'productId': entry['id'], 'name': entry['name'] + ' · 物理接口草稿',
                      'ports': ports, 'coverageDraft': True,
                      'notes': '仅帮助选择真实声明的扩展接口，不能以资料或模型存在推断电气相容、固件执行或3D插接。'})


def main():
    catalog = {name: read(PLATFORM / 'catalog' / f'{name}.json')['items'] for name in ('products', 'accessories')}
    unit = read(ROOT / 'docs/platform/research/m5-accessories-20261126-unit.json')['items']
    expanded = read(ROOT / 'docs/platform/research/m5-accessories-20261126-expansions.json')['records']
    evidence = {sku: item['sources'][0] for item in unit + expanded for sku in item['skus']}
    for correction in read(ROOT / 'docs/platform/research/m5-accessory-source-identity-overlays-20261126.json')['items']:
        evidence[correction['storefrontSku']] = correction['replacementSource']
    sources, definitions, hosts = [], [], []

    def source(sku):
        sid = 'sku-' + sku.lower()
        if not any(s['id'] == sid for s in sources):
            if sku in evidence:
                sources.append({**evidence[sku], 'id': sid})
            else:
                item = next(x for x in catalog['accessories'] if x['sku'] == sku)
                knowledge = read(PLATFORM / item['knowledgeUrl'].removeprefix('./'))
                rec = next(s for s in knowledge['sources'] if s['status'] == 'fetched' and 'docs.m5stack.com' in s['url'])
                sources.append({**rec, 'id': sid})
        return [sid]

    def pins(mode, gpios=None, incoming=False):
        signals = ['gnd', 'vcc'] + (['sda', 'scl'] if mode == 'i2c' else ['rx', 'tx'] if mode == 'chain' and incoming else ['tx', 'rx'] if mode == 'chain' else ['signal1', 'signal2'])
        result = [{'id': color, 'signal': signal} for color, signal in zip(('black', 'red', 'yellow', 'white'), signals)]
        if gpios:
            for pin, gpio in zip(result[2:], gpios):
                pin['gpio'] = gpio
        return result

    def port(pid, mode, refs, direction='in', gpios=None):
        p = {'id': pid, 'direction': direction, 'connector': 'HY2.0-4P', 'protocols': [mode],
             'pins': pins(mode, gpios, incoming=direction == 'in'), 'sourceIds': refs,
             'notes': 'Conductor-color electrical mapping; local 3D pin1 orientation is a separate audit. Logic tolerance/current budget not inferred.'}
        if direction == 'in':
            p['supplyRangeV'] = [5, 5]
        else:
            p['voltageV'] = 5
        return p

    for pid, mode, gpio in [('m5stack-stopwatch', 'i2c', [10, 11]), ('m5stack-stopwatch', 'gpio', [10, 11]), ('m5stack-c158', 'i2c', [0, 1]), ('m5stack-c123', 'i2c', [2, 1])]:
        item = next(x for x in catalog['products'] if x['id'] == pid)
        sid = pid + '-port-evidence'
        if not any(s['id'] == sid for s in sources):
            rec = next((s for s in item['sources'] if s.get('status') == 'fetched' and 'docs.m5stack.com' in s['url'] and '/compatible/' not in s['url']), None)
            if rec is None:
                knowledge = read(PLATFORM / item['knowledgeUrl'].removeprefix('./'))
                rec = next(s for s in knowledge['sources'] if s.get('status') == 'fetched' and 'docs.m5stack.com' in s['url'])
            sources.append({**rec, 'id': sid})
        hosts.append({'id': pid + '-' + mode, 'productId': pid, 'name': item['name'] + ' · ' + mode.upper() + ' 规划',
                      'ports': [port('grove', mode, [sid], 'out', gpio)],
                      'notes': 'GPIO function is the explicit proposed firmware configuration, not an automatic runtime route; power/logic tolerance and current budget remain separately reviewed.'})
    item = next(x for x in catalog['products'] if x['id'] == 'm5stack-c147')
    refs = source('C147')
    hosts.append({'id': item['id'], 'productId': item['id'], 'name': item['name'] + ' · 双 UART Chain 规划',
                  'ports': [port('chain-uart1', 'chain', refs, 'out', [48, 47]), port('chain-uart2', 'chain', refs, 'out', [6, 5])]})
    # Preserve a real Qwiic host and an unreviewed cross-brand connector without
    # treating a connector label as a verified pin map or inventing an adapter.
    for pid in ('m5stack-dk001', 'lilygo-t-display-s3'):
        item = next(x for x in catalog['products'] if x['id'] == pid)
        sid = pid + '-qwiic-evidence'
        rec = next((s for s in item['sources'] if s.get('status') == 'fetched'), None)
        if rec is None and item.get('knowledgeUrl'):
            knowledge = read(PLATFORM / item['knowledgeUrl'].removeprefix('./'))
            rec = next((s for s in knowledge['sources'] if s.get('status') == 'fetched'), None)
        sources.append({**(rec or item['sources'][0]), 'id': sid})
        known = pid == 'm5stack-dk001'
        qpins = [{'id': str(i), 'signal': signal, **({'gpio': gpio} if gpio is not None else {})}
                 for i, signal, gpio in [(1, 'gnd', None), (2, 'vcc', None), (3, 'sda', 10), (4, 'scl', 8)]] if known else []
        hosts.append({'id': pid, 'productId': pid, 'name': item['name'] + ' · Qwiic 规划',
                      'ports': [{'id': 'qwiic', 'direction': 'out', 'connector': 'JST-SH-4P', 'protocols': ['i2c'],
                                 'voltageV': 3.3, 'pins': qpins, 'sourceIds': [sid]}],
                      'notes': 'No passive Grove adapter is enabled without its source-backed pin map. Unreviewed connector pins remain unknown.'})

    def identity(sku, fallback):
        item = next((x for x in catalog['accessories'] if x['sku'] == sku), None)
        return (item['id'], item['name']) if item else ('m5stack-' + sku.lower().replace('_', '-'), fallback)

    def node(sku, name, mode, suffix=''):
        did, title = identity(sku, name)
        refs = source(sku)
        d = {'id': did + suffix, 'catalogId': did, 'name': title + (' · GPIO 规划' if suffix else ''), 'sku': sku,
             'ports': [port('in', mode, refs)], 'simulation': {'status': 'unavailable'},
             'notes': 'Source-backed circuit plan; does not implement guest IO. Missing logic tolerance remains unknown.'}
        return d, refs

    for mode in ('i2c', 'gpio'):
        d, refs = node('U006', 'Unit Hub U006', mode, ':gpio' if mode == 'gpio' else '')
        d['ports'] += [port('port-' + str(i), mode, refs, 'out') for i in range(1, 4)]
        d['bridge'] = {'kind': 'passive', 'upstreamPortId': 'in', 'downstreamPortIds': ['port-1', 'port-2', 'port-3'],
                       'pinMaps': {f'port-{i}': {color: color for color in ('black', 'red', 'yellow', 'white')} for i in range(1, 4)}, 'sourceIds': refs}
        definitions.append(d)
    for circuit in read(ROOT / 'docs/platform/research/m5-chain-passive-netlists-20261126.json')['items']:
        sku = circuit['sku']
        d, refs = node(sku, circuit['officialName'], 'chain')
        # Stable IDs survive later model registration. The schematic establishes
        # internal copper, not external cable-color or mating-view coordinates.
        d['id'] = d['catalogId'] = {'U210': 'm5stack-chain-blank-u210', 'U211': 'm5stack-chain-mount-u211'}[sku]
        for rec in circuit['sources']:
            sid = sku.lower() + '-' + rec['id']
            sources.append({**rec, 'id': sid})
            refs.append(sid)
        d['ports'].append(port('out', 'chain', refs, 'out'))
        for p in d['ports']:
            p['pins'] = []
            p['notes'] = circuit['externalConnectorPinStatus']
        d['bridge'] = {'kind': 'passive-series', 'upstreamPortId': 'in', 'downstreamPortIds': ['out'], 'sourceIds': refs}
        d['internalCircuitAudit'] = {key: circuit[key] for key in ('internalNetlist', 'schematicPinNumbers', 'activeNode', 'regeneratesSignal', 'consumesChainNodeId', 'defaultAssembly', 'modificationPolicy')}
        d['notes'] = 'Single passive serial path, no MCU, regenerated link or Chain address. External pin/color/mating orientation remains unknown; no connected 3D cable is enabled. U210 assumes both original 0-ohm links fitted.'
        definitions.append(d)
    for sku, name, addresses in [('U001-D', 'Unit ENV-IV', [0x44, 0x76]), ('U136', 'Unit DLight', [0x23]), ('U041-B', 'PbHub v1.1', [0x61])]:
        d, refs = node(sku, name, 'i2c')
        d['device'] = {'protocol': 'i2c', 'addresses': addresses, 'sourceIds': refs}
        if sku == 'U041-B':
            d['ports'] += [port(f'port-{i}', 'gpio', refs, 'out') for i in range(1, 7)]
            d['bridge'] = {'kind': 'mcu-expander', 'upstreamPortId': 'in', 'downstreamPortIds': [f'port-{i}' for i in range(1, 7)], 'sourceIds': refs}
            d['notes'] = 'Six Port B outputs require MCU commands and internal firmware version. They are not transparent I2C branches; planner reports this unsupported bridge as unknown.'
        definitions.append(d)
    for circuit in read(ROOT / 'docs/platform/research/m5-accessory-batch6-connections-20261126.json')['items']:
        d, refs = node(circuit['sku'], circuit['id'], 'i2c')
        knowledge = read(PLATFORM / 'knowledge' / (circuit['id'] + '.json'))
        for rec in knowledge['sources']:
            if rec['id'] not in circuit['sourceIds']:
                continue
            sid = circuit['id'] + '-' + rec['id']
            sources.append({**rec, 'id': sid})
            refs.append(sid)
        d['device'] = {'protocol': 'i2c', 'addresses': [circuit['i2cAddress7Bit']], 'sourceIds': refs}
        d['notes'] = circuit['schematicObservation'] + ' ' + circuit['crossBrandPlan']
        d['circuitObservations'] = {'schematic': circuit['schematicObservation'], 'crossBrand': circuit['crossBrandPlan'],
                                    'directDaisyChain': False, 'physicalPin1Orientation': 'unknown'}
        # The schematic pull-up observation is not a guaranteed interface
        # tolerance. No accepted logic range or runtime capability is invented.
        definitions.append(d)
    d, refs = node('U040-B-V21', 'PaHub v2.1 PCA9548AP', 'i2c')
    outputs = [f'port-{i}' for i in range(1, 7)]
    d['ports'] += [port(pid, 'i2c', refs, 'out') for pid in outputs]
    d['bridge'] = {'kind': 'i2c-mux', 'upstreamPortId': 'in', 'downstreamPortIds': outputs, 'muxAddress': 0x70,
                   'selection': 'multiple', 'pinMaps': {pid: {c: c for c in ('black', 'red', 'yellow', 'white')} for pid in outputs}, 'sourceIds': refs}
    d['notes'] = 'Default 0x70; DIP alternatives 0x70..0x77. Hardware accepts multi-channel bitmasks. This plan does not assume exclusive channel selection.'
    definitions.append(d)
    for sku, name, claims in [
        ('U027', 'Unit Button', [('signal2', 'open-drain')]),
        ('U025', 'Dual Button', [('signal1', 'open-drain'), ('signal2', 'open-drain')]),
        ('U023', 'Relay', [('signal1', 'input')]),
        ('U003', 'Unit RGB', [('signal1', 'input')]),
        ('U005', 'Unit Angle', [('signal2', 'analog-output')]),
        ('U004', 'Unit PIR', [('signal2', 'output')]),
    ]:
        d, refs = node(sku, name, 'gpio')
        d['device'] = {'protocol': 'gpio', 'signals': [{'signal': signal, 'mode': mode} for signal, mode in claims], 'sourceIds': refs}
        definitions.append(d)
    for sku, name in [('U212', 'Unit ChainBUS'), ('U205', 'Chain Joystick'), ('U206', 'Chain Key'), ('U207', 'Chain Encoder'), ('U208', 'Chain Angle'), ('U209', 'Chain ToF')]:
        d, refs = node(sku, name, 'chain')
        d['ports'].append(port('out', 'chain', refs, 'out'))
        d['device'] = {'protocol': 'chain', 'sourceIds': refs}
        d['bridge'] = {'kind': 'chain', 'upstreamPortId': 'in', 'downstreamPortIds': ['out'],
                       'pinMaps': {'out': {'black': 'black', 'red': 'red', 'yellow': 'white', 'white': 'yellow'}}, 'sourceIds': refs}
        d['notes'] = '115200 8N1 directional UART forwarding; IN yellow RX/white TX, OUT yellow TX/white RX. Enumeration, heartbeat and node commands are not guest-emulated.'
        if sku == 'U212':
            side = port('unit', 'gpio', refs, 'out')
            side.update(forwarding='mcu-side-channel', protocols=[], pins=[])
            d['ports'].append(side)
            d['notes'] += ' Top Unit socket is a separate MCU-controlled GPIO/I2C/ADC function, not part of the UART forwarding circuit.'
        definitions.append(d)
    qwiic = read(ROOT / 'docs/platform/research/m5-accessories-20261126-qwiic-sources.json')
    guide = next(s for s in qwiic if s['id'] == 'qwiic-guide' and s['status'] == 'fetched')
    sources.append(guide)
    # This is an explicit conductor-map proposal, not a model or certification
    # of an unidentified commercial cable. It provides no voltage conversion.
    adapters = [{'id': 'qwiic-grove-proposed-passive-map', 'name': 'Qwiic → Grove 明确线序规划（无电平转换）',
                 'kind': 'passive', 'fromConnector': 'JST-SH-4P', 'toConnector': 'HY2.0-4P',
                 'pinMap': {'1': 'black', '2': 'red', '3': 'yellow', '4': 'white'},
                 'sourceIds': ['qwiic-guide', *source('U040-B-V21')],
                 'notes': 'Proposed assembly mapping by signal identity: GND/VCC/SDA/SCL. No physical cable, plug orientation or level translation is certified.'}]
    append_reviewed_sensor_plans(catalog, definitions, sources)
    append_reviewed_motion_plans(catalog, definitions, sources)
    append_reviewed_byte_plans(catalog, definitions, sources)
    append_reviewed_power_source_plans(catalog, definitions, sources)
    append_reviewed_mux_options(catalog, definitions, sources)
    append_coverage_drafts(catalog, definitions, hosts, sources, unit + expanded)
    result = {'schemaVersion': '1', 'sources': sources, 'hosts': hosts, 'definitions': definitions, 'adapters': adapters,
              'limitations': ['Nominal supply matching only; missing logic tolerance or current budgets are unknown, not certified compatible.',
                              'Only conductor identities are mapped; no 3D cable is enabled by these plans.',
                              'No additional guest peripheral is attached or emulated by this data.']}
    (PLATFORM / 'catalog/accessory-connections.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(hosts)} host configurations, {len(definitions)} circuit definitions')


if __name__ == '__main__':
    main()
