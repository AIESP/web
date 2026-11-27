#!/usr/bin/env python3
"""Verified download receipts describe retained bytes, not CAPTCHA credentials."""
import copy,json,unittest
from pathlib import Path
from jsonschema import Draft202012Validator
from referencing import Registry,Resource

root=Path(__file__).resolve().parents[1]/'web/platform'
schemas={p.name:json.loads(p.read_text())for p in(root/'schemas').glob('*.json')}
registry=Registry().with_resources((name,Resource.from_contents(value))for name,value in schemas.items())
validator=Draft202012Validator({'$ref':'catalog.schema.json#/$defs/firmware'},registry=registry,format_checker=Draft202012Validator.FORMAT_CHECKER)
firmware=copy.deepcopy(next(x for x in json.loads((root/'catalog/firmwares.json').read_text())['items']if x['id']=='m5stack-k146-official-reference'))
# A fixed receipt fixture remains stable when the live watchlist checks a newer version.
firmware['source']['sha256']='4a2a36924c1a9305704ebb52f51ccc30783a2f82ff9f65fe3fb8aa3cde3c4abd'
firmware['downloadAccess']={'sourceUrl':'https://burner.m5stack.com/api/v1/firmwares/1897200000000002463/versions/1897300000000005416/download','officialUrl':'https://burner.m5stack.com/firmware/1897200000000002463','checkedAt':'2026-11-26T12:52:27.017Z','status':'verification-required','providerCode':'BURN_CAPTCHA_INVALID','httpStatus':400,'verifiedDownload':{'checkedAt':'2026-11-27','sha256':firmware['source']['sha256'],'bytes':4371616,'method':'existing-local-Tesseract-worker-and-official-captcha-verification','receipt':'docs/platform/evidence/xiaozhi-card-power-20261127/factory-runtime.json'}}

class DownloadReceiptTests(unittest.TestCase):
    def test_verified_bytes_and_retained_failure_are_both_valid(self):
        validator.validate(firmware)
        self.assertEqual(firmware['downloadAccess']['status'],'verification-required')
        self.assertEqual(firmware['downloadAccess']['verifiedDownload']['sha256'],firmware['source']['sha256'])
    def test_no_credential_or_unreviewed_fields(self):
        value=copy.deepcopy(firmware);value['downloadAccess']['verifiedDownload']['captchaToken']='forbidden-example'
        self.assertFalse(validator.is_valid(value))
    def test_evidence_hash_size_date_and_path_are_required(self):
        for key,value in [('sha256','not-a-hash'),('bytes',0),('bytes',268435457),('checkedAt','2026-99-27'),('receipt','../../private.json')]:
            with self.subTest(field=key,value=value):
                row=copy.deepcopy(firmware);row['downloadAccess']['verifiedDownload'][key]=value
                self.assertFalse(validator.is_valid(row))
    def test_incomplete_receipt_is_not_a_success_record(self):
        value=copy.deepcopy(firmware);del value['downloadAccess']['verifiedDownload']['receipt']
        self.assertFalse(validator.is_valid(value))

if __name__=='__main__': unittest.main()
