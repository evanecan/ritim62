// Ritim62 – YouTube Music için masaüstü oynatıcı (ana süreç)
// Hazırlayan: CANER62
'use strict';

const {
  app, BrowserWindow, WebContentsView, ipcMain, Tray, Menu, nativeImage,
  globalShortcut, session, shell, screen, safeStorage, clipboard
} = require('electron');
const path = require('path');
const fs = require('fs');

const YTM_URL = 'https://music.youtube.com/';
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const ICON = path.join(__dirname, '..', 'build', 'icon.png');

app.setAppUserModelId('com.caner62.ritim62');
if (!app.requestSingleInstanceLock()) { app.quit(); }

// ---------------------------------------------------------------- ayarlar
const DEFAULTS = {
  eq: { enabled: true, preset: 'Rock', gains: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5] },
  spatial: true,
  normalize: true,
  backgroundPlay: true,
  tray: true,
  miniOnTop: true,
  globalShortcuts: true,
  startWithWindows: false,
  volume: 80,
  mode: 'video',
  spotifyClientId: '',
  autoUpdate: true
};
const settingsFile = () => path.join(app.getPath('userData'), 'ayarlar.json');
let settings = { ...DEFAULTS };
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error(e); }
}

// ---------------------------------------------------------------- pencereler
let win = null;        // ana pencere (Ahenk arayüzü)
let ytm = null;        // YouTube Music görünümü (çalma + video)
let mini = null;       // mini oynatıcı
let tray = null;
let quitting = false;
let loginMode = false;
let lastVideoRect = null;
let overlayOpen = false;   // arayüzde açılır pencere varken YouTube Music katmanı gizli kalır
let lastState = {};

function createMain() {
  const wa = screen.getPrimaryDisplay().workArea;
  const W = Math.min(1440, Math.round(wa.width * 0.94)), H = Math.min(900, Math.round(wa.height * 0.94));
  win = new BrowserWindow({
    width: W, height: H, x: wa.x + Math.round((wa.width - W) / 2), y: wa.y + Math.round((wa.height - H) / 2),
    minWidth: Math.min(960, wa.width), minHeight: Math.min(600, wa.height),
    backgroundColor: '#06060B',
    title: 'Ritim62',
    icon: ICON,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#06060B', symbolColor: '#C9C9D6', height: 36 },
    show: !process.argv.includes('--hidden'),
    webPreferences: {
      preload: path.join(__dirname, 'preload-ui.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // metin kutularında sağ tık menüsü
  win.webContents.on('context-menu', (_e, p) => {
    if (!p.isEditable && !p.selectionText) return;
    Menu.buildFromTemplate([
      { label: 'Kes', role: 'cut', enabled: p.isEditable && !!p.selectionText },
      { label: 'Kopyala', role: 'copy', enabled: !!p.selectionText },
      { label: 'Yapıştır', role: 'paste', enabled: p.isEditable },
      { type: 'separator' },
      { label: 'Tümünü seç', role: 'selectAll' }
    ]).popup({ window: win });
  });

  // YouTube Music, ayrı bir oturumda ve tam bir Chrome gibi görünerek açılır
  const ses = session.fromPartition('persist:ytmusic');
  ses.setUserAgent(CHROME_UA);
  ytm = new WebContentsView({
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, 'preload-ytm.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required'
    }
  });
  ytm.setBackgroundColor('#000000');
  win.contentView.addChildView(ytm);
  ytm.setVisible(false);
  ytm.webContents.setUserAgent(CHROME_UA);
  ytm.webContents.loadURL(YTM_URL);

  // Google girişi ve YouTube Music dışındaki bağlantılar
  ytm.webContents.setWindowOpenHandler(({ url }) => {
    if (/accounts\.google\.com|music\.youtube\.com/.test(url)) { ytm.webContents.loadURL(url); }
    else { shell.openExternal(url); }
    return { action: 'deny' };
  });
  ytm.webContents.on('did-navigate', async (_e, url) => {
    if (url.startsWith(YTM_URL)) { await refreshAuth(); }
  });
  ytm.webContents.on('dom-ready', () => {
    ytmEval(KEEPALIVE_JS);
    sendYtm('eq', eqPayload());
    sendYtm('volume', settings.volume);
    sendYtm('mode', settings.mode);
    sendYtm('embed', !loginMode);
  });

  win.on('resize', () => win.webContents.send('ui:relayout'));
  // ana pencere geri gelince / büyütülünce mini oynatıcı kendiliğinden kapanır
  const closeMiniAuto = () => { if (mini && !mini.isDestroyed()) mini.close(); };
  win.on('restore', closeMiniAuto);
  win.on('maximize', closeMiniAuto);
  win.on('show', closeMiniAuto);
  // küçültülünce ana pencere gizlenir, sağ altta mini oynatıcı açılır
  win.on('minimize', (e) => {
    if (quitting) return;
    e.preventDefault?.();
    win.hide();
    createMini();
  });
  win.on('close', (e) => {
    if (!quitting && settings.backgroundPlay) {
      e.preventDefault();
      win.hide();
      if (tray) tray.displayBalloon?.({ title: 'Ritim62', content: 'Müzik arka planda çalmaya devam ediyor.' });
    }
  });
  win.on('closed', () => { win = null; });
}

function createMini() {
  if (mini && !mini.isDestroyed()) { mini.show(); mini.focus(); return; }
  const wa = screen.getPrimaryDisplay().workArea;
  mini = new BrowserWindow({
    width: 400, height: 180, x: wa.x + wa.width - 420, y: wa.y + wa.height - 200,
    frame: false, resizable: false, alwaysOnTop: settings.miniOnTop, skipTaskbar: false,
    backgroundColor: '#14121E', title: 'Ritim62 Mini', icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: true, sandbox: false }
  });
  mini.loadFile(path.join(__dirname, 'renderer', 'mini.html'));
  mini.on('closed', () => { mini = null; });
}

function toggleMini() {
  if (mini && !mini.isDestroyed()) { showMain(); }
  else { createMini(); if (win && win.isVisible()) win.hide(); }
}

function showMain() {
  if (!win) createMain();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (mini && !mini.isDestroyed()) mini.close();
}

// ---------------------------------------------------------------- video yerleşimi
function placeYtm() {
  if (!win || !ytm) return;
  if (loginMode) {
    const [w, h] = win.getContentSize();
    ytm.setBounds({ x: 0, y: 56, width: w, height: Math.max(0, h - 56) });
    ytm.setVisible(true);
    return;
  }
  const r = lastVideoRect;
  if (!overlayOpen && r && r.width > 20 && r.height > 20) {
    ytm.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
    ytm.setVisible(true);
  } else {
    ytm.setVisible(false);
  }
}

// ---------------------------------------------------------------- YouTube Music ile konuşma
function sendYtm(cmd, arg) {
  if (ytm && !ytm.webContents.isDestroyed()) ytm.webContents.send('ytm:cmd', { cmd, arg });
}
function broadcast(channel, data) {
  for (const w of [win, mini]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}
function eqPayload() {
  return { enabled: settings.eq.enabled, gains: settings.eq.gains, spatial: settings.spatial, normalize: settings.normalize };
}

ipcMain.on('ytm:levels', (_e, lv) => broadcast('player:levels', lv));
let likeAskedFor = '';
async function refreshLikeFor(title) {
  try {
    const vid = await currentVideoId();
    if (!vid || title !== (lastState?.title || '')) return;
    const st = await likeStatusOf(vid);
    if (st == null || title !== (lastState?.title || '')) return;
    likedOverride.set(title, st);
    broadcast('player:state', { ...lastState, liked: st });
  } catch (e) { }
}
ipcMain.on('ytm:state', (_e, st) => {
  if (st.paused || !st.title) { if (!pausedSince) pausedSince = Date.now(); } else pausedSince = 0;
  if (st.title && st.title !== likeAskedFor && ytLoggedIn) { likeAskedFor = st.title; setTimeout(() => refreshLikeFor(st.title), 800); }
  if (st.title && likedOverride.has(st.title)) st.liked = likedOverride.get(st.title);
  lastState = st;
  broadcast('player:state', st);
  updateTray();
});

async function playItem({ videoId, playlistId }) {
  if (!videoId && !playlistId) return;
  const js = `(() => {
    const v = ${JSON.stringify(videoId || null)}, l = ${JSON.stringify(playlistId || null)};
    const we = {}; if (v) we.videoId = v; if (l) we.playlistId = l;
    const app = document.querySelector('ytmusic-app');
    if (!app) return false;
    try { app.dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { watchEndpoint: we } } })); return true; }
    catch (e) { return false; }
  })()`;
  let ok = false;
  try { ok = await ytm.webContents.executeJavaScript(js, true); } catch { ok = false; }
  setTimeout(async () => {
    let url = '';
    try { url = ytm.webContents.getURL(); } catch { }
    const target = videoId ? `v=${videoId}` : `list=${playlistId}`;
    if (!ok || !url.includes(target)) {
      const q = new URLSearchParams(); if (videoId) q.set('v', videoId); if (playlistId) q.set('list', playlistId);
      ytm.webContents.loadURL(`${YTM_URL}watch?${q.toString()}`);
    }
  }, 2500);
}

// ---------------------------------------------------------------- YouTube.js (veri)
let yt = null;
let ytLoggedIn = false;
let InnertubeCls = null;

async function cookieString() {
  const ses = session.fromPartition('persist:ytmusic');
  const list = await ses.cookies.get({ domain: '.youtube.com' });
  return list.map(c => `${c.name}=${c.value}`).join('; ');
}
// ---- Google oturumu: cihaz koduyla giriş (google.com/device), jetonlar şifreli saklanır
const tokenFile = () => path.join(app.getPath('userData'), 'google-oturum.bin');
function loadTokens() {
  try {
    const raw = fs.readFileSync(tokenFile());
    const txt = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
    return JSON.parse(txt);
  } catch { return null; }
}
function saveTokens(t) {
  try {
    const txt = JSON.stringify(t);
    fs.writeFileSync(tokenFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8'));
  } catch (e) { console.error('Oturum kaydedilemedi', e); }
}
function clearTokens() { try { fs.unlinkSync(tokenFile()); } catch { } }

async function newClient(local = true) {
  if (!InnertubeCls) InnertubeCls = (await import('youtubei.js')).Innertube;
  const c = await InnertubeCls.create({ lang: 'tr', location: 'TR', retrieve_player: false, generate_session_locally: local });
  c.session.on('update-credentials', ({ credentials }) => credentials && saveTokens(credentials));
  return c;
}
// Öneriler, arama, albüm ve listeler oturumsuz istemciyle alınır (Google, TV oturumunu YouTube Music isteklerinde reddediyor)
let anon = null;
async function getAnon(reset) {
  if (!anon || reset) anon = await newClient(!reset);
  return anon;
}
async function withAnon(fn) {
  try { return await fn(await getAnon()); }
  catch (e) { console.warn('Tekrar deneniyor', e?.message); return await fn(await getAnon(true)); }
}
let authMode = 'none';      // 'cookie' (tarayıcı oturumu) | 'device' (cihaz kodu) | 'none'
let authAt = 0;
async function refreshAuth(force) {
  if (force) accountCache = null;
  // tarayıcı oturumu: çerezler zamanla yenilendiği için istemci 20 dakikada bir tazelenir
  if (yt && authMode === 'cookie' && Date.now() - authAt > 20 * 60 * 1000) force = true;
  try {
    if (!yt || force) {
      if (!InnertubeCls) InnertubeCls = (await import('youtubei.js')).Innertube;
      const cookie = await cookieString();
      let c = null, logged = false, mode = 'none';
      if (/(^|; )SAPISID=/.test(cookie)) {
        c = await InnertubeCls.create({ cookie, lang: 'tr', location: 'TR', retrieve_player: false, generate_session_locally: true });
        logged = !!c.session.logged_in; mode = logged ? 'cookie' : 'none';
      }
      if (!logged) {
        c = await newClient();
        const tokens = loadTokens();
        if (tokens) {
          try { await c.session.signIn(tokens); logged = !!c.session.logged_in; mode = logged ? 'device' : 'none'; }
          catch (e) { console.error('Kayıtlı oturum açılamadı', e); }
        }
      }
      yt = c; authAt = Date.now();
      const changed = logged !== ytLoggedIn || mode !== authMode;
      ytLoggedIn = logged; authMode = mode;
      if (changed || force) broadcast('auth:changed', { loggedIn: logged, mode });
    }
  } catch (e) { console.error('YouTube.js hazırlanamadı', e); }
  return yt;
}
// Oturum açık ve tarayıcı oturumuysa kişisel istemciyi, değilse oturumsuz istemciyi kullan
async function withUser(fn) {
  const c = await refreshAuth();
  if (authMode === 'cookie' && c) { try { return await fn(c); } catch (e) { console.warn('Kişisel istek başarısız, oturumsuz deneniyor', e?.message); } }
  return withAnon(fn);
}

// ---- tarayıcı oturumuyla bağlanma: kullanıcının kendi Chrome'undan kopyaladığı çerez satırı
function parseCookieText(txt) {
  let t = String(txt || '').trim();
  const m = t.match(/(?:^|\n|-H\s+['"]|\^?")cookie\s*:\s*([^\n'"^]+)/i) || t.match(/\s-b\s+['"]([^'"]+)['"]/);
  if (m) t = m[1];
  t = t.replace(/^cookie\s*:\s*/i, '').replace(/[\r\n]+/g, ' ').trim();
  return t.split(/;\s*/).map(p => { const i = p.indexOf('='); return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : null; })
    .filter(x => x && /^[\w.\-]+$/.test(x[0]));
}
async function connectWithCookie(txt) {
  const pairs = parseCookieText(txt);
  if (!pairs.find(([n]) => n === 'SAPISID')) return { ok: false, message: 'Yapıştırılan metinde oturum bilgisi (SAPISID) bulunamadı. “cookie” satırının değerinin tamamını kopyaladığından emin ol.' };
  const ses = session.fromPartition('persist:ytmusic');
  const exp = Math.floor(Date.now() / 1000) + 400 * 24 * 3600;
  for (const [name, value] of pairs) {
    const host = name.startsWith('__Host-');
    try {
      await ses.cookies.set({
        url: 'https://music.youtube.com/', ...(host ? {} : { domain: '.youtube.com' }), path: '/', name, value,
        secure: true, httpOnly: /^(SID|HSID|SSID|LOGIN_INFO|__Secure-\dPSID\w*)$/.test(name),
        sameSite: name.startsWith('__Secure-3P') ? 'no_restriction' : 'unspecified', expirationDate: exp
      });
    } catch (e) { console.warn('Çerez yazılamadı', name, e?.message); }
  }
  await ses.cookies.flushStore();
  await refreshAuth(true);
  if (authMode !== 'cookie') return { ok: false, message: 'Oturum doğrulanamadı. Chrome’da music.youtube.com’da giriş yapmış olduğundan emin olup yeni bir cookie satırı kopyala.' };
  ytm.webContents.loadURL(YTM_URL);
  win?.webContents.send('ui:reload');
  return { ok: true, account: await accountInfo(true) };
}
ipcMain.handle('auth:cookie', (_e, txt) => connectWithCookie(txt));

// ---- Chrome eklentisiyle bağlanma: eklenti, kullanıcı düğmeye basınca oturumu yerel olarak buraya gönderir.
// Yalnızca 127.0.0.1'de dinler, yalnızca Chrome eklentisinden gelen ve bağlanma penceresi açıkken (10 dk) gelen isteği kabul eder.
const http = require('http');
let pairUntil = 0;
function extensionDir() {
  const dst = path.join(app.getPath('userData'), 'chrome-eklentisi');
  const src = app.isPackaged ? path.join(process.resourcesPath, 'chrome-eklentisi') : path.join(__dirname, '..', 'extension');
  try {
    fs.mkdirSync(dst, { recursive: true });
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  } catch (e) { console.error('Eklenti kopyalanamadı', e); }
  return dst;
}
function startPairServer() {
  const srv = http.createServer((req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
    const origin = String(req.headers.origin || '');
    if (req.method !== 'POST' || req.url !== '/ritim62/baglan') return send(404, { ok: false });
    if (!origin.startsWith('chrome-extension://')) return send(403, { ok: false, message: 'Yalnızca Ritim62 Bağlayıcı eklentisi bağlanabilir.' });
    if (Date.now() > pairUntil) return send(403, { ok: false, message: 'Ritim62’de Ayarlar → Giriş yap → “Chrome eklentisiyle bağlan” penceresini açıp tekrar dene.' });
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 200000) req.destroy(); });
    req.on('end', async () => {
      try {
        const { cookie } = JSON.parse(body || '{}');
        const r = await connectWithCookie(cookie);
        if (r.ok) { pairUntil = 0; win?.webContents.send('login:status', { step: 'done', account: r.account }); showMain(); }
        send(r.ok ? 200 : 400, { ok: r.ok, message: r.message, name: r.account?.name, email: r.account?.email });
      } catch (e) { send(500, { ok: false, message: 'Bağlanırken hata oluştu.' }); }
    });
  });
  srv.on('error', (e) => console.error('Eşleştirme sunucusu açılamadı', e?.message));
  srv.listen(47862, '127.0.0.1');
}
ipcMain.handle('ext:prepare', () => { pairUntil = Date.now() + 10 * 60 * 1000; return extensionDir(); });
ipcMain.on('ext:stop', () => { pairUntil = 0; });
ipcMain.on('ext:openFolder', () => shell.openPath(extensionDir()));
ipcMain.on('ext:copyPath', () => clipboard.writeText(extensionDir()));
ipcMain.on('app:openYtm', () => shell.openExternal('https://music.youtube.com/'));
ipcMain.on('app:openUrl', (_e, u) => {
  const ok = ['https://developer.spotify.com/dashboard', 'https://github.com/evanecan/ritim62', 'https://github.com/new'];
  if (ok.some(x => String(u).startsWith(x))) shell.openExternal(String(u));
});
ipcMain.handle('clipboard:write', (_e, t) => { clipboard.writeText(String(t || '')); return true; });

// ---- hangi hesapla girildiği (ad, e-posta, fotoğraf)
let accountCache = null;
async function accountInfo(force) {
  if (!ytLoggedIn || !yt) return { loggedIn: false };
  if (accountCache && !force) return accountCache;
  const out = { loggedIn: true, mode: authMode, name: '', email: '', handle: '', photo: '' };
  try {
    let info = null;
    try { info = await yt.account.getInfo(); } catch { info = null; }
    if (!info || !info.contents) { try { const list = await yt.account.getInfo(true); info = { contents: list, page: list }; } catch { } }
    if (!info) throw new Error('hesap listesi yok');
    const raw = JSON.stringify(info.page || info.contents || {});
    const items = [];
    const walk = (n) => { if (!n || typeof n !== 'object') return; if (n.account_name) items.push(n); for (const k of Object.keys(n)) { const v = n[k]; if (v && typeof v === 'object') walk(v); } };
    walk(info.contents);
    const it = items.find(x => x.is_selected) || items[0];
    if (it) {
      out.name = T(it.account_name);
      out.handle = T(it.channel_handle);
      const by = T(it.account_byline);
      if (/@.+\./.test(by)) out.email = by;
      out.photo = bestThumb({ thumbnail: it.account_photo });
    }
    if (!out.email) { const m = raw.match(/[\w.+-]+@[\w-]+\.[\w.-]+/); if (m) out.email = m[0]; }
  } catch (e) { console.warn('Hesap bilgisi alınamadı', e?.message); out.error = true; }
  accountCache = out;
  return out;
}
ipcMain.handle('account:get', (_e, force) => accountInfo(force));

let loginBusy = false;
async function startDeviceLogin() {
  if (loginBusy) return;
  loginBusy = true;
  const send = (d) => win?.webContents.send('login:status', d);
  try {
    const c = await newClient();
    c.session.on('auth-pending', (d) => send({ step: 'code', code: d.user_code, url: d.verification_url, expiresIn: d.expires_in }));
    c.session.on('auth-error', (err) => send({ step: 'error', message: err?.message || String(err) }));
    c.session.on('auth', ({ credentials }) => { if (credentials) saveTokens(credentials); });
    send({ step: 'wait' });
    await c.session.signIn();
    yt = c; ytLoggedIn = true; accountCache = null;
    send({ step: 'done' });
    broadcast('auth:changed', { loggedIn: true });
    win?.webContents.send('ui:reload');
  } catch (e) {
    send({ step: 'error', message: e?.message || String(e) });
  } finally { loginBusy = false; }
}

const T = (x) => (x == null ? '' : (typeof x === 'string' ? x : (x.toString ? x.toString() : String(x))));
function bestThumb(item) {
  let arr = null;
  if (Array.isArray(item?.thumbnail)) arr = item.thumbnail;
  else if (item?.thumbnail?.contents) arr = item.thumbnail.contents;
  else if (Array.isArray(item?.thumbnails)) arr = item.thumbnails;
  else if (item?.thumbnail?.thumbnails) arr = item.thumbnail.thumbnails;
  if (!arr || !arr.length) return '';
  const best = [...arr].sort((a, b) => (b.width || 0) - (a.width || 0))[0];
  let url = best?.url || '';
  url = url.replace(/=w\d+-h\d+/, '=w544-h544');
  return url.startsWith('//') ? 'https:' + url : url;
}
let moodColors = {};
function norm(item) {
  if (!item) return null;
  const p = item.endpoint?.payload || {};
  if (item.button_text !== undefined && p.browseId) {
    return { id: p.params || p.browseId, type: 'mood', title: T(item.button_text), subtitle: '', thumb: '',
      browseId: p.browseId, params: p.params || '', color: moodColors[p.params] || '' };
  }
  const type = item.item_type || (p.videoId ? 'song' : p.playlistId ? 'playlist' : p.browseId ? 'browse' : 'unknown');
  const id = item.id || p.videoId || p.browseId || p.playlistId || '';
  if (!id) return null;
  const artists = (item.artists || item.authors || []).map(a => a.name).filter(Boolean).join(', ');
  const subtitle = artists || T(item.subtitle) || item.author?.name || '';
  return {
    id, type,
    title: T(item.title) || T(item.name) || '',
    subtitle,
    album: item.album?.name || '',
    duration: item.duration?.text || '',
    thumb: bestThumb(item),
    videoId: (type === 'song' || type === 'video' || type === 'non_music_track') ? (p.videoId || id) : (p.videoId || null),
    playlistId: p.playlistId || (type === 'playlist' ? id.replace(/^VL/, '') : null),
    browseId: p.browseId || null
  };
}
function itemsOf(section) {
  const c = section?.contents || section?.items || [];
  return (Array.isArray(c) ? c : [...c]).map(norm).filter(Boolean);
}
function shelves(sections) {
  return (sections || []).map(s => ({
    title: T(s.header?.title) || T(s.title) || '',
    items: itemsOf(s)
  })).filter(s => s.items.length);
}

ipcMain.handle('yt:home', async () => {
  const feed = await withUser(c => c.music.getHomeFeed());
  return { loggedIn: true, shelves: shelves(feed.sections) };
});
// ---- ruh hâlleri ve türler: YouTube Music'in ham "browse" sayfaları
async function browseParsed(c, browseId, params) {
  const r = await c.actions.execute('/browse', { browseId, ...(params ? { params } : {}), client: 'YTMUSIC' });
  const raw = r.data || {};
  // kutucuk renkleri ham yanıttan alınır
  (function w(o) {
    if (!o || typeof o !== 'object') return;
    const b = o.musicNavigationButtonRenderer;
    if (b) {
      const pr = b.clickCommand?.browseEndpoint?.params, col = b.solid?.leftStripeColor;
      if (pr && col != null) moodColors[pr] = '#' + ((col >>> 0) & 0xFFFFFF).toString(16).padStart(6, '0');
    }
    for (const k in o) { const v = o[k]; if (v && typeof v === 'object') w(v); }
  })(raw);
  const { Parser } = await import('youtubei.js');
  return Parser.parseResponse(raw);
}
function parsedShelves(parsed) {
  const memo = parsed?.contents_memo;
  if (!memo) return [];
  const sl = (memo.get('SectionList') || [])[0];
  const secs = sl?.contents ? [...sl.contents] : [];
  const out = [];
  const take = (g) => {
    const items = [...(g?.items || g?.contents || [])].map(norm).filter(Boolean);
    if (items.length) out.push({ title: T(g.header?.title) || T(g.title) || '', items });
  };
  if (secs.length) secs.forEach(take);
  else for (const t of ['Grid', 'MusicCarouselShelf', 'MusicShelf', 'MusicPlaylistShelf']) (memo.get(t) || []).forEach(take);
  return out;
}
ipcMain.handle('yt:moods', async () => withAnon(async c => ({ shelves: parsedShelves(await browseParsed(c, 'FEmusic_moods_and_genres')) })));
ipcMain.handle('yt:explore', async () => {
  const ex = await withAnon(c => c.music.getExplore());
  let moods = [];
  try { moods = await withAnon(async c => parsedShelves(await browseParsed(c, 'FEmusic_moods_and_genres'))); } catch (e) { console.warn('Ruh hâlleri alınamadı', e?.message); }
  const sec = shelves(ex.sections);
  return { shelves: [...sec.slice(0, 1), ...moods, ...sec.slice(1)] };
});
ipcMain.handle('yt:library', async () => {
  const c = await refreshAuth();
  if (!ytLoggedIn) return { loggedIn: false, items: [] };
  try {
    let lib = await c.music.getLibrary();
    const items = [];
    for (const sec of lib.contents || []) items.push(...itemsOf(sec));
    // kitaplık sayfalar hâlinde gelir: hepsini al (en fazla 20 sayfa)
    for (let n = 0; n < 20 && lib && lib.has_continuation; n++) {
      try {
        lib = await lib.getContinuation();
        const before = items.length;
        const secs = Array.isArray(lib.contents) ? lib.contents : (lib.contents ? [lib.contents] : []);
        for (const sec of secs) items.push(...itemsOf(sec));
        if (items.length === before) break;
      } catch (e) { console.warn('Kitaplık devamı alınamadı', e?.message); break; }
    }
    dlog('KITAPLIK', { adet: items.length });
    return { loggedIn: true, items };
  } catch (e) {
    console.warn('Kitaplık alınamadı', e?.message);
    return { loggedIn: true, items: [], needCookie: authMode !== 'cookie', error: authMode === 'cookie' ? 'Kitaplık şu an alınamadı. Bağlantıyı yenilemek için Ayarlar’dan tarayıcı oturumuyla yeniden bağlan.' : 'Cihaz koduyla girişte Google kitaplığa erişim vermiyor. Kitaplığın için tarayıcı oturumuyla bağlan.' };
  }
});
// Arama: genel sonuçlar + YouTube Music'teki gibi uzun şarkı ve video listeleri (devam sayfalarıyla)
async function searchList(c, q, type, max) {
  let s = await c.music.search(q, { type });
  const items = [];
  const add = (secs) => { for (const sec of secs || []) items.push(...itemsOf(sec)); };
  add(Array.isArray(s.contents) ? s.contents : [s.contents]);
  for (let n = 0; n < 3 && items.length < max && s && s.has_continuation; n++) {
    try { s = await s.getContinuation(); add(s.contents ? [s.contents] : []); } catch (e) { break; }
  }
  return items.slice(0, max);
}
ipcMain.handle('yt:search', async (_e, q) => {
  const [gen, songs, videos] = await Promise.allSettled([
    withAnon(c => c.music.search(q)),
    withAnon(c => searchList(c, q, 'song', 50)),
    withAnon(c => searchList(c, q, 'video', 30)),
  ]);
  return {
    shelves: gen.status === 'fulfilled' ? shelves(gen.value.contents) : [],
    songs: songs.status === 'fulfilled' ? songs.value : [],
    videos: videos.status === 'fulfilled' ? videos.value : [],
  };
});
ipcMain.handle('yt:page', async (_e, it) => withUser(c => pageOf(c, it)));
async function pageOf(c, it) {
  if (it.type === 'mood') {
    const sh = parsedShelves(await browseParsed(c, it.browseId, it.params));
    return { title: it.title, subtitle: 'Ruh hâli ve tür', thumb: '', color: it.color, shelves: sh };
  }
  const id = it.browseId || it.id;
  if (it.type === 'album' || /^MPRE/.test(id)) {
    const al = await c.music.getAlbum(id);
    const list = al.url ? new URL(al.url).searchParams.get('list') : null;
    return {
      title: T(al.header?.title), subtitle: T(al.header?.subtitle) || T(al.header?.strapline_text_one),
      thumb: bestThumb(al.header) || it.thumb, playlistId: list,
      tracks: itemsOf(al).map(t => ({ ...t, thumb: t.thumb || it.thumb, playlistId: list }))
    };
  }
  if (it.type === 'artist' || /^UC/.test(id)) {
    const ar = await c.music.getArtist(id);
    return { title: T(ar.header?.title), subtitle: 'Sanatçı', thumb: bestThumb(ar.header) || it.thumb, shelves: shelves(ar.sections) };
  }
  const pid = (it.playlistId || id).replace(/^VL/, '');
  const pl = await c.music.getPlaylist(pid);
  return {
    title: T(pl.header?.title), subtitle: T(pl.header?.subtitle) || T(pl.header?.second_subtitle),
    thumb: bestThumb(pl.header) || it.thumb, playlistId: pid,
    tracks: (pl.items || []).map(norm).filter(Boolean).map(t => ({ ...t, playlistId: pid }))
  };
}

// ---------------------------------------------------------------- otomatik güncelleme (GitHub Releases)
// Yeni sürüm github.com/evanecan/ritim62 üzerinde yayınlanınca uygulama indirir ve sorar.
let updStatus = { state: 'idle' };
let updater = null;
function setUpd(st) { updStatus = { ...st, at: Date.now() }; broadcast('update:status', updStatus); }
function setupUpdater() {
  if (!app.isPackaged) return;
  try {
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('checking-for-update', () => setUpd({ state: 'checking' }));
    updater.on('update-available', (i) => setUpd({ state: 'downloading', version: i.version, percent: 0 }));
    updater.on('update-not-available', () => setUpd({ state: 'latest' }));
    updater.on('download-progress', (p) => setUpd({ state: 'downloading', version: updStatus.version, percent: Math.round(p.percent || 0) }));
    updater.on('update-downloaded', (i) => {
      setUpd({ state: 'ready', version: i.version, auto: !!settings.autoUpdate });
      if (settings.autoUpdate) startAutoInstall(i.version);
      else if (tray) tray.displayBalloon?.({ title: 'Ritim62', content: `Yeni sürüm ${i.version} hazır. Ayarlar’dan yeniden başlatıp kurabilirsin.` });
    });
    updater.on('error', (e) => {
      const m = String(e?.message || e);
      setUpd({ state: 'error', message: /404|Not Found|Cannot find/i.test(m) ? 'GitHub’da henüz yayınlanmış bir sürüm yok (github.com/evanecan/ritim62).' : 'Güncelleme denetlenemedi: ' + m.split('\n')[0].slice(0, 160) });
    });
  } catch (e) { console.error('Güncelleyici kurulamadı', e); updater = null; }
}
// İndirilen güncellemeyi kendiliğinden kur: müzik çalmıyorsa hemen (10 sn uyarıyla),
// çalıyorsa müzik en az 30 sn duraklatılınca; uygulama kapanırken de kurulur (autoInstallOnAppQuit).
let pausedSince = Date.now(), autoTimer = null, autoNotified = false;
function isIdle() {
  const st = lastState || {};
  if (!st.title) return true;
  return !!st.paused && pausedSince && Date.now() - pausedSince > 30000;
}
function startAutoInstall(version) {
  clearInterval(autoTimer);
  autoNotified = false;
  autoTimer = setInterval(() => {
    if (!updater || updStatus.state !== 'ready' || !settings.autoUpdate) { clearInterval(autoTimer); return; }
    if (!isIdle()) {
      if (!autoNotified) { autoNotified = true; broadcast('ui:toast', `Ritim62 ${version} indirildi; müzik durduğunda kendiliğinden kurulacak.`); }
      return;
    }
    clearInterval(autoTimer);
    broadcast('ui:toast', `Ritim62 ${version} kuruluyor… Uygulama birkaç saniye içinde yeniden açılacak.`);
    setUpd({ ...updStatus, state: 'installing' });
    setTimeout(() => {
      if (!isIdle()) { setUpd({ ...updStatus, state: 'ready' }); startAutoInstall(version); return; }   // bu arada çalmaya başladıysa bekle
      dlog('GUNCELLEME-OTOMATIK', version);
      quitting = true; updater.quitAndInstall(true, true);
    }, 10000);
  }, 5000);
}
function checkUpdates() {
  if (!updater) { setUpd({ state: 'dev', message: 'Güncelleme denetimi yalnızca kurulu uygulamada çalışır.' }); return; }
  updater.checkForUpdates().catch(() => {});
}
ipcMain.handle('update:get', () => ({ ...updStatus, current: app.getVersion() }));
ipcMain.on('update:check', () => checkUpdates());
ipcMain.on('update:install', () => { if (updater && updStatus.state === 'ready') { quitting = true; updater.quitAndInstall(true, true); } });

// ---------------------------------------------------------------- Spotify
const { createSpotify } = require('./spotify');
let sp = null;
function spotify() {
  if (!sp) sp = createSpotify({ app, safeStorage, shell, getClientId: () => settings.spotifyClientId, onChange: () => broadcast('sp:changed', { connected: sp.connected() }) });
  return sp;
}
// Spotify şarkıları YouTube Music'te bulunup sırayla çalınır
const spQ = { tracks: [], i: -1, active: false, cache: new Map() };
async function resolveVideo(t) {
  if (spQ.cache.has(t.id)) return spQ.cache.get(t.id);
  const q = `${t.title} ${t.artist}`.trim();
  let vid = null;
  try {
    const r = await withAnon(c => c.music.search(q, { type: 'song' }));
    for (const sh of shelves(r.contents)) { const hit = sh.items.find(x => x.videoId); if (hit) { vid = hit.videoId; break; } }
  } catch (e) { console.warn('YouTube Music’te bulunamadı', q, e?.message); }
  spQ.cache.set(t.id, vid);
  return vid;
}
async function playSp(i) {
  if (i < 0 || i >= spQ.tracks.length) { spQ.active = false; broadcast('sp:queue', { active: false }); return; }
  spQ.i = i; spQ.active = true;
  const t = spQ.tracks[i];
  broadcast('sp:queue', { active: true, index: i, id: t.id, title: t.title });
  const vid = await resolveVideo(t);
  if (!vid) return playSp(i + 1);            // bulunamayanı atla
  await playItem({ videoId: vid });
  const n = spQ.tracks[i + 1]; if (n) resolveVideo(n);   // sonrakini önceden bul
}
ipcMain.on('ytm:ended', () => { if (spQ.active) playSp(spQ.i + 1); });
ipcMain.handle('sp:status', async () => {
  const s = spotify();
  const out = { clientId: settings.spotifyClientId || '', connected: s.connected(), redirect: s.REDIRECT, queue: spQ.active ? { index: spQ.i, id: spQ.tracks[spQ.i]?.id } : null };
  if (out.connected) { try { out.profile = await s.profile(); } catch (e) { out.error = e.message; } }
  return out;
});
ipcMain.handle('sp:login', async (_e, clientId) => {
  if (clientId !== undefined) { settings.spotifyClientId = String(clientId).trim(); saveSettings(); }
  try { await spotify().login(); showMain(); return { ok: true }; }
  catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle('sp:logout', () => { spotify().logout(); spQ.active = false; return true; });
ipcMain.handle('sp:list', async (_e, { kind, id }) => {
  const s = spotify();
  if (kind === 'playlists') return s.playlists();
  if (kind === 'playlist') return s.playlistTracks(id);
  if (kind === 'liked') return s.liked();
  if (kind === 'top') return s.top();
  if (kind === 'recent') return s.recent();
  return [];
});
ipcMain.handle('sp:play', async (_e, { tracks, index }) => {
  spQ.tracks = (tracks || []).slice(0, 500); spQ.i = -1;
  await playSp(Math.max(0, index | 0));
});

// ---------------------------------------------------------------- arayüz komutları
ipcMain.handle('player:play', async (_e, it) => {
  spQ.active = false; broadcast('sp:queue', { active: false });
  dlog('CAL-ISTEK', { type: it.type, title: it.title, videoId: it.videoId, playlistId: it.playlistId, browseId: it.browseId, id: it.id });
  let target = { videoId: it.videoId || null, playlistId: it.playlistId || null };
  // yalnızca sayfa kimliği olan öğeler (albüm, single, sanatçı, bazı listeler): ilk şarkıyı bul
  if (!target.videoId && !target.playlistId) {
    try {
      const pg = await withUser(c => pageOf(c, it));
      let first = (pg.tracks || []).find(t => t.videoId);
      if (!first && pg.shelves) for (const sh of pg.shelves) { first = (sh.items || []).find(t => t.videoId && (t.type === 'song' || t.type === 'video')); if (first) break; }
      target = { videoId: first?.videoId || null, playlistId: pg.playlistId || first?.playlistId || null };
      dlog('CAL-COZUMLENDI', target);
    } catch (e) { dlog('CAL-COZUMLENEMEDI', String(e?.message || e)); }
    if (!target.videoId && !target.playlistId) { broadcast('ui:toast', `“${it.title || 'Bu öğe'}” çalınamadı: içinde çalınacak şarkı bulunamadı.`); return; }
  }
  await playItem(target);
  watchPlayback(target, it.title, it.subtitle);
});
// Oynatılamayan kayıt yerine aynı şarkının çalınabilen sürümü (ad + sanatçıyla YouTube Music araması)
const altTried = new Set();
async function playAlternative(target, title, subtitle, seq) {
  if (!title || seq !== watchSeq || altTried.has(target.videoId)) return false;
  altTried.add(target.videoId);
  const clean = (x) => String(x || '').toLocaleLowerCase('tr').replace(/\(.*?\)|\[.*?\]|official.*|video|lyrics?|klip|\|.*$/gi, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const artist = String(subtitle || '').split('•').map(x => x.trim()).filter(x => x && !/^(Oynatıldı|Şarkı|Video|Single|Albüm|\d)/i.test(x))[0] || '';
  const q = (String(title).replace(/\|.*$/, '').trim() + ' ' + artist).trim();
  try {
    const r = await withAnon(c => c.music.search(q, { type: 'song' }));
    const cands = [];
    for (const sec of r.contents || []) cands.push(...itemsOf(sec));
    const want = clean(title).split(' ').slice(0, 3).join(' ');
    const pick = cands.find(c => c.videoId && c.videoId !== target.videoId && clean(c.title).includes(want)) || cands.find(c => c.videoId && c.videoId !== target.videoId);
    dlog('CAL-ALTERNATIF', { q, want, pick: pick && { videoId: pick.videoId, title: pick.title, subtitle: pick.subtitle } });
    if (!pick || seq !== watchSeq) return false;
    await playItem({ videoId: pick.videoId });
    broadcast('ui:toast', `“${title}” bu kayıttan oynatılamadı; aynı şarkının çalınabilen sürümü açıldı.`);
    return true;
  } catch (e) { dlog('CAL-ALTERNATIF-HATA', String(e?.message || e)); return false; }
}
// Şarkı birkaç saniye içinde başlamazsa sebebini bul ve bildir
let watchSeq = 0;
function watchPlayback(target, title, subtitle) {
  const seq = ++watchSeq;
  setTimeout(async () => {
    if (seq !== watchSeq) return;
    const info = await ytmEval(`(() => {
      const api = ${PLAYER_JS};
      let st = null, vid = null; try { st = api && api.getPlayerState && api.getPlayerState(); vid = api && api.getVideoData && api.getVideoData().video_id; } catch (e) {}
      const errEl = document.querySelector('ytmusic-player .error, ytmusic-player #error, yt-playability-error-supported-renderers, ytmusic-player-error-renderer, .ytp-error');
      const err = errEl ? (errEl.innerText || '').trim().slice(0, 300) : '';
      const v = document.querySelector('video');
      return { url: location.href, st, vid, err, t: v ? v.currentTime : null, paused: v ? v.paused : null, ready: v ? v.readyState : null };
    })()`);
    dlog('CAL-DURUM', { target, title, info });
    if (!info) return;
    const playing = info.vid && (!target.videoId || info.vid === target.videoId) && info.t > 0.2;
    if (playing) return;
    // YouTube Music hedefi oynatamayıp listede başka şarkıya geçtiyse: aynı şarkının çalınabilen sürümünü bul
    if (target.videoId && info.vid && info.vid !== target.videoId && /[?&]v=/.test(info.url || '')) {
      if (await playAlternative(target, title, subtitle, seq)) return;
    }
    if (info.err) { if (!(await playAlternative(target, title, subtitle, seq))) broadcast('ui:toast', `“${title || 'Şarkı'}” çalınamadı: ${info.err.split('\n')[0]}`); }
    else if (seq === watchSeq && target.videoId && info.vid !== target.videoId) {
      // sayfa hedefe gitmediyse doğrudan adrese git ve bir kez daha bak
      const q = new URLSearchParams(); q.set('v', target.videoId); if (target.playlistId) q.set('list', target.playlistId);
      dlog('CAL-YENIDEN', q.toString());
      ytm.webContents.loadURL(`${YTM_URL}watch?${q.toString()}`);
      setTimeout(async () => {
        if (seq !== watchSeq) return;
        const i2 = await ytmEval(`(() => { const api = ${PLAYER_JS}; let vid = null; try { vid = api.getVideoData().video_id } catch (e) {} const v = document.querySelector('video'); const e = document.querySelector('yt-playability-error-supported-renderers, ytmusic-player .error, .ytp-error'); return { vid, t: v ? v.currentTime : null, err: e ? (e.innerText || '').trim().slice(0, 300) : '' }; })()`);
        dlog('CAL-DURUM-2', i2);
        if (!i2 || !(i2.t > 0.2) || (i2.vid && i2.vid !== target.videoId)) {
          if (await playAlternative(target, title, subtitle, seq)) return;
          broadcast('ui:toast', `“${title || 'Şarkı'}” çalınamadı${i2 && i2.err ? ': ' + i2.err.split('\n')[0] : '. YouTube Music bu içeriği şu an oynatmıyor olabilir.'}`);
        }
      }, 7000);
    }
  }, 5000);
}
// ---- YouTube Music sayfasının kendi oynatıcısına doğrudan komut (gizli düğmelere tıklamaktan daha güvenilir)
function ytmEval(js) {
  if (!ytm || ytm.webContents.isDestroyed()) return Promise.resolve(null);
  return ytm.webContents.executeJavaScript(js, true).catch(() => null);
}
// ---- tanılama günlüğü: userData\ritim62-tani.log (taşınabilir sürümde exe'nin yanına da)
function dlog(...a) {
  try {
    const line = new Date().toISOString() + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ').slice(0, 6000) + '\n';
    const files = [path.join(app.getPath('userData'), 'ritim62-tani.log')];
    if (process.env.PORTABLE_EXECUTABLE_DIR) files.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'ritim62-tani.log'));
    for (const f of files) { try { if (fs.existsSync(f) && fs.statSync(f).size > 2e6) fs.writeFileSync(f, ''); fs.appendFileSync(f, line); } catch (e) {} }
  } catch (e) {}
}
// YouTube Music sayfasının kendi oturumuyla (hesap/kanal seçimi dahil) istek gönderir — sayfanın yaptığının aynısı
async function ytmApi(endpoint, body) {
  const js = `(async () => {
    try {
      const cfg = (k) => (window.ytcfg && ytcfg.get) ? ytcfg.get(k) : undefined;
      const ctx = cfg('INNERTUBE_CONTEXT'), key = cfg('INNERTUBE_API_KEY');
      if (!ctx) return { ok: false, status: 0, error: 'NOCFG' };
      if (!cfg('LOGGED_IN')) return { ok: false, status: 0, error: 'NOTLOGGED' };
      const m = document.cookie.match(/(?:^|; )(?:__Secure-3PAPISID|SAPISID)=([^;]+)/);
      const headers = { 'Content-Type': 'application/json', 'X-Origin': location.origin, 'X-Goog-AuthUser': String(cfg('SESSION_INDEX') || 0),
        'X-Youtube-Client-Name': String(cfg('INNERTUBE_CONTEXT_CLIENT_NAME') || 67), 'X-Youtube-Client-Version': String(cfg('INNERTUBE_CLIENT_VERSION') || '') };
      if (cfg('DELEGATED_SESSION_ID')) headers['X-Goog-PageId'] = cfg('DELEGATED_SESSION_ID');
      if (cfg('VISITOR_DATA')) headers['X-Goog-Visitor-Id'] = cfg('VISITOR_DATA');
      if (m) {
        const ts = Math.floor(Date.now() / 1000);
        const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(ts + ' ' + m[1] + ' ' + location.origin));
        const h = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
        headers['Authorization'] = 'SAPISIDHASH ' + ts + '_' + h;
      }
      const r = await fetch('/youtubei/v1/' + ${JSON.stringify(endpoint)} + '?prettyPrint=false' + (key ? '&key=' + key : ''), {
        method: 'POST', credentials: 'include', headers, body: JSON.stringify({ context: ctx, ...${JSON.stringify(body)} }) });
      const txt = await r.text(); let data = null; try { data = JSON.parse(txt); } catch (e) {}
      let err = null;
      if (!r.ok) {
        const e = data && data.error || {};
        const fv = [];
        (e.details || []).forEach(d => (d.fieldViolations || []).forEach(v => fv.push((v.field || '') + ': ' + (v.description || ''))));
        err = (e.message || txt.slice(0, 200)) + (fv.length ? ' [' + fv.join('; ') + ']' : '');
      }
      return { ok: r.ok, status: r.status, data, error: err, raw: r.ok ? null : txt.slice(0, 3000) };
    } catch (e) { return { ok: false, status: 0, error: String(e && e.message || e) } }
  })()`;
  const res = await ytmEval(js);
  if (!res) return { ok: false, status: 0, error: 'NOPAGE' };
  dlog('YTM', endpoint, res.ok ? 'OK ' + res.status : 'HATA ' + res.status, JSON.stringify(body).slice(0, 1500), res.ok ? (endpoint === 'next' ? '' : JSON.stringify(res.data || {}).slice(0, 800)) : (res.raw || res.error));
  if (!res.ok) console.warn('YTM isteği başarısız', endpoint, res.status, res.error);
  return res;
}
const PLAYER_JS = `(() => {
  const bar = document.querySelector('ytmusic-player-bar');
  const api = (bar && bar.playerApi) || document.querySelector('ytmusic-player')?.playerApi || document.getElementById('movie_player');
  return api;
})()`;
function playerCall(method, fallbackSel) {
  return ytmEval(`(() => {
    const api = ${PLAYER_JS};
    try { if (api && typeof api.${method} === 'function') { api.${method}(); return 'api'; } } catch (e) {}
    const b = document.querySelector('${fallbackSel}');
    if (b) { b.click(); return 'click'; }
    return 'none';
  })()`);
}
function queuePlay(i) {
  return ytmEval(`(() => {
    const it = document.querySelectorAll('ytmusic-player-queue ytmusic-player-queue-item')[${Number(i) | 0}];
    if (!it) return false;
    const t = it.querySelector('ytmusic-play-button-renderer') || it.querySelector('.song-info') || it;
    t.click(); return true;
  })()`);
}
// sıradaki listesi: kapaklar sayfa verisinden alınır (gizli sayfada resimler hiç yüklenmiyordu)
let lastQueueSig = '';
async function pollQueue() {
  const q = await ytmEval(`(() => {
    const txt = (o) => (o && (o.runs || []).map(r => r.text).join('')) || (o && o.simpleText) || '';
    return Array.from(document.querySelectorAll('ytmusic-player-queue ytmusic-player-queue-item')).slice(0, 60).map((q, i) => {
      const d = q.data || (q.__data && q.__data.data) || {};
      const vid = d.videoId || '';
      const th = ((d.thumbnail && d.thumbnail.thumbnails) || []).slice(-1)[0];
      const img = q.querySelector('img');
      const src = img && img.src && !img.src.startsWith('data:') ? img.src : '';
      return {
        i, videoId: vid,
        title: txt(d.title) || (q.querySelector('.song-title') || {}).textContent?.trim() || '',
        artist: txt(d.shortBylineText) || txt(d.longBylineText) || (q.querySelector('.byline') || {}).textContent?.trim() || '',
        duration: txt(d.lengthText) || (q.querySelector('.duration') || {}).textContent?.trim() || '',
        thumb: (th && th.url) || src || (vid ? 'https://i.ytimg.com/vi/' + vid + '/mqdefault.jpg' : ''),
        current: q.hasAttribute('selected') || !!d.selected
      };
    });
  })()`);
  if (!Array.isArray(q)) return;
  const sig = q.map(x => x.title + (x.current ? '*' : '') + x.thumb.length).join('|');
  if (sig !== lastQueueSig) { lastQueueSig = sig; broadcast('player:queue', q); }
}
setInterval(pollQueue, 1500);

// sayfa gizliyken (pencere küçük, video alanı kapalı) YouTube Music durmasın; "Dinlemeye devam?" sorusu otomatik onaylansın
const KEEPALIVE_JS = `(() => {
  if (window.__ritimKeep) return; window.__ritimKeep = true;
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  } catch (e) {}
  const stop = (e) => e.stopImmediatePropagation();
  document.addEventListener('visibilitychange', stop, true);
  window.addEventListener('visibilitychange', stop, true);
  setInterval(() => {
    const r = document.querySelector('ytmusic-you-there-renderer');
    if (!r) return;
    const dlg = r.closest('tp-yt-paper-dialog');
    const open = dlg ? (getComputedStyle(dlg).display !== 'none' && dlg.getAttribute('aria-hidden') !== 'true') : r.offsetParent !== null;
    if (!open) return;
    const b = r.querySelector('button, yt-button-renderer, .yt-spec-button-shape-next');
    if (b) b.click();
    const v = document.querySelector('video');
    if (v && v.paused) setTimeout(() => v.play().catch(() => {}), 400);
  }, 1500);
})()`;

// ---- beğenme: hesaba doğrudan (YouTube API), olmazsa YouTube Music'teki düğmeye tıklanır
const likedOverride = new Map();   // şarkı adı → beğeni durumu (sayfa düğmesi hemen güncellenmediği için)
async function currentVideoId() {
  return ytmEval(`(() => {
    const api = ${PLAYER_JS};
    try { const d = api && api.getVideoData && api.getVideoData(); if (d && d.video_id) return d.video_id; } catch (e) {}
    try { return new URL(location.href).searchParams.get('v'); } catch (e) { return null; }
  })()`);
}
// sayfadaki beğen düğmesinin görünümünü de güncelle (sayfa kendi kendine yenilemiyor)
function syncLikeButton(want) {
  ytmEval(`(() => { const h = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer'); if (h) h.setAttribute('like-status', ${want ? "'LIKE'" : "'INDIFFERENT'"}); })()`);
}
// Bir şarkının beğeni durumu (YouTube Music'in "next" cevabındaki beğen düğmesinden)
async function likeStatusOf(vid) {
  const r = await ytmApi('next', { videoId: vid, isAudioOnly: true });
  if (!r.ok || !r.data) return null;
  let found = null;
  (function w(o) {
    if (found !== null || !o || typeof o !== 'object') return;
    const lb = o.likeButtonRenderer;
    if (lb && lb.likeStatus && (!lb.target || !lb.target.videoId || lb.target.videoId === vid)) { found = lb.likeStatus === 'LIKE'; return; }
    for (const k in o) w(o[k]);
  })(r.data);
  return found;
}
async function toggleLike() {
  const title = lastState?.title || '';
  if (!title) return { ok: false, message: 'Şu an çalan bir şarkı yok.' };
  const now = likedOverride.has(title) ? likedOverride.get(title) : !!lastState.liked;
  const want = !now;
  const vid = await currentVideoId();
  const c = await refreshAuth();
  if (vid) {
    // 1) sayfanın kendi oturumu (doğru hesap/kanal)
    const r = await ytmApi(want ? 'like/like' : 'like/removelike', { target: { videoId: vid } });
    dlog('BEGEN', { vid, want, ok: r.ok, status: r.status });
    if (r.ok) {
      likedOverride.set(title, want);
      broadcast('player:state', { ...lastState, liked: want });
      syncLikeButton(want);
      plMark(vid, 'LM', want);
      return { ok: true, liked: want };
    }
    // 2) yedek: uygulamanın istemcisi
    if (ytLoggedIn && c && r.error === 'NOCFG') {
      try {
        if (want) await c.interact.like(vid); else await c.interact.removeRating(vid);
        likedOverride.set(title, want);
        broadcast('player:state', { ...lastState, liked: want });
        return { ok: true, liked: want };
      } catch (e) { console.warn('Hesapla beğenilemedi, düğme deneniyor', e?.message); }
    }
    if (r.error === 'NOTLOGGED') return { ok: false, message: 'YouTube Music sayfasında oturum açık görünmüyor. Ayarlar’dan hesabını yeniden bağla.' };
  }
  const r = await ytmEval(`(() => {
    const host = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer') || document.querySelector('ytmusic-like-button-renderer');
    if (!host) return 'none';
    const b = host.querySelector('#button-shape-like button, yt-button-shape#button-shape-like button, .like, button[aria-pressed]');
    if (!b) return 'none';
    b.click(); return 'click';
  })()`);
  if (r === 'click' && ytLoggedIn) { likedOverride.set(title, want); broadcast('player:state', { ...lastState, liked: want }); return { ok: true, liked: want }; }
  return { ok: false, message: ytLoggedIn ? 'Beğeni kaydedilemedi, birazdan tekrar dene.' : 'Beğenmek için önce YouTube Music hesabını bağla (Ayarlar → Giriş yap).' };
}
ipcMain.handle('player:like', () => toggleLike());
const bigThumb = (u) => String(u || '').replace(/=w\d+-h\d+[^&?#]*/, '=w600-h600-l90-rj').replace(/\/(default|mqdefault|sddefault)\.jpg/, '/hqdefault.jpg');
ipcMain.handle('yt:track', async (_e, it) => {
  const vid = it.videoId;
  const out = { videoId: vid, title: it.title, subtitle: it.subtitle, thumb: bigThumb(it.thumb), type: it.type };
  const [nx, rel, ly, like] = await Promise.allSettled([
    withUser(c => c.music.getUpNext(vid)),
    withUser(c => c.music.getRelated(vid)),
    withUser(c => c.music.getLyrics(vid)),
    ytLoggedIn ? likeStatusOf(vid) : Promise.resolve(null),
  ]);
  if (nx.status === 'fulfilled' && nx.value) {
    const panel = nx.value;
    const vids = (panel.contents || []).filter(x => x && x.video_id);
    const self = vids.find(x => x.video_id === vid) || vids.find(x => x.selected) || vids[0];
    const thumbOf = (x) => { const t = x?.thumbnail?.contents || x?.thumbnail || []; const a = Array.isArray(t) ? t : []; return a.length ? a[a.length - 1].url : ''; };
    if (self) {
      out.title = T(self.title) || out.title;
      out.artists = (self.artists || []).map(a => ({ name: a.name, id: a.channel_id })).filter(a => a.name);
      if (!out.artists.length && self.author) out.artists = [{ name: self.author }];
      if (self.album) out.album = { name: self.album.name, id: self.album.id, year: /^\d{4}$/.test(self.album.year || '') ? self.album.year : '' };
      out.duration = self.duration?.text || '';
      if (!out.thumb) out.thumb = bigThumb(thumbOf(self));
    }
    out.playlistId = panel.playlist_id || null;
    out.queue = vids.filter(x => x !== self).slice(0, 30).map(x => ({
      type: 'song', videoId: x.video_id, title: T(x.title), subtitle: x.author || (x.artists || []).map(a => a.name).join(', '),
      album: x.album?.name || '', duration: x.duration?.text || '', thumb: thumbOf(x), playlistId: panel.playlist_id || null,
    }));
  } else dlog('PARCA-SIRA-HATA', String(nx.reason?.message || nx.reason));
  if (rel.status === 'fulfilled' && rel.value) {
    try { out.related = shelves(rel.value.contents || []); } catch (e) { }
  }
  if (ly.status === 'fulfilled' && ly.value) out.lyrics = { text: T(ly.value.description), source: T(ly.value.footer) };
  if (like.status === 'fulfilled') out.liked = like.value;
  return out;
});
ipcMain.handle('yt:likeId', async (_e, { videoId, want }) => {
  const r = await ytmApi(want ? 'like/like' : 'like/removelike', { target: { videoId } });
  if (!r.ok) return { ok: false, message: r.error === 'NOTLOGGED' ? 'Beğenmek için YouTube Music hesabını bağla.' : 'Beğeni kaydedilemedi, birazdan tekrar dene.' };
  plMark(videoId, 'LM', want);
  const cur = await currentVideoId();
  if (cur === videoId && lastState?.title) { likedOverride.set(lastState.title, want); broadcast('player:state', { ...lastState, liked: want }); syncLikeButton(want); }
  return { ok: true, liked: want };
});

// ---- çalma listesine ekleme (YouTube Music'in kendi "Listeye kaydet" penceresiyle aynı uç noktalar)
function plText(t) { return (t?.runs || []).map(r => r.text).join('') || t?.simpleText || ''; }
function plThumb(o) { const th = o?.thumbnail?.thumbnails || o?.thumbnails || []; return th.length ? th[th.length - 1].url : ''; }
async function userClient() {
  const c = await refreshAuth();
  if (!ytLoggedIn || !c) throw new Error('NOAUTH');
  return c;
}
async function videoIdOr(vid) { return vid || await currentVideoId(); }
ipcMain.handle('diag:read', () => { try { const f = path.join(app.getPath('userData'), 'ritim62-tani.log'); const t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; return t.split('\n').slice(-300).join('\n'); } catch (e) { return ''; } });
ipcMain.handle('diag:open', () => { const f = path.join(app.getPath('userData'), 'ritim62-tani.log'); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); shell.showItemInFolder(f); return f; });
// videoId → Ritim62'den eklendiği listeler (YouTube bu pencerede üyelik bilgisi göndermiyor), diske kaydedilir
const plFile = () => path.join(app.getPath('userData'), 'liste-uyelik.json');
const plAdded = new Map();
let plLoaded = false;
function plLoad() { if (plLoaded) return; plLoaded = true; try { const o = JSON.parse(fs.readFileSync(plFile(), 'utf8')); for (const k in o) plAdded.set(k, new Set(o[k])); } catch (e) {} }
function plMark(videoId, playlistId, on) {
  plLoad();
  const set = plAdded.get(videoId) || new Set(); if (on) set.add(playlistId); else set.delete(playlistId);
  if (set.size) plAdded.set(videoId, set); else plAdded.delete(videoId);
  try { const o = {}; for (const [k, v] of plAdded) o[k] = [...v]; fs.writeFileSync(plFile(), JSON.stringify(o)); } catch (e) {}
}
ipcMain.handle('pl:list', async (_e, vid) => {
  try {
    const v = await videoIdOr(vid);
    if (!v) return { ok: false, message: 'Şu an çalan bir şarkı yok.' };
    let r = await ytmApi('playlist/get_add_to_playlist', { videoIds: [v] });
    if (!r.ok) {
      if (r.error === 'NOTLOGGED') throw new Error('NOAUTH');
      const c = await userClient();
      r = await c.actions.execute('/playlist/get_add_to_playlist', { videoIds: [v], client: 'YTMUSIC' });
    }
    const out = [];
    (function w(o) {
      if (!o || typeof o !== 'object') return;
      const p = o.playlistAddToOptionRenderer;
      if (p && p.playlistId) {
        if (!out.length) dlog('LISTE-SECENEGI', JSON.stringify(p).slice(0, 3000));
        const ep = (x) => x?.playlistEditEndpoint || x?.addToPlaylistServiceEndpoint?.playlistEditEndpoint || null;
        const addEp = ep(p.addToPlaylistServiceEndpoint) || ep(p.addToPlaylistCommand) || ep(p.addToPlaylistEndpoint);
        const remEp = ep(p.removeFromPlaylistServiceEndpoint) || ep(p.removeFromPlaylistCommand) || ep(p.removeFromPlaylistEndpoint);
        const liked = p.addToPlaylistServiceEndpoint?.likeEndpoint?.status || p.likeEndpoint?.status;
        const has = p.containsSelectedVideos === 'ALL' || p.containsSelectedVideos === 'SOME' || (p.playlistId === 'LM' && liked === 'LIKE') || (plLoad(), (plAdded.get(v) || new Set()).has(p.playlistId));
        dlog('LISTE-UYELIK', { id: p.playlistId, contains: p.containsSelectedVideos, liked, keys: Object.keys(p).join(',') });
        out.push({ id: p.playlistId, title: plText(p.title), has, thumb: plThumb(p.thumbnail), addEp, remEp });
        return;
      }
      for (const k in o) w(o[k]);
    })(r.data);
    return { ok: true, videoId: v, playlists: out };
  } catch (e) {
    if (e.message === 'NOAUTH') return { ok: false, needLogin: true, message: 'Çalma listelerine eklemek için YouTube Music hesabını bağla.' };
    console.warn('Çalma listeleri alınamadı', e?.message);
    return { ok: false, message: authMode === 'cookie' ? 'Çalma listelerin şu an alınamadı, birazdan tekrar dene.' : 'Cihaz koduyla girişte Google çalma listelerine erişim vermiyor. Ayarlar’dan tarayıcı oturumuyla bağlan.' };
  }
});
// Yedek: YouTube Music sayfasının kendi "Çalma listesine kaydet" menüsünü kullanır (yalnızca çalan şarkı)
async function uiSaveToPlaylist(title) {
  const js = `(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const wait = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(120); } return null; };
    const want = ${JSON.stringify(String(title || ''))}.trim().toLocaleLowerCase('tr');
    const bar = document.querySelector('ytmusic-player-bar');
    const menuBtn = bar && (bar.querySelector('.middle-controls-buttons ytmusic-menu-renderer #button, ytmusic-menu-renderer yt-button-shape button, ytmusic-menu-renderer #button'));
    if (!menuBtn) return 'menü-yok';
    menuBtn.click();
    const item = await wait(() => [...document.querySelectorAll('ytmusic-menu-popup-renderer ytmusic-menu-navigation-item-renderer, tp-yt-iron-dropdown ytmusic-menu-navigation-item-renderer')]
      .find(el => { const d = el.data || el.__data?.data; return d && d.navigationEndpoint && d.navigationEndpoint.addToPlaylistEndpoint; }));
    if (!item) { document.body.click(); return 'kaydet-yok'; }
    (item.querySelector('a, tp-yt-paper-item, #navigation-endpoint') || item).click();
    const opts = await wait(() => { const o = [...document.querySelectorAll('ytmusic-playlist-add-to-option-renderer')]; return o.length ? o : null; }, 6000);
    if (!opts) return 'pencere-yok';
    const pick = opts.find(o => (o.innerText || '').trim().split('\\n')[0].trim().toLocaleLowerCase('tr') === want);
    if (!pick) { document.querySelector('ytmusic-add-to-playlist-renderer #close-icon, ytmusic-add-to-playlist-renderer yt-icon-button')?.click(); return 'liste-bulunamadı'; }
    (pick.querySelector('button, tp-yt-paper-item, #button') || pick).click();
    await sleep(900);
    return 'tamam';
  })()`;
  const r = await ytmEval(js);
  dlog('UI-KAYDET', title, r);
  return r === 'tamam';
}
ipcMain.handle('pl:toggle', async (_e, { playlistId, videoId, add, addEp, remEp, title }) => {
  dlog('LISTE-DUZENLE', { playlistId, videoId, add, hasReady: !!(add ? addEp : remEp) });
  try {
    const bare = String(playlistId || '').replace(/^VL/, '');
    const act = add ? { action: 'ACTION_ADD_VIDEO', addedVideoId: videoId } : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId };
    // 1) YouTube Music'in pencerede kullandığı hazır komut, 2) sade istek, 3) tekrarları atla seçeneğiyle
    if (bare === 'LM') {
      const r = await ytmApi(add ? 'like/like' : 'like/removelike', { target: { videoId } });
      if (r.ok) { plMark(videoId, 'LM', add); return { ok: true }; }
    }
    const tries = [];
    const ready = add ? addEp : remEp;
    if (ready && ready.playlistId) tries.push(ready);
    tries.push({ playlistId: bare, actions: [act] });
    if (add) tries.push({ playlistId: bare, actions: [{ ...act, dedupeOption: 'DEDUPE_OPTION_SKIP' }] });
    let last = null;
    for (const body of tries) {
      const r = await ytmApi('browse/edit_playlist', body);
      if (r.error === 'NOTLOGGED') throw new Error('NOAUTH');
      if (r.ok && (!r.data?.status || r.data.status === 'STATUS_SUCCEEDED')) {
        const dup = add && /dedupe|duplicate|zaten|already/i.test(JSON.stringify(r.data || {}).replace(/"dedupeOption":"[A-Z_]+"/g, ''));
        plMark(videoId, playlistId, add);
        return { ok: true, already: dup };
      }
      last = r.ok ? r.data?.status : 'HTTP ' + (r.status || '?') + (r.error ? ' ' + r.error : '');
      console.warn('Liste düzenleme denemesi başarısız', JSON.stringify(body).slice(0, 300), last);
    }
    // istekler reddedildiyse ve şarkı şu an çalıyorsa sayfanın kendi menüsünü kullan
    if (add) {
      const cur = await currentVideoId();
      if (cur && cur === videoId && title && await uiSaveToPlaylist(title)) return { ok: true, via: 'ui' };
    }
    throw new Error(last || 'bilinmeyen');
  } catch (e) { console.warn('Liste düzenlenemedi', e?.message); return { ok: false, message: e.message === 'NOAUTH' ? 'Önce YouTube Music hesabını bağla.' : `Liste güncellenemedi (${String(e.message).slice(0, 160)}). Ayrıntı: Ayarlar → Tanılama günlüğü.` }; }
});
ipcMain.handle('pl:create', async (_e, { title, videoId, privacy }) => {
  try {
    title = String(title || '').trim().slice(0, 150);
    if (!title) return { ok: false, message: 'Listeye bir ad ver.' };
    const r = await ytmApi('playlist/create', { title, videoIds: videoId ? [videoId] : [], privacyStatus: privacy || 'PRIVATE' });
    if (r.error === 'NOTLOGGED') throw new Error('NOAUTH');
    if (!r.data?.playlistId) throw new Error('HTTP ' + (r.status || '?') + (r.error ? ' ' + r.error : ''));
    broadcast('ui:libChanged', {});
    return { ok: true, id: r.data.playlistId };
  } catch (e) { console.warn('Liste oluşturulamadı', e?.message); return { ok: false, message: e.message === 'NOAUTH' ? 'Önce YouTube Music hesabını bağla.' : 'Liste oluşturulamadı, birazdan tekrar dene.' }; }
});


ipcMain.on('player:cmd', (_e, { cmd, arg }) => {
  if (cmd === 'like') { toggleLike().then(r => broadcast('ui:toast', r.ok ? (r.liked ? 'Beğenilenlere eklendi' : 'Beğenilenlerden çıkarıldı') : r.message)); return; }
  if (cmd === 'next') { if (spQ.active) playSp(spQ.i + 1); else playerCall('nextVideo', 'ytmusic-player-bar .next-button'); return; }
  if (cmd === 'prev') { if (spQ.active) playSp(Math.max(0, spQ.i - 1)); else playerCall('previousVideo', 'ytmusic-player-bar .previous-button'); return; }
  if (cmd === 'queuePlay') { queuePlay(arg); return; }
  if (cmd === 'seek') {
    const t = Math.max(0, Number(arg) || 0);
    ytmEval(`(() => {
      const api = ${PLAYER_JS};
      try { if (api && typeof api.seekTo === 'function') { api.seekTo(${t}, true); return 'api'; } } catch (e) {}
      const v = document.querySelector('video'); if (v) { v.currentTime = ${t}; return 'video'; }
      return 'none';
    })()`);
    return;
  }
  if (cmd === 'mode') { settings.mode = arg; saveSettings(); }
  if (cmd === 'volume') { settings.volume = arg; saveSettings(); }
  sendYtm(cmd, arg);
});
ipcMain.on('ui:videoRect', (_e, rect) => { lastVideoRect = rect; placeYtm(); });
ipcMain.on('ui:overlay', (_e, on) => {
  overlayOpen = !!on;
  placeYtm();
  if (overlayOpen && win) win.webContents.focus();   // klavye odağı arayüzde kalsın
});
ipcMain.handle('clipboard:read', () => clipboard.readText());
ipcMain.handle('settings:get', () => ({ ...settings, loggedIn: ytLoggedIn, version: app.getVersion() }));
ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  saveSettings();
  if ('eq' in patch || 'spatial' in patch || 'normalize' in patch) sendYtm('eq', eqPayload());
  if ('miniOnTop' in patch && mini && !mini.isDestroyed()) mini.setAlwaysOnTop(settings.miniOnTop);
  if ('globalShortcuts' in patch) registerShortcuts();
  if ('startWithWindows' in patch) applyLoginItem();
  if ('tray' in patch) { settings.tray ? createTray() : destroyTray(); }
  broadcast('settings:changed', settings);
  return settings;
});
ipcMain.on('app:login', () => startDeviceLogin());
ipcMain.on('app:openDevice', (_e, url) => {
  const u = String(url || '');
  if (/^https:\/\/(www\.)?google\.com\/device/.test(u)) shell.openExternal(u);
});
ipcMain.on('app:logout', async () => {
  try { if (authMode === 'device') await yt?.session?.signOut(); } catch { }
  clearTokens(); accountCache = null;
  try { await session.fromPartition('persist:ytmusic').clearStorageData({ storages: ['cookies'] }); } catch { }
  ytm.webContents.loadURL(YTM_URL);
  await refreshAuth(true);
  win?.webContents.send('ui:reload');
});
ipcMain.on('win:mini', () => toggleMini());
ipcMain.on('win:main', () => showMain());
// Mini oynatıcıdan çift tıklama: ana pencereyi tam ekran aç
ipcMain.on('win:full', () => { showMain(); if (win && !win.isDestroyed()) { win.setFullScreen(false); win.maximize(); } });
ipcMain.on('win:closeMini', () => {
  if (mini && !mini.isDestroyed()) mini.close();
  // tepsi kapalıysa uygulamaya geri dönülebilsin diye ana pencereyi aç
  if (win && !win.isVisible() && !settings.tray) showMain();
});

// ---------------------------------------------------------------- tepsi + kısayollar
function createTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('Ritim62');
  tray.on('click', showMain);
  updateTray();
}
function destroyTray() { if (tray) { tray.destroy(); tray = null; } }
function updateTray() {
  if (!tray) return;
  const st = lastState || {};
  tray.setToolTip(st.title ? `Ritim62 · ${st.title} – ${st.artist || ''}` : 'Ritim62');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: st.title ? `${st.title}` : 'Ritim62', enabled: false },
    { type: 'separator' },
    { label: st.paused ? 'Oynat' : 'Duraklat', click: () => sendYtm('toggle') },
    { label: 'Sonraki', click: () => playerCall('nextVideo', 'ytmusic-player-bar .next-button') },
    { label: 'Önceki', click: () => playerCall('previousVideo', 'ytmusic-player-bar .previous-button') },
    { type: 'separator' },
    { label: 'Mini oynatıcı', click: toggleMini },
    { label: 'Ritim62’yi göster', click: showMain },
    { type: 'separator' },
    { label: 'Çıkış', click: () => { quitting = true; app.quit(); } }
  ]));
}
function registerShortcuts() {
  globalShortcut.unregisterAll();
  if (!settings.globalShortcuts) return;
  const map = {
    MediaPlayPause: () => sendYtm('toggle'),
    MediaNextTrack: () => spQ.active ? playSp(spQ.i + 1) : playerCall('nextVideo', 'ytmusic-player-bar .next-button'),
    MediaPreviousTrack: () => spQ.active ? playSp(Math.max(0, spQ.i - 1)) : playerCall('previousVideo', 'ytmusic-player-bar .previous-button'),
    'CommandOrControl+Alt+M': toggleMini,
    'CommandOrControl+Alt+Space': () => sendYtm('toggle')
  };
  for (const [acc, fn] of Object.entries(map)) { try { globalShortcut.register(acc, fn); } catch { } }
}
function applyLoginItem() {
  try { app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: ['--hidden'] }); } catch { }
}

// ---------------------------------------------------------------- yaşam döngüsü
app.on('second-instance', showMain);
app.whenReady().then(async () => {
  loadSettings();
  createMain();
  if (settings.tray) createTray();
  registerShortcuts();
  applyLoginItem();
  refreshAuth();
  startPairServer();
  setupUpdater();
  if (settings.autoUpdate) {
    setTimeout(checkUpdates, 10000);
    setInterval(() => settings.autoUpdate && checkUpdates(), 6 * 60 * 60 * 1000);
  }
});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (!settings.backgroundPlay) app.quit(); });
