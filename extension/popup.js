// Ritim62 Bağlayıcı – yalnızca kullanıcı düğmeye bastığında, yalnızca bu bilgisayardaki Ritim62'ye gönderir
const msg = document.getElementById('msg'), btn = document.getElementById('go');
const say = (t, cls) => { msg.className = cls || ''; msg.innerHTML = t; };
const esc = (x) => String(x || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

btn.onclick = async () => {
  btn.disabled = true;
  say('Oturum okunuyor…');
  try {
    const list = await chrome.cookies.getAll({ url: 'https://music.youtube.com/' });
    if (!list.some(c => c.name === 'SAPISID')) {
      say('Chrome’da YouTube Music oturumu yok. Önce <a href="https://music.youtube.com/" target="_blank">music.youtube.com</a>’da hesabınla giriş yap, sonra tekrar dene.', 'err');
      btn.disabled = false; return;
    }
    const cookie = list.map(c => `${c.name}=${c.value}`).join('; ');
    say('Ritim62’ye gönderiliyor…');
    const r = await fetch('http://127.0.0.1:47862/ritim62/baglan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookie })
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) say(`Bağlandı${d.name ? ': <b>' + esc(d.name) + '</b>' : ''}${d.email ? '<br>' + esc(d.email) : ''}`, 'ok');
    else say(esc(d.message || 'Ritim62 bağlantıyı kabul etmedi.'), 'err');
  } catch (e) {
    say('Ritim62’ye ulaşılamadı. Ritim62 açık mı? Ayarlar → Giriş yap → “Chrome eklentisiyle bağlan” penceresini açıp tekrar dene.', 'err');
  }
  btn.disabled = false;
};
