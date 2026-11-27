#!/usr/bin/env python3
"""Update current route notes without rewriting frozen CAD/texture recipes."""
import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / 'web/platform'
IDS = {f'm5stack-unit-{suffix}' for suffix in ('hub-u006', 'button-u027', 'dual-button-u025', 'relay-u023', 'rgb-u003', 'angle-u005', 'pir-u004', 'env4-u001d', 'dlight-u136')}
NOTE = '当前 U006 路径支持最多八层的软件上限，主机和器件仍限已实现的精确型号；共享信号或 I²C 地址争用会拒绝。两层三只 Hub 的 StopWatch GPIO、继电器及回放已用实际客体验证；其他深度和协议不继承该验证。线路阻抗、总功耗与实物均未验证。'
HISTORY = '历史入库时的路径范围（当前上限见本条最新说明）：'


def notes(values):
    result = []
    for value in values:
        if value == NOTE:
            continue
        if any(term in value for term in ('一层 U006', '一层U006', '单层 U006', '同一层 U006', '级联 Hub')) and not value.startswith(HISTORY):
            value = HISTORY + value
        result.append(value)
    return [NOTE, *result]


def write(path, value):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, suffix='.tmp', mode='w', delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        temporary.chmod(0o644)
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    path = PLATFORM / 'catalog/accessories.json'
    catalog = json.loads(path.read_text())
    targets = [entry for entry in catalog['items'] if entry['id'] in IDS]
    if len(targets) != len(IDS) or {entry['id'] for entry in targets} != IDS:
        raise ValueError('Expected all nine unique existing accessory identities')
    for entry in targets:
        if entry.get('knowledgeUrl') != './knowledge/' + entry['id'] + '.json':
            raise ValueError('Unexpected knowledge path for exact accessory identity')
    changed = []
    for entry in catalog['items']:
        if entry['id'] not in IDS:
            continue
        entry['limitations'] = notes(entry.get('limitations', []))
        if entry.get('visual'):
            entry['visual']['limitations'] = notes(entry['visual'].get('limitations', []))
        knowledge_path = PLATFORM / entry['knowledgeUrl'].removeprefix('./')
        knowledge = json.loads(knowledge_path.read_text())
        # Unknowns are sourced fact objects. Software scope belongs in the
        # string collection notes, not in that schema's fact array. Remove
        # only the exact string emitted by the earlier updater revision.
        knowledge['unknowns'] = [value for value in knowledge.get('unknowns', []) if value != NOTE]
        knowledge['updatedAt'] = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
        note = '外观模型 JSON 与重建计划保留原始入库快照；当前运行路径及验证边界以目录和 docs/platform/unit-hub-runtime.md 为准。几何、纹理和插口方位未因路径扩展改变。'
        knowledge['collectionNotes'] = notes(knowledge.get('collectionNotes', []))
        if note not in knowledge['collectionNotes']:
            knowledge['collectionNotes'].append(note)
        write(knowledge_path, knowledge)
        changed.append(entry['id'])
    if set(changed) != IDS:
        raise ValueError('Expected all nine existing exact accessory identities')
    write(path, catalog)
    print(f'Updated current route notes for {len(changed)} accessories; frozen model assets unchanged')


if __name__ == '__main__':
    main()
