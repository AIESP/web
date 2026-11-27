"""Preserve HTTP acquisition identity through public timestamp normalization."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('retention',Path(__file__).with_name('check-accessory-document-retention.py'))
retention=importlib.util.module_from_spec(spec);spec.loader.exec_module(retention)


class AcquisitionIdentity(unittest.TestCase):
    def setUp(self):
        self.origin={'id':'official-docs','url':'https://example.org/unit','fetchedAt':'2026-11-26T08:29:04.059339Z','sha256':'a'*64,'bytes':123,'archiveName':'reference-docs.html'}
        self.source={**self.origin,'status':'fetched'}

    def test_untouched_original_and_lossless_public_seconds(self):
        retention.assert_acquisition_identity(self.source,self.origin)
        self.source.update(fetchedAt='2026-11-26T08:29:04Z',acquisitionTimestampOriginal=self.origin['fetchedAt'])
        retention.assert_acquisition_identity(self.source,self.origin)
        offset={**self.origin,'fetchedAt':'2026-11-26T16:29:04.059339+08:00'}
        public={**offset,'status':'fetched','fetchedAt':'2026-11-26T08:29:04Z','acquisitionTimestampOriginal':offset['fetchedAt']}
        retention.assert_acquisition_identity(public,offset)

    def test_normalization_cannot_hide_changed_or_missing_original_identity(self):
        normalized={**self.source,'fetchedAt':'2026-11-26T08:29:04Z','acquisitionTimestampOriginal':self.origin['fetchedAt']}
        edits=[{'fetchedAt':'2026-11-26T08:29:05Z'},
               {'acquisitionTimestampOriginal':'2026-11-26T08:29:04.999999Z'},
               {'status':'linked'},{'sha256':'b'*64},{'bytes':124},
               {'url':'https://example.org/other'},{'archiveName':'different.html'}]
        for edit in edits:
            with self.subTest(edit=edit):
                with self.assertRaises(AssertionError):retention.assert_acquisition_identity({**normalized,**edit},self.origin)
        missing=copy.deepcopy(normalized);del missing['acquisitionTimestampOriginal']
        with self.assertRaises(AssertionError):retention.assert_acquisition_identity(missing,self.origin)


if __name__=='__main__':unittest.main()
