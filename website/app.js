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

  const h = nowHour();
  let ticking = false;
  const onScroll = () => { ticking = false; updateDay(); };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  $$('a[href="#top"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); }));

  /* ---------- Film ---------- */
  const frame = $('#filmFrame'), video = $('#filmVideo');
  $('#filmPlay').addEventListener('click', () => {
    if (matchMedia('(max-aspect-ratio: 4/5)').matches) {
      frame.classList.add('tall');
      video.querySelector('source').src = '/assets/film/mom-tall.mp4';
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
  const near = (el, margin, f) => new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); f(); } }, { rootMargin: margin }).observe(el);
  near(day, '1200px', () => { if (wide.matches) moments.forEach(m => { const i = new Image(); i.src = `/assets/screens/${m.dataset.screen}.webp`; }); });
  // The film's cover picture waits until you're close to it
  near(video, '900px', () => { if (!frame.classList.contains('playing')) video.poster = video.dataset.poster; });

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

  addEventListener('scroll', () => { filmDepth(); stageTurn(); }, { passive: true });
  filmDepth(); stageTurn();

  /* ================= Motion system ================= */
  const root = document.documentElement;

  // Scroll progress
  const bar = $('#progress');
  // Reveal on scroll, with stagger inside lists
  const autoReveal = [
    ['.film .sub', ''], ['.wall .sub', ''], ['.wall-frame', 'scale'], ['.wall .hero-cta', ''], ['.wall-note', ''],
    ['.weather .sub', ''], ['.chips', ''], ['.wx-card', 'right'], ['.weather .fine', ''],
    ['.privacy .sub', ''], ['.priv-list li', 'left'], ['.privacy .link', ''], ['.access', 'right'],
    ['.get .sub', ''], ['.faq-list details', ''], ['.foot-grid', 'blur'], ['.logo3d', 'scale'], ['.day-head .sub', ''], ['.film-frame', 'blur'],
  ];
  autoReveal.forEach(([sel, kind]) => $$(sel).forEach(el => { if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', kind); }));
  $$('[data-reveal]').forEach(el => {
    const sibs = [...el.parentElement.children].filter(c => c.hasAttribute('data-reveal'));
    if (sibs.length > 1) el.style.setProperty('--i', String(Math.min(sibs.indexOf(el), 6)));
  });

  // Dot-matrix headlines light up letter by letter
  $$('h2.dot').forEach(h2 => {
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
  if (!loader || reduce || location.hash.length > 1 || scrollY > innerHeight) { if (loader) loader.classList.add('gone'); root.classList.add('loaded'); }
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

  /* ---------- Opening: the house turns, and the day ends as you scroll ---------- */
  const heroEl = $('#top'), houseCv = $('#house');
  const house = (() => {
    const N = 13, MID = 6, c = houseCv.getContext('2d');
    const sets = { day: [], night: [] };
    const st = { lapse: null, wake };
    let mx = 0, my = 0, spin = 0, drag = false, at = 0, light = 0, vis = true, raf = 0, sx = 0, sy = 0, drawn = '';
    const load = (set, i) => {
      if (sets[set][i]) return;
      const im = new Image();
      im.onload = () => { im.ok = true; drawn = ''; wake(); };
      im.src = `/assets/hero/${set}-${String(i).padStart(2, '0')}.webp`;
      sets[set][i] = im;
    };
    load('day', MID);
    // The rest of the turn arrives on the first scroll, touch or pointer move, so a quick visit stays light
    const rest = () => { load('night', MID); if (!reduce) for (let k = 1; k <= MID; k++) for (const s of ['day', 'night']) { load(s, MID - k); load(s, MID + k); } };
    const WAKE = ['scroll', 'pointermove', 'pointerdown', 'touchstart', 'keydown'];
    const first = () => { WAKE.forEach(t => removeEventListener(t, first)); rest(); };
    WAKE.forEach(t => addEventListener(t, first, { passive: true }));
    if (scrollY > 0) first();
    const near = (set, i) => { for (let k = 0; k < N; k++) for (const j of [i - k, i + k]) if (sets[set][j] && sets[set][j].ok) return sets[set][j]; };
    function progress() { const r = heroEl.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1); }
    function frame() {
      raf = 0;
      const p = reduce ? 0 : progress();
      const n = st.lapse != null ? st.lapse : clamp((p - 0.16) / 0.5, 0, 1);
      const smooth = n * n * (3 - 2 * n);
      if (!drag) spin *= 0.94;
      const target = clamp((p - 0.2) * 9 + mx * 7 + spin, -MID, MID);
      at += (target - at) * (drag ? 0.5 : 0.1); light += (smooth - light) * 0.2;
      sx += (mx - sx) * 0.08; sy += (my - sy) * 0.08;
      const s = heroEl.style;
      s.setProperty('--p', p.toFixed(4)); s.setProperty('--n', light.toFixed(3));
      s.setProperty('--mx', sx.toFixed(3)); s.setProperty('--my', sy.toFixed(3));
      const i = Math.round(at) + MID, key = i + ':' + light.toFixed(2);
      if (key !== drawn) {
        const d = near('day', i), nt = near('night', i);
        c.clearRect(0, 0, houseCv.width, houseCv.height);
        if (d && (light < 0.995 || !nt)) { c.globalAlpha = 1; c.drawImage(d, 0, 0); }
        if (nt && light > 0.005) { c.globalAlpha = light; c.drawImage(nt, 0, 0); }
        c.globalAlpha = 1; drawn = key;
      }
      const busy = drag || Math.abs(target - at) > 0.01 || Math.abs(smooth - light) > 0.002 || Math.abs(mx - sx) > 0.002 || Math.abs(my - sy) > 0.002 || Math.abs(spin) > 0.05;
      if (vis && busy) wake();
    }
    function wake() { if (!raf && vis) raf = requestAnimationFrame(frame); }
    new IntersectionObserver(es => { vis = es[0].isIntersecting; wake(); }).observe(heroEl);
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
    if (!reduce) {
      if (fine) $('#heroPin').addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; wake(); }, { passive: true });
      let lastX = 0;
      houseCv.addEventListener('pointerdown', e => { drag = true; lastX = e.clientX; houseCv.classList.add('dragging'); houseCv.setPointerCapture(e.pointerId); wake(); });
      houseCv.addEventListener('pointermove', e => { if (!drag) return; spin = clamp(spin + (e.clientX - lastX) * 0.035, -12, 12); lastX = e.clientX; });
      const end = () => { drag = false; houseCv.classList.remove('dragging'); wake(); };
      houseCv.addEventListener('pointerup', end); houseCv.addEventListener('pointercancel', end);
    }
    wake();
    return st;
  })();

  /* ---------- 3D gallery: ten glass cards in a fan (a CSS ring without WebGL), one block of colour each ---------- */
  {
    // screen, name, giant word, line, background, word colour, text colour
    const G = [
      ['home', 'Today', 'TODAY', "Who's doing what, what's next and whether to take an umbrella.", '#EF6236', '#FFD3A8', '#1B0E08'],
      ['calendar', 'Calendar', 'CALENDAR', 'Appointments, birthdays and pick-ups for everyone in one place.', '#B9A2F0', '#6A3FD0', '#1A1033'],
      ['tasks', 'Chores', 'CHORES', 'Put stars on a chore and watch it get done.', '#FFC94D', '#E4552B', '#2A1C00'],
      ['rewards', 'Rewards', 'STARS', 'Kids save up points for rewards you picked together.', '#12347A', '#FFC94D', '#FFFFFF'],
      ['votes', 'Dinner votes', 'DINNER', 'Everyone votes, and the winner goes into the week.', '#FF9EC4', '#C2185B', '#3A0620'],
      ['shop', 'Shopping', 'SHOP', "The week's meals become one shared list.", '#58B87C', '#0F4A2C', '#062414'],
      ['map', 'Family map', 'WHERE', 'See who is nearby, if they choose to share.', '#1E4FC2', '#8FC1FF', '#FFFFFF'],
      ['chat', 'Chat', 'CHAT', 'Photos, voice notes and replies, just for your home.', '#BFE3FF', '#1E4FC2', '#0B1E45'],
      ['memories', 'Memories', 'MEMORIES', 'Trips, birthdays and days out in a shared album.', '#7A1E3A', '#FF9EC4', '#FFFFFF'],
      ['ai', 'OneHome AI', 'ASK', "Ask what's on this week, or add milk to the list.", '#24156B', '#9C8CFF', '#FFFFFF'],
    ];
    const gal = $('#gallery'), view = $('#galView'), ring = $('#galRing'), word = $('#galWord span');
    const n = G.length, step = 360 / n;
    ring.innerHTML = G.map((g, i) => `<div class="gp" data-i="${i}" style="--i:${i}"><div class="gp-f"><img src="/assets/screens/${g[0]}.webp" alt="" width="540" height="1169" loading="lazy" draggable="false"></div><div class="gp-b"><img src="/assets/mark-white.png" alt="" width="120" height="99" loading="lazy"></div></div>`).join('');
    const phones = $$('.gp', ring), faces = phones.map(p => $('.gp-f', p));
    let a = reduce ? 0 : 200, goal = a, vel = 0, drag = false, moved = 0, lastX = 0, cur = 0, raf = 0, wordT = 0;
    const mod = (v, m) => ((v % m) + m) % m;
    // Glass cards. Null where WebGL can't run well, and the ring stays
    let glass = window.OneHomeGlass ? window.OneHomeGlass($('#galGl'), G.map(g => `/assets/screens/${g[0]}.webp`)) : null;
    const lifts = G.map(() => 0), lit = [0, 0], tint = hex(G[0][4]).map(x => x / 255);
    let over = -1, open = reduce ? 1 : 0, gvis = false;
    const openGoal = () => { if (reduce) return 1; const r = view.getBoundingClientRect(); return clamp((innerHeight - r.top) / (innerHeight * 0.75) - 0.25, 0, 1); };
    if (glass) {
      gal.classList.add('gl');
      glass.onready = () => wake();
      glass.lost = () => { glass = null; gal.classList.remove('gl'); $$('img', ring).forEach(i => { i.loading = 'eager'; }); wake(); };
    }
    // Eases hover, light, colour and the opening of the fan. True while anything still moves
    function settle() {
      const k = reduce ? 1 : 0.12; let left = 0;
      const to = (v, t) => { const d = t - v; left = Math.max(left, Math.abs(d)); return Math.abs(d) < 0.002 ? t : v + d * k; };
      G.forEach((_, i) => { lifts[i] = to(lifts[i], i === over && !drag ? 1 : 0); });
      hex(G[cur][4]).forEach((x, i) => { tint[i] = to(tint[i], x / 255); });
      lit[0] = to(lit[0], reduce ? 0 : glx); lit[1] = to(lit[1], reduce ? 0 : gly);
      open = to(open, openGoal());
      return left > 0.002;
    }
    let glx = 0, gly = 0;
    const fit = () => {
      const w = word.offsetWidth || 1;
      // The word sits a ring's radius behind the screen, so it can be wider than the page and still fit
      const depth = (1500 + phoneWidth() * 2.05) / 1500;
      word.style.setProperty('--sx', clamp(innerWidth * 0.96 * depth / w, 0.3, 1.7).toFixed(3));
    };
    function show(i) {
      if (i === cur) return;
      cur = i;
      const g = G[i];
      gal.style.setProperty('--bg', g[4]); gal.style.setProperty('--wd', g[5]); gal.style.setProperty('--gi', g[6]);
      $('#galName').textContent = g[1]; $('#galText').textContent = g[3];
      clearTimeout(wordT);
      word.classList.add('swap');
      wordT = setTimeout(() => { word.textContent = G[cur][2]; fit(); word.classList.remove('swap'); }, reduce ? 0 : 200);
    }
    function paint() {
      if (glass) { const e = open * open * (3 - 2 * open); glass.draw(-a / step, e, lifts, lit, tint); return; }
      ring.style.setProperty('--a', a.toFixed(2) + 'deg');
      faces.forEach((f, i) => { const c = Math.cos((i * step + a) * Math.PI / 180); f.style.setProperty('--sh', clamp(0.62 - c * 0.66, 0, 0.6).toFixed(2)); });
    }
    function loop() {
      raf = 0;
      if (!drag) {
        if (Math.abs(vel) > 0.25) { goal += vel; vel *= 0.93; if (Math.abs(vel) <= 0.25) goal = Math.round(goal / step) * step; }
        a += (goal - a) * (reduce ? 1 : 0.09);
      } else a = goal;
      const busy = glass ? settle() : false;
      paint();
      // Colours change for the screen you're heading to, not every one that flies past
      if (Math.abs(goal - a) < step * 1.5 && Math.abs(vel) < 3) show(mod(Math.round(-goal / step), n));
      if (drag || busy || Math.abs(vel) > 0.25 || Math.abs(goal - a) > 0.02) wake();
    }
    const wake = () => { if (!raf && (gvis || !glass)) raf = requestAnimationFrame(loop); };
    const turn = d => { vel = 0; goal = (Math.round(goal / step) - d) * step; wake(); };
    $('#galPrev').addEventListener('click', () => turn(-1));
    $('#galNext').addEventListener('click', () => turn(1));
    view.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); turn(d); } });
    view.addEventListener('pointerdown', e => { if (e.button) return; drag = true; moved = 0; vel = 0; goal = a; lastX = e.clientX; view.classList.add('dragging'); view.setPointerCapture(e.pointerId); wake(); });
    view.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx); vel = dx * 0.16; goal += vel; });
    const end = e => {
      if (!drag) return;
      drag = false; view.classList.remove('dragging');
      if (moved < 6 && e.type === 'pointerup') {
        // A tap brings that screen to the front
        vel = 0;
        const facing = x => Math.cos((x.dataset.i * step + a) * Math.PI / 180);
        if (glass) {
          const r = $('#galGl').getBoundingClientRect(), i = glass.hit(e.clientX - r.left, e.clientY - r.top);
          goal = Math.round(goal / step) * step;
          if (i >= 0) { let d = mod(i - mod(Math.round(-goal / step), n), n); if (d > n / 2) d -= n; goal -= d * step; }
          wake(); return;
        }
        const hit = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('.gp')).filter(x => x && facing(x) > 0.1).sort((x, y) => facing(y) - facing(x))[0];
        goal = Math.round(goal / step) * step;
        if (hit) { let d = mod(+hit.dataset.i - mod(Math.round(-goal / step), n), n); if (d > n / 2) d -= n; goal -= d * step; }
      } else if (Math.abs(vel) <= 0.25 || reduce) { vel = 0; goal = Math.round(goal / step) * step; }
      wake();
    };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    const size = () => { if (glass) { glass.resize(phoneWidth()); paint(); } };
    const phoneWidth = () => { const p = getComputedStyle(gal).getPropertyValue('--ph'), t = document.createElement('i'); t.style.cssText = `position:absolute;width:${p}`; gal.appendChild(t); const w = t.offsetWidth; t.remove(); return w; };
    if (glass) {
      // Light follows the pointer, and the card under it lifts
      if (fine) {
        view.addEventListener('pointermove', e => {
          const r = $('#galGl').getBoundingClientRect();
          glx = (e.clientX - r.left) / r.width - 0.5; gly = 0.5 - (e.clientY - r.top) / r.height;
          over = glass ? glass.hit(e.clientX - r.left, e.clientY - r.top) : -1;
          view.classList.toggle('over', over >= 0); wake();
        });
        view.addEventListener('pointerleave', () => { over = -1; glx = gly = 0; view.classList.remove('over'); wake(); });
      } else addEventListener('scroll', () => { if (gvis) { const r = view.getBoundingClientRect(); glx = clamp((r.top + r.height / 2) / innerHeight - 0.5, -0.8, 0.8); } }, { passive: true });
      addEventListener('scroll', () => { if (gvis) wake(); }, { passive: true });
      new IntersectionObserver(es => { gvis = es[0].isIntersecting; wake(); }, { rootMargin: '100px' }).observe(gal);
      new ResizeObserver(size).observe(view);
    }
    size(); paint(); fit();
    if (document.fonts) document.fonts.ready.then(fit);
    addEventListener('resize', fit);
    // It spins into place the first time you reach it
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { goal = 0; wake(); o.disconnect(); } }, { threshold: 0.45 }).observe(gal);
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { if (glass) glass.load(); else $$('img', ring).forEach(i => { i.loading = 'eager'; }); o.disconnect(); } }, { rootMargin: '900px' }).observe(gal);
  }

  /* ---------- Small things, for people who look closely ---------- */
  const egg = $('#egg');
  let eggT = 0;
  function toast(html) { egg.innerHTML = html; egg.classList.add('show'); clearTimeout(eggT); eggT = setTimeout(() => egg.classList.remove('show'), 4200); }

  /* ---------- Sock hunt: the cat from the film hid five around the page ---------- */
  const socks = $$('.hsock');
  let found = 0, pal = null;
  socks.forEach(b => b.addEventListener('click', () => {
    if (b.classList.contains('got')) return;
    b.classList.add('got');
    found += 1;
    if (pal) pal.say(found < socks.length ? 'My sock!' : 'All five. I love you.');
    toast(found < socks.length ? `<span>You found a sock. <b>${found} of ${socks.length}</b></span>` : `<span><b>All ${socks.length} socks!</b> The cat would like them back.</span>`);
  }));
  // The footer cat asks after its socks
  const cat = $('#footCat');
  if (cat) cat.addEventListener('click', () => {
    $('#catSay').textContent = found === 0 ? "Where's my sock?" : found < socks.length ? `${found} of ${socks.length}. Keep looking.` : 'All my socks. Thank you!';
  });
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
  // 3. Tap the house five times: a whole day passes in six seconds
  let taps = 0, tapT = 0;
  $('#house').addEventListener('click', () => {
    taps++; clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 1200);
    if (taps < 5 || reduce) return;
    taps = 0;
    const t0 = performance.now();
    toast('<span class="av av-o">O</span><span>A whole day, in <b>six seconds</b>.</span>');
    (function lapse(now) {
      const k = clamp((now - t0) / 6000, 0, 1);
      house.lapse = k < 1 ? 0.5 - Math.cos(k * Math.PI * 2) / 2 : null;
      house.wake();
      if (k < 1) requestAnimationFrame(lapse);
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
  console.log('%cBuilt for every family under one roof. Curious? Try the Konami code, type "home", or tap the house five times.', 'font:14px Poppins,sans-serif;color:#4A5063');


  /* ---------- Try it: chores that pay in stars ---------- */
  {
    const chores = $$('.chore'), num = $('#starCount'), box = $('.try-count'), meter = $('#starMeter'), claim = $('#tryClaim'), again = $('#tryReset');
    const START = 15, GOAL = 50, timers = new Set();
    let stars = START, shownStars = START, run = 0;
    const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f(); }, reduce ? 0 : ms); timers.add(t); };
    const label = claim.getAttribute('aria-label') || claim.textContent.trim();
    const setLabel = t => { claim.setAttribute('aria-label', t); const s = $$('.bl>span', claim); if (s.length) s.forEach(x => { x.textContent = t; }); else claim.textContent = t; };
    function count() {
      meter.style.setProperty('--v', stars / GOAL);
      box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
      const me = ++run;
      (function up() {
        if (me !== run) return;
        shownStars = reduce ? stars : shownStars + Math.sign(stars - shownStars);
        num.textContent = shownStars;
        if (shownStars !== stars) setTimeout(up, 45);
      })();
      claim.disabled = stars < GOAL;
    }
    function fly(from, done) {
      if (reduce || !from.animate) { done(); return; }
      const a = from.getBoundingClientRect(), b = num.getBoundingClientRect();
      for (let i = 0; i < 4; i++) {
        const s = document.createElement('span'); s.className = 'star-fly'; s.textContent = '★'; s.setAttribute('aria-hidden', 'true');
        document.body.appendChild(s);
        const x0 = a.left + a.width / 2 - 10, y0 = a.top, x1 = b.left + b.width / 2 - 10, y1 = b.top + b.height / 2 - 12;
        const mx = (x0 + x1) / 2 + (i - 1.5) * 46, my = Math.min(y0, y1) - 40 - i * 12;
        s.animate([
          { transform: `translate(${x0}px,${y0}px) scale(.4)`, opacity: 0 },
          { transform: `translate(${mx}px,${my}px) scale(1.25) rotate(140deg)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${x1}px,${y1}px) scale(.5) rotate(320deg)`, opacity: 0.9 },
        ], { duration: 720, delay: i * 70, easing: 'cubic-bezier(.4,0,.4,1)', fill: 'backwards' }).onfinish = () => { s.remove(); if (i === 0) done(); };
      }
    }
    chores.forEach(c => {
      const by = $('.chore-by', c), pts = $('.chore-pts', c), n = +c.dataset.stars;
      c.addEventListener('click', () => {
        if (c.getAttribute('aria-checked') === 'true') return;
        c.setAttribute('aria-checked', 'true'); c.classList.add('wait');
        by.textContent = 'Waiting for a parent';
        again.hidden = false;
        later(() => {
          c.classList.remove('wait'); c.classList.add('ok');
          by.textContent = 'Sara approved it';
          const mine = run0;
          fly(pts, () => { if (mine !== run0) return; stars += n; count(); if (stars === GOAL && pal) pal.say('Film night! With snacks?'); });
        }, 950);
      });
    });
    let run0 = 0;
    claim.addEventListener('click', () => {
      setLabel("Claimed. It's Layla's pick"); claim.disabled = true;
      starShower(40);
      again.focus({ preventScroll: true });
    });
    again.addEventListener('click', () => {
      run0++; timers.forEach(clearTimeout); timers.clear();
      stars = START; setLabel(label); count(); again.hidden = true;
      chores.forEach(c => { c.setAttribute('aria-checked', 'false'); c.classList.remove('wait', 'ok'); $('.chore-by', c).textContent = ''; });
      chores[0].focus({ preventScroll: true });
    });
    meter.style.setProperty('--v', START / GOAL);
  }

  /* ---------- Try it: the dinner vote ---------- */
  {
    const dishes = $$('.dish'), say = $('#voteSay');
    let timers = [];
    const tally = () => dishes.forEach(d => { const n = $$('.av', d).length; $('.dish-n', d).textContent = n; d.style.setProperty('--v', n / 5); });
    const vote = (d, l, cls) => { const a = document.createElement('span'); a.className = 'av ' + cls; a.textContent = l; $('.dish-who', d).appendChild(a); tally(); };
    dishes.forEach((d, i) => d.addEventListener('click', () => {
      if (d.getAttribute('aria-pressed') === 'true') return;
      timers.forEach(clearTimeout); timers = [];
      dishes.forEach(x => { x.setAttribute('aria-pressed', String(x === d)); x.classList.remove('win'); $('.dish-who', x).innerHTML = ''; });
      vote(d, 'You', 'av-you'); $('.av-you', d).style.fontSize = '11px';
      say.textContent = 'You voted. Now the others…';
      const other = dishes[(i + 1) % 3];
      const order = [[d, 'S', 'av-s'], [other, 'O', 'av-o'], [d, 'L', 'av-l'], [other, 'A', 'av-a']];
      order.forEach((o, k) => timers.push(setTimeout(() => vote(...o), reduce ? 0 : 650 + k * 520)));
      timers.push(setTimeout(() => {
        d.classList.add('win');
        say.textContent = `${d.dataset.dish} wins, 3 votes to 2. It's on Friday's plan and ready for the shopping list.`;
        if (pal) pal.say(/fish/i.test(d.dataset.dish) ? 'Fish! Best family ever.' : 'I wanted fish.');
      }, reduce ? 0 : 3000));
    }));
  }

  /* ---------- The cat from the film keeps you company ---------- */
  {
    const el = $('#pal'), say = $('#palSay'), LINES = {
      gallery: ['Ooh, shiny.'], film: ["I'm in this one."], try: ['Vote fish. Trust me.'], devices: ['Big screen. Big nap.'],
      hub: ['I sit in front of this one.'], weather: ['I only do sunshine.'], blocks: ['Do cats get a role?'], steps: ['Invite me too.'],
      privacy: ['I saw nothing.'], soon: ['Paws crossed.'], get: ['Take me home?'],
    };
    let off = false; try { off = sessionStorage.getItem('oh-cat') === 'off'; } catch (e) { /* private mode */ }
    if (el && !off) {
      const secs = $$('main > section').filter(s => s.id || s.classList.contains('blocks'));
      const small = matchMedia('(max-width:980px)');
      let here = '', hour = -1, tQuiet = 0, tNap = 0, allowed = false;
      el.hidden = false;
      const awake = () => { if (el.classList.contains('nap')) el.classList.remove('nap', 'talk'); clearTimeout(tNap); tNap = setTimeout(nap, 25000); };
      const nap = () => { if (!allowed || small.matches) return; clearTimeout(tQuiet); say.textContent = 'zzz…'; el.classList.remove('hop'); el.classList.add('talk', 'nap'); };
      pal = {
        say(t) {
          if (!allowed || off) return;
          awake(); say.textContent = t;
          el.classList.remove('hop'); void el.offsetWidth; el.classList.add('up', 'talk', 'hop');
          clearTimeout(tQuiet);
          // On small screens the cat pops up to speak, then ducks away again so it never sits on the text
          tQuiet = setTimeout(() => { el.classList.remove('talk'); if (small.matches) el.classList.remove('up'); }, 3400);
        },
      };
      const look = () => {
        const mid = innerHeight * 0.55;
        const s = secs.find(x => { const r = x.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
        const id = s ? s.id || 'blocks' : '';
        const foot = $('.foot').getBoundingClientRect().top < innerHeight - 40;
        // Not over the opening, the footer (the cat lives there), a playing film, or the gallery's buttons on a phone
        allowed = !!id && id !== 'top' && !foot && !(id === 'film' && frame.classList.contains('playing')) && !(id === 'gallery' && small.matches);
        if (!allowed) { el.classList.remove('up', 'talk', 'nap'); here = id; return; }
        if (!small.matches) el.classList.add('up');
        if (id === 'day') {
          const h = parseInt(clock.textContent, 10), m = h < 8 ? 0 : h < 15 ? 1 : h < 18 ? 2 : h < 21 ? 3 : 4;
          if (m !== hour || here !== id) { hour = m; here = id; pal.say(['Good morning!', 'Is it lunch yet?', 'The kids are back!', 'Dinner time. My favourite.', 'Bedtime. Finally.'][m]); }
          return;
        }
        if (id !== here) { here = id; if (LINES[id]) pal.say(LINES[id][0]); }
      };
      let tick = false;
      addEventListener('scroll', () => { awake(); if (!tick) { tick = true; requestAnimationFrame(() => { tick = false; look(); }); } }, { passive: true });
      addEventListener('pointermove', awake, { passive: true }); addEventListener('keydown', awake);
      $('#filmPlay').addEventListener('click', look);
      $('#palCat').addEventListener('click', () => pal.say(found === 0 ? 'Seen my socks? I lost five.' : found < socks.length ? `${socks.length - found} socks to go.` : 'Warm paws. Thank you.'));
      $('#palX').addEventListener('click', () => { off = true; el.classList.remove('up', 'talk'); setTimeout(() => { el.hidden = true; }, 600); try { sessionStorage.setItem('oh-cat', 'off'); } catch (e) { /* private mode */ } });
      // It has opinions about the weather
      const WX = { rain: 'My fur!', storm: 'Under the bed. Now.', snow: 'Cold toes. No socks.', heat: 'Finally, a warm floor.', fog: "Can't see my bowl.", clear: 'Sun spot. Mine.' };
      $$('[data-fx]').forEach(b => b.addEventListener('pointerup', () => pal.say(WX[b.dataset.fx])));
      awake(); look();
    }
  }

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

  // Pictures drift inside frames
  const wallImg = $('.wall-frame img');
  function depth() {
    if (reduce || !wallImg) return;
    const w = wallImg.parentElement.getBoundingClientRect();
    if (w.bottom > 0 && w.top < innerHeight) wallImg.style.setProperty('--ip', (((w.top + w.height / 2) - innerHeight / 2) * -0.06).toFixed(1) + 'px');
  }
  addEventListener('scroll', depth, { passive: true }); depth();

  // A curtain between sections when you jump from the menu
  const wipe = $('#wipe'), wipeLabel = $('#wipeLabel');
  if (!reduce) $$('#navLinks a, .cta a[href^="#"], .hero-cta a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href'); const t = id && id.startsWith('#') && $(id);
    if (!t) return;
    e.preventDefault();
    wipeLabel.textContent = a.textContent.trim();
    wipe.classList.remove('out'); wipe.classList.add('in');
    setTimeout(() => {
      const y = t.getBoundingClientRect().top + scrollY - (id === '#day' || id === '#gallery' ? 0 : 70);
      window.scrollTo({ top: y, behavior: 'instant' });
      history.replaceState(null, '', id);
      setTimeout(() => { wipe.classList.add('out'); wipe.classList.remove('in'); }, 260);
    }, 600);
  }));

  onScroll();
})();
