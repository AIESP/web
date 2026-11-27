#!/usr/bin/env python3
"""Curate current-hash CPU/source contacts with dedicated connector views."""
from pathlib import Path
path=Path(__file__).with_name('curate-accessory-review.py');source=path.read_text();marker="['opposite-original','opposite-gold','opposite-purple']"
if source.count(marker)!=1:raise RuntimeError('Shared curator view list changed; inspect before reuse')
source=source.replace(marker,"['connector-original','connector-gold','connector-purple','grove-mouth-original','grove-mouth-gold']")
exec(compile(source,str(path),'exec'))
