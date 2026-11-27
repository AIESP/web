#!/usr/bin/env python3
"""Strict current CPU proof entry; old RF proof requires --historical-rf.

The frozen2f00/943 scenes predate corrected Mbus geometry and cannot pass as
current acceptance. Exact original checker source and SHA remain in negative
Mbus correction evidence with explicit historical-only scope.
"""
import runpy,sys
from pathlib import Path
if __name__=='__main__':
 name='recovery-lane2-r42-historical-rf-check.py'if'--historical-rf'in sys.argv else'recovery-lane2-r42-current-input-check.py'
 runpy.run_path(str(Path(__file__).with_name(name)),run_name='__main__')
