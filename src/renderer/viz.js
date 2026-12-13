// Ritim62 – çalarken ekolayzır animasyonu (güçlü ama yumuşak)
'use strict';
(function () {
  const N = 48;
  const cur = new Float32Array(N), tgt = new Float32Array(N), peak = new Float32Array(N);
  const phase = Array.from({ length: N }, () => Math.random() * Math.PI * 2);
  const speed = Array.from({ length: N }, () => 1.4 + Math.random() * 2.2);
  let playing = false, lastFeed = 0, energy = 0;

  function feed(lv) {
    if (!lv || !lv.length) return;
    for (let i = 0; i < N; i++) tgt[i] = Math.min(1, (lv[Math.floor(i * lv.length / N)] || 0) * 1.25);
    lastFeed = performance.now();
  }
  function setPlaying(p) { playing = p; }

  // ses verisi gelmezse (ör. ekolayzır devre dışıysa) müziğe benzer yumuşak bir hareket üret
  function synth(t) {
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1);
      const shape = 0.85 - 0.55 * x + 0.18 * Math.exp(-Math.pow((x - 0.45) / 0.12, 2));
      const beat = 0.78 + 0.22 * Math.pow(Math.max(0, Math.sin(t * 4.1)), 6) * (x < 0.25 ? 1 : 0.4);
      const wob = 0.72 + 0.22 * Math.sin(t * speed[i] + phase[i]) + 0.14 * Math.sin(t * 1.3 + i * 0.4);
      tgt[i] = Math.max(0.03, shape * wob * beat);
    }
  }
  function idle(t) { for (let i = 0; i < N; i++) tgt[i] = 0.035 + 0.025 * (0.5 + 0.5 * Math.sin(t * 1.2 + i * 0.35)); }

  function step(t) {
    const live = performance.now() - lastFeed < 400;
    if (!playing) idle(t); else if (!live) synth(t);
    let e = 0;
    for (let i = 0; i < N; i++) {
      const d = tgt[i] - cur[i];
      cur[i] += d * (d > 0 ? 0.34 : 0.085);            // hızlı yüksel, yavaş in: yumuşak his
      if (cur[i] > peak[i]) peak[i] = cur[i]; else peak[i] = Math.max(cur[i], peak[i] - 0.0065);
      if (i < 7) e += cur[i];
    }
    energy += (e / 7 - energy) * 0.15;
  }

  function fit(c) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, Math.abs(h) / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function drawBig(c) {
    const dpr = fit(c), ctx = c.getContext('2d'), W = c.width, H = c.height;
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    const base = H * 0.8, maxH = base * 0.96;
    // yumuşak taban ışığı (bulanık elips)
    ctx.save();
    ctx.filter = `blur(${Math.round(22 * dpr)}px)`;
    ctx.fillStyle = `rgba(255,78,69,${(0.10 + energy * 0.25).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(W / 2, base, W * 0.42, H * 0.32, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    const gap = 3 * dpr, bw = (W - gap * (N - 1)) / N;
    const grad = ctx.createLinearGradient(0, base - maxH, 0, base);
    grad.addColorStop(0, '#FFD6B8'); grad.addColorStop(0.45, '#FF7A5C'); grad.addColorStop(1, '#FF4E45');
    // çubuklar (parıltılı)
    ctx.save();
    ctx.shadowColor = 'rgba(255,78,69,0.55)'; ctx.shadowBlur = 16 * dpr;
    ctx.fillStyle = grad;
    for (let i = 0; i < N; i++) {
      const h = Math.max(3 * dpr, cur[i] * maxH), x = i * (bw + gap);
      rr(ctx, x, base - h, bw, h, bw / 2); ctx.fill();
    }
    ctx.restore();
    // tepe çizgileri
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < N; i++) {
      const y = base - Math.max(3 * dpr, peak[i] * maxH) - 4 * dpr, x = i * (bw + gap);
      ctx.globalAlpha = 0.25 + peak[i] * 0.6; rr(ctx, x, y, bw, 2 * dpr, 1 * dpr); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // zemindeki yansıma
    const rg = ctx.createLinearGradient(0, base, 0, H);
    rg.addColorStop(0, 'rgba(255,78,69,0.28)'); rg.addColorStop(1, 'rgba(255,78,69,0)');
    ctx.fillStyle = rg;
    for (let i = 0; i < N; i++) {
      const h = Math.min(H - base, Math.max(2 * dpr, cur[i] * maxH * 0.32)), x = i * (bw + gap);
      ctx.fillRect(x, base + 2 * dpr, bw, h);
    }
  }

  function drawMini(c) {
    const dpr = fit(c), ctx = c.getContext('2d'), W = c.width, H = c.height;
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    const n = 22, gap = 2 * dpr, bw = (W - gap * (n - 1)) / n;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#FFD6B8'); grad.addColorStop(1, '#FF4E45');
    ctx.save(); ctx.shadowColor = 'rgba(255,78,69,0.6)'; ctx.shadowBlur = 8 * dpr; ctx.fillStyle = grad;
    for (let i = 0; i < n; i++) {
      const v = cur[Math.floor(i * N / n)], h = Math.max(2 * dpr, v * (H - 2 * dpr));
      rr(ctx, i * (bw + gap), H - h, bw, h, bw / 2); ctx.fill();
    }
    ctx.restore();
  }

  const a1 = () => document.getElementById('amb1'), a2 = () => document.getElementById('amb2');
  function loop(ms) {
    const t = ms / 1000;
    step(t);
    document.querySelectorAll('canvas[data-viz]').forEach(c => {
      if (!c.offsetParent) return;
      c.dataset.viz === 'mini' ? drawMini(c) : drawBig(c);
    });
    const s = 1 + energy * 0.16, o1 = 0.42 + energy * 0.28, o2 = 0.30 + energy * 0.22;
    const e1 = a1(), e2 = a2();
    if (e1) { e1.style.transform = `scale(${s.toFixed(3)})`; e1.style.opacity = o1.toFixed(3); }
    if (e2) { e2.style.transform = `scale(${(1 + energy * 0.1).toFixed(3)})`; e2.style.opacity = o2.toFixed(3); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  window.Viz = { feed, setPlaying };
})();
