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

  let firstTick = true;
  const tick = () => {
    const d = new Date();
    const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    if (firstTick && !reduce) $('#lockTime').innerHTML = [...t].map((c, i) => `<span class="dg" style="--i:${i}">${c}</span>`).join('');
    else $('#lockTime').textContent = t;
    firstTick = false;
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
  let spin = 0, spinDrag = false;
  if (fine) addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; if (heroVisible) requestAnimationFrame(heroLoop); }).observe(hero);
  function heroLoop(now) {
    if (!heroVisible || reduce) return;
    const t = (now - t0) / 1000;
    const idleY = Math.sin(t * 0.6) * 6, idleX = Math.cos(t * 0.45) * 3;
    const sp = Math.min(Math.max(scrollY / innerHeight - 1, 0), 1);
    if (!spinDrag) spin += (0 - spin) * 0.05;
    const ty = -14 + idleY + mx * 26 + sp * 18 + spin, tx = 6 + idleX - my * 16 - sp * 6;
    hy += (ty - hy) * (spinDrag ? 0.35 : 0.08); hx += (tx - hx) * 0.08;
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
    const fr = $('#filmRatio'); if (fr) fr.textContent = p > 0.5 ? '2.39 : 1' : p > 0.08 ? '1.90 : 1' : '1.78 : 1';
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

  /* ================= Motion system ================= */
  const root = document.documentElement;

  // Scroll progress
  const bar = $('#progress');
  // Hero entrance once the lock lifts
  const heroEl = $('#hero');
  const enterHero = () => heroEl.classList.add('enter');
  if (root.classList.contains('no-lock') || reduce) enterHero();

  // Reveal on scroll, with stagger inside lists
  const autoReveal = [
    ['.film .sub', ''], ['.wall .sub', ''], ['.wall .eyebrow', ''], ['.wall-frame', 'scale'], ['.wall .hero-cta', ''], ['.wall-note', ''],
    ['.weather .sub', ''], ['.chips', ''], ['.wx-card', 'right'], ['.weather .fine', ''],
    ['.more-shots', 'left'], ['.feats > div', ''], ['.privacy .sub', ''], ['.priv-list li', 'left'], ['.privacy .link', ''], ['.cipher', 'right'],
    ['.get .sub', ''], ['.get-item', 'scale'], ['.faq-list details', ''], ['.foot-grid', 'blur'], ['.logo3d', 'scale'], ['.day-head .sub', ''], ['.film-frame', 'blur'],
  ];
  autoReveal.forEach(([sel, kind]) => $$(sel).forEach(el => { if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', kind); }));
  $$('[data-reveal]').forEach(el => {
    const sibs = [...el.parentElement.children].filter(c => c.hasAttribute('data-reveal'));
    if (sibs.length > 1) el.style.setProperty('--i', String(Math.min(sibs.indexOf(el), 6)));
  });

  // Dot-matrix headlines light up letter by letter
  $$('h2.dot:not(.portal-title)').forEach(h2 => {
    const text = h2.textContent.trim();
    h2.setAttribute('aria-label', text);
    let n = 0;
    const words = text.split(/\s+/).map(w => `<span class="w">${[...w].map(c => { const d = n++ * 26 + Math.round(Math.random() * 140); return `<span class="ch" style="--d:${d}ms">${c.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`; }).join('')}</span>`);
    h2.innerHTML = `<span aria-hidden="true">${words.join(' ')}</span>`;
    h2.classList.add('split');
  });

  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    io.unobserve(e.target);
  }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  if (reduce) $$('[data-reveal], .split').forEach(el => el.classList.add('in'));
  else $$('[data-reveal], .split').forEach(el => io.observe(el));

  // Nav: sliding ink under the section you're reading
  const navLinks = $$('#navLinks a'), ink = $('.nav-ink');
  const sections = navLinks.map(a => $(a.getAttribute('href'))).filter(Boolean);
  function moveInk(a) {
    navLinks.forEach(l => l.classList.toggle('active', l === a));
    if (!a) { ink.classList.remove('on'); return; }
    ink.classList.add('on');
    ink.style.width = (a.offsetWidth + 22) + 'px';
    ink.style.transform = `translateX(${a.offsetLeft - 11}px)`;
  }
  function activeSection() {
    const mid = innerHeight * 0.4;
    let hit = null;
    sections.forEach((sec, i) => { const r = sec.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) hit = navLinks[i]; });
    moveInk(hit);
  }

  // Dark sections open out from a rounded card (pointer devices only, see CSS)
  const curtains = fine && !reduce ? $$('.film, .privacy, .soon') : [];
  curtains.forEach(el => el.setAttribute('data-curtain', ''));
  function curtainsUpdate() {
    curtains.forEach(el => {
      const r = el.getBoundingClientRect();
      const c = clamp((r.top - innerHeight * 0.1) / (innerHeight * 0.75), 0, 1);
      el.style.setProperty('--c', c.toFixed(3));
    });
  }

  // Spotlight follows the pointer on dark sections
  if (fine && !reduce) $$('.film, .privacy, .soon').forEach(el => el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--sx', (e.clientX - r.left) + 'px');
    el.style.setProperty('--sy', (e.clientY - r.top) + 'px');
  }));

  // Magnetic buttons
  if (fine && !reduce) $$('.btn').forEach(b => {
    b.addEventListener('pointermove', e => {
      const r = b.getBoundingClientRect();
      b.style.setProperty('--bx', ((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1) + 'px');
      b.style.setProperty('--by', ((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + 'px');
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--bx', '0px'); b.style.setProperty('--by', '0px'); });
  });

  // Ticker: drifts on its own, leans and speeds up with your scroll
  const track = $('#tickerTrack');
  if (track) {
    track.innerHTML += track.innerHTML;
    let x = 0, vel = 0, lastY = scrollY, tvis = false, sk = 0;
    new IntersectionObserver(es => { tvis = es[0].isIntersecting; if (tvis && !reduce) requestAnimationFrame(tickLoop); }).observe(track);
    function tickLoop() {
      if (!tvis) return;
      const dy = scrollY - lastY; lastY = scrollY;
      vel += (dy - vel) * 0.1;
      x -= 0.6 + Math.abs(vel) * 0.35;
      const half = track.scrollWidth / 2;
      if (-x >= half) x += half;
      sk += (clamp(vel * -0.25, -10, 10) - sk) * 0.12;
      track.style.setProperty('--tx', x.toFixed(1) + 'px');
      track.style.setProperty('--sk', sk.toFixed(2) + 'deg');
      requestAnimationFrame(tickLoop);
    }
  }

  // FAQ opens and closes smoothly
  if (!reduce) $$('.faq-list details').forEach(d => {
    const sum = $('summary', d), body = $('p', d);
    sum.addEventListener('click', e => {
      e.preventDefault();
      if (d.open) {
        const a = body.animate([{ height: body.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
        a.onfinish = () => { d.open = false; };
      } else {
        d.open = true;
        body.animate([{ height: '0px', opacity: 0 }, { height: body.offsetHeight + 'px', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    });
  });

  // Weather: a circular wipe from the chip you pressed
  if (document.startViewTransition && !reduce) {
    $$('[data-tod], [data-fx]').forEach(b => b.addEventListener('click', e => {
      e.stopImmediatePropagation();
      const r = card.getBoundingClientRect(), br = b.getBoundingClientRect();
      root.style.setProperty('--vx', (br.left + br.width / 2 - r.left) + 'px');
      root.style.setProperty('--vy', (br.top + br.height / 2 - r.top) + 'px');
      document.startViewTransition(() => { if (b.dataset.tod) setTod(+b.dataset.tod); else setFx(b.dataset.fx); });
    }, true));
  }

  /* ---------- Devices: one frame that morphs between screens ---------- */
  const stage = $('#devStage');
  if (stage) {
    const tabs = $$('.dev-tabs [role=tab]'), dink = $('.dev-ink');
    const order = tabs.map(t => t.dataset.dev);
    let cur = 'phone', auto = true, timer = 0, dvis = false;
    const placeInk = t => { dink.style.width = t.offsetWidth + 'px'; dink.style.transform = `translateX(${t.offsetLeft}px)`; };
    function show(dev, focus) {
      if (dev === cur) return;
      cur = dev;
      stage.dataset.dev = dev;
      tabs.forEach(t => { const on = t.dataset.dev === dev; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on) { placeInk(t); stage.setAttribute('aria-labelledby', t.id); if (focus) t.focus(); } });
      $$('.device-screen img', stage).forEach(i => i.classList.toggle('on', i.dataset.for === dev));
      $$('.dev-say').forEach(d => d.classList.toggle('on', d.dataset.for === dev));
      stage.classList.remove('swap'); void stage.offsetWidth; stage.classList.add('swap');
    }
    const stopAuto = () => { auto = false; clearInterval(timer); };
    tabs.forEach(t => t.addEventListener('click', () => { stopAuto(); show(t.dataset.dev); }));
    $('.dev-tabs').addEventListener('keydown', e => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!k) return;
      e.preventDefault(); stopAuto();
      show(order[(order.indexOf(cur) + k + order.length) % order.length], true);
    });
    requestAnimationFrame(() => placeInk(tabs[0]));
    addEventListener('resize', () => placeInk(tabs.find(t => t.dataset.dev === cur)));
    // Preload the other screens once the section is near
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { $$('.device-screen img', stage).forEach(i => { i.loading = 'eager'; }); o.disconnect(); } }, { rootMargin: '600px' }).observe(stage);
    new IntersectionObserver(es => {
      dvis = es[0].isIntersecting;
      clearInterval(timer);
      if (dvis && auto && !reduce) timer = setInterval(() => show(order[(order.indexOf(cur) + 1) % order.length]), 3800);
    }, { threshold: 0.25 }).observe(stage);
    // Gentle tilt toward the pointer
    const dev = $('.device', stage);
    if (fine && !reduce) {
      stage.addEventListener('pointermove', e => {
        const r = stage.getBoundingClientRect();
        dev.style.setProperty('--dry', (((e.clientX - r.left) / r.width - 0.5) * 12).toFixed(2) + 'deg');
        dev.style.setProperty('--drx', ((0.5 - (e.clientY - r.top) / r.height) * 8).toFixed(2) + 'deg');
      });
      stage.addEventListener('pointerleave', () => { dev.style.setProperty('--dry', '0deg'); dev.style.setProperty('--drx', '0deg'); });
    }
  }

  /* ---------- Coming soon: an LED sign ---------- */
  const led = $('#soonLed');
  if (led) {
    const msg = 'COMING SOON  \u2022  ANDROID  \u2022  IPHONE AND IPAD  \u2022  ';
    const make = () => {
      const fs = 14, cell = innerWidth < 560 ? 4 : 6;
      const off = document.createElement('canvas'), oc = off.getContext('2d');
      oc.font = `700 ${fs}px Poppins, sans-serif`;
      const w = Math.ceil(oc.measureText(msg).width), hgt = fs + 4;
      off.width = w; off.height = hgt;
      oc.font = `700 ${fs}px Poppins, sans-serif`; oc.fillStyle = '#fff'; oc.textBaseline = 'top';
      oc.fillText(msg, 0, 1);
      const px = oc.getImageData(0, 0, w, hgt).data;
      const cv = document.createElement('canvas'), dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = w * cell * dpr; cv.height = hgt * cell * dpr;
      cv.style.width = w * cell + 'px'; cv.style.height = hgt * cell + 'px';
      const c = cv.getContext('2d'); c.scale(dpr, dpr);
      for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
        const a = px[(y * w + x) * 4 + 3] / 255;
        c.fillStyle = a > 0.45 ? '#9DBBFF' : 'rgba(157,187,255,.08)';
        c.beginPath(); c.arc(x * cell + cell / 2, y * cell + cell / 2, cell * 0.36, 0, Math.PI * 2); c.fill();
      }
      return cv;
    };
    const build = () => { led.innerHTML = ''; const a = make(); led.append(a, a.cloneNode()); const ctx = led.lastChild.getContext('2d'); ctx.drawImage(a, 0, 0); };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(build);
    let lw = innerWidth; addEventListener('resize', () => { if ((lw < 560) !== (innerWidth < 560)) { lw = innerWidth; build(); } });
  }

  /* ---------- One scroll handler for the motion bits ---------- */
  let mTick = false;
  function motionScroll() {
    mTick = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', (max > 0 ? scrollY / max : 0).toFixed(4));
    if (!heroEl.classList.contains('enter') && scrollY / innerHeight > 0.5) enterHero();
    activeSection();
    curtainsUpdate();
  }
  addEventListener('scroll', () => { if (!mTick) { mTick = true; requestAnimationFrame(motionScroll); } }, { passive: true });
  addEventListener('resize', motionScroll);
  motionScroll();


  /* ---------- Opening loader ---------- */
  // The mark assembles and the wordmark slides out (CSS). Once the page is ready and that
  // has played, colour bands sweep across and carry the loader away.
  const loader = $('#loader');
  const finishLoad = () => {
    if (!loader) return;
    loader.classList.add('sweep');
    setTimeout(() => root.classList.add('loaded'), 520); // the bands cover the screen here
    setTimeout(() => loader.classList.add('gone'), 1150);
  };
  if (!loader || reduce || root.classList.contains('no-lock')) { if (loader) loader.classList.add('gone'); root.classList.add('loaded'); }
  else {
    const line = $('#loaderLine'), start = performance.now();
    let ready = false, shown = 0;
    Promise.all([document.fonts ? document.fonts.ready : 0, new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }))]).then(() => { ready = true; });
    setTimeout(() => { ready = true; }, 3500);
    (function step(now) {
      const t = now - start;
      const target = ready ? 100 : Math.min(90, t / 12);
      shown += (Math.max(target, Math.min(100, t / 11)) - shown) * 0.12;
      if (ready && shown > 99.4) shown = 100;
      line.style.transform = `scaleX(${(shown / 100).toFixed(3)})`;
      // Let the mark and wordmark finish their entrance before the sweep.
      if (shown >= 100 && t > 1250) setTimeout(finishLoad, 120); else requestAnimationFrame(step);
    })(start);
  }

  /* ---------- Cursor follower ---------- */
  const cur = $('#cursor');
  if (cur && fine && !reduce) {
    let tx = -50, ty = -50;
    addEventListener('pointermove', e => {
      tx = e.clientX; ty = e.clientY;
      cur.style.setProperty('--cx', tx + 'px'); cur.style.setProperty('--cy', ty + 'px');
      cur.classList.add('on');
      cur.classList.toggle('big', !!e.target.closest('a, button, [data-tilt], .phone, summary, input'));
    }, { passive: true });
    document.addEventListener('pointerleave', () => cur.classList.remove('on'));
  }

  /* ---------- Sliding-label buttons ---------- */
  const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12L12 4M6 4h6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $$('.btn').forEach(b => {
    if (b.classList.contains('is-soon') || b.querySelector('.bl')) return;
    const label = b.textContent.trim();
    if (!label) return;
    b.setAttribute('aria-label', b.getAttribute('aria-label') || label);
    b.innerHTML = `<span class="bl" aria-hidden="true"><span>${label}</span><span>${label}</span></span>`;
    if (/btn-(ink|light|primary)/.test(b.className) && !b.classList.contains('btn-sm')) b.insertAdjacentHTML('beforeend', `<i class="ba" aria-hidden="true">${arrow}${arrow}</i>`);
  });

  /* ---------- Hero phone: thickness, a back, and drag to spin ---------- */
  if (!reduce) {
    for (let i = 1; i <= 14; i++) { const e = document.createElement('i'); e.className = 'phone-edge'; e.style.transform = `translateZ(${-i}px)`; hp.prepend(e); }
    hp.insertAdjacentHTML('beforeend', '<div class="phone-back" aria-hidden="true"><i></i><img src="/assets/mark-white.png" alt="" width="120" height="99"><span>OneHome</span></div>');
    if (fine) $('.hero-phone').insertAdjacentHTML('beforeend', '<p class="hero-spin" aria-hidden="true">Drag the phone to spin it</p>');
    let lastX = 0;
    hp.addEventListener('pointerdown', e => { spinDrag = true; lastX = e.clientX; hp.classList.add('dragging'); hp.setPointerCapture(e.pointerId); });
    hp.addEventListener('pointermove', e => { if (!spinDrag) return; spin = clamp(spin + (e.clientX - lastX) * 0.7, -200, 200); lastX = e.clientX; });
    const endSpin = () => { spinDrag = false; hp.classList.remove('dragging'); };
    hp.addEventListener('pointerup', endSpin); hp.addEventListener('pointercancel', endSpin);
    hp.addEventListener('dragstart', e => e.preventDefault());
  }

  /* ---------- Step inside: the doorway opens as you scroll ---------- */
  const portal = $('#portal'), words = $$('.portal-title .pw');
  if ($('#room')) paintSky($('#room'), h);
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function portalUpdate() {
    if (!portal || reduce) return;
    const r = portal.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const q = clamp(1 - r.top / innerHeight, 0, 1);
    words.forEach((w, i) => w.style.setProperty('--w', clamp(q * 1.8 - i * 0.18, 0, 1).toFixed(3)));
    const p = clamp(-r.top / (r.height - innerHeight), 0, 1);
    const e = ease(clamp((p - 0.08) / 0.78, 0, 1));
    const narrow = innerWidth < 700;
    const s = portal.style;
    s.setProperty('--p', e.toFixed(4));
    s.setProperty('--dt', ((narrow ? 56 : 58) * (1 - e)).toFixed(2));
    s.setProperty('--db', (6 * (1 - e)).toFixed(2));
    s.setProperty('--dx', ((narrow ? 30 : 40) * (1 - e)).toFixed(2));
    s.setProperty('--dr', (300 * (1 - e)).toFixed(1));
    s.setProperty('--dr2', (18 * (1 - e)).toFixed(1));
  }
  addEventListener('scroll', portalUpdate, { passive: true });
  addEventListener('resize', portalUpdate);
  portalUpdate();


  /* ---------- Everything else: sideways cards ---------- */
  const more = $('.more'), feats = $('.more .feats');
  const sideways = matchMedia('(min-width: 981px) and (min-height: 680px)');
  function moreUpdate() {
    if (!more || reduce) return;
    if (!sideways.matches) { feats.style.setProperty('--hx', '0px'); return; }
    const r = more.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const p = clamp(-r.top / (r.height - innerHeight), 0, 1);
    const travel = Math.max(0, feats.scrollWidth - feats.parentElement.clientWidth);
    feats.style.setProperty('--hx', (-travel * ease(p)).toFixed(1) + 'px');
  }
  addEventListener('scroll', moreUpdate, { passive: true });
  addEventListener('resize', moreUpdate);
  moreUpdate();


  /* ---------- Small things, for people who look closely ---------- */
  const egg = $('#egg');
  let eggT = 0;
  function toast(html) { egg.innerHTML = html; egg.classList.add('show'); clearTimeout(eggT); eggT = setTimeout(() => egg.classList.remove('show'), 4200); }
  function starShower(n = 36) {
    if (reduce) return;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span'); s.className = 'star-fall'; s.textContent = '★'; s.setAttribute('aria-hidden', 'true');
      s.style.left = Math.random() * 100 + 'vw'; s.style.fontSize = 14 + Math.random() * 20 + 'px';
      s.style.animationDuration = 2.2 + Math.random() * 2.4 + 's'; s.style.animationDelay = Math.random() * 0.8 + 's';
      document.body.appendChild(s); setTimeout(() => s.remove(), 6000);
    }
  }
  // 1. The Konami code pays out in stars, like a finished chore
  const code = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  let ci = 0;
  // 2. Typing "home" anywhere turns the lights on
  let typed = '';
  addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    ci = k === code[ci] ? ci + 1 : (k === code[0] ? 1 : 0);
    if (ci === code.length) { ci = 0; starShower(60); toast('<span class="av av-l">L</span><span>Layla approved it. <b>+50 ★</b> for finding the secret.</span>'); }
    if (e.target.closest && e.target.closest('input, textarea')) return;
    typed = (typed + k).slice(-4);
    if (typed === 'home') { starShower(18); toast('<span class="av av-s">S</span><span>Welcome home. <b>Dinner is at 7.</b></span>'); }
  });
  // 3. Tap the lock-screen clock five times: a whole day passes in six seconds
  let taps = 0, tapT = 0;
  $('#lockTime').addEventListener('click', () => {
    taps++; clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 1200);
    if (taps < 5 || reduce) return;
    taps = 0;
    const t0 = performance.now(), from = nowHour();
    toast('<span class="av av-o">O</span><span>A whole day, in <b>six seconds</b>.</span>');
    (function lapse(now) {
      const k = Math.min((now - t0) / 6000, 1), hr = from + k * 24;
      paintSky(lock, hr); paintSky(hero, hr);
      const H = Math.floor(hr % 24), M = Math.floor((hr % 1) * 60);
      $('#lockTime').textContent = `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`;
      if (k < 1) requestAnimationFrame(lapse); else { paintSky(lock, nowHour()); paintSky(hero, nowHour()); tick(); }
    })(t0);
  });
  // 4. Leave the tab and it asks you to come back
  const baseTitle = document.title;
  document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Come home soon · OneHome' : baseTitle; });
  // 5. The footer knows how long until bedtime
  const fc = $('#footClock');
  const bed = () => {
    const d = new Date(), mins = (21 * 60 + 30) - (d.getHours() * 60 + d.getMinutes());
    if (mins > 0 && d.getHours() >= 6) fc.innerHTML = `<b>${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m</b> until the kids' bedtime`;
    else fc.innerHTML = '<b>Lights out.</b> Sleep well';
  };
  if (fc) { bed(); setInterval(bed, 30000); }
  // 6. A note for the people who open the console
  console.log('%c\u2302 OneHome', 'font:700 28px Poppins,sans-serif;color:#3B7BF6');
  console.log('%cBuilt for every family under one roof. Curious? Try the Konami code, type "home", or tap the lock-screen clock five times.', 'font:14px Poppins,sans-serif;color:#4A5063');


  /* ---------- High-end motion ---------- */
  // Inertial scrolling for mouse wheels on desktop (trackpads and touch keep their own feel)
  if (fine && !reduce) {
    let target = scrollY, cur = scrollY, running = false, lastWheel = 0;
    root.classList.add('lenis');
    const maxY = () => document.documentElement.scrollHeight - innerHeight;
    function run() {
      cur += (target - cur) * 0.1;
      if (Math.abs(target - cur) < 0.4) { cur = target; running = false; }
      window.scrollTo(0, cur);
      if (running) requestAnimationFrame(run);
    }
    addEventListener('wheel', e => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      // Small, frequent deltas come from trackpads: leave those native
      const now = performance.now(), mouse = e.deltaMode === 1 || Math.abs(e.deltaY) >= 50;
      if (!mouse && !running) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      e.preventDefault();
      if (!running) { target = scrollY; cur = scrollY; }
      const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      target = clamp(target + d, 0, maxY());
      lastWheel = now;
      if (!running) { running = true; requestAnimationFrame(run); }
    }, { passive: false });
    addEventListener('scroll', () => { if (!running) { target = scrollY; cur = scrollY; } }, { passive: true });
    addEventListener('keydown', () => { running = false; });
    addEventListener('pointerdown', () => { running = false; });
  }

  // Depth in the hero, pictures drifting inside frames
  const wallImg = $('.wall-frame img');
  function depth() {
    if (reduce) return;
    const r = heroEl.getBoundingClientRect();
    const hp = clamp(-r.top / innerHeight, 0, 1);
    heroEl.style.setProperty('--hp', root.classList.contains('no-lock') || innerWidth <= 980 ? hp.toFixed(3) : clamp((scrollY / innerHeight - 1) * 1, 0, 1).toFixed(3));
    if (wallImg) { const w = wallImg.parentElement.getBoundingClientRect(); if (w.bottom > 0 && w.top < innerHeight) wallImg.style.setProperty('--ip', (((w.top + w.height / 2) - innerHeight / 2) * -0.06).toFixed(1) + 'px'); }
  }
  addEventListener('scroll', depth, { passive: true }); depth();

  // A curtain between sections when you jump from the menu
  const wipe = $('#wipe'), wipeLabel = $('#wipeLabel');
  if (!reduce) $$('#navLinks a, .soon-pill, .cta a[href^="#"], .hero-cta a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href'); const t = id && id.startsWith('#') && $(id);
    if (!t) return;
    e.preventDefault();
    wipeLabel.textContent = a.textContent.trim();
    wipe.classList.remove('out'); wipe.classList.add('in');
    setTimeout(() => {
      const y = t.getBoundingClientRect().top + scrollY - (id === '#day' ? 0 : 70);
      window.scrollTo({ top: y, behavior: 'instant' });
      history.replaceState(null, '', id);
      setTimeout(() => { wipe.classList.add('out'); wipe.classList.remove('in'); }, 260);
    }, 600);
  }));

  onScroll();
})();
