// Ritim62 arayüzü – Ahenk tasarımı
'use strict';
const R = window.ritim || window.ritimMock;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const PLAY = '<path d="M8 5v14l11-7z"/>', PAUSE = '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>';

const FREQS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const PRESETS = {
  'Düz': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bas+': [8, 7, 5, 3, 1, 0, 0, 0, 0, 0],
  'Vokal': [-2, -1, 0, 2, 4, 5, 4, 2, 0, -1],
  'Rock': [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  'Akustik': [3, 3, 2, 1, 2, 2, 3, 3, 2, 1],
  'Elektronik': [6, 5, 1, 0, -2, 1, 0, 2, 5, 6]
};

const S = {
  view: 'home', history: [], settings: null, state: {}, queue: [],
  home: null, flow: [], active: 0, libItems: [], lastPage: null
};

// ------------------------------------------------------------ yardımcılar
function loading(msg = 'Yükleniyor…') { return `<div class="loading"><div class="spin"></div>${esc(msg)}</div>`; }
function bg(url) { return url ? `background-image:url('${esc(url)}')` : ''; }
function hashColor(str, sat = 70, l = 55) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} ${sat}% ${l}%)`; }

function setAmbient(url, seed) {
  const a1 = $('#amb1'), a2 = $('#amb2');
  a1.style.background = hashColor(seed + 'a', 65, 55); a2.style.background = hashColor(seed + 'b', 75, 52);
  if (!url) return;
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data;
      const pick = (y0) => { let r = 0, g = 0, b = 0, n = 0; for (let y = y0; y < y0 + 8; y++) for (let xx = 0; xx < 16; xx++) { const i = (y * 16 + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return `rgb(${r / n | 0},${g / n | 0},${b / n | 0})`; };
      a1.style.background = pick(0); a2.style.background = pick(8);
    } catch { }
  };
  img.src = url;
}

// ------------------------------------------------------------ gezinme
function go(view, arg, push = true) {
  if (push && S.view) S.history.push([S.view, S.arg]);
  S.view = view; S.arg = arg;
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('#main').scrollTop = 0;
  render();
}
$('#backBtn').onclick = () => { const h = S.history.pop(); if (h) go(h[0], h[1], false); };
$$('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));

async function render() {
  const v = $('#view');
  try {
    if (S.view === 'home') await renderHome(v);
    else if (S.view === 'now') renderNow(v);
    else if (S.view === 'explore') await renderShelves(v, 'Keşfet', () => R.explore());
    else if (S.view === 'moods') await renderShelves(v, 'Ruh Hâlleri ve Türler', () => R.moods());
    else if (S.view === 'spotify') await renderSpotify(v);
    else if (S.view === 'sppage') await renderSpPage(v, S.arg);
    else if (S.view === 'library') await renderLibrary(v);
    else if (S.view === 'search') await renderSearch(v, S.arg);
    else if (S.view === 'page') await renderPage(v, S.arg);
    else if (S.view === 'track') await renderTrack(v, S.arg);
    else if (S.view === 'settings') await renderSettings(v);
  } catch (e) {
    console.error(e);
    v.innerHTML = `<div class="notice">Bu sayfa yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.<br><small>${esc(e.message || e)}</small><br><button class="btn-ghost" id="retryBtn" style="margin-top:12px">Tekrar dene</button></div>`;
    $('#retryBtn').onclick = () => render();
  }
  requestAnimationFrame(reportVideo);
}

// ------------------------------------------------------------ ana sayfa
function greeting() { const h = new Date().getHours(); return h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar'; }

async function renderHome(v) {
  if (!S.home) { v.innerHTML = `<h1 class="greet">${greeting()}</h1>` + loading('YouTube Music’ten öneriler alınıyor…'); S.home = await R.home(); }
  const sh = S.home.shelves || [];
  const flowShelf = sh.find(s => s.items.filter(i => ['album', 'playlist'].includes(i.type)).length >= 5) || sh[0];
  S.flow = (flowShelf?.items || []).filter(i => i.thumb).slice(0, 11);
  if (!S.flowInit || S.active >= S.flow.length) { S.active = Math.floor(S.flow.length / 2); S.flowInit = true; }
  v.innerHTML = `
    <h1 class="greet">${greeting()}</h1>
    ${S.home.loggedIn ? '' : `<div class="notice" style="margin:10px 0">Kitaplığını, beğenilerini ve reklamsız dinlemeyi (YouTube Premium) görmek için <button class="btn-accent" id="homeLogin" style="margin-left:8px">Google ile giriş yap</button></div>`}
    ${S.flow.length ? `
    <div class="sec-head"><h2 class="sec">${esc(flowShelf.title || 'Senin için')}</h2><span>Kapağa tıkla ortaya gelsin · ortadakine tıkla çalsın</span></div>
    <div class="flow" id="flow"></div>
    <div class="flow-meta"><div class="t" id="flowT"></div><div class="a" id="flowA"></div>
      <div style="display:flex;gap:10px;margin-top:8px"><button class="btn-accent" id="flowPlay">Çal</button><button class="btn-ghost" id="flowOpen">Aç</button></div></div>` : ''}
    <div class="row2">${npCard()}${eqCard()}</div>
    ${sh.filter(s => s !== flowShelf).map(shelfHtml).join('')}`;
  $('#homeLogin')?.addEventListener('click', () => startLogin());
  if (S.flow.length) {
    drawFlow();
    $('#flowPlay').onclick = () => playItem(S.flow[S.active]);
    $('#flowOpen').onclick = () => { const it = S.flow[S.active]; if (isTrack(it)) go('track', it); else openItem(it); };
  }
  bindNp(v); bindEq(v); bindCards(v, sh.filter(s => s !== flowShelf));
}

function drawFlow() {
  const box = $('#flow'); if (!box) return;
  const a = S.active;
  box.innerHTML = S.flow.map((it, i) => {
    const d = i - a, s = Math.sign(d), ad = Math.abs(d);
    const tx = d * 120 + s * 110, tz = d === 0 ? 60 : -140 - ad * 20, ry = d === 0 ? 0 : -s * 58;
    return `<button class="cov" data-i="${i}" aria-label="${esc(it.title)}" style="${bg(it.thumb)};transform:translateX(${tx}px) translateZ(${tz}px) rotateY(${ry}deg);z-index:${20 - ad};filter:brightness(${d === 0 ? 1 : .6});opacity:${ad > 4 ? 0 : 1};${it.type === 'artist' ? 'border-radius:50%' : ''}"><span class="refl"></span></button>`;
  }).join('');
  // Yan kapaklar 3B'de kutunun arkasında kaldığı için tıklamayı kutu karşılar ve fareye en yakın kapağı seçer
  box.onclick = (e) => {
    let best = -1, bd = Infinity;
    $$('.cov', box).forEach(c => {
      if (c.style.opacity === '0') return;
      const r = c.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const d = Math.abs(e.clientX - (r.left + r.width / 2)) - (inside ? 1e4 : 0) - (+c.dataset.i === S.active && inside ? 1e5 : 0);
      if (d < bd) { bd = d; best = +c.dataset.i; }
    });
    if (best < 0) return;
    if (best !== S.active) { S.active = best; drawFlow(); return; }   // ilk tık: ortaya getir
    playItem(S.flow[best]);                                            // ortadakine tık: çal
  };
  const it = S.flow[a];
  $('#flowT').textContent = it?.title || ''; $('#flowA').textContent = it?.subtitle || '';
  if (!S.state.title) setAmbient(it?.thumb, it?.title || 'r');
}
document.addEventListener('wheel', (e) => {
  if (!e.target.closest?.('#flow')) return;
  e.preventDefault();
  const n = S.active + (e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
  if (n >= 0 && n < S.flow.length) { S.active = n; drawFlow(); }
}, { passive: false });

// ------------------------------------------------------------ şimdi oynatılıyor kartı
function npCard(big) {
  const st = S.state;
  return `<section class="glass card-box ${big ? '' : 'np'}">
    <div style="display:flex;align-items:center;justify-content:space-between">
      <span class="label-red">ŞİMDİ OYNATILIYOR</span>
      <span class="seg" data-np-seg><button data-mode="song">Şarkı</button><button data-mode="video">Video</button></span>
    </div>
    <div class="video-slot ${curMode() === 'song' ? 'song' : ''}" data-video-slot style="${bg(st.art)}"><div class="song-art" style="${bg(st.art)}"></div><div class="song-tag">Yalnızca ses</div>${st.title ? '' : `<div class="empty"><svg class="ic" viewBox="0 0 24 24" style="width:34px;height:34px"><path d="M3 5h18v14H3zM10 9l5 3-5 3z"/></svg>Bir şarkı ya da video seç, burada oynasın.</div>`}</div>
    <div class="np-meta"><div style="min-width:0"><div class="t" data-np-t>${esc(st.title || 'Bir şey çalmıyor')}</div><div class="a" data-np-a>${esc(st.artist || 'Ritim62')}</div></div>
      <button class="btn-ghost" data-open-now>${big ? 'Mini oynatıcı' : 'Büyüt'}</button></div>
    <canvas class="viz-big ${big ? 'tall' : ''}" data-viz="big" aria-hidden="true"></canvas>
  </section>`;
}
function bindNp(root) {
  $$('[data-np-seg] button', root).forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $$('[data-open-now]', root).forEach(b => b.onclick = () => S.view === 'now' ? R.mini() : go('now'));
  syncSeg();
}
function curMode() { return S.settings?.mode || 'video'; }
function setMode(m) {
  if (S.settings) S.settings.mode = m;
  R.cmd('mode', m);
  syncSeg();
  requestAnimationFrame(reportVideo);
}
function syncSeg() {
  const m = curMode();
  $$('[data-np-seg] button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $$('[data-video-slot]').forEach(s => s.classList.toggle('song', m === 'song'));
}

// ------------------------------------------------------------ ekolayzır kartı
function eqCard() {
  const eq = S.settings?.eq || { enabled: true, preset: 'Rock', gains: PRESETS.Rock };
  return `<section class="glass card-box eqc" data-eq>
    <div class="eq-top"><h2>Ekolayzır</h2>${sw('eqOn', 'Açık', eq.enabled)}</div>
    <div class="chips">${Object.keys(PRESETS).map(p => `<button class="chip ${p === eq.preset ? 'on' : ''}" data-preset="${p}">${p}</button>`).join('')}${eq.preset === 'Özel' ? '<button class="chip on">Özel</button>' : ''}</div>
    <svg class="eq-curve" viewBox="0 0 320 70" aria-hidden="true"><line x1="0" y1="35" x2="320" y2="35" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 4"/><polygon data-area fill="#FF4E45" opacity=".16"/><polyline data-curve fill="none" stroke="#FF6B61" stroke-width="2.5" stroke-linejoin="round"/></svg>
    <div class="bands">${eq.gains.map((g, i) => `<div class="band"><span class="v" data-v="${i}">${g > 0 ? '+' : ''}${g}</span><input type="range" min="-12" max="12" step="1" value="${g}" data-band="${i}" aria-label="${FREQS[i]} Hz"><span class="f">${FREQS[i]}</span></div>`).join('')}</div>
    <div class="eq-foot">${sw('spatial', '3D uzamsal ses', S.settings?.spatial)}${sw('normalize', 'Ses normalleştirme', S.settings?.normalize)}</div>
  </section>`;
}
function sw(key, label, on) { return `<button class="switch ${on ? 'on' : ''}" data-sw="${key}" role="switch" aria-checked="${!!on}">${esc(label)}<span class="tr"><span class="kn"></span></span></button>`; }
function drawCurve(root, gains) {
  const pts = gains.map((v, i) => `${10 + i * 33.3},${35 - v * 2.4}`);
  $$('[data-curve]', root).forEach(p => p.setAttribute('points', pts.join(' ')));
  $$('[data-area]', root).forEach(p => p.setAttribute('points', `10,35 ${pts.join(' ')} 309.7,35`));
}
let eqTimer = null;
function bindEq(root) {
  const box = $('[data-eq]', root); if (!box) return;
  const eq = { ...(S.settings?.eq || {}) };
  drawCurve(box, eq.gains || PRESETS.Rock);
  $$('[data-preset]', box).forEach(b => b.onclick = async () => {
    S.settings = await R.setSettings({ eq: { ...S.settings.eq, preset: b.dataset.preset, gains: PRESETS[b.dataset.preset] } });
    box.outerHTML = eqCard(); bindEq(root); updateEqLabel();
  });
  $$('[data-band]', box).forEach(inp => inp.oninput = () => {
    const gains = $$('[data-band]', box).map(x => +x.value);
    $(`[data-v="${inp.dataset.band}"]`, box).textContent = (inp.value > 0 ? '+' : '') + inp.value;
    drawCurve(box, gains);
    clearTimeout(eqTimer);
    eqTimer = setTimeout(async () => { S.settings = await R.setSettings({ eq: { ...S.settings.eq, preset: 'Özel', gains } }); updateEqLabel(); }, 120);
  });
  bindSwitches(box);
}
function bindSwitches(root) {
  $$('[data-sw]', root).forEach(b => b.onclick = async () => {
    const k = b.dataset.sw, on = !b.classList.contains('on');
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    S.settings = k === 'eqOn' ? await R.setSettings({ eq: { ...S.settings.eq, enabled: on } }) : await R.setSettings({ [k]: on });
    updateEqLabel();
  });
}
function updateEqLabel() { const e = S.settings?.eq; $('#eqLabel').textContent = e?.enabled ? `EQ: ${e.preset}` : 'EQ kapalı'; }

// ------------------------------------------------------------ kartlar ve raflar
function cardHtml(it, si, ii) {
  const cls = isRoundItem(it) ? 'rnd' : (it.type === 'video' ? 'wide' : '');
  return `<div class="card ${cls}" role="button" tabindex="0" data-s="${si}" data-i="${ii}"><div class="art" style="${bg(it.thumb)}"><button class="go" aria-label="${esc(it.title)} çal" data-go><svg viewBox="0 0 24 24">${PLAY}</svg></button></div><div class="t">${esc(it.title)}</div><div class="s">${esc(it.subtitle)}</div></div>`;
}
function trackHtml(t, i, si) {
  const cur = S.state.title && t.title === S.state.title;
  return `<button class="trk ${cur ? 'cur' : ''}" data-s="${si}" data-i="${i}"><span class="ix">${i + 1}</span>${t.thumb ? `<img src="${esc(t.thumb)}" alt="">` : '<span class="ph"></span>'}<span style="min-width:0"><div class="tt">${esc(t.title)}</div><div class="ta">${esc(t.subtitle)}</div></span><span class="al">${esc(t.album)}</span><span class="du">${esc(t.duration)}</span>${t.videoId ? `<span class="trk-add" role="button" tabindex="0" title="Çalma listesine ekle" aria-label="${esc(t.title)} için çalma listesine ekle" data-add>＋</span>` : ''}</button>`;
}
function isList(sh) { const songs = sh.items.filter(i => i.type === 'song' || i.type === 'video').length; return songs >= sh.items.length * 0.7 && sh.items.length > 4 && !sh.items.some(i => i.type === 'video' && !i.duration && false); }
function moodHtml(it, si, ii) {
  const c = it.color || hashColor(it.title, 70, 55);
  return `<button class="mood" data-s="${si}" data-i="${ii}" style="--c:${esc(c)}"><span>${esc(it.title)}</span></button>`;
}
function shelfHtml(sh, si) {
  if (sh.items.length && sh.items.every(i => i.type === 'mood')) return `<div class="sec-head"><h2 class="sec">${esc(sh.title || 'Ruh hâlleri ve türler')}</h2></div><div class="moods">${sh.items.map((it, i) => moodHtml(it, si, i)).join('')}</div>`;
  return `<div class="sec-head"><h2 class="sec">${esc(sh.title)}</h2></div>` +
    (isList(sh) && sh.items[0]?.duration ? `<div class="tracks">${sh.items.map((t, i) => trackHtml(t, i, si)).join('')}</div>`
      : `<div class="shelf">${sh.items.map((it, i) => cardHtml(it, si, i)).join('')}</div>`);
}
function bindCards(root, shelvesArr) {
  $$('.card', root).forEach(c => {
    const it = shelvesArr[+c.dataset.s]?.items[+c.dataset.i]; if (!it) return;
    c.onclick = (e) => { if (e.target.closest('[data-go]')) playItem(it); else openItem(it); };
    c.onkeydown = (e) => { if (e.key === 'Enter') openItem(it); };
    if (it.videoId && (it.type === 'song' || it.type === 'video' || it.type === 'non_music_track')) c.oncontextmenu = (e) => { e.preventDefault(); openAddToPlaylist(it); };
  });
  $$('.trk', root).forEach(b => {
    const it = shelvesArr[+b.dataset.s]?.items[+b.dataset.i]; if (!it) return;
    b.onclick = (e) => { if (e.target.closest('[data-add]')) { e.stopPropagation(); openAddToPlaylist(it); } else playItem(it); };
    if (it.videoId) b.oncontextmenu = (e) => { e.preventDefault(); openAddToPlaylist(it); };
  });
  $$('.mood', root).forEach(b => {
    const it = shelvesArr[+b.dataset.s]?.items[+b.dataset.i]; if (it) b.onclick = () => go('page', it);
  });
}
function playItem(it) { if (!it) return; R.play(it); }
function openItem(it) {
  if (!it) return;
  if (it.type === 'spplaylist') return go('sppage', it);
  if (it.type === 'song' || it.type === 'video' || it.type === 'non_music_track' || (it.videoId && !it.browseId)) return playItem(it);
  go('page', it);
}

// ---- Arama: sonuçları türlere göre topla (YouTube her sonucu ayrı raf olarak gönderebiliyor)
const SEARCH_GROUPS = [
  ['song', 'Şarkılar'], ['video', 'Videolar'], ['album', 'Albümler'], ['artist', 'Sanatçılar'],
  ['playlist', 'Çalma listeleri'], ['podcast', 'Podcast ve bölümler'], ['other', 'Diğer'],
];
function searchKind(it) {
  const t = it.type || '';
  if (t === 'song' || t === 'non_music_track') return 'song';
  if (t === 'video') return 'video';
  if (t === 'album' || t === 'single' || t === 'ep') return 'album';
  if (t === 'artist' || t === 'channel' || t === 'profile') return 'artist';
  if (t === 'playlist') return 'playlist';
  if (t === 'episode' || t === 'podcast') return 'podcast';
  return 'other';
}
async function renderSearch(v, q) {
  const title = `“${q}” için sonuçlar`;
  v.innerHTML = `<h1 class="greet">${esc(title)}</h1>` + loading();
  const data = await R.search(q);
  const keyOf = (it) => (it.videoId || it.browseId || it.playlistId || it.id || it.title);
  const seen = new Set(), all = [];
  for (const sh of data.shelves || []) for (const it of sh.items || []) {
    const k = (it.type || '') + ':' + keyOf(it);
    if (seen.has(k)) continue; seen.add(k); all.push(it);
  }
  const top = all[0];
  // Şarkılar ve videolar: YouTube Music'in kendi sıralamasıyla uzun liste (yoksa genel sonuçlardan)
  const uniq = (arr) => { const u = new Set(); return arr.filter(i => i && i.videoId && !u.has(i.videoId) && u.add(i.videoId) && !(top && top.videoId === i.videoId)); };
  const songs = uniq((data.songs && data.songs.length ? data.songs : all.filter(i => searchKind(i) === 'song')).map(i => ({ ...i, type: i.type === 'video' ? 'video' : 'song' })));
  const videos = uniq((data.videos && data.videos.length ? data.videos : all.filter(i => searchKind(i) === 'video')).map(i => ({ ...i, type: 'video' })));
  const others = SEARCH_GROUPS.filter(([k]) => k !== 'song' && k !== 'video')
    .map(([k, t]) => ({ key: k, title: t, items: all.filter(i => i !== top && searchKind(i) === k) })).filter(g => g.items.length);
  if (!top && !songs.length && !videos.length) { v.innerHTML = `<h1 class="greet">${esc(title)}</h1><div class="notice">Sonuç bulunamadı.</div>`; return; }
  const sections = [{ items: top ? [top] : [] }, { items: songs }, { items: videos }, ...others];
  const topIsTrack = top && top.videoId && (searchKind(top) === 'song' || searchKind(top) === 'video');
  const SHOW = 15;
  const vidRow = (it, i) => `<button class="vid-row" data-s="2" data-i="${i}"><span class="vt" style="${bg(it.thumb)}">${it.duration ? `<em>${esc(it.duration)}</em>` : ''}</span><span style="min-width:0"><b>${esc(it.title)}</b><small>${esc(it.subtitle)}</small></span><span class="trk-add" role="button" tabindex="0" title="Çalma listesine ekle" data-add>＋</span></button>`;
  v.innerHTML = `<h1 class="greet">${esc(title)}</h1>
    <div class="sr-top">
      ${top ? `<div><div class="sec-head"><h2 class="sec">En iyi sonuç</h2></div>
        <div class="card sr-best ${isRoundItem(top) ? 'rnd' : ''}" role="button" tabindex="0" data-s="0" data-i="0"><div class="art" style="${bg(top.thumb)}"><button class="go" aria-label="${esc(top.title)} çal" data-go><svg viewBox="0 0 24 24">${PLAY}</svg></button></div>
          <div class="t">${esc(top.title)}</div><div class="s">${esc(top.subtitle)}</div>
          <div style="display:flex;gap:8px;margin-top:12px">${topIsTrack ? '<button class="btn-accent" data-go>Çal</button><button class="btn-ghost" data-open>Aç</button>' : '<button class="btn-ghost" data-open>Aç</button>'}</div></div></div>` : ''}
      ${songs.length ? `<div style="min-width:0"><div class="sec-head"><h2 class="sec">Şarkılar <span class="cnt">${songs.length}</span></h2></div>
        <div class="tracks" id="srSongs">${songs.map((t, i) => trackHtml(t, i, 1)).join('')}</div>
        ${songs.length > SHOW ? `<button class="btn-ghost sr-more" id="srMore">Tümünü göster (${songs.length})</button>` : ''}</div>` : ''}
    </div>
    ${videos.length ? `<div class="sec-head"><h2 class="sec">Videolar <span class="cnt">${videos.length}</span></h2></div><div class="vid-list">${videos.map(vidRow).join('')}</div>` : ''}
    ${others.map((g, gi) => `<div class="sec-head"><h2 class="sec">${esc(g.title)} <span class="cnt">${g.items.length}</span></h2></div><div class="shelf ${g.key === 'artist' ? 'shelf-round' : ''}">${g.items.map((it, i) => cardHtml(it, gi + 3, i)).join('')}</div>`).join('')}`;
  bindCards(v, sections);
  // uzun şarkı listesi: önce ilk 15, "Tümünü göster" ile hepsi
  const rows = $$('#srSongs .trk', v);
  if (rows.length > SHOW) { rows.slice(SHOW).forEach(r => r.hidden = true); $('#srMore').onclick = (e) => { rows.forEach(r => r.hidden = false); e.target.remove(); }; }
  $$('.vid-row', v).forEach(b => {
    const it = videos[+b.dataset.i];
    b.onclick = (e) => { if (e.target.closest('[data-add]')) { e.stopPropagation(); openAddToPlaylist(it); } else playItem(it); };
    b.oncontextmenu = (e) => { e.preventDefault(); openAddToPlaylist(it); };
  });
  $('.sr-best [data-open]', v)?.addEventListener('click', (e) => { e.stopPropagation(); if (topIsTrack) go('track', top); else openItem(top); });
}

async function renderShelves(v, title, fetcher) {
  v.innerHTML = `<h1 class="greet">${esc(title)}</h1>` + loading();
  const data = await fetcher();
  const sh = data.shelves || [];
  v.innerHTML = `<h1 class="greet">${esc(title)}</h1>` + (sh.length ? sh.map(shelfHtml).join('') : '<div class="notice">Sonuç bulunamadı.</div>');
  bindCards(v, sh);
}

// ---- Kitaplığım: türlere ayrılmış, filtrelenebilir düzen
function isRoundItem(it) { return it.type === 'artist' || it.type === 'channel' || it.type === 'profile' || /^(Sanatçı|Profil|Kanal)\b/i.test(it.subtitle || ''); }
function libKind(it) {
  const sub = it.subtitle || '';
  if (it.id === 'LM' || /otomatik/i.test(sub)) return 'auto';
  if (it.type === 'artist' || /^Sanatçı/i.test(sub)) return 'artist';
  if (it.type === 'channel' || it.type === 'profile' || /^(Profil|Kanal)/i.test(sub)) return 'channel';
  if (it.type === 'album' || /^(Albüm|Single|Tekli|EP)\b/i.test(sub)) return 'album';
  if (it.type === 'playlist' || /listesi/i.test(sub)) return 'playlist';
  if (it.type === 'podcast' || /podcast/i.test(sub)) return 'podcast';
  return 'other';
}
const LIB_GROUPS = [
  ['playlist', 'Çalma listelerin'], ['artist', 'Sanatçılar'], ['album', 'Albümler'],
  ['channel', 'Kanallar ve profiller'], ['podcast', 'Podcast’ler'], ['other', 'Diğer'],
];
const LIB = { filter: 'all', q: '' };
const LIB_NOUN = { playlist: 'çalma listesi', artist: 'sanatçı', album: 'albüm', channel: 'kanal', podcast: 'podcast', other: 'diğer' };
async function renderLibrary(v) {
  v.innerHTML = '<h1 class="greet">Kitaplığım</h1>' + loading();
  const d = await R.library();
  if (!d.loggedIn) { v.innerHTML = `<h1 class="greet">Kitaplığım</h1><div class="notice">Kitaplığını görmek için Google hesabınla giriş yap. <button class="btn-accent" id="libLogin" style="margin-left:8px">Giriş yap</button></div>`; $('#libLogin').onclick = () => startLogin(); return; }
  if (d.error) { v.innerHTML = `<h1 class="greet">Kitaplığım</h1><div class="notice">${esc(d.error)}<br><button class="btn-accent" id="libCk" style="margin-top:12px">Tarayıcı oturumuyla bağlan</button></div>`; $('#libCk').onclick = () => openConnect('cookie'); return; }
  // tekrarları ayıkla
  const seen = new Set(), all = [];
  const libLM = d.items.find(i => i.playlistId === 'LM' || i.browseId === 'VLLM' || i.id === 'VLLM');
  const likedItem = { id: 'LM', type: 'playlist', playlistId: 'LM', title: libLM?.title || 'Beğenilen Şarkılar', subtitle: libLM?.subtitle || 'Otomatik liste · beğendiğin şarkılar', thumb: '', liked: true };
  for (const it of [likedItem, ...d.items.filter(i => i !== libLM)]) {
    const k = (it.type || '') + ':' + (it.playlistId || it.browseId || it.id || it.title);
    if (seen.has(k)) continue; seen.add(k); all.push(it);
  }
  const auto = all.filter(i => libKind(i) === 'auto');
  const groups = LIB_GROUPS.map(([k, t]) => ({ key: k, title: t, items: all.filter(i => libKind(i) === k) })).filter(g => g.items.length);
  const draw = () => {
    const q = LIB.q.trim().toLocaleLowerCase('tr');
    const match = (it) => !q || String(it.title || '').toLocaleLowerCase('tr').includes(q);
    const shown = groups.filter(g => LIB.filter === 'all' || LIB.filter === g.key).map(g => ({ ...g, items: g.items.filter(match) })).filter(g => g.items.length);
    const autoShown = (LIB.filter === 'all' || LIB.filter === 'playlist') ? auto.filter(match) : [];
    const sections = [{ items: autoShown }, ...shown];
    const chips = [['all', 'Tümü', all.length], ...groups.map(g => [g.key, g.title.replace('Çalma listelerin', 'Çalma listeleri'), g.items.length])];
    v.innerHTML = `<div class="lib-head"><div><h1 class="greet" style="margin:0">Kitaplığım</h1><div class="muted" style="margin-top:4px;font-size:13px">${all.length} öğe · ${groups.map(g => g.items.length + ' ' + LIB_NOUN[g.key]).join(' · ')}</div></div>
      <label class="lib-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="libQ" placeholder="Kitaplıkta ara" value="${esc(LIB.q)}" autocomplete="off"></label></div>
      <div class="lib-chips">${chips.map(([k, t, n]) => `<button class="chip ${LIB.filter === k ? 'on' : ''}" data-f="${k}">${esc(t)} <span>${n}</span></button>`).join('')}</div>
      ${autoShown.length ? `<div class="lib-pins">${autoShown.map((it, i) => `<button class="lib-pin" data-s="0" data-i="${i}"><span class="pa ${it.liked ? 'liked' : ''}" style="${it.liked ? '' : bg(it.thumb)}">${it.liked ? '<svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/></svg>' : ''}</span><span style="min-width:0"><b>${esc(it.title)}</b><small>${esc(it.subtitle)}</small></span></button>`).join('')}</div>` : ''}
      ${shown.map((g) => { const si = sections.indexOf(sections.find(x => x.key === g.key)); return `<div class="sec-head"><h2 class="sec">${esc(g.title)} <span class="cnt">${g.items.length}</span></h2></div><div class="grid ${g.key === 'artist' || g.key === 'channel' ? 'grid-round' : ''}">${g.items.map((it, i) => cardHtml(it, si, i)).join('')}</div>`; }).join('')}
      ${!autoShown.length && !shown.length ? '<div class="notice">Aramana uyan bir şey yok.</div>' : ''}`;
    bindCards(v, sections);
    $$('.lib-pin', v).forEach(b => { const it = autoShown[+b.dataset.i]; b.onclick = () => openItem(it); });
    $$('[data-f]', v).forEach(b => b.onclick = () => { LIB.filter = b.dataset.f; draw(); });
    const qi = $('#libQ', v);
    qi.oninput = () => { LIB.q = qi.value; const pos = qi.selectionStart; draw(); const n = $('#libQ', v); n.focus(); n.setSelectionRange(pos, pos); };
  };
  draw();
}

async function renderPage(v, it) {
  v.innerHTML = loading();
  const p = await R.page(it);
  S.lastPage = p;
  const tracks = p.tracks || [];
  const artStyle = (p.thumb || it.thumb) ? bg(p.thumb || it.thumb) : `background:linear-gradient(135deg,${esc(p.color || it.color || hashColor(it.title))},#14121E)`;
  v.innerHTML = `<div class="page-head"><div class="art" style="${artStyle}"></div><div><div class="label-red">${esc(it.type === 'mood' ? 'RUH HÂLİ VE TÜR' : ({ album: 'ALBÜM', playlist: 'ÇALMA LİSTESİ', artist: 'SANATÇI' }[it.type] || (it.type || '').toUpperCase()))}</div><h1>${esc(p.title || it.title)}</h1><div class="muted">${esc(p.subtitle || it.subtitle)}</div>
    <div style="display:flex;gap:10px;margin-top:16px">${tracks.length ? '<button class="btn-accent" id="pgPlay">Tümünü çal</button>' : ''}</div></div></div>
    ${tracks.length ? `<div class="tracks">${tracks.map((t, i) => trackHtml(t, i, 0)).join('')}</div>` : ''}
    ${(p.shelves || []).map((s, i) => shelfHtml(s, i + 1)).join('')}`;
  $('#pgPlay')?.addEventListener('click', () => R.play({ videoId: tracks[0]?.videoId, playlistId: p.playlistId }));
  bindCards(v, [{ items: tracks }, ...(p.shelves || [])]);
  setAmbient(p.thumb || it.thumb, p.title || 'x');
}

// ------------------------------------------------------------ şarkı detay sayfası
function isTrack(it) { return !!(it && it.videoId && (it.type === 'song' || it.type === 'video' || it.type === 'non_music_track' || !it.browseId)); }
const HEART = '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>';
async function renderTrack(v, it) {
  v.innerHTML = loading();
  const t = await R.track(it);
  const kind = it.type === 'video' ? 'VİDEO' : 'ŞARKI';
  const artists = (t.artists || []).map((a, i) => a.id ? `<button class="tr-link" data-artist="${i}">${esc(a.name)}</button>` : `<span>${esc(a.name)}</span>`).join(', ') || esc(t.subtitle || '');
  const album = t.album ? (t.album.id ? `<button class="tr-link" data-album>${esc(t.album.name)}</button>` : esc(t.album.name)) : '';
  const meta = [album, t.album?.year, t.duration].filter(Boolean).join(' · ');
  const extra = (it.subtitle || '').split('•').map(x => x.trim()).filter(x => /görüntüleme|dinlenme|views|oynatma/i.test(x)).join(' · ');
  const queue = t.queue || [];
  const related = t.related || [];
  v.innerHTML = `
    <div class="tr-hero" style="--tr-bg:url('${esc(t.thumb || '')}')">
      <div class="tr-art ${it.type === 'video' ? 'wide' : ''}" style="${bg(t.thumb)}"></div>
      <div class="tr-info">
        <div class="label-red">${kind}</div>
        <h1>${esc(t.title || it.title)}</h1>
        <div class="tr-artists">${artists}</div>
        ${meta ? `<div class="muted tr-meta">${meta}</div>` : ''}
        ${extra ? `<div class="muted tr-meta">${esc(extra)}</div>` : ''}
        <div class="tr-actions">
          <button class="btn-accent" id="trPlay"><svg viewBox="0 0 24 24" class="ic-fill">${PLAY}</svg> Çal</button>
          <button class="btn-ghost" id="trRadio">Radyo başlat</button>
          <button class="tr-icon ${t.liked ? 'on' : ''}" id="trLike" title="Beğen" aria-pressed="${!!t.liked}"><svg viewBox="0 0 24 24">${HEART}</svg></button>
          <button class="tr-icon" id="trAdd" title="Çalma listesine ekle"><svg viewBox="0 0 24 24" class="ic"><path d="M3 6h12M3 12h12M3 18h7M18 13v8M14 17h8"/></svg></button>
        </div>
      </div>
    </div>
    <div class="tr-cols">
      <section class="glass card-box"><div class="label-red">SIRADAKİ · RADYO</div>
        ${queue.length ? `<div class="tracks tr-queue">${queue.map((q, i) => trackHtml(q, i, 0)).join('')}</div>` : '<div class="muted" style="font-size:13px">Sıradaki şarkılar alınamadı.</div>'}</section>
      <section class="glass card-box"><div class="label-red">ŞARKI SÖZLERİ</div>
        ${t.lyrics && t.lyrics.text ? `<div class="tr-lyrics">${esc(t.lyrics.text)}</div>${t.lyrics.source ? `<div class="muted" style="font-size:11px">${esc(t.lyrics.source)}</div>` : ''}` : '<div class="muted" style="font-size:13px">Bu şarkı için YouTube Music’te söz bulunmuyor.</div>'}</section>
    </div>
    ${related.map((s, i) => shelfHtml(s, i + 1)).join('')}`;
  bindCards(v, [{ items: queue }, ...related]);
  const playIt = { ...it, videoId: t.videoId, title: t.title || it.title };
  $('#trPlay').onclick = () => playItem(playIt);
  $('#trRadio').onclick = () => R.play({ ...playIt, playlistId: t.playlistId || ('RDAMVM' + t.videoId) });
  $('#trAdd').onclick = () => openAddToPlaylist(playIt);
  $('#trLike').onclick = async () => {
    const b = $('#trLike'); const want = !b.classList.contains('on');
    b.disabled = true; const r = await R.likeId({ videoId: t.videoId, want }); b.disabled = false;
    if (r.ok) { b.classList.toggle('on', want); b.setAttribute('aria-pressed', want); toast(want ? 'Beğenilenlere eklendi' : 'Beğenilenlerden çıkarıldı'); } else toast(r.message);
  };
  $$('[data-artist]', v).forEach(b => b.onclick = () => { const a = t.artists[+b.dataset.artist]; go('page', { type: 'artist', browseId: a.id, id: a.id, title: a.name }); });
  $('[data-album]', v)?.addEventListener('click', () => go('page', { type: 'album', browseId: t.album.id, id: t.album.id, title: t.album.name }));
  setAmbient(t.thumb, t.title || 'x');
}

// ------------------------------------------------------------ şimdi çalıyor sayfası
function renderNow(v) {
  v.innerHTML = `<div class="now-wrap"><div class="now-main">${npCard(true)}</div>
    <div class="now-side"><section class="glass card-box"><span class="label-red">SIRADAKİ</span><div class="queue" id="queue"></div></section>${eqCard()}</div></div>`;
  bindNp(v); bindEq(v); drawQueue();
}
function drawQueue() {
  const q = $('#queue'); if (!q) return;
  q.innerHTML = S.queue.length ? S.queue.map(x => `<button class="qi ${x.current ? 'cur' : ''}" data-q="${x.i}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="eager" referrerpolicy="no-referrer">` : '<span class="qph"></span>'}<span style="min-width:0"><div class="t">${esc(x.title)}</div><div class="a">${esc(x.artist)} · ${esc(x.duration)}</div></span></button>`).join('')
    : '<div class="muted" style="font-size:13px">Sıra boş. Bir liste ya da albüm çaldığında burada görünür.</div>';
  $$('[data-q]', q).forEach(b => b.onclick = () => R.cmd('queuePlay', +b.dataset.q));
  $$('img', q).forEach(im => im.addEventListener('error', () => { im.style.visibility = 'hidden'; }, { once: true }));
}

// ------------------------------------------------------------ ayarlar
async function renderSettings(v) {
  S.settings = await R.getSettings();
  if (S.settings.loggedIn && !S.account?.loggedIn) await loadAccount(true);
  const s = S.settings;
  const row = (k, h, d) => `<div class="set-row"><div><div class="h">${h}</div><div class="d">${d}</div></div>${sw(k, '', s[k])}</div>`;
  v.innerHTML = `<h1 class="greet">Ayarlar</h1>
  <div class="set-grid">
    <section class="glass card-box"><span class="label-red">OYNATMA</span>
      ${row('backgroundPlay', 'Arka planda çalmaya devam et', 'Pencereyi kapatınca müzik durmaz, tepside kalır')}
      ${row('tray', 'Sistem tepsisinde göster', 'Saatin yanındaki simgeden hızlı kontrol')}
      ${row('miniOnTop', 'Mini oynatıcı her zaman üstte', 'Diğer pencerelerin üzerinde kalır')}
      ${row('globalShortcuts', 'Genel kısayollar', 'Medya tuşları ve Ctrl+Alt kısayolları her yerde çalışır')}
      ${row('startWithWindows', 'Windows ile başlat', 'Açılışta tepside küçültülmüş başlar')}
      ${row('spatial', '3D uzamsal ses', 'Stereo sahneyi genişletir')}
      ${row('normalize', 'Ses normalleştirme', 'Şarkılar arası ses farkını azaltır')}
    </section>
    <section class="glass card-box"><span class="label-red">HESAP</span>
      ${S.account?.loggedIn ? `<div class="acc-card">${avatarHtml(S.account, true)}<div style="min-width:0;flex:1"><div class="n">${esc(S.account.name || 'Google hesabı')}</div><div class="e">${esc(S.account.email || 'E-posta bilgisi alınamadı')}</div>${S.account.handle ? `<div class="h">${esc(S.account.handle)}</div>` : ''}</div><button class="btn-ghost" id="logoutBtn">Çıkış yap</button></div>
        <div class="set-row"><div><div class="h">Bağlantı türü</div><div class="d">${S.account.mode === 'cookie' ? 'Tarayıcı oturumu: kitaplık ve Premium açık' : 'Cihaz kodu: kitaplık kapalı'}</div></div><button class="btn-ghost" id="reCk">${S.account.mode === 'cookie' ? 'Yenile' : 'Tarayıcı oturumuyla bağlan'}</button></div>`
        : `<div class="set-row"><div><div class="h">Giriş yapılmadı</div><div class="d">Kitaplığın ve Premium için hesabını bağla.</div></div><button class="btn-accent" id="loginBtn">Giriş yap</button></div>`}
      <div class="d" style="font-size:12px;color:var(--dim);margin-top:8px">Reklamsız dinleme için hesabında YouTube Premium olmalı.</div>
      <span class="label-red" style="margin-top:14px">SPOTIFY</span>
      <div class="set-row"><div><div class="h">Spotify hesabı</div><div class="d">Spotify listelerin ve beğenilerin Ritim62’de</div></div><button class="btn-sp" id="goSp">Spotify’a git</button></div>
      <span class="label-red" style="margin-top:14px">GÜNCELLEMELER</span>
      <div class="set-row"><div><div class="h">Sürüm ${esc(s.version || '')}</div><div class="d" id="updMsg">Denetlenmedi</div><div class="upd-bar" id="updBar" hidden><i></i></div></div><button class="btn-ghost" id="updBtn">Güncellemeleri denetle</button></div>
      <div class="set-row"><div><div class="h">Tanılama günlüğü</div><div class="d">Beğeni ve çalma listesi işlemlerinin ayrıntılı kaydı. Bir şey ters giderse bu dosyayı gönder.</div></div><div style="display:flex;gap:8px"><button class="btn-ghost" id="diagShow">Göster</button><button class="btn-ghost" id="diagBtn">Dosyayı aç</button></div></div>
      <pre class="diag-view" id="diagView" hidden></pre>
      ${row('autoUpdate', 'Otomatik güncelle', 'Yeni sürümleri GitHub’dan indirir ve müzik çalmıyorken kendiliğinden kurar')}
      <span class="label-red" style="margin-top:14px">KLAVYE KISAYOLLARI</span>
      <div class="keys">
        <span>Oynat / Duraklat</span><kbd>Boşluk</kbd><span>Sonraki / Önceki</span><kbd>Ctrl + → / ←</kbd>
        <span>Ses aç / kıs</span><kbd>Ctrl + ↑ / ↓</kbd><span>Sessiz</span><kbd>M</kbd>
        <span>Mini oynatıcı</span><kbd>Ctrl + M</kbd><span>Ara</span><kbd>Ctrl + K</kbd>
        <span>Beğen</span><kbd>Ctrl + L</kbd><span>Karıştır</span><kbd>Ctrl + S</kbd>
        <span>Şarkı / Video</span><kbd>Ctrl + Shift + V</kbd><span>Her yerden oynat/duraklat</span><kbd>Ctrl + Alt + Boşluk</kbd>
        <span>Her yerden mini oynatıcı</span><kbd>Ctrl + Alt + M</kbd><span>Medya tuşları</span><kbd>Klavyedeki ▶ ⏭ ⏮</kbd>
      </div>
    </section>
  </div>
  <div class="sign"><span>Ritim62 · sürüm ${esc(s.version || '1.0.0')}</span><span>Hazırlayan: <b>CANER62</b></span></div>`;
  bindSwitches(v);
  $('#loginBtn')?.addEventListener('click', () => startLogin());
  $('#logoutBtn')?.addEventListener('click', () => { R.logout(); });
  $('#reCk')?.addEventListener('click', () => openConnect('cookie'));
  $('#goSp')?.addEventListener('click', () => go('spotify'));
  $('#updBtn').onclick = () => { if (S.upd?.state === 'ready') R.update.install(); else { R.update.check(); drawUpd({ state: 'checking' }); } };
  $('#diagBtn').onclick = () => R.diagOpen?.();
  $('#diagShow').onclick = async () => { const pre = $('#diagView'); if (!pre.hidden) { pre.hidden = true; return; } pre.textContent = (await R.diagRead?.()) || 'Günlük boş.'; pre.hidden = false; pre.scrollTop = pre.scrollHeight; };
  drawUpd(await R.update.get());
}

// ------------------------------------------------------------ giriş
function startLogin() { openConnect(); }
function openConnect(step) {
  $('#loginModal').hidden = false; R.videoRect(null); R.overlay?.(true);
  $('#lmTitle').textContent = 'Google hesabını bağla';
  const b = $('#lmBody');
  if (step === 'ext') return openExt(b);
  if (step !== 'cookie') {
    b.innerHTML = `<p>Kitaplık, beğeniler ve Premium ile reklamsız dinleme için birinci yolu öneriyoruz.</p>
      <div class="choice"><button class="choice-btn rec" id="chExt"><b>Chrome eklentisiyle bağlan <em>en kolay</em></b><span>Eklentiyi bir kez kur, sonra tek tıkla bağlan</span></button>
      <button class="choice-btn" id="chCookie"><b>Cookie değerini elle yapıştır</b><span>Chrome Geliştirici Araçları’ndan kopyala-yapıştır</span></button>
      <button class="choice-btn" id="chDevice"><b>Cihaz koduyla bağlan</b><span>Yalnızca hesap adı görünür, kitaplık gelmez</span></button></div>`;
    $('#chExt').onclick = () => openConnect('ext');
    $('#chCookie').onclick = () => openConnect('cookie');
    $('#chDevice').onclick = () => { b.innerHTML = loading('Google’dan giriş kodu alınıyor…'); R.login(); };
    return;
  }
  b.innerHTML = `<ol class="steps">
      <li>Chrome’da <b>music.youtube.com</b>’u aç, hesabınla girişli olsun. <button class="link-btn" id="ckOpen">Aç</button></li>
      <li><kbd>F12</kbd> ile Geliştirici Araçları’nı aç, <b>Ağ (Network)</b> sekmesine geç, sayfayı <kbd>F5</kbd> ile yenile.</li>
      <li>Filtre kutusuna <b>browse</b> yaz ve çıkan isteğe tıkla.</li>
      <li><b>Başlıklar → İstek Başlıkları</b> içinde <b>cookie</b> satırına sağ tıkla, <b>Değeri kopyala</b> de.</li>
      <li>Aşağıya yapıştır ve <b>Bağlan</b>’a bas.</li></ol>
    <textarea id="ckText" class="ck-text" placeholder="cookie değerini buraya yapıştır" spellcheck="false"></textarea>
    <p style="font-size:12px">Bu bilgi oturum anahtarın gibidir: yalnızca bu bilgisayarda, Windows şifrelemesiyle saklanır ve Google dışında hiçbir yere gönderilmez. Kimseyle paylaşma.</p>
    <div class="modal-actions"><button class="btn-ghost" id="ckBack">Geri</button><button class="btn-ghost" id="ckPaste">Panodan yapıştır</button><button class="btn-accent" id="ckGo">Bağlan</button></div>
    <p id="ckMsg"></p>`;
  $('#ckOpen').onclick = () => R.openYtm();
  const ta = $('#ckText'); setTimeout(() => ta.focus(), 50);
  $('#ckPaste').onclick = async () => { const t = await R.readClipboard(); ta.value = t || ''; $('#ckMsg').textContent = t ? 'Yapıştırıldı. Şimdi Bağlan’a bas.' : 'Pano boş görünüyor; Chrome’da cookie değerini tekrar kopyala.'; };
  $('#ckBack').onclick = () => openConnect();
  $('#ckGo').onclick = async () => {
    let txt = $('#ckText').value.trim();
    if (!txt) { const c = (await R.readClipboard() || '').trim(); if (/SAPISID=/.test(c)) { txt = c; } }
    if (!txt) { $('#ckMsg').textContent = 'Önce cookie değerini yapıştır (Ctrl+V, sağ tık → Yapıştır ya da “Panodan yapıştır”).'; return; }
    $('#ckGo').disabled = true; $('#ckMsg').innerHTML = '<span class="spin" style="display:inline-block;vertical-align:middle"></span> Bağlanıyor…';
    const r = await R.connectCookie(txt);
    $('#ckText').value = '';
    if (r.ok) {
      const a = r.account || {};
      b.innerHTML = `<p class="ok-big">Bağlandı</p><div class="acc-card" style="border:0;justify-content:center">${avatarHtml(a, true)}<div style="text-align:left"><div class="n">${esc(a.name || 'Google hesabı')}</div><div class="e">${esc(a.email || '')}</div></div></div>`;
      S.account = a; drawAccount(); setTimeout(closeLogin, 1800);
    } else { $('#ckGo').disabled = false; $('#ckMsg').textContent = r.message; }
  };
}
let lmTimer = null;
async function openExt(b) {
  const dir = await R.extPrepare();
  b.innerHTML = `<p>Eklentiyi Chrome’a <b>bir kez</b> kurman yeterli; sonraki bağlantılar tek tık.</p>
    <ol class="steps">
      <li>Chrome’un adres çubuğuna <b>chrome://extensions</b> yaz ve Enter’a bas. <button class="link-btn" id="exCopyUrl">Adresi kopyala</button></li>
      <li>Sağ üstteki <b>Geliştirici modu</b> anahtarını aç.</li>
      <li><b>Paketlenmemiş öğe yükle</b>’ye tıkla ve şu klasörü seç:<div class="path">${esc(dir)}</div>
        <button class="link-btn" id="exCopyPath">Yolu kopyala</button> · <button class="link-btn" id="exOpen">Klasörü aç</button></li>
      <li>Chrome’da <b>music.youtube.com</b>’da hesabınla girişli ol. <button class="link-btn" id="exYtm">Aç</button></li>
      <li>Sağ üstteki yapboz simgesinden <b>Ritim62 Bağlayıcı</b>’yı aç ve <b>Ritim62’ye bağla</b>’ya bas.</li>
    </ol>
    <p class="wait"><span class="spin" style="display:inline-block;vertical-align:middle;margin-right:8px"></span>Eklentiden bağlantı bekleniyor… (bu pencere açık kalsın)</p>
    <div class="modal-actions"><button class="btn-ghost" id="exBack">Geri</button></div>`;
  $('#exCopyUrl').onclick = async () => { try { await navigator.clipboard.writeText('chrome://extensions'); $('#exCopyUrl').textContent = 'Kopyalandı'; } catch { } };
  $('#exCopyPath').onclick = () => { R.extCopyPath(); $('#exCopyPath').textContent = 'Kopyalandı'; };
  $('#exOpen').onclick = () => R.extOpenFolder();
  $('#exYtm').onclick = () => R.openYtm();
  $('#exBack').onclick = () => { R.extStop(); openConnect(); };
}
function closeLogin() { R.extStop?.(); $('#loginModal').hidden = true; clearInterval(lmTimer); R.overlay?.(false); requestAnimationFrame(reportVideo); }
$('#lmClose').onclick = closeLogin;
R.onLogin?.((d) => {
  const b = $('#lmBody');
  if (d.step === 'wait') { if (!$('.code', b)) b.innerHTML = loading('Google’dan giriş kodu alınıyor…'); return; }
  if (d.step === 'code') {
    $('#loginModal').hidden = false; R.videoRect(null); R.overlay?.(true);
    let left = d.expiresIn || 1800;
    b.innerHTML = `<p>Kendi tarayıcında aşağıdaki adımları izle. Şifren Ritim62’ye hiç girmez.</p>
      <ol class="steps"><li><b>${esc(d.url)}</b> adresini aç</li><li>Bu kodu gir</li><li>Google hesabını seç ve izin ver</li></ol>
      <div class="code" id="lmCode">${esc(d.code)}</div>
      <div class="modal-actions"><button class="btn-accent" id="lmOpen">Tarayıcıda aç</button><button class="btn-ghost" id="lmCopy">Kodu kopyala</button></div>
      <p id="lmLeft"></p>`;
    $('#lmOpen').onclick = () => R.openDevice(d.url);
    $('#lmCopy').onclick = async () => { try { await navigator.clipboard.writeText(d.code); $('#lmCopy').textContent = 'Kopyalandı'; } catch { } };
    clearInterval(lmTimer);
    const tick = () => { left--; const el = $('#lmLeft'); if (el) el.textContent = left > 0 ? `Onay bekleniyor… kod ${Math.floor(left / 60)} dk ${left % 60} sn geçerli` : 'Kodun süresi doldu, Kapat’a basıp tekrar dene.'; if (left <= 0) clearInterval(lmTimer); };
    tick(); lmTimer = setInterval(tick, 1000);
    return;
  }
  if (d.step === 'done') {
    clearInterval(lmTimer);
    const a = d.account;
    $('#loginModal').hidden = false;
    b.innerHTML = a ? `<p class="ok-big">Bağlandı</p><div class="acc-card" style="border:0;justify-content:center">${avatarHtml(a, true)}<div style="text-align:left"><div class="n">${esc(a.name || 'Google hesabı')}</div><div class="e">${esc(a.email || '')}</div></div></div>`
      : '<p class="ok-big">Bağlandı. Kitaplığın yükleniyor.</p>';
    if (a) { S.account = a; drawAccount(); }
    setTimeout(closeLogin, 2200);
    return;
  }
  if (d.step === 'error') {
    clearInterval(lmTimer);
    b.innerHTML = `<p>Giriş tamamlanamadı.</p><p><small>${esc(d.message)}</small></p><div class="modal-actions"><button class="btn-accent" id="lmRetry">Tekrar dene</button></div>`;
    $('#lmRetry').onclick = startLogin;
  }
});

// ------------------------------------------------------------ video alanını ana sürece bildir
function reportVideo() {
  const slot = $('#view [data-video-slot]');
  if (!slot || !S.state.title || curMode() === 'song' || !$('#loginModal').hidden) return R.videoRect(null);
  const r = slot.getBoundingClientRect(), m = $('#main').getBoundingClientRect();
  const top = Math.max(r.top, m.top + 64), bottom = Math.min(r.bottom, m.bottom);
  if (bottom - top < 40 || r.width < 40) return R.videoRect(null);
  R.videoRect({ x: r.left, y: top, width: r.width, height: bottom - top });
}
$('#main').addEventListener('scroll', () => requestAnimationFrame(reportVideo), { passive: true });
window.addEventListener('resize', () => requestAnimationFrame(reportVideo));
R.onRelayout?.(() => requestAnimationFrame(reportVideo));
new ResizeObserver(() => requestAnimationFrame(reportVideo)).observe(document.body);

// ------------------------------------------------------------ alt oynatıcı
$('#dPlay').onclick = () => R.cmd('toggle');
$('#dNext').onclick = () => R.cmd('next');
$('#dPrev').onclick = () => R.cmd('prev');
$('#dShuffle').onclick = () => R.cmd('shuffle');
$('#dRepeat').onclick = () => R.cmd('repeat');
$('#dLike').onclick = () => R.cmd('like');
$('#dAdd').onclick = () => openAddToPlaylist(null);
$('#dMute').onclick = () => R.cmd('mute');
$('#dMini').onclick = () => R.mini();
let seeking = false;
const seek = $('#dSeek');
seek.oninput = () => { seeking = true; seek.style.setProperty('--p', seek.value / 10 + '%'); $('#dTime').textContent = fmt(seek.value / 1000 * (S.state.duration || 0)); };
seek.onchange = () => { R.cmd('seek', seek.value / 1000 * (S.state.duration || 0)); seeking = false; };
const vol = $('#dVol');
vol.oninput = () => { vol.style.setProperty('--p', vol.value + '%'); R.cmd('volume', +vol.value); };

let lastTitle = '';
function onState(st) {
  const prevHad = !!S.state.title;
  S.state = { ...S.state, ...st };
  $('#dTitle').textContent = st.title || 'Bir şey çalmıyor';
  $('#dArtist').textContent = st.title ? [st.artist, st.album].filter(Boolean).join(' · ') : 'Kapaklardan birini seç';
  $('#dArt').style.backgroundImage = st.art ? `url('${st.art}')` : '';
  $('#dPlayIc').innerHTML = st.paused ? PLAY : PAUSE;
  $('#dLike').classList.toggle('on', !!st.liked);
  $('#dShuffle').classList.toggle('on', !!st.shuffle);
  $('#dRepeat').classList.toggle('on', st.repeat && st.repeat !== 'NONE');
  $('#dDur').textContent = fmt(st.duration);
  if (!seeking) { $('#dTime').textContent = fmt(st.time); const p = st.duration ? st.time / st.duration * 1000 : 0; seek.value = p; seek.style.setProperty('--p', p / 10 + '%'); }
  window.Viz?.setPlaying(!st.paused && !!st.title, !!st.eqActive);
  $$('[data-np-t]').forEach(e => e.textContent = st.title || 'Bir şey çalmıyor');
  $$('[data-np-a]').forEach(e => e.textContent = st.artist || 'Ritim62');
  if (st.title !== lastTitle) {
    lastTitle = st.title;
    if (st.title) { setAmbient(st.art, st.title); document.title = `${st.title} · Ritim62`; }
    $$('[data-video-slot]').forEach(s => { s.style.backgroundImage = st.art ? `url('${st.art}')` : ''; const sa = $('.song-art', s); if (sa) sa.style.backgroundImage = s.style.backgroundImage; const e = $('.empty', s); if (e && st.title) e.remove(); });
    $$('.trk').forEach(b => b.classList.toggle('cur', $('.tt', b)?.textContent === st.title));
  }
  syncSeg();
  if (!prevHad && st.title) requestAnimationFrame(reportVideo);
}
R.onState(onState);
R.onLevels?.((lv) => window.Viz?.feed(lv));
R.onQueue?.((q) => { S.queue = q || []; drawQueue(); });
let toastT = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), Math.min(8000, 2600 + String(msg).length * 40)); }
R.onToast?.((m) => toast(m));
R.onAuth?.(() => { S.home = null; if (S.view === 'home') render(); loadLib(); loadAccount(true); });
R.onReload?.(() => { S.home = null; render(); loadLib(); loadAccount(true); });

// ------------------------------------------------------------ arama ve kısayollar
const si = $('#searchInput');
si.addEventListener('keydown', (e) => { if (e.key === 'Enter' && si.value.trim()) { go('search', si.value.trim()); si.blur(); } });
document.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range';
  const c = e.ctrlKey || e.metaKey;
  if (c && e.key.toLowerCase() === 'k') { e.preventDefault(); si.focus(); si.select(); return; }
  if (typing) return;
  if (e.code === 'Space') { e.preventDefault(); R.cmd('toggle'); }
  else if (c && e.key === 'ArrowRight') R.cmd('next');
  else if (c && e.key === 'ArrowLeft') R.cmd('prev');
  else if (c && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); vol.value = Math.max(0, Math.min(100, +vol.value + (e.key === 'ArrowUp' ? 5 : -5))); vol.oninput(); }
  else if (!c && e.key.toLowerCase() === 'm') R.cmd('mute');
  else if (c && e.key.toLowerCase() === 'm') R.mini();
  else if (c && e.key.toLowerCase() === 'l') R.cmd('like');
  else if (c && e.key.toLowerCase() === 's') { e.preventDefault(); R.cmd('shuffle'); }
  else if (c && e.shiftKey && e.key.toLowerCase() === 'v') setMode(curMode() === 'video' ? 'song' : 'video');
  else if (S.view === 'home' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const n = S.active + (e.key === 'ArrowRight' ? 1 : -1); if (n >= 0 && n < S.flow.length) { S.active = n; drawFlow(); } }
});

// ------------------------------------------------------------ güncellemeler
S.upd = null;
function drawUpd(u) {
  S.upd = u;
  const tag = $('#verTag');
  if (tag && S.settings) tag.textContent = u.state === 'installing' ? `${u.version} kuruluyor…` : u.state === 'ready' ? `${u.version} hazır · kur` : u.state === 'downloading' ? `sürüm ${S.settings.version} · %${u.percent || 0}` : 'sürüm ' + S.settings.version;
  tag?.classList.toggle('ver-new', u.state === 'ready');
  const msg = $('#updMsg'), btn = $('#updBtn'), bar = $('#updBar');
  if (!msg) return;
  const map = {
    idle: 'Denetlenmedi', checking: 'GitHub’da yeni sürüm aranıyor…', latest: 'En güncel sürümü kullanıyorsun.',
    downloading: `Yeni sürüm ${esc(u.version || '')} indiriliyor… %${u.percent || 0}`, ready: `Yeni sürüm ${esc(u.version || '')} indirildi.${u.auto ? ' Müzik çalmıyorken kendiliğinden kurulacak.' : ''}`, installing: `Yeni sürüm ${esc(u.version || '')} kuruluyor…`,
    error: esc(u.message || 'Denetlenemedi'), dev: esc(u.message || '')
  };
  msg.innerHTML = map[u.state] || '';
  bar.hidden = u.state !== 'downloading'; if (!bar.hidden) $('i', bar).style.width = (u.percent || 0) + '%';
  btn.textContent = u.state === 'ready' ? 'Şimdi kur' : 'Güncellemeleri denetle';
  btn.className = u.state === 'ready' ? 'btn-accent' : 'btn-ghost';
  btn.disabled = u.state === 'checking' || u.state === 'downloading';
}
R.update?.onStatus((u) => drawUpd(u));
$('#verTag').addEventListener('click', () => go('settings'));

// ------------------------------------------------------------ Spotify
S.spTab = 'playlists'; S.spNow = null;
const SP_TABS = [['playlists', 'Çalma Listelerim'], ['liked', 'Beğenilenler'], ['top', 'En Çok Dinlediklerim'], ['recent', 'Son Çalınanlar']];
async function renderSpotify(v) {
  v.innerHTML = '<h1 class="greet sp-title">Spotify</h1>' + loading('Spotify hesabına bakılıyor…');
  const st = await R.sp.status();
  if (!st.connected) return spSetup(v, st);
  const p = st.profile || {};
  v.innerHTML = `<div class="sp-head glass">
      ${p.photo ? `<span class="avatar big" style="background-image:url('${esc(p.photo)}')"></span>` : `<span class="avatar big sp-av">${esc((p.name || 'S')[0].toUpperCase())}</span>`}
      <div style="min-width:0;flex:1"><div class="sp-badge">SPOTIFY HESABI BAĞLI</div><div class="sp-name">${esc(p.name || 'Spotify')}</div>
        <div class="muted" style="font-size:13px">${esc([p.email, p.plan === 'premium' ? 'Premium' : (p.plan ? 'Ücretsiz' : ''), p.country].filter(Boolean).join(' · '))}</div></div>
      <button class="btn-ghost" id="spOut">Bağlantıyı kes</button></div>
    ${st.error ? spErrorHtml(st.error, st) : ''}
    <div class="sp-tabs">${SP_TABS.map(([k, l]) => `<button class="chip ${S.spTab === k ? 'on sp-on' : ''}" data-sptab="${k}">${l}</button>`).join('')}</div>
    <div id="spBody">${loading()}</div>
    <p class="muted" style="font-size:12px;margin-top:18px">Şarkılar YouTube Music’te bulunup çalınır. Spotify’ın kendi hazırladığı listeler (Discover Weekly gibi) Spotify kuralları gereği dışarıya açılmadığı için görünmeyebilir.</p>`;
  $('#spOut').onclick = async () => { await R.sp.logout(); render(); };
  $$('[data-sptab]', v).forEach(b => b.onclick = () => { S.spTab = b.dataset.sptab; renderSpotify(v); });
  const body = $('#spBody');
  try {
    if (S.spTab === 'playlists') {
      const items = await R.sp.list('playlists');
      body.innerHTML = items.length ? `<div class="grid">${items.map((it, i) => cardHtml(it, 0, i)).join('')}</div>` : '<div class="notice">Çalma listesi bulunamadı.</div>';
      bindCards(body, [{ items }]);
    } else {
      spTracks(body, await R.sp.list(S.spTab), SP_TABS.find(t => t[0] === S.spTab)[1]);
    }
  } catch (e) { if (st.error && /SP403/.test(String(e.message || e))) body.innerHTML = ''; else body.innerHTML = spErrorHtml(String(e.message || e), st); }
  bindSpError(v, st);
}
// Spotify 403: geliştirici modundaki uygulamaya bu Spotify hesabı eklenmemiş
function spErrorHtml(msg, st) {
  msg = String(msg).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  if (/SP403/.test(msg)) {
    const raw = msg.split('SP403|')[1] || '';
    return `<section class="glass card-box sp-err">
      <div class="sp-badge" style="color:#FFB020">SPOTIFY ERİŞİMİ KAPALI (403)</div>
      <p style="margin:0;line-height:1.6">Giriş başarılı ama Spotify verileri vermiyor. Spotify, geliştirici modundaki uygulamalara yalnızca <b>izin listesine eklenen hesapların</b> erişmesine izin veriyor. Kendi hesabını bir kez eklemen yeterli:</p>
      <ol class="steps">
        <li><button class="link-btn sp-link" data-sp-dash>developer.spotify.com/dashboard</button> → <b>Ritim62</b> uygulamasını aç.</li>
        <li><b>Settings</b> → <b>User Management</b> sekmesine geç.</li>
        <li>Ritim62’ye bağladığın Spotify hesabının <b>adını</b> ve <b>e-postasını</b> yaz, <b>Add user</b>’a bas.</li>
        <li>Buraya dönüp <b>Yeniden bağlan</b>’a bas.</li>
      </ol>
      <p class="muted" style="margin:0;font-size:12px">Not: Tarayıcıda Spotify’a hangi hesapla girdiysen o hesabı eklemelisin. Spotify ayrıca geliştirici uygulamaları için uygulama sahibinin hesabında Premium isteyebilir.${raw ? `<br>Spotify’ın mesajı: “${esc(raw.slice(0, 200))}”` : ''}</p>
      <div style="display:flex;gap:10px"><button class="btn-sp" data-sp-relogin>Yeniden bağlan</button><button class="btn-ghost" data-sp-dash>Spotify panelini aç</button></div>
      <p class="muted" data-sp-msg style="margin:0;font-size:13px"></p>
    </section>`;
  }
  return `<div class="notice" style="margin-top:12px">Spotify’dan alınamadı: ${esc(msg)}</div>`;
}
function bindSpError(root, st) {
  $$('[data-sp-dash]', root).forEach(b => b.onclick = () => R.openUrl('https://developer.spotify.com/dashboard'));
  $$('[data-sp-relogin]', root).forEach(b => b.onclick = async () => {
    const m = $('[data-sp-msg]', root); b.disabled = true;
    if (m) m.textContent = 'Tarayıcıda açılan Spotify sayfasında izin ver…';
    const r = await R.sp.login(st.clientId);
    b.disabled = false;
    if (r.ok) render(); else if (m) m.textContent = r.message;
  });
}
function spTracks(box, tracks, title) {
  box.innerHTML = tracks.length ? `<div style="display:flex;gap:10px;margin:4px 0 14px"><button class="btn-sp" id="spAll">Tümünü çal</button><button class="btn-ghost" id="spShuf">Karıştırarak çal</button><span class="muted" style="align-self:center;font-size:13px">${tracks.length} şarkı</span></div>
    <div class="tracks">${tracks.map((t, i) => trackHtml(t, i, 0)).join('')}</div>` : `<div class="notice">${esc(title)} boş.</div>`;
  $$('.trk', box).forEach(b => b.onclick = () => R.sp.play(tracks, +b.dataset.i));
  $('#spAll', box)?.addEventListener('click', () => R.sp.play(tracks, 0));
  $('#spShuf', box)?.addEventListener('click', () => { const t = tracks.slice(); for (let i = t.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [t[i], t[j]] = [t[j], t[i]]; } R.sp.play(t, 0); });
  markSp();
}
async function renderSpPage(v, it) {
  v.innerHTML = loading('Spotify listesi alınıyor…');
  const tracks = await R.sp.list('playlist', it.id);
  v.innerHTML = `<div class="page-head"><div class="art" style="${it.thumb ? bg(it.thumb) : 'background:linear-gradient(135deg,#1DB954,#14121E)'}"></div><div><div class="label-red" style="color:#1ED760">SPOTIFY ÇALMA LİSTESİ</div><h1>${esc(it.title)}</h1><div class="muted">${esc(it.subtitle)}</div></div></div><div id="spList"></div>`;
  spTracks($('#spList'), tracks, it.title);
  setAmbient(it.thumb, it.title);
}
function markSp() { $$('.trk').forEach(b => { const on = S.spNow != null && +b.dataset.i === S.spNow.index && S.view !== 'home'; if (S.spNow) b.classList.toggle('sp-cur', on); }); }
R.sp?.onQueue((q) => { S.spNow = q.active ? q : null; markSp(); });
R.sp?.onChanged(() => { if (S.view === 'spotify') render(); });
function spSetup(v, st) {
  v.innerHTML = `<h1 class="greet sp-title">Spotify</h1>
    <section class="glass card-box sp-setup">
      <div class="sp-badge">SPOTIFY HESABINI BAĞLA</div>
      <p class="muted" style="margin:0;line-height:1.6">Spotify, hesabına bağlanan her uygulamanın kendi geliştirici kaydını ister. Bunu <b>bir kez</b>, 2 dakikada yapıyorsun; sonra çalma listelerin, beğenilerin ve en çok dinlediklerin Ritim62’de görünür.</p>
      <ol class="steps">
        <li><button class="link-btn sp-link" id="spDash">developer.spotify.com/dashboard</button> adresini aç, Spotify hesabınla giriş yap.</li>
        <li><b>Create app</b>’e bas. App name: <b>Ritim62</b>, açıklamaya istediğini yaz.</li>
        <li><b>Redirect URI</b> kutusuna şunu ekle: <span class="path" style="display:inline-block">${esc(st.redirect)}</span> <button class="link-btn sp-link" id="spCopyR">Kopyala</button></li>
        <li><b>Web API</b> kutucuğunu işaretle, şartları onayla ve <b>Save</b>’e bas.</li>
        <li>Açılan sayfadaki <b>Client ID</b>’yi kopyala, aşağıya yapıştır.</li>
      </ol>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <input id="spId" class="sp-input" placeholder="Client ID (32 karakter)" value="${esc(st.clientId)}" spellcheck="false">
        <button class="btn-ghost" id="spPaste">Panodan yapıştır</button>
        <button class="btn-sp" id="spGo">Spotify ile bağlan</button>
      </div>
      <p id="spMsg" class="muted" style="margin:0;font-size:13px"></p>
      <p class="muted" style="margin:0;font-size:12px">Şifren Ritim62’ye girmez: giriş Spotify’ın kendi sayfasında, tarayıcında yapılır. Oturum bu bilgisayarda Windows şifrelemesiyle saklanır.</p>
    </section>`;
  $('#spDash').onclick = () => R.openUrl('https://developer.spotify.com/dashboard');
  $('#spCopyR').onclick = async () => { await R.copy(st.redirect); $('#spCopyR').textContent = 'Kopyalandı'; };
  $('#spPaste').onclick = async () => { $('#spId').value = ((await R.readClipboard()) || '').trim(); };
  $('#spGo').onclick = async () => {
    const id = $('#spId').value.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) { $('#spMsg').textContent = 'Client ID 32 karakterlik harf-rakam dizisidir; Spotify panelinden kopyala.'; return; }
    $('#spGo').disabled = true;
    $('#spMsg').innerHTML = '<span class="spin" style="display:inline-block;vertical-align:middle;margin-right:8px"></span>Tarayıcında açılan Spotify sayfasında <b>Agree / Kabul et</b>’e bas…';
    const r = await R.sp.login(id);
    $('#spGo').disabled = false;
    if (r.ok) render(); else $('#spMsg').textContent = r.message;
  };
}

// ------------------------------------------------------------ hesap kartı
S.account = { loggedIn: false };
function avatarHtml(a, big) {
  const ini = esc(((a.name || a.email || '?').trim()[0] || '?').toUpperCase());
  return a.photo ? `<span class="avatar ${big ? 'big' : ''}" style="background-image:url('${esc(a.photo)}')"></span>` : `<span class="avatar ${big ? 'big' : ''}">${a.loggedIn ? ini : '<svg class="ic" viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"/></svg>'}</span>`;
}
async function loadAccount(force) {
  try { S.account = await R.account(force); } catch { S.account = { loggedIn: false }; }
  drawAccount();
}
function drawAccount() {
  const a = S.account || {};
  const box = $('#acct');
  box.classList.toggle('off', !a.loggedIn);
  box.innerHTML = a.loggedIn
    ? `${avatarHtml(a)}<span style="min-width:0;flex:1"><div class="n">${esc(a.name || 'Google hesabı')}</div><div class="e">${esc(a.email || a.handle || 'Bağlı')}</div></span><span class="dot" title="Bağlı"></span>`
    : `${avatarHtml(a)}<span style="min-width:0;flex:1"><div class="n">Giriş yapılmadı</div><div class="e">Hesabını bağlamak için tıkla</div></span><span class="dot"></span>`;
  box.title = a.loggedIn ? `Giriş yapılan hesap: ${[a.name, a.email].filter(Boolean).join(' · ')}` : 'Giriş yapılmadı';
  box.onclick = () => a.loggedIn ? go('settings') : startLogin();
  const top = $('#topAvatar');
  top.innerHTML = avatarHtml(a); top.title = box.title; top.onclick = box.onclick;
}

// ------------------------------------------------------------ yan menü kitaplığı
async function loadLib() {
  const box = $('#libList');
  try {
    const d = await R.library();
    if (!d.loggedIn) { box.innerHTML = '<button class="lib-row" id="sideLogin"><span class="ph"></span><span><div class="n">Giriş yap</div><div class="m">Kitaplığını görmek için</div></span></button>'; $('#sideLogin').onclick = () => startLogin(); return; }
    if (d.error) { box.innerHTML = '<button class="lib-row" id="sideCk"><span class="ph"></span><span><div class="n">Kitaplığı bağla</div><div class="m">Tarayıcı oturumuyla</div></span></button>'; $('#sideCk').onclick = () => openConnect('cookie'); return; }
    const items = [{ id: 'LM', type: 'playlist', playlistId: 'LM', title: 'Beğenilen Şarkılar', subtitle: 'Otomatik liste' }, ...d.items].slice(0, 40);
    box.innerHTML = items.map((it, i) => `<button class="lib-row" data-i="${i}">${(it.id === 'LM' || it.playlistId === 'LM') && !it.thumb ? '<span class="ph liked"><svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/></svg></span>' : it.thumb ? `<img src="${esc(it.thumb)}" alt="">` : '<span class="ph"></span>'}<span style="min-width:0"><div class="n">${esc(it.title)}</div><div class="m">${esc(it.subtitle)}</div></span></button>`).join('');
    $$('.lib-row', box).forEach(b => b.onclick = () => openItem(items[+b.dataset.i]));
  } catch { box.innerHTML = ''; }
}

(async function init() {
  S.settings = await R.getSettings();
  $('#verTag').textContent = 'sürüm ' + (S.settings.version || '');
  vol.value = S.settings.volume ?? 80; vol.style.setProperty('--p', vol.value + '%');
  updateEqLabel();
  render(); loadLib(); drawAccount(); loadAccount();
})();


// ------------------------------------------------------------ çalma listesine ekle
// it = null → şu an çalan şarkı
const PL = { videoId: null };
async function openAddToPlaylist(it) {
  const m = $('#plModal'), list = $('#plList');
  const title = it ? it.title : (S.state.title || '');
  const sub = it ? it.subtitle : (S.state.artist || '');
  $('#plSong').innerHTML = `<b>${esc(title || 'Çalan şarkı')}</b>${sub ? ` <span class="muted">· ${esc(sub)}</span>` : ''}`;
  list.innerHTML = loading(); $('#plName').value = ''; PL.videoId = null;
  m.hidden = false; R.videoRect(null); R.overlay?.(true);
  const r = await R.pl.list(it?.videoId || null);
  if (m.hidden) return;
  if (!r.ok) {
    list.innerHTML = `<div class="notice">${esc(r.message)}${r.needLogin ? '<br><button class="btn-accent" id="plLogin" style="margin-top:10px">Giriş yap</button>' : ''}</div>`;
    $('#plNew').hidden = true;
    const b = $('#plLogin'); if (b) b.onclick = () => { closeAddToPlaylist(); startLogin(); };
    return;
  }
  $('#plNew').hidden = false;
  PL.videoId = r.videoId;
  drawPl(r.playlists);
}
function drawPl(pls) {
  const list = $('#plList');
  list.innerHTML = pls.length ? pls.map((p, i) => `<div class="pl-row ${p.has ? 'on' : ''}">${p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : '<span class="ph"></span>'}<span class="n">${esc(p.title)}</span>
      <span class="pl-acts">${p.has ? '<span class="ck">✓ Listede</span>' : `<button class="ck" data-i="${i}" data-act="add">＋ Ekle</button>`}<button class="rm" data-i="${i}" data-act="rm" title="Bu listeden çıkar">− Çıkar</button></span></div>`).join('')
    : '<div class="notice">Henüz çalma listen yok. Aşağıdan yeni bir tane oluştur.</div>';
  $$('[data-act]', list).forEach(b => b.onclick = async () => {
    const p = pls[+b.dataset.i]; const add = b.dataset.act === 'add';
    b.disabled = true;
    const r = await R.pl.toggle({ playlistId: p.id, videoId: PL.videoId, add, addEp: p.addEp || null, remEp: p.remEp || null, title: p.title });
    b.disabled = false;
    if (r.ok) { p.has = add; drawPl(pls); toast(add ? (r.already ? `Bu şarkı zaten “${p.title}” listesinde` : `“${p.title}” listesine eklendi`) : `“${p.title}” listesinden çıkarıldı`); }
    else toast(r.message);
  });
}
function closeAddToPlaylist() { $('#plModal').hidden = true; R.overlay?.(false); requestAnimationFrame(reportVideo); }
$('#plClose').onclick = closeAddToPlaylist;
$('#plModal').addEventListener('click', (e) => { if (e.target.id === 'plModal') closeAddToPlaylist(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#plModal').hidden) closeAddToPlaylist(); });
$('#plNew').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('#plName').value.trim(); if (!name || !PL.videoId) return;
  const btn = $('#plNew button'); btn.disabled = true;
  const r = await R.pl.create({ title: name, videoId: PL.videoId, privacy: $('#plPriv').value });
  btn.disabled = false;
  if (r.ok) { toast(`“${name}” oluşturuldu ve şarkı eklendi`); closeAddToPlaylist(); if (S.view === 'library') go('library'); }
  else toast(r.message);
};
