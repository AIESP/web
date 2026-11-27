#!/usr/bin/env python3
"""Retain fresh official A024 regional PSU source identities, without inferring geometry.

Raw downloads go only to caller-selected scratch cache. The report distinguishes
fresh successful bodies from failed requests and does not certify SKU image
assignment, dimensions, polarity, fit, firmware or electrical compatibility.
"""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
from pathlib import Path
import urllib.error
import urllib.request

SOURCES = {
    'store-product': 'https://shop.m5stack.com/products/stepmotor-module-with-mega328p-drv8825.json',
    'us-gallery': 'https://cdn.shopify.com/s/files/1/0056/7689/2250/products/usstandar.jpg?v=1770282835',
    'eu-gallery': 'https://cdn.shopify.com/s/files/1/0056/7689/2250/products/eustandar.jpg?v=1770282835',
    'uk-gallery': 'https://cdn.shopify.com/s/files/1/0056/7689/2250/products/ukstandar.jpg?v=1770282835',
    'old-doc-photo-01': 'https://raw.githubusercontent.com/m5stack/m5-docs/e5354c5dcc61d16fdc1dff9d92c2c760728d0b60/docs/assets/img/product_pics/module/module_stepmotor_01.webp',
    'old-doc-photo-02': 'https://raw.githubusercontent.com/m5stack/m5-docs/e5354c5dcc61d16fdc1dff9d92c2c760728d0b60/docs/assets/img/product_pics/module/module_stepmotor_02.webp',
    'manufacturer-ean': 'https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1145/M5Stack_Products_EAN_Code.pdf',
    'source-doc-A024-B': 'https://docs.m5stack.com/en/products/sku/A024-B',
    'source-doc-A024-C': 'https://docs.m5stack.com/en/products/sku/A024-C',
    'source-doc-A024-D': 'https://docs.m5stack.com/en/products/sku/A024-D',
}


def fetch(entry, cache):
    key, url = entry
    record = {'id': key, 'originalUrl': url}
    try:
        with urllib.request.urlopen(url, timeout=35) as response:
            body = response.read()
            record.update(status=response.status, finalUrl=response.url,
                          mediaType=response.headers.get('Content-Type'),
                          bytes=len(body), sha256=hashlib.sha256(body).hexdigest(),
                          fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
        suffix = '.json' if key == 'store-product' else '.pdf' if key == 'manufacturer-ean' else '.html' if key.startswith('source-doc-') else '.webp' if key.startswith('old-') else '.jpg'
        target = cache / (key + suffix)
        target.write_bytes(body)
        record['cacheFile'] = target.name
        record['statusMeaning'] = 'fetched original body; not an acceptance claim'
    except urllib.error.HTTPError as error:
        body = error.read()
        record.update(status=error.code, finalUrl=error.url,
                      fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                      responseBytes=len(body), responseSha256=hashlib.sha256(body).hexdigest(),
                      statusMeaning='failed HTTP request; not a source asset')
    except Exception as error:
        record.update(status='request-failed', errorType=type(error).__name__,
                      fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--ids', nargs='+', choices=list(SOURCES), default=list(SOURCES))
    args = parser.parse_args()
    if args.report.exists():
        parser.error('Refuse to replace an existing historical request report')
    args.cache.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(lambda entry: fetch(entry, args.cache), [(key, SOURCES[key]) for key in args.ids]))
    product = next((row for row in rows if row['id'] == 'store-product'), {})
    extracted = {}
    if product.get('status') == 200:
        data = json.loads((args.cache / product['cacheFile']).read_text())['product']
        extracted = {
            'title': data['title'],
            'variants': [{key: variant.get(key) for key in ['sku', 'title', 'image_id']}
                         for variant in data['variants']],
            'regionalGallery': [{key: picture.get(key) for key in ['src', 'width', 'height', 'variant_ids']}
                                for picture in data['images'] if 'standar.' in picture.get('src', '')],
            'interpretation': 'Variant names establish regional SKU identity. Shared gallery entries have no explicit variant_ids; image filename alone is not proof of identical supplied enclosure or dimensional scale.',
        }
    report = {'schemaVersion': '1', 'scope': 'source investigation only; zero processed/new models',
              'producerSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'requests': rows, 'storeFacts': extracted,
              'notInheritedFromM012': ['54.2x54.2x12.8mm', '24g', 'MEGA328P', 'DRV8825', 'I2C0x70'],
              'unverified': ['brick dimensions', 'exact manufacturer supply model', 'regional blade attachment',
                             'XT30 submodel and local pin1', 'strain relief and cable length',
                             'mating and electrical routing', 'current rating/revision consistency']}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'report': str(args.report), 'requests': len(rows),
                      'fetched': sum(row.get('status') == 200 for row in rows)}))


if __name__ == '__main__':
    main()
