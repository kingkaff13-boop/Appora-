#!/usr/bin/env python3
"""Keluar 0 bila semua aplikasi di katalog sudah dipindai dan hasilnya biru/hijau (boleh terbit otomatis)."""
import json, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
apps = json.load(open(os.path.join(root, 'data', 'apps.json'), encoding='utf-8'))
bad = [a['id'] for a in apps if (a.get('scan') or {}).get('level') not in ('blue', 'green')]
if bad:
    print('Perlu ditinjau manual:', ', '.join(bad)); sys.exit(1)
print('Bersih, boleh terbit otomatis')
