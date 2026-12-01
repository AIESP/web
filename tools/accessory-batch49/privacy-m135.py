#!/usr/bin/env python3
"""Compatibility import for frozen M135 public-image derivation producer v1."""
import importlib.util
from pathlib import Path
_spec=importlib.util.spec_from_file_location('m135_privacy_v1',Path(__file__).with_name('privacy-m135-v1.py'));_module=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_module)
process=_module.process
