"""Retain source snapshots while excluding individually reviewed parser errors."""
import copy
import hashlib
import re


def explicit_can_reference(context):
    """A standalone lowercase English 'can' is not a protocol declaration.

    This only classifies retained specification text for review. It does not
    identify pins, the host-facing bus, electrical compatibility or a runtime.
    """
    return isinstance(context, str) and bool(
        re.search(r'\bCAN\b', context) or
        re.search(r'\bcan(?:bus|[- ]+bus|[- ]+fd)\b', context, re.I))


def validate_protocol_overlay(overlay, audit_bytes, queue_bytes):
    for key, payload in [('historicalAuditSha256', audit_bytes), ('historicalQueueSha256', queue_bytes)]:
        if overlay.get(key) != hashlib.sha256(payload).hexdigest():
            raise ValueError('Protocol correction snapshot changed; review the new source before rebuilding')
    items = overlay.get('items', [])
    if not isinstance(items, list) or len({row.get('storefrontSku') for row in items}) != len(items):
        raise ValueError('Protocol corrections need distinct exact SKU identities')


def corrected_interface_facts(item, overlay):
    """Remove only the exact bad fact bound to the original source receipt."""
    facts = copy.deepcopy(item.get('electrical', {}).get('confirmedInterfaceFacts', []))
    reviews = [row for row in overlay['items'] if row['storefrontSku'] in item['skus']]
    for review in reviews:
        rejected = review['rejectedFact']
        if (item['skus'] != [review['storefrontSku']] or item['handle'] != review['storefrontHandle'] or
                review.get('action') != 'exclude-parser-false-positive' or
                rejected.get('protocol') != 'CAN' or rejected.get('basis') != 'official-specification-row' or
                explicit_can_reference(rejected.get('context')) or
                not re.search(r'\bcan\b', rejected.get('context', '')) or facts.count(rejected) != 1):
            raise ValueError('Reviewed CAN parser error no longer matches its exact SKU/context')
        receipt = review['sourceReceipt']
        if (receipt.get('status') != 'fetched' or rejected.get('sourceIds') != [receipt.get('id')] or
                item.get('sources', []).count(receipt) != 1):
            raise ValueError('Protocol correction does not match the retained acquisition receipt')
        facts.remove(rejected)
    for fact in facts:
        if (fact.get('protocol') == 'CAN' and fact.get('basis') == 'official-specification-row' and
                not explicit_can_reference(fact.get('context'))):
            raise ValueError('Ambiguous CAN specification fact needs an individually reviewed correction')
    return facts, copy.deepcopy(reviews)
