#!/usr/bin/env python3
"""Include optional mouth and full-assembly top views in current-hash contacts."""
from pathlib import Path
path=Path(__file__).with_name('curate-accessory-review.py');source=path.read_text()
marker="['opposite-original','opposite-gold','opposite-purple']"
if source.count(marker)!=1:raise RuntimeError('Contact curator view hook changed; inspect before reuse.')
source=source.replace(marker,"['opposite-original','opposite-gold','opposite-purple','grove-mouth-original','grove-mouth-gold','purple-top','expanded-top']")
exec(compile(source,str(path),'exec'))
