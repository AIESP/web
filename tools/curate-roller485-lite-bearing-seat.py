#!/usr/bin/env python3
"""Currenthash source0/source10 and actualThree CPU/lip closeup contacts."""
from pathlib import Path
path=Path(__file__).with_name('curate-accessory-review.py');source=path.read_text();marker="['opposite-original','opposite-gold','opposite-purple']"
if source.count(marker)!=1:raise RuntimeError('Curator hook changed; inspect before reuse')
source=source.replace(marker,"['bearing-original-top','bearing-gold-oblique','bearing-purple-top']")
exec(compile(source,str(path),'exec'))
