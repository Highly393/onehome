(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Sky: colours that follow the hour, like the app ---------- */
  const KEYS = [
    [0,    '#070C24', '#1A2350'],
    [5,    '#141B44', '#3B3566'],
    [6.3,  '#F3A27E', '#FCD9C0'],
    [8,    '#A9D3FF', '#F3F8FF'],
    [12,   '#7FBFFF', '#E6F2FF'],
    [16,   '#A7C9F2', '#FBE8D6'],
    [18.3, '#F28A63', '#8467B8'],
    [19.5, '#3E3F86', '#D9837A'],
    [21,   '#10173A', '#2B3170'],
    [24,   '#070C24', '#1A2350'],
  ];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

  function skyAt(h) {
    h = ((h % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
    const [h0, t0, b0] = KEYS[i], [h1, t1, b1] = KEYS[i + 1];
    const t = (h - h0) / (h1 - h0);
    const top = mix(hex(t0), hex(t1), t), bot = mix(hex(b0), hex(b1), t);
    const dark = lum(mix(top, bot, 0.5)) < 0.5;
    let star = 0;
    if (h < 5 || h >= 20.6) star = 1;
    else if (h < 6.3) star = 1 - (h - 5) / 1.3;
    else if (h > 18.8) star = (h - 18.8) / 1.8;
    return { top, bot, dark, star };
  }
  function paintSky(el, h) {
    const s = skyAt(h);
    el.style.setProperty('--sky-top', css(s.top));
    el.style.setProperty('--sky-bot', css(s.bot));
    el.style.setProperty('--sky-ink', s.dark ? '#FFFFFF' : '#151823');
    el.style.setProperty('--star-a', s.star.toFixed(2));
    el.dataset.dark = s.dark ? '1' : '0';
    return s;
  }
  const nowHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  const partOfDay = h => h < 5 ? 'night' : h < 7.5 ? 'sunrise' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 19.5 ? 'sunset' : h < 21.5 ? 'evening' : 'night';

  /* ---------- Dot-matrix stars ---------- */
  function drawStars(cv) {
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = Math.round(r.width * r.height / 5200);
    for (let i = 0; i < n; i++) {
      const x = Math.round(rnd() * r.width / 7) * 7, y = Math.round(rnd() * r.height * 0.75 / 7) * 7;
      c.globalAlpha = 0.25 + rnd() * 0.75;
      c.fillStyle = '#fff';
      const s = rnd() > 0.92 ? 2.6 : 1.6;
      c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill();
    }
  }
  const starCanvases = $$('canvas.stars');
  const redrawStars = () => starCanvases.forEach(drawStars);
  addEventListener('load', redrawStars);
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(redrawStars, 150); });

  /* ---------- Lock screen and hero ---------- */
  const lock = $('#lock'), nav = $('#nav'), hero = $('#hero');
  const h = nowHour();
  const heroSky = paintSky(hero, h);
  paintSky(lock, h);
  document.querySelector('meta[name=theme-color]').content = css(heroSky.top);
  if (heroSky.dark) $('#heroScreen').src = '/assets/screens/home-dark.webp';
  const pod = partOfDay(h);
  $('#heroNote').textContent = `It's ${pod} where you are, so this page is too. The app does the same.`;
  $('#lockGreet').textContent = pod === 'night' ? 'Good night' : pod === 'sunrise' || pod === 'morning' ? 'Good morning' : pod === 'afternoon' ? 'Good afternoon' : 'Good evening';

  const tick = () => {
    const d = new Date();
    $('#lockTime').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    $('#lockDate').textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  };
  tick(); setInterval(tick, 10000);

  // Skip the lock for deep links and reloads further down the page
  const skipLock = (location.hash && location.hash !== '#top') || scrollY > innerHeight;
  if (skipLock) {
    lock.classList.add('gone');
    nav.classList.add('show');
    document.documentElement.classList.add('no-lock');
  }

  let ticking = false;
  function onScroll() {
    ticking = false;
    const p = Math.min(Math.max(scrollY / innerHeight, 0), 1);
    if (!lock.classList.contains('gone') || p < 1) {
      if (!document.documentElement.classList.contains('no-lock')) {
        lock.style.transform = `translate3d(0,${-p * 100}%,0)`;
        lock.classList.toggle('gone', p >= 1);
        $('.lock-inner', lock).style.opacity = String(1 - p * 1.4);
      }
    }
    nav.classList.toggle('show', p > 0.85 || document.documentElement.classList.contains('no-lock'));
    updateDay();
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  $('#lockOpen').addEventListener('click', () => scrollTo({ top: innerHeight, behavior: reduce ? 'auto' : 'smooth' }));
  addEventListener('keydown', e => {
    if (lock.classList.contains('gone')) return;
    if (['Enter', ' ', 'ArrowUp'].includes(e.key) && document.activeElement === document.body) {
      e.preventDefault(); scrollTo({ top: innerHeight, behavior: reduce ? 'auto' : 'smooth' });
    }
  });
  $$('a[href="#top"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); scrollTo({ top: innerHeight, behavior: 'smooth' }); }));

  /* ---------- Film ---------- */
  const frame = $('#filmFrame'), video = $('#filmVideo');
  $('#filmPlay').addEventListener('click', () => {
    if (matchMedia('(max-aspect-ratio: 4/5)').matches) {
      frame.classList.add('tall');
      video.querySelector('source').src = '/assets/film/onehome-film-tall.mp4';
      video.removeAttribute('poster');
      video.load();
    }
    frame.classList.add('playing');
    video.controls = true;
    video.play().catch(() => {});
  });

  /* ---------- A day at home ---------- */
  const day = $('#day'), daySky = $('#daySky'), clock = $('#dayClock');
  const moments = $$('.moment');
  const imgA = $('#dayScreen'), imgB = $('#dayScreenNext');
  let shown = 'home', front = imgA;
  // Preload stage screens
  const wide = matchMedia('(min-width: 981px)');
  if (wide.matches) moments.forEach(m => { const i = new Image(); i.src = `/assets/screens/${m.dataset.screen}.webp`; });

  function swapTo(name) {
    if (name === shown) return;
    shown = name;
    const back = front === imgA ? imgB : imgA;
    back.src = `/assets/screens/${name}.webp`;
    const go = () => { back.style.opacity = '1'; front.style.opacity = '0'; front = back; };
    back.decode ? back.decode().then(go, go) : go();
  }
  const fmt = hr => { const H = Math.floor(hr), M = Math.round((hr - H) * 60 / 5) * 5; const mm = M === 60 ? 0 : M; return `${String(M === 60 ? H + 1 : H).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };

  function updateDay() {
    const mid = innerHeight / 2;
    const pts = moments.map(m => { const r = m.getBoundingClientRect(); return { m, y: r.top + r.height / 2, h: +m.dataset.h }; });
    let hr = pts[0].h, active = pts[0].m;
    if (mid <= pts[0].y) hr = pts[0].h;
    else if (mid >= pts[pts.length - 1].y) { hr = pts[pts.length - 1].h; active = pts[pts.length - 1].m; }
    else for (let i = 0; i < pts.length - 1; i++) {
      if (mid >= pts[i].y && mid < pts[i + 1].y) {
        const t = (mid - pts[i].y) / (pts[i + 1].y - pts[i].y);
        hr = pts[i].h + (pts[i + 1].h - pts[i].h) * t;
        active = t < 0.5 ? pts[i].m : pts[i + 1].m;
        break;
      }
    }
    const s = paintSky(daySky, hr);
    day.style.setProperty('--sky-ink', s.dark ? '#FFFFFF' : '#151823');
    clock.textContent = fmt(hr);
    moments.forEach(m => m.classList.toggle('on', m === active));
    if (wide.matches) swapTo(active.dataset.screen);
  }

  /* ---------- Weather playground ---------- */
  const card = $('#wxCard'), fxc = $('#fx'), wxName = $('#wxName'), wxDesc = $('#wxDesc');
  let tod = h, fx = 'clear', parts = [], flash = 0, raf = 0;
  const NAMES = { sunrise: 'Sunrise', morning: 'Day', afternoon: 'Day', sunset: 'Sunset', evening: 'Evening', night: 'Night' };
  const DESC = { clear: 'Clear skies', rain: 'Light rain. Take an umbrella', storm: 'Thunderstorms this evening', snow: 'Snow showers. Wrap up warm', heat: 'Hot day. Shade at midday', fog: 'Foggy and humid' };
  function setTod(v) {
    tod = v; paintSky(card, v);
    wxName.textContent = NAMES[partOfDay(v)];
    $$('[data-tod]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tod === v)));
  }
  function seed() {
    const r = fxc.getBoundingClientRect(), W = r.width, H = r.height;
    const n = { rain: 120, storm: 220, snow: 110, heat: 26, fog: 14, clear: 0 }[fx];
    parts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, v: Math.random(), s: Math.random() }));
  }
  function frameFx() {
    const r = fxc.getBoundingClientRect(), W = r.width, H = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (fxc.width !== Math.round(W * dpr)) { fxc.width = W * dpr; fxc.height = H * dpr; }
    const c = fxc.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (fx === 'rain' || fx === 'storm') {
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.4; c.lineCap = 'round';
      const sp = fx === 'storm' ? 15 : 9, sl = fx === 'storm' ? 3 : 1.5;
      c.beginPath();
      for (const p of parts) {
        const len = 10 + p.s * 14;
        c.moveTo(p.x, p.y); c.lineTo(p.x - sl * 2, p.y + len);
        if (!reduce) { p.y += sp + p.v * sp; p.x -= sl; if (p.y > H) { p.y = -20; p.x = Math.random() * (W + 60); } }
      }
      c.stroke();
      if (fx === 'storm' && !reduce) {
        if (flash <= 0 && Math.random() < 0.006) flash = 1;
        if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash * 0.55})`; c.fillRect(0, 0, W, H); flash -= 0.06; }
      }
    } else if (fx === 'snow') {
      c.fillStyle = 'rgba(255,255,255,.9)';
      for (const p of parts) {
        const s = 1.6 + p.s * 2.8;
        c.beginPath(); c.arc(p.x, p.y, s, 0, Math.PI * 2); c.fill();
        if (!reduce) { p.y += 0.5 + p.v * 1.2; p.x += Math.sin((p.y + p.s * 100) / 30) * 0.6; if (p.y > H + 6) { p.y = -6; p.x = Math.random() * W; } }
      }
    } else if (fx === 'heat') {
      const g = c.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, 'rgba(255,140,60,.45)'); g.addColorStop(0.6, 'rgba(255,190,90,.12)'); g.addColorStop(1, 'rgba(255,200,120,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (const p of parts) {
        const rr = 30 + p.s * 70;
        const gg = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        gg.addColorStop(0, 'rgba(255,220,150,.22)'); gg.addColorStop(1, 'rgba(255,220,150,0)');
        c.fillStyle = gg; c.beginPath(); c.arc(p.x, p.y, rr, 0, Math.PI * 2); c.fill();
        if (!reduce) { p.y -= 0.3 + p.v * 0.6; p.x += Math.sin(p.y / 40) * 0.4; if (p.y < -rr) { p.y = H + rr; p.x = Math.random() * W; } }
      }
    } else if (fx === 'fog') {
      for (const p of parts) {
        const y = H * (0.25 + p.s * 0.75), rr = 120 + p.v * 160;
        const gg = c.createRadialGradient(p.x, y, 0, p.x, y, rr);
        gg.addColorStop(0, 'rgba(235,240,250,.38)'); gg.addColorStop(1, 'rgba(235,240,250,0)');
        c.fillStyle = gg; c.fillRect(p.x - rr, y - rr, rr * 2, rr * 2);
        if (!reduce) { p.x += 0.15 + p.v * 0.35; if (p.x - rr > W) p.x = -rr; }
      }
      // dotted haze, like the app
      c.fillStyle = 'rgba(255,255,255,.35)';
      for (let y = H * 0.55; y < H; y += 9) for (let x = (y / 9 % 2) * 4.5; x < W; x += 9) { c.globalAlpha = (y - H * 0.55) / (H * 0.45) * 0.7; c.fillRect(x, y, 2, 2); }
      c.globalAlpha = 1;
    }
    if (!reduce && fx !== 'clear' && cardVisible) raf = requestAnimationFrame(frameFx);
  }
  let cardVisible = false;
  new IntersectionObserver(es => {
    cardVisible = es[0].isIntersecting;
    cancelAnimationFrame(raf);
    if (cardVisible) frameFx();
  }).observe(card);
  function setFx(v) {
    fx = v; wxDesc.textContent = DESC[v];
    $$('[data-fx]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fx === v)));
    seed(); cancelAnimationFrame(raf); frameFx();
  }
  $$('[data-tod]').forEach(b => b.addEventListener('click', () => setTod(+b.dataset.tod)));
  $$('[data-fx]').forEach(b => b.addEventListener('click', () => setFx(b.dataset.fx)));
  setTod(h);

  /* ---------- Privacy: real encryption, in the browser ---------- */
  const cin = $('#cipherIn'), cout = $('#cipherOut');
  const b64 = u8 => btoa(String.fromCharCode(...u8));
  async function encrypt() {
    const text = cin.value || ' ';
    try {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
      const all = new Uint8Array(iv.length + ct.length); all.set(iv); all.set(ct, iv.length);
      cout.textContent = b64(all);
    } catch {
      cout.textContent = b64(crypto.getRandomValues(new Uint8Array(text.length + 28)));
    }
  }
  cin.addEventListener('input', encrypt);
  encrypt();

  /* ---------- 3D ---------- */
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Pointer tilt with glare on cards
  if (!reduce) $$('[data-tilt]').forEach(el => {
    const max = +el.dataset.tiltMax || 9;
    el.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.classList.add('tilting');
      el.style.setProperty('--ty', ((px - 0.5) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--tx', ((0.5 - py) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
    });
    el.addEventListener('pointerleave', () => {
      el.classList.remove('tilting');
      el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg');
    });
  });

  // Hero phone: follows the pointer, sways on its own otherwise
  const hp = $('.hero .phone');
  let mx = 0, my = 0, hx = 0, hy = 0, heroVisible = true, t0 = performance.now();
  if (fine) addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; if (heroVisible) requestAnimationFrame(heroLoop); }).observe(hero);
  function heroLoop(now) {
    if (!heroVisible || reduce) return;
    const t = (now - t0) / 1000;
    const idleY = Math.sin(t * 0.6) * 6, idleX = Math.cos(t * 0.45) * 3;
    const sp = Math.min(Math.max(scrollY / innerHeight - 1, 0), 1);
    const ty = -14 + idleY + mx * 26 + sp * 18, tx = 6 + idleX - my * 16 - sp * 6;
    hy += (ty - hy) * 0.08; hx += (tx - hx) * 0.08;
    hp.style.setProperty('--ry', hy.toFixed(2) + 'deg');
    hp.style.setProperty('--rx', hx.toFixed(2) + 'deg');
    hp.style.setProperty('--gx', (50 + hy * 2.2).toFixed(1) + '%');
    hp.style.setProperty('--gy', (25 - hx * 2.4).toFixed(1) + '%');
    requestAnimationFrame(heroLoop);
  }
  hy = -14; hx = 6;
  if (reduce) { hp.style.setProperty('--ry', '-8deg'); hp.style.setProperty('--rx', '4deg'); } else requestAnimationFrame(heroLoop);

  // Lock screen orb leans toward the pointer
  const orb = $('.orb');
  if (fine && !reduce) lock.addEventListener('pointermove', e => {
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    orb.style.transform = `rotateY(${(x * 36).toFixed(1)}deg) rotateX(${(-y * 36).toFixed(1)}deg)`;
  });

  // Film rises into place: tipped back and small, then flat as it reaches the middle
  const filmFrame = $('#filmFrame');
  function filmDepth() {
    if (reduce) return;
    const r = filmFrame.getBoundingClientRect();
    const p = clamp((r.top - innerHeight * 0.12) / (innerHeight * 0.8), 0, 1);
    filmFrame.style.setProperty('--fp', p.toFixed(3));
  }

  // Day stage phone turns slowly as you scroll between moments
  const stagePhone = $('.phone-stage');
  function stageTurn() {
    if (reduce || !wide.matches) return;
    const mid = innerHeight / 2;
    let best = 0, bd = 1e9;
    moments.forEach((m, i) => { const r = m.getBoundingClientRect(); const d = (r.top + r.height / 2) - mid; if (Math.abs(d) < Math.abs(bd)) { bd = d; best = i; } });
    const k = clamp(bd / (innerHeight * 0.6), -1, 1);
    stagePhone.style.setProperty('--dy', (k * -26).toFixed(2) + 'deg');
    stagePhone.style.setProperty('--dx', (Math.abs(k) * 5).toFixed(2) + 'deg');
  }

  // Extruded logo: stacked slices give it real thickness
  const l3 = $('#logo3dIn');
  if (l3) {
    const N = 16;
    for (let i = 0; i < N; i++) {
      const im = new Image(); im.src = '/assets/mark-ink-lg.webp'; im.alt = ''; im.width = 480; im.height = 395; im.loading = 'lazy';
      const z = (i - N / 2) * 2.2;
      im.style.transform = `translateZ(${z}px)`;
      if (i < N - 1) im.style.filter = `brightness(${(0.55 + i / N * 0.35).toFixed(2)}) saturate(1.1)`;
      l3.appendChild(im);
    }
    let lx = 8, ly = -20, lmx = 0, lmy = 0, lvis = false;
    if (fine) addEventListener('pointermove', e => { lmx = e.clientX / innerWidth - 0.5; lmy = e.clientY / innerHeight - 0.5; }, { passive: true });
    new IntersectionObserver(es => { lvis = es[0].isIntersecting; if (lvis) requestAnimationFrame(logoLoop); }).observe($('#logo3d'));
    function logoLoop(now) {
      if (!lvis) return;
      const t = now / 1000;
      const ty = reduce ? -18 : Math.sin(t * 0.8) * 28 + lmx * 50, tx = reduce ? 8 : 8 + Math.cos(t * 0.6) * 6 - lmy * 24;
      ly += (ty - ly) * 0.07; lx += (tx - lx) * 0.07;
      l3.style.setProperty('--ly', ly.toFixed(2) + 'deg'); l3.style.setProperty('--lx', lx.toFixed(2) + 'deg');
      if (!reduce) requestAnimationFrame(logoLoop);
    }
  }

  // Feature phones shift with the pointer
  const shots = $('.more-shots');
  if (fine && !reduce) $('.more').addEventListener('pointermove', e => {
    const r = shots.getBoundingClientRect();
    shots.style.setProperty('--mx', clamp((e.clientX - r.left) / r.width - 0.5, -1, 1).toFixed(2));
    shots.style.setProperty('--my', clamp((e.clientY - r.top) / r.height - 0.5, -1, 1).toFixed(2));
  });

  addEventListener('scroll', () => { filmDepth(); stageTurn(); }, { passive: true });
  filmDepth(); stageTurn();
  onScroll();
})();
