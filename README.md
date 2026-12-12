# Appora v1.3.0

Katalog game, alat, dan file yang berjalan dari GitHub Pages. Setiap aplikasi dipindai virus otomatis, dan tombol **Instal** mengunduh langsung dari alamat Appora sendiri, bukan dari halaman GitHub.

## Pasang
1. Buat repo GitHub dan unggah isi folder ini.
2. **Settings → Pages → Source: GitHub Actions**.
3. Push ke `main`. Workflow `Pindai dan terbitkan Appora` memindai, memeriksa aturan, lalu menerbitkan situs.
4. Opsional: tambahkan secret `VT_API_KEY` (VirusTotal) di **Settings → Secrets → Actions** untuk pemeriksaan ganda.

Tes lokal: `python tools/build_catalog.py` lalu `python -m http.server`.

## Menerbitkan aplikasi atau file
Buat folder `apps/nama-aplikasi/` (huruf kecil, angka, strip) lewat Pull Request. Lihat `apps/_contoh/app.json`.

- `kind: "app"`: game, alat, atau aplikasi (APK). Wajib minimal 8 foto di `shots`. `icon` dan `video` (satu saja, tampil paling awal) opsional.
- `kind: "file"`: dokumen, gambar, audio, video, dan file biasa.
- Salah jenis ditolak oleh workflow: file biasa di `app`, atau APK di `file`.
- Ukuran (MB) dihitung otomatis dari file. Maksimal 95 MB per file.

## Pemindai dan cincin keamanan
`tools/scan.py` menjalankan ClamAV pada folder aplikasi (dan VirusTotal bila ada kunci), lalu `tools/build_catalog.py` menentukan warna:

| Warna | Syarat |
|---|---|
| Biru, Aman | Tidak ada temuan |
| Hijau, Lumayan aman | VirusTotal menandai mencurigakan |
| Kuning, Berisiko | 1 sampai 4 mesin VirusTotal menandai berbahaya |
| Merah, Hati-hati | ClamAV menemukan ancaman, atau 5 mesin atau lebih menandai berbahaya |
| Abu-abu | Belum atau gagal dipindai |

"Aman" berarti tidak ada deteksi saat dipindai, bukan jaminan mutlak. Pindai ulang otomatis tiap Senin.

## Fitur server (opsional)
Tanpa server, Appora tetap jalan: ulasan dan statistik tersimpan per perangkat dan developer menerbitkan lewat Pull Request. Dengan server kecil di `worker/` (Cloudflare Worker gratis), Appora mendapat:
- Login Google sungguhan.
- Ulasan, rating, dan statistik yang sama untuk semua pengguna, plus balasan developer.
- Unggah langsung dari browser di Ruang Developer. Kiriman jadi Pull Request, dipindai, lalu terbit otomatis kalau bersih (biru atau hijau). Yang kuning atau merah menunggu ditinjau manual.

Panduan lengkap: **SETUP.md**.
