#!/usr/bin/env python3
"""Meaningful archive-identity mutations; synthetic bytes, no hardware claims."""
import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from accessory_source_archives import validate_source_archives, validate_source_provenance

sha = lambda b: hashlib.sha256(b).hexdigest()


class ArchiveIdentityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name)
        self.raw = b"synthetic private original"
        self.safe = b"synthetic opaque derivative"
        self.k = {"id": "synthetic", "sources": [{"id": "photo", "status": "fetched", "mediaType": "image/webp", "archiveName": "original.webp", "sha256": sha(self.raw), "bytes": len(self.raw)}, {"id": "label-guide", "status": "fetched"}], "assets": [{"sourceId": "photo", "role": "privacy-safe-manufacturer-photo", "localUrl": "./assets/synthetic/safe.webp"}]}
        self.d = {"photo": {"id": "photo-safe", "sourceId": "photo", "sourceFilePrivate": "original.webp", "sourceOriginalSha256": sha(self.raw), "file": "safe.webp", "sha256": sha(self.safe), "bytes": len(self.safe), "method": "Synthetic declared opaque polygon", "fillRgba": [42, 48, 43, 255], "sourcePixels": [10, 10], "changedPixelCount": 4, "outsideDeclaredMasksChangedPixels": 0, "opaqueRegions": [{"roundedPolygonPx": [[0, 0], [2, 0], [2, 2]]}], "protectedTypeAndDate": [{"byteIdentical": True, "originalSelectedPixelsSha256": sha(b"PN"), "publicSelectedPixelsSha256": sha(b"PN"), "pixelCount": 2}], "sourceEvidenceIds": ["label-guide"]}}
        self.p = {"retainedInputs": [{"file": "safe.webp", "sourceId": "photo", "sha256": sha(self.safe), "derivationId": "photo-safe"}, {"file": "source-inputs.json", "sourceId": "label-guide", "sha256": "pending"}], "photoCalibration": {"publicImageDerivations": copy.deepcopy(self.d)}}
        (self.folder / "safe.webp").write_bytes(self.safe)
        self.bind_ledger()

    def bind_ledger(self):
        data = json.dumps({"publicImageDerivations": self.d}).encode()
        (self.folder / "source-inputs.json").write_bytes(data)
        self.p["retainedInputs"][1]["sha256"] = sha(data)

    def run_guard(self):
        return validate_source_archives(self.folder, self.p, self.k)

    def test_explicit_derivative_keeps_original_receipt(self):
        original = copy.deepcopy(self.k["sources"][0])
        result = self.run_guard()
        self.assertEqual(result["privacyDerivedImages"], 1)
        self.assertFalse(result["pixelMaskRecomputed"])
        self.assertEqual(original, self.k["sources"][0])

    def test_legacy_raw_identity_still_required(self):
        (self.folder / "original.webp").write_bytes(self.raw)
        plan = {"retainedInputs": [{"file": "original.webp", "sourceId": "photo", "sha256": sha(self.raw)}]}
        self.k["assets"][0].update(role="manufacturer-photo", localUrl="./assets/synthetic/original.webp")
        self.assertEqual(validate_source_archives(self.folder, plan, self.k)["rawRetainedInputs"], 1)
        self.k["sources"][0]["bytes"] += 1
        with self.assertRaises(AssertionError):
            validate_source_archives(self.folder, plan, self.k)

    def test_legacy_source_aliases_can_share_identical_archive(self):
        (self.folder / "original.webp").write_bytes(self.raw)
        alias = dict(self.k["sources"][0], id="second-original-source")
        self.k["sources"].append(alias)
        self.k["assets"] = []
        items = [{"file": "original.webp", "sourceId": sid, "sha256": sha(self.raw)} for sid in ["photo", "second-original-source"]]
        self.assertEqual(validate_source_archives(self.folder, {"retainedInputs": items}, self.k)["rawRetainedInputs"], 2)

    def test_missing_opt_in_rejected(self):
        del self.p["retainedInputs"][0]["derivationId"]
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_original_receipt_cannot_be_relabelled_with_safe_hash(self):
        self.k["sources"][0]["sha256"] = sha(self.safe)
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_ledger_tamper_rejected_even_with_new_ledger_hash(self):
        self.d["photo"]["outsideDeclaredMasksChangedPixels"] = 1
        self.bind_ledger()
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_consistent_bad_declarations_rejected(self):
        mutations = [("fillRgba", [0, 0, 0, 254]), ("outsideDeclaredMasksChangedPixels", 1), ("sourceEvidenceIds", ["missing-source"]), ("bytes", len(self.safe) + 1), ("changedPixelCount", 0)]
        for field, value in mutations:
            with self.subTest(field=field):
                saved = copy.deepcopy(self.d)
                self.d["photo"][field] = value
                self.p["photoCalibration"]["publicImageDerivations"] = copy.deepcopy(self.d)
                self.bind_ledger()
                with self.assertRaises(AssertionError):
                    self.run_guard()
                self.d = saved

    def test_protected_technical_pixels_cannot_change(self):
        self.d["photo"]["protectedTypeAndDate"][0]["publicSelectedPixelsSha256"] = sha(b"different")
        self.p["photoCalibration"]["publicImageDerivations"] = copy.deepcopy(self.d)
        self.bind_ledger()
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_original_public_path_rejected(self):
        (self.folder / "original.webp").write_bytes(self.raw)
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_original_disguised_under_other_filename_rejected(self):
        (self.folder / "unrelated.bin").write_bytes(self.raw)
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_local_asset_must_use_declared_safe_file(self):
        (self.folder / "unlisted.webp").write_bytes(self.safe)
        self.k["assets"][0]["localUrl"] = "./assets/synthetic/unlisted.webp"
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_unsafe_asset_path_rejected(self):
        self.k["assets"][0]["localUrl"] = "./assets/synthetic/../safe.webp"
        with self.assertRaises(AssertionError):
            self.run_guard()

    def test_receipt_utc_normalization_preserves_original_precision(self):
        raw = {"id": "source", "status": "fetched", "fetchedAt": "2026-11-28T12:47:43.363Z", "sha256": sha(b"original HTTP")}
        current = dict(raw, fetchedAt="2026-11-28T12:47:43Z", acquisitionTimestampOriginal=raw["fetchedAt"])
        before = copy.deepcopy(raw)
        self.assertEqual(validate_source_provenance([raw], [current]), 1)
        self.assertEqual(raw, before)

    def test_receipt_normalization_does_not_allow_hash_or_time_replacement(self):
        raw = {"id": "source", "status": "fetched", "fetchedAt": "2026-11-28T12:47:43.363Z", "sha256": sha(b"original HTTP")}
        current = dict(raw, fetchedAt="2026-11-28T12:47:43Z", acquisitionTimestampOriginal=raw["fetchedAt"])
        for field, value in [("sha256", sha(b"safe image")), ("fetchedAt", "2026-11-28T12:47:44Z"), ("acquisitionTimestampOriginal", "2026-11-28T12:47:43Z")]:
            with self.subTest(field=field):
                changed = dict(current, **{field: value})
                with self.assertRaises(AssertionError):
                    validate_source_provenance([raw], [changed])


if __name__ == "__main__":
    unittest.main(verbosity=2)
