#!/usr/bin/env python3
"""Pindai isi apps/<id>/ dengan ClamAV (dan VirusTotal bila VT_API_KEY ada).
Hasil ditulis ke scan/<id>.json lalu dibaca oleh build_catalog.py."""
import datetime, hashlib, json, os, subprocess, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPS, OUT = os.path.join(ROOT, 'apps'), os.path.join(ROOT, 'scan')
os.makedirs(OUT, exist_ok=True)

def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()

def clam(folder):
    r = subprocess.run(['clamscan', '-r', '--no-summary', folder], capture_output=True, text=True)
    hits = []
    for line in r.stdout.splitlines():
        if line.endswith(' FOUND'):
            path, sig = line[:-6].rsplit(': ', 1)
            hits.append({'n': sig, 'sev': 'ClamAV · ' + os.path.relpath(path, folder)})
    return hits, r.returncode in (0, 1)  # 0 bersih, 1 ada temuan, selain itu error

def virustotal(digest, key):
    req = urllib.request.Request('https://www.virustotal.com/api/v3/files/' + digest, headers={'x-apikey': key})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)['data']['attributes']['last_analysis_stats']
    except urllib.error.HTTPError as e:
        return {'unknown': True} if e.code == 404 else None
    except Exception:
        return None

version = subprocess.run(['clamscan', '--version'], capture_output=True, text=True).stdout.strip()
key = os.environ.get('VT_API_KEY')
for name in sorted(os.listdir(APPS)):
    folder = os.path.join(APPS, name)
    if name.startswith('_') or not os.path.isdir(folder):
        continue
    hits, ok = clam(folder)
    res = {'threats': hits, 'ok': ok, 'at': datetime.date.today().isoformat(), 'by': version}
    try:
        meta = json.load(open(os.path.join(folder, 'app.json'), encoding='utf-8'))
        main = os.path.join(folder, meta['file'])
        if key and os.path.isfile(main):
            stats = virustotal(sha256(main), key)
            if stats and not stats.get('unknown'):
                res['vt'] = stats
                res['by'] += ' + VirusTotal'
    except Exception:
        pass
    json.dump(res, open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print(name, 'temuan:', len(hits), 'ok' if ok else 'GAGAL DIPINDAI')
