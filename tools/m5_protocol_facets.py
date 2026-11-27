"""Canonical inventory facets, separate from source parameters and routing.

Only explicit protocol names are grouped. Chip names, rates, distances and
connector shapes never supply an inferred protocol or compatibility approval.
"""
import re

FACETS = ('I2C', 'UART', 'SPI', 'I2S', 'CAN', 'CAN-controller-logic',
          'RS485', 'RS232', 'USB', 'GPIO', 'analog', 'PWM', 'LoRaWAN',
          'LoRa', 'MIPI-DSI', 'MIPI-CSI', 'addressable-LED-signal',
          'Chain UART cascade')
ALIASES = {'digital-GPIO-or-configurable-function': 'GPIO',
           'analog': 'analog', 'addressable-LED-signal': 'addressable-LED-signal',
           'CAN-controller-logic': 'CAN-controller-logic',
           'Chain UART cascade': 'Chain UART cascade'}


def explicit_names(text):
    if not isinstance(text, str):
        return []
    if text in ALIASES:
        return [ALIASES[text]]
    normalized = text.replace('I²C', 'I2C').replace('I²S', 'I2S')
    found = []
    for name in FACETS:
        if name in ALIASES:
            continue
        if name == 'CAN':
            # The verb 'can' and a controller's local logic signals do not
            # establish a differential CAN port.
            match = (re.search(r'\bCAN\b(?!-controller-logic)', normalized) or
                     re.search(r'\bcan(?:bus|[- ]+bus|[- ]+fd)\b', normalized, re.I))
        elif name in ('RS485', 'RS232'):
            match = re.search(r'\bRS[- ]?' + name[2:] + r'\b', normalized, re.I)
        else:
            match = re.search(r'(?<![\w])' + re.escape(name) + r'(?![\w])', normalized, re.I)
        if match:
            found.append(name)
    return found


def protocol_facets(statements, communication):
    names = []
    for value in statements:
        names.extend(explicit_names(value))
    if isinstance(communication, dict):
        for key, value in communication.items():
            names.extend(explicit_names(value))
            # An explicitly named row can identify a bus even when its value
            # only names the transceiver. Do not classify from that chip name.
            names.extend(explicit_names(key))
            if isinstance(key, str) and re.fullmatch(r'485 Communication', key, re.I):
                names.append('RS485')
    elif isinstance(communication, list):
        for value in communication:
            names.extend(explicit_names(value))
    return [name for name in FACETS if name in names]


def communication_note(communication):
    """Keep original rates/addresses/chip labels searchable, not new facets."""
    if isinstance(communication, dict):
        values = [str(key) + ': ' + str(value) for key, value in communication.items()]
    else:
        values = [str(value) for value in communication or []]
    return '原始通信参数（不代表接线或兼容已验证）：' + '；'.join(values) if values else None
