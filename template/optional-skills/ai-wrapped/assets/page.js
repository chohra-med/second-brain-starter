// AI Wrapped page script. Three jobs: reveal each card as it enters, count numbers up, and run the opening story.
// The story is a web port of the "second brain" scene from the Code Meet AI motion films (brain3d + brain-grow-v9):
// same seeded point cloud on five ellipsoids, same projection, same smootherstep morphs (0.7 s), same Forest colours.
// Scroll position plays the role of the film's clock, so it runs forward and backward with the scroll,
// and nothing in the picture moves while the page is held.
(() => {
  const root = document.documentElement;
  const EXPORT = /[?&]export/.test(location.search);
  const REDUCED = matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (EXPORT) root.classList.add('export');
  const LIVE = !EXPORT && !REDUCED;
  if (LIVE) root.classList.add('live', 'anim');

  // ---- numbers
  const nf = new Intl.NumberFormat('en-US');
  const fmt = {
    int: (n) => nf.format(Math.round(n)),
    usd: (n) => '$' + nf.format(Math.round(n)),
    dec1: (n) => n.toFixed(1),
    pct: (n) => Math.round(n) + '%',
    big: (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + '<small>B</small>' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + '<small>M</small>' : n >= 1e4 ? (n / 1e3).toFixed(0) + '<small>K</small>' : nf.format(Math.round(n))),
  };
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  function countUp(el) {
    const v = +el.dataset.count, f = fmt[el.dataset.fmt || 'int'], t0 = performance.now(), dur = 900;
    const step = (now) => { const u = Math.min(1, (now - t0) / dur); el.innerHTML = f(v * easeOut(u)); if (u < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ---- reveal on enter
  const cards = [...document.querySelectorAll('.card')];
  const links = [...document.querySelectorAll('.rail ol a')];
  if (LIVE && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        if (e.isIntersecting && e.intersectionRatio >= 0.35 && !e.target.classList.contains('in')) {
          e.target.classList.add('in');
          e.target.querySelectorAll('[data-count]').forEach(countUp);
        }
        if (e.isIntersecting && e.intersectionRatio >= 0.5) links.forEach((a) => a.classList.toggle('cur', a.getAttribute('href') === '#' + e.target.id));
      }
    }, { threshold: [0.35, 0.5] });
    cards.forEach((c) => io.observe(c));
  } else cards.forEach((c) => c.classList.add('in'));

  const stream = document.querySelector('.stream');
  const onScroll = () => { if (stream) stream.style.transform = `scaleX(${Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))})`; };
  if (LIVE) { addEventListener('scroll', onScroll, { passive: true }); onScroll(); }

  // ---- the story
  const story = document.querySelector('.story');
  const dataEl = document.getElementById('story-data');
  if (!story || !dataEl) return;
  if (REDUCED && !EXPORT) root.classList.add('still'); // reduced motion: one still picture of the brain, nothing moves
  const D = JSON.parse(dataEl.textContent);
  const canvas = story.querySelector('canvas'), ctx = canvas.getContext('2d');
  const card = story.querySelector('.card');
  const beats = [...story.querySelectorAll('.beat')], countB = story.querySelector('.count b'), countL = story.querySelector('.count span'), hint = story.querySelector('.hint');

  // geometry, as in brain3d.tsx
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const LOBES = [[0.02, 0.12, 0, 1.0, 0.66, 0.8, 230], [-0.1, -0.26, 0, 0.66, 0.34, 0.74, 80], [-0.6, -0.04, 0, 0.42, 0.44, 0.7, 50], [0.6, -0.5, 0, 0.36, 0.22, 0.52, 60], [0.3, -0.74, 0, 0.11, 0.3, 0.13, 18]];
  const inside = (p, l) => ((p[0] - l[0]) / l[3]) ** 2 + ((p[1] - l[1]) / l[4]) ** 2 + ((p[2] - l[2]) / l[5]) ** 2;
  function brainCloud(seed, density) {
    const r = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
    const pts = [], lobe = [];
    LOBES.forEach((l, li) => {
      let made = 0, tries = 0; const want = Math.round(l[6] * density);
      while (made < want && tries++ < want * 30) {
        const d = [gauss(), gauss(), gauss()], n = Math.hypot(d[0], d[1], d[2]) || 1;
        const bump = 1 + 0.035 * Math.sin(9 * d[0] / n + 5 * d[1] / n) * Math.cos(7 * d[2] / n);
        const p = [l[0] + (l[3] * bump * d[0]) / n, l[1] + (l[4] * bump * d[1]) / n, l[2] + (l[5] * bump * d[2]) / n];
        if (LOBES.some((o, oi) => oi !== li && inside(p, o) < 0.96)) continue;
        pts.push(p); lobe.push(li); made++;
      }
    });
    return { pts, lobe };
  }
  const sm = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * u * (u * (6 * u - 15) + 10); };
  const lerp = (a, b, u) => a + (b - a) * u, clamp = (x) => Math.max(0, Math.min(1, x));

  // the plan: 30 named dots spread over the near side, each owns the particles nearest to it; dots are dealt to the groups
  const base = brainCloud(7, 1.5), fine = brainCloud(7, 2.2);
  const N = 30;
  const cand = base.pts.map((p, i) => i).filter((i) => base.lobe[i] < 2 && base.pts[i][2] > 0.346);
  const d3 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const picked = [cand.reduce((a, b) => ((base.pts[b][0] + 0.12) ** 2 + (base.pts[b][1] - 0.08) ** 2 < (base.pts[a][0] + 0.12) ** 2 + (base.pts[a][1] - 0.08) ** 2 ? b : a))];
  while (picked.length < N) { let best = -1, bd = -1; for (const i of cand) { if (picked.includes(i)) continue; let m = Infinity; for (const j of picked) m = Math.min(m, d3(base.pts[i], base.pts[j])); if (m > bd) { bd = m; best = i; } } picked.push(best); }
  const mx = picked.reduce((s, i) => s + base.pts[i][0], 0) / N, my = picked.reduce((s, i) => s + base.pts[i][1], 0) / N;
  const byAngle = picked.slice().sort((a, b) => Math.atan2(base.pts[a][1] - my, base.pts[a][0] - mx) - Math.atan2(base.pts[b][1] - my, base.pts[b][0] - mx));
  const groups = D.groups.slice(0, 4);
  const gTotal = groups.reduce((s, g) => s + g.share, 0) || 1;
  let sizes = groups.map((g) => Math.max(2, Math.round((g.share / gTotal) * N)));
  while (sizes.reduce((a, b) => a + b, 0) > N) sizes[sizes.indexOf(Math.max(...sizes))]--;
  while (sizes.reduce((a, b) => a + b, 0) < N) sizes[sizes.indexOf(Math.max(...sizes))]++;
  const nodes = []; { let k = 0; sizes.forEach((sz, g) => { for (let j = 0; j < sz; j++) nodes.push({ pt: byAngle[k++], group: g }); }); }
  const first = nodes.reduce((a, b, i) => ((base.pts[b.pt][0] - mx) ** 2 + (base.pts[b.pt][1] - my) ** 2 < (base.pts[nodes[a].pt][0] - mx) ** 2 + (base.pts[nodes[a].pt][1] - my) ** 2 ? i : a), 0);
  const order = nodes.map((_, i) => i).sort((a, b) => d3(base.pts[nodes[a].pt], base.pts[nodes[first].pt]) - d3(base.pts[nodes[b].pt], base.pts[nodes[first].pt]));
  const rnd = rng(11), dust = [];
  fine.pts.forEach((p) => { for (let k = 0; k < 2; k++) { const pull = 1 - 0.3 * rnd() * rnd(); const home = [p[0] * pull, p[1] * pull, p[2] * pull]; let best = 0, bd = Infinity; nodes.forEach((nd, ni) => { const m = base.pts[nd.pt]; const d = (home[0] - m[0]) ** 2 + (home[1] - m[1]) ** 2 + 0.4 * (home[2] - m[2]) ** 2; if (d < bd) { bd = d; best = ni; } }); dust.push({ home, node: best, r1: rnd(), r2: rnd(), r3: rnd(), r4: rnd() }); } });

  // the clock: births as in the film (gap 0.55 s, each next gap x0.82, never under 0.11 s)
  const birth = nodes.map(() => 0); { let at = 0; order.forEach((ni, r) => { if (r === 0) { birth[ni] = -0.3; return; } at += Math.max(0.11, 0.55 * Math.pow(0.82, r - 1)); birth[ni] = at; }); }
  const growEnd = Math.max(...birth);
  const MORPH = 0.7, S = 400, CX = 540, CY = 1130;
  const tokAt = growEnd + 0.9, waveAt = tokAt + 1.6, quadAt = waveAt + 1.0, quadBack = quadAt + 2.6, calAt = quadBack + 1.1, calEnd = calAt + 3.4, T = calEnd + 1.2;
  const QUAD = groups.length === 1 ? [[540, 1210]] : groups.length === 2 ? [[310, 1210], [750, 1210]] : groups.length === 3 ? [[300, 1040], [760, 1040], [540, 1440]] : [[310, 1005], [740, 1005], [310, 1415], [740, 1415]];
  const quadR = sizes.map((sz) => Math.min(190, 46 * Math.sqrt(sz)));
  const DUST = ['#7FC9A0', '#ECE5D5', '#3F9A68', '#8FB09E'], LEVELS = [0.24, 0.5, 0.92], WIDTHS = [3, 3.6, 4.6];
  const SHADES = [{ fill: '#7FC9A0' }, { fill: '#ECE5D5' }, { fill: '#2A5A43', edge: '#7FC9A0' }, { fill: '#1F4A35', edge: '#ECE5D5' }];

  // the calendar the cloud lands on: up to twelve months, three across
  const months = D.months.slice(-12);
  const cells = []; // active days, in date order
  const CELL = 36, MW = 7 * CELL, GX = (900 - 3 * MW) / 2, ROW = 250, Y0 = 760, X0 = 90;
  const ghosts = [];
  months.forEach((m, mi) => {
    const ox = X0 + (mi % 3) * (MW + GX), oy = Y0 + Math.floor(mi / 3) * ROW + 34;
    for (let d = 0; d < m.k.length; d++) {
      const slot = m.o + d, x = ox + (slot % 7) * CELL + CELL / 2, y = oy + Math.floor(slot / 7) * 33 + 14;
      const k = m.k[d];
      if (k === '-') ghosts.push({ x, y, mi }); else cells.push({ x, y, mi, k, l: +m.l[d] });
    }
    m.x = ox; m.y = oy - 12;
  });
  if (cells.length) dust.forEach((d, i) => { d.cell = cells[Math.floor((i / dust.length) * cells.length)]; });
  const KIND = { d: '#7FC9A0', s: '#ECE5D5', p: '#8FB09E' };

  let W = 0, H = 0, scale = 1, offY = 0;
  function size() {
    const r = card.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    scale = (W / 1080) * dpr; offY = Math.max(0, (H * dpr - 1920 * scale) / 2); // taller phones: the film frame sits in the middle
  }

  function draw(t, turn) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, offY);
    const near = 1 - sm(t / (growEnd + 0.3));
    const toCal = (lag) => sm((t - (calAt + lag)) / MORPH);
    const calOn = sm((t - calAt) / 0.6);
    const Z = (1 + 0.05 * sm(t / quadAt)) * (1 + 0.45 * near);
    const yaw = -0.08, pitch = 0.1; // the film's camera sways; here the view is fixed, so only births and morphs move
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cpt = Math.cos(pitch), spt = Math.sin(pitch);
    const proj = (q) => { const x1 = q[0] * cyw + q[2] * syw, z1 = -q[0] * syw + q[2] * cyw; const y2 = q[1] * cpt - z1 * spt, z2 = q[1] * spt + z1 * cpt; const k = (7 / (7 - z2)) * S * Z; return { x: CX + x1 * k, y: CY - y2 * k, depth: clamp((z2 + 0.85) / 1.7) }; };
    const p0 = proj(base.pts[nodes[order[0]].pt]);
    const OX = (CX - p0.x) * near, OY = (CY + 20 - p0.y) * near;
    const brain = (q) => { const r = proj(q); return { x: r.x + OX, y: r.y + OY, depth: r.depth }; };
    const spin4 = 0.9 * (t - quadAt);
    const ball4 = (g, a, b, rad) => { const th = 2 * Math.PI * a + spin4 * (g % 2 ? -1 : 1), ph = Math.acos(2 * b - 1), r = quadR[g] * rad; return { x: QUAD[g][0] + r * Math.sin(ph) * Math.cos(th), y: QUAD[g][1] + r * Math.cos(ph) }; };
    const toQuad = (g, lag) => sm((t - (quadAt + g * 0.3 + 0.25 * lag)) / MORPH) * (1 - sm((t - (quadBack + 0.1 * g + 0.25 * lag)) / MORPH));
    const nodeAt = nodes.map((nd) => brain(base.pts[nd.pt]));
    // one burst from the core when the token count lands
    const wAge = t - waveAt, ripple = wAge >= 0 && wAge < 1 ? { age: wAge, life: 1, reach: 640, push: 34 } : null;

    // glow under the brain
    const built = sm(t / growEnd) * (1 - calOn);
    if (built > 0.01) { const g = ctx.createRadialGradient(CX + OX, CY + OY, 0, CX + OX, CY + OY, 480 * Z); const a = 0.2 * built + (ripple ? 0.25 * Math.sin(Math.PI * ripple.age) : 0); g.addColorStop(0, `rgba(127,201,160,${a})`); g.addColorStop(0.5, `rgba(127,201,160,${a * 0.45})`); g.addColorStop(1, 'rgba(127,201,160,0)'); ctx.fillStyle = g; ctx.fillRect(0, CY + OY - 480 * Z, 1080, 960 * Z); }

    // calendar ground: month names and the days with nothing logged
    if (calOn > 0) {
      ctx.textAlign = 'left'; ctx.font = '800 24px "Hanken Grotesk",Arial,sans-serif';
      months.forEach((m, mi) => { const a = sm((t - (calAt + 0.2 + mi * 0.2)) / 0.4); if (a <= 0) return; ctx.fillStyle = `rgba(163,173,166,${a})`; ctx.fillText(m.n.toUpperCase(), m.x + 2, m.y); });
      for (const g of ghosts) { const a = sm((t - (calAt + 0.2 + g.mi * 0.2)) / 0.4); if (a <= 0) continue; ctx.fillStyle = `rgba(240,240,238,${0.1 * a})`; ctx.beginPath(); ctx.arc(g.x, g.y, 8, 0, 6.2832); ctx.fill(); }
      for (const c of cells) { const a = sm((t - (calAt + 1.0 + c.mi * 0.2)) / 0.6); if (a <= 0) continue; ctx.globalAlpha = a * (0.35 + 0.16 * c.l); ctx.fillStyle = KIND[c.k]; ctx.beginPath(); ctx.arc(c.x, c.y, 8 + c.l, 0, 6.2832); if (c.k === 'p') { ctx.lineWidth = 3; ctx.strokeStyle = KIND.p; ctx.stroke(); } else ctx.fill(); }
      ctx.globalAlpha = 1;
    }

    // the particles: one path per shade and brightness
    const paths = Array.from({ length: 7 * 3 }, () => []);
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i], g = nodes[d.node].group;
      const age = t - birth[d.node] - 0.45 - 0.35 * d.r4;
      if (age <= 0) continue;
      const b = brain(d.home);
      let x = b.x, y = b.y;
      if (age < 0.8) { const u = easeOut(age / 0.8), o = nodeAt[d.node]; x = lerp(o.x, x, u); y = lerp(o.y, y, u); }
      const wq = toQuad(g, d.r4);
      if (wq > 0) { const q = ball4(g, d.r1, d.r2, Math.cbrt(d.r3)); const sw = Math.sin(Math.PI * wq) * 60 * (d.r3 - 0.5); x = lerp(x, q.x, wq) + sw; y = lerp(y, q.y, wq) - sw; }
      let shade = g % 4, bright;
      const wc = d.cell ? toCal(0.2 + d.cell.mi * 0.2 + 0.25 * d.r4) : 0;
      if (wc > 0) {
        const c = d.cell, rr = (3 + 1.5 * c.l) * Math.sqrt(d.r1), th = 6.2832 * d.r2, sw = Math.sin(Math.PI * wc) * 80 * (d.r3 - 0.5);
        x = lerp(x, c.x + rr * Math.cos(th), wc) - sw; y = lerp(y, c.y + rr * Math.sin(th), wc) + sw;
        if (wc > 0.5) shade = c.k === 'd' ? 4 : c.k === 's' ? 5 : 6;
      }
      if (ripple) { const dx = x - CX, dy = y - CY, dd = Math.hypot(dx, dy) || 1, front = (ripple.age / ripple.life) * ripple.reach, k = Math.max(0, 1 - Math.abs(dd - front) / 90) * (1 - ripple.age / ripple.life) * ripple.push; x += (dx / dd) * k; y += (dy / dd) * k; }
      const twinkle = 0.5 + 0.5 * Math.sin((1 + (i % 3)) * turn * 3 + i);
      bright = wc > 0.5 ? (d.cell.l >= 3 ? 2 : 1) : wq > 0.5 ? (d.r3 > 0.45 ? 2 : 1) : b.depth * 0.75 + 0.25 * twinkle > 0.5 ? 2 : 1;
      paths[shade * 3 + bright].push(x, y);
    }
    ctx.lineCap = 'round';
    const COL = [...DUST, KIND.d, KIND.s, KIND.p];
    paths.forEach((p, i) => { if (!p.length) return; ctx.beginPath(); for (let k = 0; k < p.length; k += 2) { ctx.moveTo(p[k], p[k + 1]); ctx.lineTo(p[k] + 0.01, p[k + 1]); } ctx.strokeStyle = COL[Math.floor(i / 3)]; ctx.globalAlpha = LEVELS[i % 3]; ctx.lineWidth = WIDTHS[i % 3]; ctx.stroke(); });
    ctx.globalAlpha = 1;

    // the 30 dots: they ride the same forms, and leave when the calendar comes
    const members = groups.map((_, g) => nodes.map((nd, i) => i).filter((i) => nodes[i].group === g));
    nodes.forEach((nd, i) => {
      if (t < birth[i]) return;
      const g = nd.group, at = members[g].indexOf(i), m = members[g].length, b = nodeAt[i];
      let x = b.x, y = b.y; const wq = toQuad(g, 0.5);
      if (wq > 0) { const q = ball4(g, (at + 0.5) / m, 0.2 + (0.6 * ((at * 5) % m)) / m, 0.62); x = lerp(x, q.x, wq); y = lerp(y, q.y, wq); }
      const ringAge = t - birth[i], land = ringAge >= 0 && ringAge < 0.5 ? 1 - ringAge / 0.5 : 0;
      const a = clamp((t - birth[i]) / 0.1) * (1 - calOn);
      if (a <= 0) return;
      const r = (10 + 7 * land * land) * (0.8 + 0.25 * b.depth) * (1 + 1.6 * near), sh = SHADES[g % 4], halo = sh.edge || sh.fill;
      ctx.globalAlpha = 0.22 * a; ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 2.3, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = a; ctx.fillStyle = sh.fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      ctx.lineWidth = sh.edge ? 3 : 1.5; ctx.strokeStyle = sh.edge || '#0E1210'; ctx.stroke();
      if (land > 0) { ctx.globalAlpha = land * a; ctx.strokeStyle = halo; ctx.lineWidth = 5 * land + 1; ctx.beginPath(); ctx.arc(x, y, r * (1.4 + 3 * (1 - land)), 0, 6.2832); ctx.stroke(); }
    });
    ctx.globalAlpha = 1;

    // a name on top of each ball
    groups.forEach((g, gi) => {
      const a = sm((t - (quadAt + gi * 0.3 + 0.2)) / 0.3) * (1 - sm((t - (quadBack - 0.15)) / 0.3)); if (a <= 0) return;
      const [x, y] = QUAD[gi], top = y - quadR[gi] - 62;
      ctx.textAlign = 'center'; ctx.globalAlpha = a; ctx.fillStyle = '#F0F0EE'; ctx.font = '800 40px "Hanken Grotesk",Arial,sans-serif'; ctx.fillText(g.name.toUpperCase(), x, top);
      ctx.fillStyle = '#A3ADA6'; ctx.font = '500 27px "Hanken Grotesk",Arial,sans-serif'; ctx.fillText(g.sub, x, top + 36);
    });
    ctx.globalAlpha = 1;
  }

  // text over the picture
  const windows = [[-1, 0.5], [0.5, tokAt - 0.2], [tokAt - 0.2, quadAt - 0.2], [quadAt - 0.2, calAt - 0.2], [calAt - 0.2, T + 9]];
  function words(t) {
    beats.forEach((b, i) => { const [a, z] = windows[i]; const o = sm((t - a) / 0.3) * (1 - sm((t - (z - 0.3)) / 0.3)); b.style.opacity = o; b.style.transform = `translateY(${(1 - sm((t - a) / 0.3)) * 14}px)`; });
    if (t < tokAt - 0.2) { const born = birth.filter((b) => t >= b).length; countB.innerHTML = fmt.int(born <= 1 ? 1 : Math.max(2, Math.round((D.sessions * born) / N))); countL.textContent = born <= 1 && D.sessions !== 1 ? 'session' : 'sessions'; }
    else if (t < calAt + 0.9) { countB.innerHTML = fmt.big(D.tokens * sm((t - tokAt) / (waveAt - tokAt))); countL.textContent = 'tokens'; }
    else { countB.innerHTML = fmt.int(Math.max(1, D.activeDays * sm((t - calAt - 0.9) / (calEnd - calAt - 1.2)))); countL.textContent = 'days with AI'; }
    if (hint) hint.style.opacity = 1 - sm(t / 0.8);
  }

  if (EXPORT || REDUCED) { const still = () => { size(); draw(quadAt - 0.3, 0.6); }; still(); if (REDUCED) addEventListener('resize', still); countB.innerHTML = fmt.big(D.tokens); countL.textContent = 'tokens'; return; }
  size(); addEventListener('resize', size);
  let visible = true;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(story);
  const frame = () => {
    if (visible) {
      const span = story.offsetHeight - card.offsetHeight, u = clamp((scrollY - story.offsetTop) / Math.max(1, span));
      const t = u * T;
      draw(t, 0.25 + u * 2.6); // the second value only drives the twinkle, and it follows the scroll: a held page is a still picture
      words(t);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
