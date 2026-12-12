// Appora API (Cloudflare Worker): login Google, ulasan, statistik, dan unggah via Pull Request.
const enc = new TextEncoder(), dec = new TextDecoder();
const APPX = /\.(apk|aab|xapk|exe|msi|dmg|appimage|deb)$/i;
const FILX = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|epub|mp3|mp4|mkv|jpe?g|png|gif|webp|svg|psd|ttf|otf|json|md|rtf)$/i;
const IMG = /\.(png|jpe?g|webp)$/i, VID = /\.(mp4|webm)$/i, ID = /^[a-z0-9-]{2,40}$/;
const MB = 1048576, MAX_MAIN = 40 * MB, MAX_SHOT = 3 * MB, MAX_ICON = MB, MAX_VID = 30 * MB;

const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toB64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const cors = (env) => ({ 'Access-Control-Allow-Origin': env.SITE_ORIGIN || '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', Vary: 'Origin' });
const out = (env, data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(env) } });
const fail = (env, error, status = 400) => out(env, { error }, status);
const kget = async (env, k, d) => { const v = await env.DB.get(k); return v ? JSON.parse(v) : d; };
const kput = (env, k, v, o) => env.DB.put(k, JSON.stringify(v), o);
const today = (o = 0) => new Date(Date.now() - o * 864e5).toISOString().slice(0, 10);

async function hmac(env, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
async function signSession(env, p) { const b = b64u(enc.encode(JSON.stringify(p))); return b + '.' + await hmac(env, b); }
async function session(env, req) {
  const [b, sig] = (req.headers.get('Authorization') || '').replace(/^Bearer /, '').split('.');
  if (!b || !sig || sig !== await hmac(env, b)) return null;
  try { const p = JSON.parse(dec.decode(unb64u(b))); return p.exp > Date.now() / 1000 ? p : null; } catch { return null; }
}
async function verifyGoogle(env, cred) {
  const [h, p, s] = String(cred).split('.');
  if (!s) throw new Error('bad');
  const head = JSON.parse(dec.decode(unb64u(h))), pay = JSON.parse(dec.decode(unb64u(p)));
  const keys = (await (await fetch('https://www.googleapis.com/oauth2/v3/certs')).json()).keys;
  const jwk = keys.find((k) => k.kid === head.kid);
  if (!jwk || head.alg !== 'RS256') throw new Error('bad');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(s), enc.encode(h + '.' + p))) throw new Error('bad');
  if (pay.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(pay.iss) || pay.exp < Date.now() / 1000) throw new Error('bad');
  return pay;
}
async function uidOf(sub) { const d = await crypto.subtle.digest('SHA-256', enc.encode('appora:' + sub)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 24); }

const gh = async (env, path, o = {}) => {
  const r = await fetch('https://api.github.com/repos/' + env.GITHUB_REPO + path, { method: o.m || 'GET', headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, 'User-Agent': 'appora-api', Accept: 'application/vnd.github+json' }, body: o.b ? JSON.stringify(o.b) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !o.soft) throw new Error('github ' + r.status + ' ' + (j.message || ''));
  return { status: r.status, j };
};
async function ownerOf(env, app) {
  const k = await env.DB.get('own:' + app); if (k) return k;
  const r = await gh(env, '/contents/apps/' + app + '/app.json?ref=main', { soft: true });
  if (r.status !== 200) return null;
  try { return JSON.parse(dec.decode(unb64u(r.j.content.replace(/\n/g, '').replace(/\+/g, '-').replace(/\//g, '_')))).owner || null; } catch { return null; }
}
const canManage = async (env, me, app) => me && ((env.ADMIN_UIDS || '').split(',').includes(me.uid) || await ownerOf(env, app) === me.uid);

async function reviews(env, req, url, me) {
  const app = url.searchParams.get('app') || '';
  if (!ID.test(app)) return fail(env, 'app tidak valid');
  const list = await kget(env, 'rv:' + app, []);
  if (req.method === 'GET') return out(env, { reviews: list.map((r) => ({ id: r.id, n: r.n, s: r.s, t: r.t, d: r.d, r: r.r, mine: !!me && r.uid === me.uid })) });
  if (!me) return fail(env, 'Masuk dengan Google dulu', 401);
  let next;
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({})), s = Math.round(+b.s);
    if (!(s >= 1 && s <= 5)) return fail(env, 'Bintang 1 sampai 5');
    const old = list.find((r) => r.uid === me.uid);
    const rec = { id: old ? old.id : Date.now(), uid: me.uid, n: me.name, s, t: String(b.t || '').slice(0, 400), d: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), r: old && old.r };
    next = old ? list.map((r) => (r.uid === me.uid ? rec : r)) : [...list, rec].slice(-500);
  } else next = list.filter((r) => r.uid !== me.uid);
  await kput(env, 'rv:' + app, next);
  const sum = await kget(env, 'sum', {});
  if (next.length) sum[app] = { n: next.length, sum: next.reduce((a, r) => a + r.s, 0) }; else delete sum[app];
  await kput(env, 'sum', sum);
  return out(env, { ok: true });
}

async function event(env, req) {
  const b = await req.json().catch(() => ({})), app = b.app, k = b.k;
  if (!ID.test(app || '') || !['v', 'd'].includes(k)) return fail(env, 'tidak valid');
  const ip = req.headers.get('CF-Connecting-IP') || 'x', lk = 'ev:' + ip + ':' + app + ':' + k;
  if (await env.DB.get(lk)) return out(env, { ok: true, counted: false });
  await env.DB.put(lk, '1', { expirationTtl: 3600 });
  const st = await kget(env, 'st:' + app, { v: {}, d: {}, tv: 0, td: 0 });
  st[k][today()] = (st[k][today()] || 0) + 1; st['t' + k]++;
  for (const m of ['v', 'd']) for (const day of Object.keys(st[m])) if (day < today(30)) delete st[m][day];
  await kput(env, 'st:' + app, st);
  return out(env, { ok: true, counted: true });
}

async function stats(env, url, me) {
  const app = url.searchParams.get('app') || '';
  if (!ID.test(app)) return fail(env, 'app tidak valid');
  if (!await canManage(env, me, app)) return fail(env, 'Bukan aplikasimu', 403);
  const st = await kget(env, 'st:' + app, { v: {}, d: {}, tv: 0, td: 0 }), days = [6, 5, 4, 3, 2, 1, 0].map((i) => today(i));
  return out(env, { v: days.map((d) => st.v[d] || 0), d: days.map((d) => st.d[d] || 0), tv: st.tv, td: st.td });
}

async function reply(env, req, me) {
  const b = await req.json().catch(() => ({}));
  if (!ID.test(b.app || '')) return fail(env, 'app tidak valid');
  if (!await canManage(env, me, b.app)) return fail(env, 'Bukan aplikasimu', 403);
  const list = await kget(env, 'rv:' + b.app, []), r = list.find((x) => x.id == b.rid);
  if (!r) return fail(env, 'Ulasan tidak ditemukan', 404);
  r.r = { t: String(b.t || '').slice(0, 400), n: me.name };
  await kput(env, 'rv:' + b.app, list);
  return out(env, { ok: true });
}

async function upload(env, req, me) {
  if (+req.headers.get('Content-Length') > 90 * MB) return fail(env, 'Kiriman terlalu besar', 413);
  const fd = await req.formData().catch(() => null);
  if (!fd) return fail(env, 'Form tidak terbaca');
  let meta; try { meta = JSON.parse(fd.get('meta')); } catch { return fail(env, 'Data tidak valid'); }
  const file = fd.get('file'), kind = meta.kind, name = String(meta.name || '').trim().slice(0, 60);
  if (!name || !String(meta.cat || '').trim() || !String(meta.desc || '').trim()) return fail(env, 'Nama, kategori, dan deskripsi wajib diisi');
  if (!['app', 'file'].includes(kind)) return fail(env, 'Jenis tidak valid');
  if (!file || typeof file === 'string') return fail(env, 'File belum dipilih');
  if (kind === 'app' && FILX.test(file.name)) return fail(env, 'Ditolak: ini file biasa, bukan game atau alat. Terbitkan lewat tab File.');
  if (kind === 'file' && APPX.test(file.name)) return fail(env, 'Ditolak: ini aplikasi (APK). Terbitkan lewat tab Game & Alat.');
  if (file.size > MAX_MAIN) return fail(env, 'File maksimal 40 MB', 413);
  const shots = fd.getAll('shots').filter((x) => typeof x !== 'string'), icon = fd.get('icon'), video = fd.get('video');
  if (kind === 'app') {
    if (shots.length < 8) return fail(env, 'Screenshot minimal 8 foto (sekarang ' + shots.length + ')');
    if (shots.some((x) => x.size > MAX_SHOT)) return fail(env, 'Tiap foto maksimal 3 MB');
    if (icon && typeof icon !== 'string' && (icon.size > MAX_ICON || !IMG.test(icon.name))) return fail(env, 'Ikon tidak valid (maks 1 MB)');
    if (video && typeof video !== 'string' && (video.size > MAX_VID || !VID.test(video.name))) return fail(env, 'Video harus mp4/webm, maks 30 MB');
  }
  const slug0 = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34) || 'app';
  let id = slug0.length < 2 ? slug0 + '-app' : slug0;
  if ((await gh(env, '/contents/apps/' + id + '?ref=main', { soft: true })).status === 200) id += '-' + Math.random().toString(36).slice(2, 6);
  const safe = (n) => n.replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
  const files = [[`apps/${id}/${safe(file.name)}`, file]], app = { name, dev: me.name, kind, cat: String(meta.cat).slice(0, 30), desc: String(meta.desc).slice(0, 300), version: String(meta.version || '1.0.0').slice(0, 20), file: safe(file.name), owner: me.uid };
  if (kind === 'app') {
    app.shots = shots.map((x, i) => { const n = `shots/${i + 1}${IMG.exec(x.name) ? IMG.exec(x.name)[0] : '.jpg'}`; files.push([`apps/${id}/${n}`, x]); return n; });
    if (icon && typeof icon !== 'string') { app.icon = 'icon' + IMG.exec(icon.name)[0]; files.push([`apps/${id}/${app.icon}`, icon]); }
    if (video && typeof video !== 'string') { app.video = 'video' + VID.exec(video.name)[0]; files.push([`apps/${id}/${app.video}`, video]); }
  }
  const base = (await gh(env, '/git/ref/heads/main')).j.object.sha, tree0 = (await gh(env, '/git/commits/' + base)).j.tree.sha;
  const entries = [{ path: `apps/${id}/app.json`, mode: '100644', type: 'blob', content: JSON.stringify(app, null, 2) }];
  for (const [path, f] of files) entries.push({ path, mode: '100644', type: 'blob', sha: (await gh(env, '/git/blobs', { m: 'POST', b: { content: toB64(await f.arrayBuffer()), encoding: 'base64' } })).j.sha });
  const tree = (await gh(env, '/git/trees', { m: 'POST', b: { base_tree: tree0, tree: entries } })).j.sha;
  const commit = (await gh(env, '/git/commits', { m: 'POST', b: { message: 'Terbitkan ' + name, tree, parents: [base] } })).j.sha;
  const branch = `submit/${id}-${Date.now().toString(36)}`;
  await gh(env, '/git/refs', { m: 'POST', b: { ref: 'refs/heads/' + branch, sha: commit } });
  const pr = (await gh(env, '/pulls', { m: 'POST', b: { title: 'Terbitkan ' + name, head: branch, base: 'main', body: 'Dikirim lewat Appora oleh ' + me.name + '. Dipindai otomatis sebelum tampil.' } })).j;
  await env.DB.put('own:' + id, me.uid);
  return out(env, { ok: true, id, pr: pr.html_url });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    const url = new URL(req.url), p = url.pathname;
    try {
      if (p === '/api/summary') return out(env, { summary: await kget(env, 'sum', {}) });
      if (p === '/api/event' && req.method === 'POST') return event(env, req);
      if (p === '/api/login' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        let pay; try { pay = await verifyGoogle(env, b.credential); } catch { return fail(env, 'Login Google tidak valid', 401); }
        const user = { uid: await uidOf(pay.sub), name: String(pay.name || 'Pengguna').slice(0, 40), picture: pay.picture || '' };
        return out(env, { token: await signSession(env, { uid: user.uid, name: user.name, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }), user });
      }
      const me = await session(env, req);
      if (p === '/api/reviews') return reviews(env, req, url, me);
      if (!me) return fail(env, 'Masuk dengan Google dulu', 401);
      if (p === '/api/stats') return stats(env, url, me);
      if (p === '/api/reply' && req.method === 'POST') return reply(env, req, me);
      if (p === '/api/upload' && req.method === 'POST') return upload(env, req, me);
      return fail(env, 'Tidak ditemukan', 404);
    } catch (e) { return fail(env, 'Kesalahan server', 500); }
  },
};
