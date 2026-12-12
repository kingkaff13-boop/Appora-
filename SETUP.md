# Panduan pasang Appora v1.3.0

Urutannya: **A** situs di GitHub, **B** Google, **C** server (Worker), **D** hubungkan. Kalau hanya mau situs tanpa login dan unggah langsung, cukup kerjakan **A**.

## A. Situs di GitHub (tanpa server)
1. Buat repo baru di GitHub (misalnya `appora`), lalu unggah semua isi folder ini.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Settings → Actions → General → Workflow permissions: Read and write permissions**, lalu simpan.
4. Buka tab **Actions** dan tunggu workflow hijau. Situsmu ada di `https://USERNAME.github.io/appora/`.
5. Opsional: tambah secret `VT_API_KEY` (kunci VirusTotal) di **Settings → Secrets and variables → Actions** untuk pemeriksaan ganda.

## B. Login Google
1. Buka console.cloud.google.com, buat project baru.
2. **APIs & Services → OAuth consent screen**: pilih External, isi nama Appora dan emailmu, simpan.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
4. Di **Authorized JavaScript origins** isi `https://USERNAME.github.io` (tanpa garis miring di akhir).
5. Salin **Client ID** (berakhiran `.apps.googleusercontent.com`).

## C. Server (Cloudflare Worker, gratis)
Siapkan token GitHub dulu: **GitHub → Settings → Developer settings → Fine-grained tokens → Generate**. Pilih hanya repo Appora, izin **Contents: Read and write** dan **Pull requests: Read and write**. Salin tokennya.

**Cara 1, lewat komputer (wrangler):**
```
cd worker
npm i -g wrangler
wrangler login
wrangler kv namespace create DB      # salin id-nya ke wrangler.toml
```
Edit `wrangler.toml`: isi `id` KV, `GITHUB_REPO` (USERNAME/appora), `SITE_ORIGIN` (https://USERNAME.github.io), dan `GOOGLE_CLIENT_ID`. Lalu:
```
wrangler secret put SESSION_SECRET   # isi teks acak panjang, contoh: openssl rand -hex 32
wrangler secret put GITHUB_TOKEN     # tempel token GitHub
wrangler deploy                      # salin alamat https://appora-api....workers.dev
```

**Cara 2, lewat HP atau dashboard Cloudflare (tanpa wrangler):**
1. dash.cloudflare.com → **Workers & Pages → Create → Worker**, beri nama `appora-api`, lalu **Edit code** dan tempel isi `worker/src/index.js`, lalu Deploy.
2. **Storage & Databases → KV → Create namespace** bernama `DB`.
3. Di Worker: **Settings → Bindings → Add → KV namespace**, variable name `DB`, pilih namespace tadi.
4. **Settings → Variables and Secrets**: tambah teks `GITHUB_REPO`, `SITE_ORIGIN`, `GOOGLE_CLIENT_ID`, dan secret `SESSION_SECRET` serta `GITHUB_TOKEN`.

## D. Hubungkan
1. Edit `config.js` di repo:
```
window.APPORA = { api: "https://appora-api.NAMAMU.workers.dev", googleClientId: "ID_GOOGLE_KAMU" };
```
2. Commit. Tunggu workflow hijau, lalu buka situs.
3. Tes: masuk dengan Google, buka **Ruang Developer → Terbitkan baru**, kirim aplikasi uji. Setelah beberapa menit (lihat tab Actions), aplikasi tampil di katalog.

## Yang perlu kamu tahu
- **Terbit otomatis** hanya untuk hasil pindai biru atau hijau. Kuning atau merah tetap jadi Pull Request di GitHub untuk kamu tinjau.
- **Batas ukuran:** file 40 MB, foto 3 MB, video 30 MB. Batas GitHub Pages: 100 MB per file, 1 GB total.
- **Statistik:** dihitung per pengunjung sekali per jam. Angkanya hampir akurat, bukan hitungan sempurna.
- **Admin:** supaya kamu bisa membalas ulasan di semua aplikasi, isi `ADMIN_UIDS` di Worker dengan uid-mu. Cara lihat uid: login, buka konsol browser, lalu jalankan `JSON.parse(localStorage.appora_user).uid`.
- **Aplikasi dari Pull Request manual** boleh menambahkan `"owner": "<uid>"` di `app.json` supaya developernya bisa membalas ulasan.
- **Masalah umum:** login gagal biasanya karena origin Google tidak persis sama dengan situsmu. Error CORS biasanya karena `SITE_ORIGIN` salah. Unggah gagal 500 biasanya karena izin token GitHub kurang.
- **Pengujian:** server sudah lulus uji otomatis (`node worker/test.mjs`) memakai Google dan GitHub palsu. Alur lengkapnya belum pernah kujalankan di akun GitHub, Google, dan Cloudflare yang asli, jadi kabari aku kalau ada langkah yang tersangkut.
