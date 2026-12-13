// Ritim62 – Spotify hesabı entegrasyonu
// Spotify'ın resmi yolu: kullanıcının kendi Spotify geliştirici uygulamasının Client ID'si ile PKCE girişi.
// Şifre Ritim62'ye hiç girmez; giriş Spotify'ın kendi sayfasında, kullanıcının tarayıcısında yapılır.
'use strict';
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = 47863;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = [
  'user-read-private', 'user-read-email', 'playlist-read-private', 'playlist-read-collaborative',
  'user-library-read', 'user-top-read', 'user-read-recently-played'
].join(' ');

function createSpotify({ app, safeStorage, shell, getClientId, onChange }) {
  const file = () => path.join(app.getPath('userData'), 'spotify-oturum.bin');
  let tok = load();
  let pending = null; // { verifier, state, server, resolve }

  function load() {
    try {
      const raw = fs.readFileSync(file());
      return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8'));
    } catch { return null; }
  }
  function save(t) {
    tok = t;
    try {
      const txt = JSON.stringify(t);
      fs.writeFileSync(file(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8'));
    } catch (e) { console.error('Spotify oturumu kaydedilemedi', e); }
  }
  function clear() { tok = null; try { fs.unlinkSync(file()); } catch { } onChange?.(); }

  const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  async function tokenRequest(body) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString()
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error_description || d.error || `Spotify ${r.status}`);
    return d;
  }

  // ---- giriş: tarayıcıda Spotify sayfası açılır, dönüş bu bilgisayardaki 127.0.0.1:47863'e gelir
  function login() {
    const clientId = (getClientId() || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(clientId)) return Promise.reject(new Error('Geçerli bir Spotify Client ID gir (32 karakter).'));
    if (pending) { try { pending.server.close(); } catch { } pending = null; }
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    return new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
        if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
        const page = (ok, msg) => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html><meta charset="utf-8"><title>Ritim62</title><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0A12;color:#F4F4F8;font-family:Segoe UI,sans-serif"><div style="text-align:center"><div style="font-size:44px">${ok ? '✓' : '!'}</div><h2>${ok ? 'Spotify Ritim62’ye bağlandı' : 'Bağlanamadı'}</h2><p style="color:#A4A4B8">${msg}</p></div></body>`);
        };
        if (u.searchParams.get('state') !== state) { page(false, 'Güvenlik doğrulaması tutmadı, Ritim62’den tekrar dene.'); return; }
        if (u.searchParams.get('error')) { page(false, 'Spotify izni verilmedi.'); finish(new Error('Spotify izni verilmedi.')); return; }
        try {
          const d = await tokenRequest({ grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
          save({ access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in - 60) * 1000, clientId });
          page(true, 'Bu sekmeyi kapatıp Ritim62’ye dönebilirsin.');
          finish(null);
        } catch (e) { page(false, e.message); finish(e); }
      });
      const timer = setTimeout(() => finish(new Error('Süre doldu, tekrar dene.')), 5 * 60 * 1000);
      function finish(err) {
        clearTimeout(timer);
        setTimeout(() => { try { server.close(); } catch { } }, 500);
        pending = null;
        if (err) reject(err); else { onChange?.(); resolve(true); }
      }
      server.on('error', (e) => reject(new Error('Yerel bağlantı açılamadı: ' + e.message)));
      server.listen(PORT, '127.0.0.1', () => {
        pending = { server };
        const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: challenge, state, scope: SCOPES });
        shell.openExternal(`https://accounts.spotify.com/authorize?${q}`);
      });
    });
  }

  async function access() {
    if (!tok) throw new Error('Spotify bağlı değil');
    if (Date.now() > tok.exp) {
      const d = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh, client_id: tok.clientId });
      save({ ...tok, access: d.access_token, refresh: d.refresh_token || tok.refresh, exp: Date.now() + (d.expires_in - 60) * 1000 });
    }
    return tok.access;
  }
  async function api(p) {
    const r = await fetch(p.startsWith('http') ? p : `https://api.spotify.com/v1${p}`, { headers: { Authorization: `Bearer ${await access()}` } });
    if (r.status === 401) { tok.exp = 0; return api(p); }
    const txt = await r.text();
    let d = {}; try { d = JSON.parse(txt); } catch { }
    if (!r.ok) {
      const raw = d.error?.message || txt || '';
      if (r.status === 403) throw new Error('SP403|' + raw);
      throw new Error(raw || `Spotify ${r.status}`);
    }
    return d;
  }
  async function all(p, max = 300) {
    const out = []; let next = p;
    while (next && out.length < max) { const d = await api(next); out.push(...(d.items || [])); next = d.next; }
    return out;
  }

  const big = (imgs) => (imgs || []).slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
  const ms = (n) => { const s = Math.round((n || 0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const track = (t) => t && t.id && t.type === 'track' ? {
    id: t.id, type: 'sptrack', title: t.name, subtitle: (t.artists || []).map(a => a.name).join(', '),
    artist: t.artists?.[0]?.name || '', album: t.album?.name || '', duration: ms(t.duration_ms), thumb: big(t.album?.images)
  } : null;

  return {
    connected: () => !!tok,
    login, logout: clear,
    async profile() {
      const me = await api('/me');
      return { name: me.display_name || me.id, email: me.email || '', plan: me.product || '', photo: big(me.images), country: me.country || '' };
    },
    async playlists() {
      return (await all('/me/playlists?limit=50', 200)).filter(Boolean).map(p => ({
        id: p.id, type: 'spplaylist', title: p.name, subtitle: `${p.owner?.display_name || ''} · ${p.tracks?.total ?? ''} şarkı`, thumb: big(p.images)
      }));
    },
    async playlistTracks(id) {
      const items = await all(`/playlists/${id}/tracks?limit=100&fields=next,items(track(id,type,name,duration_ms,artists(name),album(name,images)))`, 500);
      return items.map(i => track(i.track)).filter(Boolean);
    },
    async liked() { return (await all('/me/tracks?limit=50', 300)).map(i => track(i.track)).filter(Boolean); },
    async top() { return (await api('/me/top/tracks?limit=50&time_range=medium_term')).items.map(track).filter(Boolean); },
    async recent() {
      const seen = new Set();
      return (await api('/me/player/recently-played?limit=50')).items.map(i => track(i.track)).filter(t => t && !seen.has(t.id) && seen.add(t.id));
    },
    REDIRECT
  };
}
module.exports = { createSpotify };
