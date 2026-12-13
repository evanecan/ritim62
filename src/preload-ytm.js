// YouTube Music sayfasının içinde çalışır: durumu okur, komutları uygular, ekolayzırı kurar.
'use strict';
const { ipcRenderer } = require('electron');

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const click = (s) => { const el = $(s); if (el) { el.click(); return true; } return false; };

// ------------------------------------------------------------ gömülü video görünümü
const EMBED_CSS = `
html.ritim-embed, html.ritim-embed body, html.ritim-embed ytmusic-app { background:#000 !important; overflow:hidden !important; }
html.ritim-embed ytmusic-app { visibility:hidden !important; }
html.ritim-embed ytmusic-player-page, html.ritim-embed ytmusic-player { visibility:visible !important; }
html.ritim-embed ytmusic-nav-bar, html.ritim-embed #nav-bar-background, html.ritim-embed #nav-bar-divider,
html.ritim-embed ytmusic-player-bar, html.ritim-embed #guide-wrapper, html.ritim-embed #mini-guide,
html.ritim-embed ytmusic-guide-renderer, html.ritim-embed tp-yt-app-drawer, html.ritim-embed #side-panel,
html.ritim-embed ytmusic-player-page .side-panel { display:none !important; }
html.ritim-embed ytmusic-player-page { transform:none !important; visibility:visible !important; position:fixed !important;
  inset:0 !important; padding:0 !important; margin:0 !important; z-index:9998 !important; background:#000 !important; }
html.ritim-embed ytmusic-player-page #main-panel { position:fixed !important; inset:0 !important; padding:0 !important;
  margin:0 !important; width:100vw !important; height:100vh !important; max-width:none !important; }
html.ritim-embed ytmusic-player { position:fixed !important; inset:0 !important; width:100vw !important; height:100vh !important;
  max-width:none !important; max-height:none !important; margin:0 !important; z-index:9999 !important; border-radius:0 !important;
  --ytmusic-player-page-player-width:100vw !important; }
html.ritim-embed ytmusic-player #song-image img { object-fit:contain !important; }
html.ritim-song video { visibility:hidden !important; }
html.ritim-embed ytmusic-player .song-media-controls, html.ritim-embed ytmusic-player #player-bar-background { display:none !important; }
`;
function ensureStyle() {
  if (!document.head || $('#ritim-embed-css')) return;
  const st = document.createElement('style'); st.id = 'ritim-embed-css'; st.textContent = EMBED_CSS;
  document.head.appendChild(st);
}
let embed = true;
function applyEmbed() { ensureStyle(); document.documentElement.classList.toggle('ritim-embed', embed); }

// ------------------------------------------------------------ ekolayzır (Web Audio)
const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
let eq = { enabled: true, gains: new Array(10).fill(0), spatial: false, normalize: false };
let volume = 0.8, muted = false;
let A = null; // ses grafiği

function buildGraph(video) {
  if (A && A.video === video) return A;
  try {
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const src = ctx.createMediaElementSource(video);
    const pre = ctx.createGain();
    const filters = FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f; b.Q.value = 1.1; b.gain.value = 0;
      return b;
    });
    // 3D uzamsal ses: orta/yan genişletme
    const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
    const ll = ctx.createGain(), lr = ctx.createGain(), rl = ctx.createGain(), rr = ctx.createGain();
    split.connect(ll, 0); split.connect(lr, 0); split.connect(rl, 1); split.connect(rr, 1);
    ll.connect(merge, 0, 0); rl.connect(merge, 0, 0); lr.connect(merge, 0, 1); rr.connect(merge, 0, 1);
    // ses normalleştirme
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 24; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.25;
    const makeup = ctx.createGain(); makeup.gain.value = 1.35;
    const out = ctx.createGain();
    const an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.72; an.minDecibels = -92; an.maxDecibels = -18;
    A = { ctx, video, src, pre, filters, split, merge, ll, lr, rl, rr, comp, makeup, out, an };
    wire();
    video.volume = 1;
    video.addEventListener('play', () => ctx.state !== 'running' && ctx.resume());
    video.addEventListener('ended', () => ipcRenderer.send('ytm:ended'));
  } catch (e) { console.warn('Ritim62 ekolayzır kurulamadı', e); A = null; }
  return A;
}
function wire() {
  if (!A) return;
  const n = A;
  [n.src, n.pre, ...n.filters, n.merge, n.comp, n.makeup, n.out].forEach(x => { try { x.disconnect(); } catch { } });
  n.src.connect(n.pre);
  let last = n.pre;
  for (const f of n.filters) { last.connect(f); last = f; }
  if (eq.spatial) { last.connect(n.split); last = n.merge; }
  if (eq.normalize) { last.connect(n.comp); n.comp.connect(n.makeup); last = n.makeup; }
  last.connect(n.out); n.out.connect(n.an); n.out.connect(n.ctx.destination);
  applyEq();
}
function applyEq() {
  if (!A) return;
  const g = eq.enabled ? eq.gains : new Array(10).fill(0);
  A.filters.forEach((f, i) => f.gain.setTargetAtTime(g[i] || 0, A.ctx.currentTime, 0.03));
  const peak = Math.max(0, ...g);
  A.pre.gain.value = Math.pow(10, (-peak * 0.6) / 20);
  const w = 1.6; // genişlik
  A.ll.gain.value = A.rr.gain.value = 0.5 + 0.5 * w;
  A.lr.gain.value = A.rl.gain.value = 0.5 - 0.5 * w;
  A.out.gain.setTargetAtTime(muted ? 0 : volume, A.ctx.currentTime, 0.03);
}
// 48 bantlık logaritmik spektrum (animasyon için)
const NB = 48;
let bins = null;
function spectrum() {
  if (!A) return null;
  const d = new Uint8Array(A.an.frequencyBinCount); A.an.getByteFrequencyData(d);
  const sr = A.ctx.sampleRate, hz = sr / A.an.fftSize;
  if (!bins) {
    bins = [];
    const lo = 35, hi = 16000;
    for (let i = 0; i <= NB; i++) bins.push(Math.max(1, Math.round(lo * Math.pow(hi / lo, i / NB) / hz)));
  }
  const out = new Array(NB);
  for (let i = 0; i < NB; i++) {
    let a = bins[i], b = Math.max(bins[i + 1], a + 1), m = 0;
    for (let k = a; k < b && k < d.length; k++) m = Math.max(m, d[k]);
    out[i] = Math.round(Math.pow(m / 255, 1.35) * 100) / 100;
  }
  return out;
}
function levels() { const sp = spectrum(); if (!sp) return null; const o = []; for (let i = 0; i < 14; i++) o.push(sp[Math.floor(i * NB / 14)]); return o; }
setInterval(() => {
  const v = document.querySelector('video');
  if (!A || !v || v.paused) return;
  const sp = spectrum(); if (sp) ipcRenderer.send('ytm:levels', sp);
}, 33);

// ------------------------------------------------------------ durum
function artwork(md) {
  const list = md?.artwork ? Array.from(md.artwork) : [];
  if (!list.length) { const img = $('ytmusic-player-bar img.image') || $('ytmusic-player #song-image img'); return img?.src || ''; }
  const best = list.sort((a, b) => parseInt(b.sizes || '0') - parseInt(a.sizes || '0'))[0];
  return best?.src || '';
}
function queue() {
  return $$('ytmusic-player-queue ytmusic-player-queue-item').slice(0, 40).map((q, i) => ({
    i,
    title: $('.song-title', q)?.textContent?.trim() || '',
    artist: $('.byline', q)?.textContent?.trim() || '',
    duration: $('.duration', q)?.textContent?.trim() || '',
    thumb: $('img', q)?.src || '',
    current: q.hasAttribute('selected') || q.getAttribute('play-button-state') === 'playing' || q.getAttribute('play-button-state') === 'paused'
  }));
}
let lastQueueSig = '';
let wantMode = null, appliedFor = '';
function curMode(toggle) {
  const pm = $('ytmusic-player')?.getAttribute('playback-mode') || toggle?.getAttribute('playback-mode') || '';
  return pm === 'OMV_PREFERRED' ? 'video' : pm === 'ATV_PREFERRED' ? 'song' : (wantMode || 'video');
}
function applyMode(force) {
  if (!wantMode) return;
  const key = (navigator.mediaSession?.metadata?.title || '') + location.search;
  if (!force && appliedFor === key) return;
  const btn = $(`ytmusic-av-toggle ${wantMode === 'video' ? '.video-button' : '.song-button'}`);
  if (btn) { btn.click(); appliedFor = key; }
}
function readState() {
  const v = $('video');
  if (v) buildGraph(v);
  const md = navigator.mediaSession?.metadata;
  const bar = $('ytmusic-player-bar');
  const toggle = $('ytmusic-av-toggle');
  const st = {
    ready: !!bar,
    title: md?.title || $('ytmusic-player-bar .title')?.textContent?.trim() || '',
    artist: md?.artist || '',
    album: md?.album || '',
    art: artwork(md),
    time: v ? v.currentTime : 0,
    duration: v && isFinite(v.duration) ? v.duration : 0,
    paused: v ? v.paused : true,
    liked: $('ytmusic-player-bar ytmusic-like-button-renderer')?.getAttribute('like-status') === 'LIKE',
    shuffle: bar?.hasAttribute('shuffle-on') || false,
    repeat: bar?.getAttribute('repeat-mode') || 'NONE',
    hasVideoToggle: !!toggle && toggle.offsetParent !== null,
    mode: curMode(toggle),
    volume: Math.round(volume * 100), muted,
    eqActive: !!A,
    levels: levels(),
    loggedIn: !!$('ytmusic-settings-button img, #right-content ytmusic-settings-button'),
    url: location.href
  };
  applyMode(false);
  // "Dinlemeye devam?" penceresini otomatik geç
  const still = $('ytmusic-you-there-renderer button, tp-yt-paper-dialog ytmusic-you-there-renderer #button');
  if (still) still.click();
  ipcRenderer.send('ytm:state', st);
}

// ------------------------------------------------------------ komutlar
ipcRenderer.on('ytm:cmd', (_e, { cmd, arg }) => {
  const v = $('video');
  switch (cmd) {
    case 'toggle': if (v) { v.paused ? v.play() : v.pause(); } else click('ytmusic-player-bar #play-pause-button'); break;
    case 'play': v?.play(); break;
    case 'pause': v?.pause(); break;
    case 'next': click('ytmusic-player-bar .next-button'); break;
    case 'prev': click('ytmusic-player-bar .previous-button'); break;
    case 'seek': if (v && isFinite(arg)) v.currentTime = Math.max(0, arg); break;
    case 'volume': volume = Math.max(0, Math.min(1, arg / 100)); muted = false; if (A) applyEq(); else if (v) v.volume = volume; break;
    case 'mute': muted = !muted; if (A) applyEq(); else if (v) v.muted = muted; break;
    case 'like': click('ytmusic-player-bar ytmusic-like-button-renderer #button-shape-like button') || click('ytmusic-player-bar ytmusic-like-button-renderer .like'); break;
    case 'shuffle': click('ytmusic-player-bar .shuffle'); break;
    case 'repeat': click('ytmusic-player-bar .repeat'); break;
    case 'mode': {
      // Şarkı: YouTube Music'in yalnızca ses (albüm sürümü) kaydına geçer; Video: klibe geçer
      wantMode = arg === 'song' ? 'song' : 'video';
      applyMode(true);
      document.documentElement.classList.toggle('ritim-song', wantMode === 'song');
      break;
    }
    case 'queuePlay': {
      const it = $$('ytmusic-player-queue ytmusic-player-queue-item')[arg];
      if (it) (it.querySelector('ytmusic-play-button-renderer') || it.querySelector('.song-info') || it).click();
      break;
    }
    case 'eq': eq = { ...eq, ...arg }; if (A) wire(); break;
    case 'embed': embed = !!arg; applyEmbed(); break;
  }
  setTimeout(readState, 120);
});

window.addEventListener('DOMContentLoaded', () => {
  applyEmbed();
  setInterval(readState, 500);
  new MutationObserver(() => { if (!$('#ritim-embed-css')) applyEmbed(); }).observe(document.documentElement, { childList: true });
});
