#!/usr/bin/env python3
"""Stable entry point to frozen exact M135 registration producer v1."""
import runpy
from pathlib import Path
if __name__=='__main__':runpy.run_path(str(Path(__file__).with_name('register-m135-v1.py')),run_name='__main__')
