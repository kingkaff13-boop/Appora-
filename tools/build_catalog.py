#!/usr/bin/env python3
"""Periksa aturan Appora dan bangun data/apps.json dari apps/*/app.json."""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPS, SCAN = os.path.join(ROOT, 'apps'), os.path.join(ROOT, 'scan')
APPX = re.compile(r'\.(apk|aab|xapk|exe|msi|dmg|appimage|deb)$', re.I)
FILX = re.compile(r'\.(pdf|docx?|xlsx?|pptx?|txt|csv|epub|mp3|mp4|mkv|jpe?g|png|gif|webp|svg|psd|ttf|otf|json|md|rtf)$', re.I)
IMG, VID = re.compile(r'\.(png|jpe?g|webp)$', re.I), re.compile(r'\.(mp4|webm)$', re.I)
MAX_MB = 95  # batas GitHub 100 MB per file

def level(sc):
    if not sc or not sc.get('ok'):
        return None  # belum/ gagal dipindai -> cincin abu-abu
    vt = sc.get('vt') or {}
    mal, sus = vt.get('malicious', 0), vt.get('suspicious', 0)
    if sc['threats'] or mal >= 5: return 'red'
    if mal >= 1: return 'yellow'
    if sus >= 1: return 'green'
    return 'blue'

errs, out = [], []
for name in sorted(os.listdir(APPS)):
    d = os.path.join(APPS, name)
    if name.startswith('_') or not os.path.isdir(d):
        continue
    def err(msg): errs.append('%s: %s' % (name, msg))
    if not re.fullmatch(r'[a-z0-9-]{2,40}', name):
        err('nama folder harus huruf kecil/angka/strip (2-40 karakter)'); continue
    try:
        m = json.load(open(os.path.join(d, 'app.json'), encoding='utf-8'))
    except Exception as e:
        err('app.json tidak terbaca (%s)' % e); continue
    miss = [k for k in ('name', 'dev', 'kind', 'cat', 'desc', 'file') if not str(m.get(k, '')).strip()]
    if miss: err('kolom wajib kosong: ' + ', '.join(miss)); continue
    kind, f = m['kind'], m['file']
    if kind not in ('app', 'file'): err('kind harus "app" atau "file"'); continue
    path = os.path.join(d, f)
    if not os.path.isfile(path): err('file %s tidak ada' % f); continue
    if kind == 'app' and FILX.search(f): err('ini file biasa, bukan aplikasi. Ubah kind menjadi "file"'); continue
    if kind == 'file' and APPX.search(f): err('ini aplikasi (APK/installer). Ubah kind menjadi "app"'); continue
    mb = os.path.getsize(path) / 1048576
    if mb > MAX_MB: err('file %.1f MB, maksimal %d MB' % (mb, MAX_MB)); continue
    rec = {'id': name, 'name': m['name'], 'dev': m['dev'], 'kind': kind, 'cat': m['cat'], 'desc': m['desc'],
           'ver': m.get('version', ''), 'file': f, 'mb': round(mb, 2)}
    if m.get('owner'): rec['owner'] = m['owner']
    if kind == 'app':
        shots = m.get('shots', [])
        bad = [x for x in shots if not (IMG.search(x) and os.path.isfile(os.path.join(d, x)))]
        if bad: err('screenshot tidak valid/tidak ada: ' + ', '.join(bad)); continue
        if len(shots) < 8: err('screenshot minimal 8 foto (sekarang %d)' % len(shots)); continue
        rec['shots'] = shots
        for key, rx in (('icon', IMG), ('video', VID)):
            v = m.get(key)
            if v:
                if not (rx.search(v) and os.path.isfile(os.path.join(d, v))): err('%s tidak valid: %s' % (key, v)); break
                rec[key] = v
        else:
            pass
        if any(e.startswith(name + ':') for e in errs): continue
    sp = os.path.join(SCAN, name + '.json')
    if os.path.isfile(sp):
        sc = json.load(open(sp, encoding='utf-8'))
        lv = level(sc)
        if lv:
            threats = list(sc['threats'])
            vt = sc.get('vt') or {}
            if vt.get('malicious'): threats.append({'n': '%d mesin antivirus menandai berbahaya' % vt['malicious'], 'sev': 'VirusTotal'})
            if vt.get('suspicious'): threats.append({'n': '%d mesin menandai mencurigakan' % vt['suspicious'], 'sev': 'VirusTotal'})
            rec['scan'] = {'level': lv, 'threats': threats, 'at': sc['at'], 'by': sc['by']}
    out.append(rec)

if errs:
    print('Ditolak:\n - ' + '\n - '.join(errs)); sys.exit(1)
os.makedirs(os.path.join(ROOT, 'data'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'data', 'apps.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('%d aplikasi masuk katalog' % len(out))
