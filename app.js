/* Демо-сайт ЖК «Терракота»: квартира собирается при прокрутке. Dragon Dev. */
(() => {
  'use strict';

  // Прогресс прокрутки секции (0..1) -> положение на таймлайне кадров (0..1).
  // Горизонтальные участки — паузы на этапах, чтобы успеть прочитать главу.
  const SCROLL_TO_TIME = [
    [0.00, 0], [0.18, 0],
    [0.34, 1 / 3], [0.42, 1 / 3],
    [0.58, 2 / 3], [0.66, 2 / 3],
    [0.83, 1], [1.00, 1],
  ];
  const TOAST_AT = 0.89;
  const KEYS = [0, 1 / 3, 2 / 3, 1];

  const $ = (s, r = document) => r.querySelector(s);
  const root = document.documentElement;
  const section = $('#story');
  const canvas = $('#scene');
  const ctx = canvas.getContext('2d');
  const chapters = [...document.querySelectorAll('.chapter')];
  const rail = $('#rail');
  const railItems = [...rail.querySelectorAll('li[data-key]')];
  const railFill = $('#railFill');
  const toast = $('#toast');
  const loader = $('#loader');
  const loaderBar = loader.firstElementChild;
  const nav = $('#nav');
  const dims = $('#dims');
  const bgPhoto = $('#bgPhoto');
  const badge = $('#badge');

  const mqMobile = window.matchMedia('(max-width: 760px), (max-aspect-ratio: 4/5)');
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const piecewise = (table, v) => {
    for (let i = 1; i < table.length; i++) {
      const [x0, y0] = table[i - 1], [x1, y1] = table[i];
      if (v <= x1) return x1 === x0 ? y1 : lerp(y0, y1, (v - x0) / (x1 - x0));
    }
    return table[table.length - 1][1];
  };

  let meta = null, kind = '', frames = [], n = 0, fw = 1, fh = 1;
  let W = 0, H = 0, dpr = 1;
  let box = { x: 0, y: 0, w: 0, h: 0 };
  let cur = 0, target = 0, drawn = -1;
  let lastWarm = -1, lastPar = -1;

  function progress() {
    const r = section.getBoundingClientRect();
    const total = section.offsetHeight - window.innerHeight;
    return total > 0 ? clamp(-r.top / total, 0, 1) : 0;
  }

  /* ---------- кадры ---------- */
  function loadSet() {
    const want = mqMobile.matches ? 'm' : 'd';
    if (want === kind) return;
    kind = want;
    ({ n, w: fw, h: fh } = meta[kind]);
    frames = new Array(n).fill(null);
    loader.classList.remove('done');
    const token = kind;
    // сначала ключевые этапы, потом остальное
    const keyIdx = KEYS.map(k => Math.round(k * (n - 1)));
    const order = [...new Set([...keyIdx, ...Array.from({ length: n }, (_, i) => i)])];
    let next = 0, done = 0;
    const pump = () => {
      if (token !== kind || next >= order.length) return;
      const i = order[next++];
      const img = new Image();
      img.decoding = 'async';
      img.onload = img.onerror = async () => {
        if (token !== kind) return;
        if (img.naturalWidth) {
          try { if (img.decode) await img.decode(); } catch (e) { /* уже загружен */ }
          frames[i] = img;
        }
        done++;
        loaderBar.style.width = (done / n * 100).toFixed(1) + '%';
        if (done === n) loader.classList.add('done');
        drawn = -1;
        pump();
      };
      img.src = 'assets/' + kind + '/f' + String(i + 1).padStart(3, '0') + '.webp';
    };
    for (let k = 0; k < 6; k++) pump();
  }

  function nearest(i) {
    for (let d = 0; d < n; d++) {
      if (frames[i - d]) return i - d;
      if (frames[i + d]) return i + d;
    }
    return -1;
  }

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ar = fw / fh;
    if (kind === 'm') {
      const w = W * 1.16, h = w / ar;
      box = { w, h, x: (W - w) / 2, y: Math.max(78, Math.min(104, H - 330 - h + 40)) };
    } else {
      let h = H * 1.04, w = h * ar;
      if (w > W * 0.68) { w = W * 0.68; h = w / ar; }
      box = { w, h, x: Math.min(W * 0.635 - w / 2, W - w), y: (H - h) / 2 + H * 0.02 };
    }
    drawn = -1;
  }

  function draw(t) {
    if (!n) return;
    const f = t * (n - 1);
    const i = Math.floor(f);
    const a = nearest(i);
    if (a < 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingQuality = 'high';
    const k = f - i;
    const b = i + 1;
    if (a === i && k > 0.01 && b < n && frames[b]) {
      // кадры с прозрачностью: честная смесь двух соседних кадров
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(frames[a], box.x, box.y, box.w, box.h);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k;
      ctx.drawImage(frames[b], box.x, box.y, box.w, box.h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = 1;
      ctx.drawImage(frames[a], box.x, box.y, box.w, box.h);
    }
  }

  /* ---------- главы, шкала, пуш, фон ---------- */
  function updateUI(p, t) {
    let active = 0;
    chapters.forEach((ch, i) => {
      const on = p >= +ch.dataset.from && p < +ch.dataset.to;
      ch.classList.toggle('on', on);
      if (on) active = i;
    });
    rail.classList.toggle('on', p > 0.06);
    railItems.forEach((li, i) => {
      li.classList.toggle('done', t >= KEYS[i] - 0.001 && p > 0.06);
      li.classList.toggle('cur', active === i + 1);
    });
    railFill.style.height = (t * 100).toFixed(2) + '%';
    toast.classList.toggle('on', p >= TOAST_AT);

    // фон: на «Планировке» холодный чертёж, к «Вашему дому» тёплый вечер
    const r = section.getBoundingClientRect();
    const after = r.bottom < window.innerHeight * 0.6;
    const warm = after ? 1 : smooth(t * 1.08 - 0.04);
    if (Math.abs(warm - lastWarm) > 0.002) { root.style.setProperty('--warm', warm.toFixed(3)); lastWarm = warm; }
    dims.style.setProperty('--draw', smooth((p - 0.01) / 0.12).toFixed(3));
    nav.classList.toggle('solid', r.bottom <= window.innerHeight + 1);
    badge.classList.toggle('off', kind === 'm' && r.bottom < window.innerHeight * 0.5);
  }

  function parallax() {
    if (mqReduced.matches) return;
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight || 1;
    const k = y / max;
    if (Math.abs(k - lastPar) < 0.0005) return;
    lastPar = k;
    bgPhoto.style.transform = 'translate3d(0,' + (-k * 6).toFixed(2) + 'vh,0) scale(' + (1.06 + k * 0.06).toFixed(4) + ')';
  }

  function tick() {
    const p = progress();
    target = piecewise(SCROLL_TO_TIME, p);
    if (mqReduced.matches) {
      cur = KEYS.reduce((b, k) => Math.abs(k - target) < Math.abs(b - target) ? k : b, 0);
    } else {
      cur = lerp(cur, target, 0.16);
      if (Math.abs(cur - target) < 0.0008) cur = target;
    }
    if (Math.abs(cur - drawn) > 0.0003 || drawn < 0) { draw(cur); drawn = cur; }
    updateUI(p, cur);
    parallax();
    requestAnimationFrame(tick);
  }

  fetch('assets/frames.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(m => {
      meta = m;
      loadSet();
      layout();
      cur = target = piecewise(SCROLL_TO_TIME, progress());
      requestAnimationFrame(tick);
    })
    .catch(() => { chapters[0].classList.add('on'); loader.classList.add('done'); });

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { if (meta) { loadSet(); layout(); } dustResize(); }, 120);
  });

  /* ---------- пыль и искры света на фоне ---------- */
  const dust = $('#dust');
  const dctx = dust.getContext('2d');
  let motes = [], dW = 0, dH = 0;
  function dustResize() {
    const s = Math.min(window.devicePixelRatio || 1, 1.5);
    dW = window.innerWidth; dH = window.innerHeight;
    dust.width = Math.round(dW * s); dust.height = Math.round(dH * s);
    dctx.setTransform(s, 0, 0, s, 0, 0);
    const count = mqMobile.matches ? 22 : 64;
    motes = Array.from({ length: count }, () => ({
      x: Math.random() * dW, y: Math.random() * dH,
      r: Math.random() * 1.6 + 0.4, v: Math.random() * 0.25 + 0.06,
      dx: (Math.random() - 0.5) * 0.15, a: Math.random() * 0.5 + 0.15, ph: Math.random() * 6.28,
    }));
  }
  function dustTick(now) {
    if (!document.hidden && !mqReduced.matches) {
      dctx.clearRect(0, 0, dW, dH);
      const warm = lastWarm < 0 ? 0 : lastWarm;
      const cr = Math.round(lerp(170, 255, warm)), cg = Math.round(lerp(205, 196, warm)), cb = Math.round(lerp(245, 150, warm));
      for (const m of motes) {
        m.y -= m.v; m.x += m.dx + Math.sin(now / 3000 + m.ph) * 0.08;
        if (m.y < -4) { m.y = dH + 4; m.x = Math.random() * dW; }
        const tw = 0.6 + 0.4 * Math.sin(now / 900 + m.ph);
        dctx.globalAlpha = m.a * tw;
        dctx.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        dctx.beginPath(); dctx.arc(m.x, m.y, m.r, 0, 6.2832); dctx.fill();
      }
    }
    requestAnimationFrame(dustTick);
  }
  dustResize();
  requestAnimationFrame(dustTick);

  /* ---------- появление секций и счётчики ---------- */
  const fmt = (v, dec) => dec ? v.toFixed(dec).replace('.', ',') : Math.round(v).toLocaleString('ru-RU');
  function countUp(el) {
    const to = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0);
    if (mqReduced.matches) { el.textContent = fmt(to, dec); return; }
    const t0 = performance.now(), dur = 1400;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)), dec);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    e.target.querySelectorAll('[data-count]').forEach(countUp);
    io.unobserve(e.target);
  }), { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));

  /* ---------- калькулятор платежа ---------- */
  const rub = v => Math.round(v).toLocaleString('ru-RU') + ' ₽';
  const ids = ['price', 'down', 'years', 'rate'];
  const inp = Object.fromEntries(ids.map(id => [id, $('#' + id)]));
  function calc() {
    const price = +inp.price.value, down = +inp.down.value, years = +inp.years.value, rate = +inp.rate.value;
    const loan = price * (1 - down / 100);
    const r = rate / 1200, m = years * 12;
    const pay = r > 0 ? loan * r * Math.pow(1 + r, m) / (Math.pow(1 + r, m) - 1) : loan / m;
    $('#oPrice').textContent = rub(price);
    $('#oDown').textContent = down + '% · ' + rub(price * down / 100);
    $('#oYears').textContent = years + ' ' + (years % 10 === 1 && years !== 11 ? 'год' : (years % 10 >= 2 && years % 10 <= 4 && (years < 12 || years > 14)) ? 'года' : 'лет');
    $('#oRate').textContent = rate.toFixed(1).replace('.', ',') + '%';
    $('#oPay').textContent = rub(pay);
    $('#oLoan').textContent = rub(loan);
    $('#oOver').textContent = rub(pay * m - loan);
    ids.forEach(id => { const e = inp[id]; e.style.setProperty('--fill', ((e.value - e.min) / (e.max - e.min) * 100) + '%'); });
  }
  ids.forEach(id => inp[id].addEventListener('input', calc));
  calc();

  /* ---------- запись на просмотр (демо, ничего не отправляет) ---------- */
  const form = $('#visitForm');
  const note = $('#formNote');
  const typeSel = $('#typeSel');
  form.addEventListener('submit', e => { e.preventDefault(); note.hidden = false; });
  document.querySelectorAll('.plan-link').forEach(a => a.addEventListener('click', () => {
    const want = a.dataset.type;
    [...typeSel.options].forEach(o => { o.selected = o.text === want; });
  }));
})();
