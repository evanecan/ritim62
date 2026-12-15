'use strict';
const R = window.ritim;
const $ = (s) => document.querySelector(s);
const PLAY = '<path d="M8 5v14l11-7z"/>', PAUSE = '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>';
$('#play').onclick = () => R.cmd('toggle');
$('#next').onclick = () => R.cmd('next');
$('#prev').onclick = () => R.cmd('prev');
$('#expand').onclick = () => R.showMain();
// MINI etiketine ya da kapağa çift tıklama: ana pencere tam ekran
['#miniTag', '#art'].forEach(sel => $(sel)?.addEventListener('dblclick', () => R.showFull()));
$('#close').onclick = () => R.closeMini();
document.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); R.cmd('toggle'); } });
R.onState((st) => {
  $('#t').textContent = st.title || 'Bir şey çalmıyor';
  $('#a').textContent = st.artist || 'Ritim62';
  const u = st.art ? `url('${st.art}')` : '';
  $('#art').style.backgroundImage = u; $('#bg').style.backgroundImage = u;
  $('#pi').innerHTML = st.paused ? PLAY : PAUSE;
  dur = st.duration || 0;
  $('#td').textContent = fmt(dur);
  if (!seeking) { const p = dur ? st.time / dur * 1000 : 0; sk.value = p; sk.style.setProperty('--p', p / 10 + '%'); $('#tc').textContent = fmt(st.time); }
});

// ilerletme çubuğu: sürükle ya da tıkla; ← → ile 10 sn
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const sk = $('#sk');
let seeking = false, dur = 0, lastTime = 0;
sk.addEventListener('input', () => { seeking = true; sk.style.setProperty('--p', sk.value / 10 + '%'); $('#tc').textContent = fmt(sk.value / 1000 * dur); });
sk.addEventListener('change', () => { if (dur) R.cmd('seek', sk.value / 1000 * dur); setTimeout(() => { seeking = false; }, 600); });
R.onState((st) => { lastTime = st.time || 0; });
document.addEventListener('keydown', (e) => {
  if (e.target === sk) return;
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && dur) { e.preventDefault(); R.cmd('seek', Math.max(0, Math.min(dur - 1, lastTime + (e.key === 'ArrowRight' ? 10 : -10)))); }
});

// her zaman üstte aç/kapat
let onTop = true;
function drawPin() {
  $('#pin').classList.toggle('on', onTop);
  $('#pin').setAttribute('aria-label', `Her zaman üstte: ${onTop ? 'açık' : 'kapalı'}`);
  $('#pinLabel').textContent = onTop ? 'HER ZAMAN ÜSTTE' : 'NORMAL PENCERE';
}
R.getSettings().then(s => { onTop = s.miniOnTop !== false; drawPin(); });
R.onSettings?.((s) => { onTop = s.miniOnTop !== false; drawPin(); });
$('#pin').onclick = async () => { onTop = !onTop; drawPin(); await R.setSettings({ miniOnTop: onTop }); };
