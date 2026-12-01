"""Offline archive identities for raw sources and explicitly declared safe images.

This checks retained bytes and the derivation ledger. Pixel-mask recomputation
requires the caller's private original image and remains a separate source check.
"""
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def flat_file(value):
    assert isinstance(value, str) and value not in {"", ".", ".."}
    assert Path(value).name == value and "/" not in value and "\\" not in value, "Non-flat archive filename"
    return value


def _positive_integer(value):
    return type(value) is int and value > 0


def validate_source_provenance(model_sources, knowledge_sources):
    """Allow only the existing lossless UTC receipt canonicalization contract."""
    assert isinstance(model_sources, list) and isinstance(knowledge_sources, list)
    assert len(model_sources) == len(knowledge_sources), "Source provenance length changed"
    normalized = 0
    for original, current in zip(model_sources, knowledge_sources):
        if original == current:
            continue
        assert original.get("status") == current.get("status") == "fetched", "Non-acquisition source changed"
        stamp = original["fetchedAt"]
        acquired = datetime.fromisoformat(stamp)
        assert acquired.tzinfo is not None, "Original acquisition timezone missing"
        assert current.get("acquisitionTimestampOriginal") == stamp, "Original acquisition precision lost"
        assert current["fetchedAt"] == acquired.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "Acquisition instant changed"
        restored = dict(current)
        restored.pop("acquisitionTimestampOriginal")
        restored["fetchedAt"] = stamp
        assert restored == original, "Source fields changed beyond receipt canonicalization"
        normalized += 1
    return normalized


def _validate_derivation(folder, record, item, source, source_ids):
    assert record["id"] == item["derivationId"] and record["sourceId"] == item["sourceId"], "Wrong derivation identity"
    assert source["status"] == "fetched" and source.get("mediaType", "").startswith("image/"), "Image acquisition required"
    assert record["sourceFilePrivate"] == source["archiveName"], "Original archive name changed"
    assert record["sourceOriginalSha256"] == source["sha256"], "Original HTTP identity changed"
    assert record["file"] == item["file"] and record["sha256"] == item["sha256"], "Derivative identity changed"
    filename = flat_file(record["file"])
    original = flat_file(record["sourceFilePrivate"])
    path = folder / filename
    assert filename != original and record["sha256"] != source["sha256"], "Derivative impersonates original source"
    assert not (folder / original).exists(), "Private original in public asset directory"
    assert _positive_integer(record["bytes"]) and path.stat().st_size == record["bytes"], "Derivative byte count mismatch"
    assert digest(path) == record["sha256"], "Derivative hash mismatch"
    assert isinstance(record["method"], str) and record["method"].strip(), "Missing derivation method"
    fill = record["fillRgba"]
    assert isinstance(fill, list) and len(fill) == 4 and all(type(v) is int and 0 <= v <= 255 for v in fill) and fill[3] == 255, "Only declared opaque image masking supported"
    pixels = record["sourcePixels"]
    assert isinstance(pixels, list) and len(pixels) == 2 and all(_positive_integer(v) for v in pixels), "Invalid source image dimensions"
    changed = record["changedPixelCount"]
    assert _positive_integer(changed) and changed <= pixels[0] * pixels[1], "Invalid changed pixel count"
    assert type(record["outsideDeclaredMasksChangedPixels"]) is int and record["outsideDeclaredMasksChangedPixels"] == 0, "Changes outside declared mask"
    regions = record["opaqueRegions"]
    assert isinstance(regions, list) and regions, "Missing opaque masks"
    for region in regions:
        polygon = region["roundedPolygonPx"]
        assert isinstance(polygon, list) and len(polygon) >= 3, "Invalid mask polygon"
        for point in polygon:
            assert isinstance(point, list) and len(point) == 2 and all(type(v) is int and math.isfinite(v) for v in point), "Invalid mask point"
            assert 0 <= point[0] <= pixels[0] and 0 <= point[1] <= pixels[1], "Mask outside source image"
    protected = record["protectedTypeAndDate"]
    assert isinstance(protected, list) and protected, "Missing protected technical regions"
    for region in protected:
        assert region["byteIdentical"] is True and region["originalSelectedPixelsSha256"] == region["publicSelectedPixelsSha256"], "Protected technical region changed"
        assert type(region["pixelCount"]) is int and region["pixelCount"] >= 0, "Invalid protected region size"
    evidence = record["sourceEvidenceIds"]
    assert isinstance(evidence, list) and evidence and len(set(evidence)) == len(evidence) and set(evidence) <= source_ids, "Missing source evidence for masking classification"


def validate_source_archives(folder, plan, knowledge):
    """Validate flat retained inputs and local KB assets without network access.

    A derivation is opt-in per retained input. Both the hash-bound source-inputs
    ledger and the plan must contain the identical complete record. No fallback
    accepts arbitrary changed archives. The result is not a new pixel-mask test.
    """
    folder = Path(folder)
    sources = {s["id"]: s for s in knowledge["sources"]}
    items = plan["retainedInputs"]
    source_input_rows = [i for i in items if i["file"] == "source-inputs.json"]
    derived_items = [i for i in items if "derivationId" in i]
    derived = {}
    if derived_items:
        assert len(source_input_rows) == 1, "Derivative ledger must be a declared retained input"
        ledger_path = folder / "source-inputs.json"
        assert digest(ledger_path) == source_input_rows[0]["sha256"], "Derivative ledger hash mismatch"
        ledger = json.loads(ledger_path.read_text())
        derived = ledger["publicImageDerivations"]
        assert isinstance(derived, dict) and derived and plan["photoCalibration"]["publicImageDerivations"] == derived, "Plan and source derivation ledgers diverge"
        assert set(derived) == {i["sourceId"] for i in derived_items}, "Unmatched image derivation"
        assert len({i["file"] for i in derived_items}) == len(derived_items), "Duplicate derived retained filename"
        assert len({r["id"] for r in derived.values()}) == len(derived), "Duplicate derivation ID"
        assert len({r["file"] for r in derived.values()}) == len(derived), "Duplicate derivative file"
    for item in items:
        filename = flat_file(item["file"])
        path = folder / filename
        assert digest(path) == item["sha256"], "Retained input hash mismatch: " + filename
        if filename == "source-inputs.json":
            assert "derivationId" not in item, "Ledger cannot derive itself"
            continue
        source = sources[item["sourceId"]]
        if "derivationId" in item:
            _validate_derivation(folder, derived[item["sourceId"]], item, source, set(sources))
        else:
            assert filename == source["archiveName"] and digest(path) == source["sha256"] and path.stat().st_size == source["bytes"], "Retained source receipt mismatch: " + filename
    # Also reject the original bytes disguised under a second public filename.
    private_hashes = {sources[i["sourceId"]]["sha256"] for i in derived_items}
    if private_hashes:
        assert not any(digest(p) in private_hashes for p in folder.iterdir() if p.is_file()), "Private original bytes in public asset directory"
    for asset in knowledge["assets"]:
        if "localUrl" not in asset:
            continue
        prefix = "./assets/" + knowledge["id"] + "/"
        assert asset["localUrl"].startswith(prefix), "Local asset outside own directory"
        filename = flat_file(asset["localUrl"][len(prefix):])
        source = sources[asset["sourceId"]]
        record = derived.get(asset["sourceId"])
        if record is not None and filename == record["file"]:
            assert asset["role"] == "privacy-safe-manufacturer-photo", "Derivative must be identified as safe image"
            assert digest(folder / filename) == record["sha256"], "Local derivative mismatch"
        else:
            assert digest(folder / filename) == source["sha256"], "Local asset differs from original without derivation"
    return {"rawRetainedInputs": len(items) - len(derived_items) - len(source_input_rows), "privacyDerivedImages": len(derived_items), "derivationLedger": "identity-and-declared-guard-checked" if derived_items else "not-used", "pixelMaskRecomputed": False}
