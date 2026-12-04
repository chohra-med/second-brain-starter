// AI Wrapped reel. The whole film is a pure function of time: seek(seconds) draws one exact frame, so a recorder can
// step it frame by frame and a browser can play it (?play). The brain is the web port of the "second brain" scene from
// the Code Meet AI motion films (brain3d + brain-grow-v9): same seeded point cloud on five ellipsoids, same projection,
// same smootherstep morphs, same Forest colours.
// Shape of the film (round 4): it opens ON the big brain, full frame, with the title in the middle, word by word.
// Then one section per metric (round 7, 4 Dec): a full-screen colour block wipes in carrying the matching card of the
// scroll page (same markup and stylesheet); the cards follow back to back, the colour cutting on the beat. The card is
// the only picture of a section: no brain hold repeats its number. The brain comes back for the closing ask.
// Every cut sits on a beat (R.beat seconds).
(() => {
  const R = JSON.parse(document.getElementById('reel-data').textContent);
  const canvas = document.getElementById('c'), ctx = canvas.getContext('2d'), text = document.getElementById('text'), block = document.getElementById('block'), over = document.getElementById('over');
  const HEX = { mint: '#7FC9A0', pink: '#FF8AD0', lemon: '#FFE53B', sky: '#7ADAFF', lilac: '#B9A2FF', cream: '#ECE5D5' };
  const HUES = ['mint', 'pink', 'lemon', 'sky', 'lilac', 'cream'];
  const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const nf = new Intl.NumberFormat('en-US');
  const FMT = {
    int: (n) => nf.format(Math.round(n)),
    usd: (n) => '$' + nf.format(Math.round(n)),
    dec1: (n) => n.toFixed(1),
    big: (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + '<small>B</small>' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + '<small>M</small>' : n >= 1e4 ? (n / 1e3).toFixed(0) + '<small>K</small>' : nf.format(Math.round(n))),
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const sm = (x) => { const u = clamp(x); return u * u * u * (u * (6 * u - 15) + 10); };
  const lerp = (a, b, u) => a + (b - a) * u;
  const frac = (x) => x - Math.floor(x);
  const backOut = (x) => { const u = clamp(x) - 1; return 1 + 2.70158 * u * u * u + 1.70158 * u * u; };

  // ---- geometry, as in brain3d.tsx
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

  // ---- the plan: 30 dots on the near side, each owns the particles nearest to it; dots are dealt to the groups by share
  const base = brainCloud(7, 1.5), fine = brainCloud(7, 2.2);
  const N = 30;
  const cand = base.pts.map((p, i) => i).filter((i) => base.lobe[i] < 2 && base.pts[i][2] > 0.346);
  const d3 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const picked = [cand.reduce((a, b) => ((base.pts[b][0] + 0.12) ** 2 + (base.pts[b][1] - 0.08) ** 2 < (base.pts[a][0] + 0.12) ** 2 + (base.pts[a][1] - 0.08) ** 2 ? b : a))];
  while (picked.length < N) { let best = -1, bd = -1; for (const i of cand) { if (picked.includes(i)) continue; let m = Infinity; for (const j of picked) m = Math.min(m, d3(base.pts[i], base.pts[j])); if (m > bd) { bd = m; best = i; } } picked.push(best); }
  const mx = picked.reduce((s, i) => s + base.pts[i][0], 0) / N, my = picked.reduce((s, i) => s + base.pts[i][1], 0) / N;
  const byAngle = picked.slice().sort((a, b) => Math.atan2(base.pts[a][1] - my, base.pts[a][0] - mx) - Math.atan2(base.pts[b][1] - my, base.pts[b][0] - mx));
  const groups = R.groups.slice(0, 4);
  const gTotal = groups.reduce((s, g) => s + g.share, 0) || 1;
  const sizes = groups.map((g) => Math.max(2, Math.round((g.share / gTotal) * N)));
  while (sizes.reduce((a, b) => a + b, 0) > N) sizes[sizes.indexOf(Math.max(...sizes))]--;
  while (sizes.reduce((a, b) => a + b, 0) < N) sizes[sizes.indexOf(Math.max(...sizes))]++;
  const nodes = []; { let k = 0; sizes.forEach((sz, g) => { for (let j = 0; j < sz; j++) nodes.push({ pt: byAngle[k++], group: g }); }); }
  const first = nodes.reduce((a, b, i) => ((base.pts[b.pt][0] - mx) ** 2 + (base.pts[b.pt][1] - my) ** 2 < (base.pts[nodes[a].pt][0] - mx) ** 2 + (base.pts[nodes[a].pt][1] - my) ** 2 ? i : a), 0);
  const order = nodes.map((_, i) => i).sort((a, b) => d3(base.pts[nodes[a].pt], base.pts[nodes[first].pt]) - d3(base.pts[nodes[b].pt], base.pts[nodes[first].pt]));
  const rnd = rng(11), dust = [];
  fine.pts.forEach((p) => { for (let k = 0; k < 2; k++) { const pull = 1 - 0.3 * rnd() * rnd(); const home = [p[0] * pull, p[1] * pull, p[2] * pull]; let best = 0, bd = Infinity; nodes.forEach((nd, ni) => { const m = base.pts[nd.pt]; const d = (home[0] - m[0]) ** 2 + (home[1] - m[1]) ** 2 + 0.4 * (home[2] - m[2]) ** 2; if (d < bd) { bd = d; best = ni; } }); dust.push({ home, node: best, r1: rnd(), r2: rnd(), r3: rnd(), r4: rnd() }); } });
  const members = groups.map((_, g) => nodes.map((nd, i) => i).filter((i) => nodes[i].group === g));
  // links: each dot to its two nearest dots. Signals travel along them while the picture holds.
  const links = []; { const seen = new Set(); nodes.forEach((nd, i) => { nodes.map((o, j) => [j, d3(base.pts[nd.pt], base.pts[o.pt])]).filter((x) => x[0] !== i).sort((a, b) => a[1] - b[1]).slice(0, 2).forEach(([j]) => { const k = i < j ? i + '-' + j : j + '-' + i; if (!seen.has(k)) { seen.add(k); links.push(i < j ? [i, j] : [j, i]); } }); }); }

  // ---- the clock, counted in beats. The opening is 8 beats: the dots of the big brain light up one after another
  // (faster and faster) over the first 4, the title words land on beats 2, 3 and 4, the line under it on beat 5.
  // A section is its card only, 6 beats, cards back to back (Malik, 4 Dec: "we keep only one, which is the card").
  const BEAT = R.beat || 60 / 130, TB = (n) => n * BEAT;
  const birth = nodes.map(() => 0); order.forEach((ni, r) => { birth[ni] = 0.02 + (TB(4) - 0.3) * Math.pow(r / (N - 1), 0.72); });
  const WORD_AT = [TB(2), TB(3), TB(4)], SUB_AT = TB(5);
  // Story mode (R.story = { id, beats }): one scene alone, as its own film for a story. 'opening' is the title on the
  // big brain, a section is its card held for the whole film, 'ask' is the closing ask. The scene keeps its layout; a
  // card sits inside the story safe areas (top 250 px, bottom 300 px) and only objects inside it go on moving.
  const ST = R.story || null;
  const T0 = ST ? (ST.id === 'opening' ? TB(ST.beats) : 0) : TB(8); // the first section
  const beats = R.beats.filter((b) => !ST || b.id === ST.id).map((b) => ({ ...b, hasCard: !!(R.cards && R.cards[b.card]) }));
  beats.forEach((b) => { b.hue = b.hasCard ? R.cards[b.card].hue : b.hue || 'mint'; });
  // the closing ask has no card: it follows the last section directly and holds 7 beats, so its words stay up well over 2 seconds
  { let at = T0; beats.forEach((b, i) => { if (ST) { b.start = 0; b.cardDur = b.hasCard ? TB(ST.beats) : 0; b.hold = b.cardDur; b.end = TB(ST.beats); b.cut = false; b.prevCard = true; b.nextCard = true; return; } const nx = beats[i + 1]; b.start = at; b.cardDur = b.hasCard ? TB(6) : 0; /* 8 beats left the last card still for 2.6 s (half-freeze gate) */ b.hold = at + b.cardDur; at = b.hold + (b.hasCard ? 0 : b.mode === 'ask' ? TB(7) : TB(6)); b.end = at; b.cut = !!(nx && !nx.hasCard); b.prevCard = !!(i && beats[i - 1].hasCard); b.nextCard = !!(nx && nx.hasCard); }); }
  const DUR = ST ? TB(ST.beats) : beats[beats.length - 1].end;
  const WIPE = 0.26; // a colour block covers or uncovers the frame in this time
  const POSE = ST && ST.id !== 'opening' ? -1 : T0 + WIPE + 0.02; // under the first block the brain goes from the opening size to its place for the sections: a cut, never a move
  const balls = beats.find((b) => b.mode === 'balls' && !b.hasCard); // with a card, the card is the section: no ball split after it
  const qa = balls ? balls.hold + 0.1 : 1e9, qb = balls ? balls.end + WIPE + 0.1 : 1e9; // the balls come back under the next block
  const MORPH = 0.55, S = 300, CX = R.story ? 540 : 490, /* a story has no button rail: centred */ CY = 1000, BIG = 1.5, BIG_CY = 930;
  const QUAD = groups.length === 1 ? [[490, 1010]] : groups.length === 2 ? [[300, 985], [680, 985]] : groups.length === 3 ? [[290, 880], [690, 880], [490, 1140]] : [[300, 845], [680, 845], [300, 1125], [680, 1125]];
  const quadR = sizes.map((sz) => Math.min(groups.length <= 2 ? 140 : 92, 26 * Math.sqrt(sz)));
  const DUST = ['#7FC9A0', '#ECE5D5', '#3F9A68', '#8FB09E'], LEVELS = [0.24, 0.5, 0.92], WIDTHS = [2.6, 3.1, 4];
  const SHADES = [{ fill: '#7FC9A0' }, { fill: '#ECE5D5' }, { fill: '#2A5A43', edge: '#7FC9A0' }, { fill: '#1F4A35', edge: '#ECE5D5' }];
  // contour lines like a map, drawn the same on every frame
  const RINGS = Array.from({ length: 14 }, (_, k) => { const pts = []; const Rr = 330 + k * 100; for (let s = 0; s <= 96; s++) { const th = (s / 96) * 6.2832, r = Rr * (1 + 0.05 * Math.sin(3 * th + k * 1.3) + 0.03 * Math.sin(5 * th - k * 0.7)); pts.push(CX + r * Math.cos(th), CY + 1.15 * r * Math.sin(th)); } return pts; });

  const beatAt = (t) => { for (let i = beats.length - 1; i >= 0; i--) if (t >= beats[i].hold - 0.02) return i; return -1; };
  function hueAt(t) { // the accent colour, crossfaded over 0.3 s at each beat change
    const i = beatAt(t); if (i < 0) return rgb(HEX.mint);
    const a = rgb(i ? HEX[beats[i - 1].hue] : HEX.mint), b = rgb(HEX[beats[i].hue]), u = sm((t - beats[i].hold) / 0.3);
    return [0, 1, 2].map((k) => Math.round(lerp(a[k], b[k], u)));
  }

  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1080, 1920);
    const hue = hueAt(t), hueS = `${hue[0]},${hue[1]},${hue[2]}`;
    ctx.lineWidth = 1.5; ctx.strokeStyle = `rgba(${hueS},0.11)`;
    for (const p of RINGS) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k], p[k + 1]); ctx.stroke(); }

    const big = t < POSE ? 1 : 0; // the opening pose: the brain fills the frame. It changes only while a block covers the picture.
    const Z = 1.05 * (big ? BIG : 1), cy0 = big ? BIG_CY : CY;
    const yaw = -0.08, pitch = 0.1;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cpt = Math.cos(pitch), spt = Math.sin(pitch);
    const brain = (q) => { const x1 = q[0] * cyw + q[2] * syw, z1 = -q[0] * syw + q[2] * cyw; const y2 = q[1] * cpt - z1 * spt, z2 = q[1] * spt + z1 * cpt; const k = (7 / (7 - z2)) * S * Z; return { x: CX + x1 * k, y: cy0 - y2 * k, depth: clamp((z2 + 0.85) / 1.7) }; };
    const spin = 0.45 * (t - qa);
    const ball = (g, a, b, rad) => { const th = 2 * Math.PI * a + spin * (g % 2 ? -1 : 1), ph = Math.acos(2 * b - 1), r = quadR[g] * rad; return { x: QUAD[g][0] + r * Math.sin(ph) * Math.cos(th), y: QUAD[g][1] + r * Math.cos(ph) }; };
    const toBall = (g, lag) => sm((t - (qa + g * 0.08 + 0.15 * lag)) / MORPH) * (1 - sm((t - (qb + 0.05 * g + 0.15 * lag)) / MORPH));
    const ballsOn = sm((t - qa) / 0.3) * (1 - sm((t - qb - 0.4) / 0.3));
    const nodeAt = nodes.map((nd) => brain(base.pts[nd.pt]));
    // one burst from the core as each metric lands
    const bi = beatAt(t), bAge = bi >= 0 ? t - beats[bi].hold : t - WORD_AT[2]; // in the opening the burst leaves on the last title word
    const ripple = (bi < 0 ? bAge >= 0 : beats[bi].mode !== 'balls') && bAge < 0.9 && ballsOn < 0.01 ? { age: bAge, life: 0.9, reach: big ? 780 : 520, push: big ? 30 : 24 } : null;

    // glow under the brain; it breathes a little, in place
    const built = (0.7 + 0.3 * sm(t / TB(4))) * (1 - 0.6 * ballsOn);
    const pulse = t >= TB(4) ? Math.exp(-frac(t / BEAT) * BEAT / 0.15) : 0; // the light follows the beat, brightness only
    { const g = ctx.createRadialGradient(CX, cy0, 0, CX, cy0, 420 * Z); const a = built * (0.19 + 0.03 * Math.sin(t * 1.3) + 0.07 * pulse) + (ripple ? 0.2 * Math.sin(Math.PI * ripple.age / ripple.life) : 0); g.addColorStop(0, `rgba(127,201,160,${a})`); g.addColorStop(0.5, `rgba(127,201,160,${a * 0.45})`); g.addColorStop(1, 'rgba(127,201,160,0)'); ctx.fillStyle = g; ctx.fillRect(0, cy0 - 420 * Z, 1080, 840 * Z); }

    // the particles: one path per shade and brightness
    const paths = Array.from({ length: 4 * 3 }, () => []);
    const turn = 0.25 + 0.8 * t;
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i], g = nodes[d.node].group;
      const awake = t - birth[d.node] - 0.25 * d.r4 > 0; // the whole cloud is there from frame 0; a dot's particles brighten when it lights up
      const b = brain(d.home);
      let x = b.x, y = b.y;
      const wq = toBall(g, d.r4);
      if (wq > 0) { const q = ball(g, d.r1, d.r2, Math.cbrt(d.r3)); const sw = Math.sin(Math.PI * wq) * 50 * (d.r3 - 0.5); x = lerp(x, q.x, wq) + sw; y = lerp(y, q.y, wq) - sw; }
      if (ripple) { const dx = x - CX, dy = y - cy0, dd = Math.hypot(dx, dy) || 1, front = (ripple.age / ripple.life) * ripple.reach, k = Math.max(0, 1 - Math.abs(dd - front) / 90) * (1 - ripple.age / ripple.life) * ripple.push; x += (dx / dd) * k; y += (dy / dd) * k; }
      const twinkle = 0.5 + 0.5 * Math.sin((1 + (i % 3)) * turn * 3 + i);
      const bright = !awake ? (b.depth > 0.3 ? 1 : 0) : wq > 0.5 ? (d.r3 > 0.45 ? 2 : 1) : b.depth * 0.75 + 0.25 * twinkle > 0.5 ? 2 : 1;
      paths[(g % 4) * 3 + bright].push(x, y);
    }
    ctx.lineCap = 'round';
    paths.forEach((p, i) => { if (!p.length) return; ctx.beginPath(); for (let k = 0; k < p.length; k += 2) { ctx.moveTo(p[k], p[k + 1]); ctx.lineTo(p[k] + 0.01, p[k + 1]); } ctx.strokeStyle = DUST[Math.floor(i / 3)]; ctx.globalAlpha = LEVELS[i % 3]; ctx.lineWidth = WIDTHS[i % 3] * (big ? 1.3 : 1); ctx.stroke(); });
    ctx.globalAlpha = 1;

    // links and the signals that travel along them
    const linkOn = 1 - ballsOn;
    if (linkOn > 0.01) {
      ctx.lineWidth = 1.5;
      links.forEach(([i, j], k) => {
        const a = sm((t - Math.max(birth[i], birth[j]) - 0.2) / 0.4) * linkOn; if (a <= 0) return;
        const p = nodeAt[i], q = nodeAt[j];
        ctx.strokeStyle = `rgba(236,229,213,${0.13 * a})`; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        const f = frac(t / 2.4 + k * 0.618); if (f > 0.26) return;
        const u = sm(f / 0.26), fwd = k % 2 === 0, x = lerp(fwd ? p.x : q.x, fwd ? q.x : p.x, u), y = lerp(fwd ? p.y : q.y, fwd ? q.y : p.y, u), al = Math.sin(Math.PI * u) * a;
        ctx.fillStyle = `rgba(${hueS},${0.28 * al})`; ctx.beginPath(); ctx.arc(x, y, big ? 18 : 13, 0, 6.2832); ctx.fill();
        ctx.fillStyle = `rgba(${hueS},${al})`; ctx.beginPath(); ctx.arc(x, y, big ? 7 : 5, 0, 6.2832); ctx.fill();
      });
    }

    // the 30 dots: they glow in turn, in place, and ride into the balls on the tools beat
    nodes.forEach((nd, i) => {
      const g = nd.group, at = members[g].indexOf(i), m = members[g].length, b = nodeAt[i];
      let x = b.x, y = b.y; const wq = toBall(g, 0.5);
      if (wq > 0) { const q = ball(g, (at + 0.5) / m, 0.2 + (0.6 * ((at * 5) % m)) / m, 0.62); x = lerp(x, q.x, wq); y = lerp(y, q.y, wq); }
      const ringAge = t - birth[i], land = ringAge >= 0 && ringAge < 0.5 ? 1 - ringAge / 0.5 : 0;
      const a = 0.3 + 0.7 * clamp((t - birth[i]) / 0.1); // every dot is there from frame 0, faint, and lights up in its turn
      const r = (8 + 6 * land * land) * (0.8 + 0.25 * b.depth) * (big ? 1.4 : 1), sh = SHADES[g % 4], halo = sh.edge || sh.fill;
      const glow = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7);
      ctx.globalAlpha = (0.12 + 0.24 * glow) * (a > 0.31 ? a : 0); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = a; ctx.fillStyle = sh.fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      ctx.lineWidth = sh.edge ? 3 : 1.5; ctx.strokeStyle = sh.edge || '#0E1210'; ctx.stroke();
      if (land > 0) { ctx.globalAlpha = land * a; ctx.strokeStyle = halo; ctx.lineWidth = 5 * land + 1; ctx.beginPath(); ctx.arc(x, y, r * (1.4 + 3 * (1 - land)), 0, 6.2832); ctx.stroke(); }
    });
    ctx.globalAlpha = 1;

    // a soft shade in the middle while the title is up, so the words read on top of the brain
    if (big) { const a = 0.66 * sm((t - WORD_AT[0] + 0.1) / 0.3); if (a > 0) { ctx.save(); ctx.translate(CX, 880); ctx.scale(1, 0.78); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 470); g.addColorStop(0, `rgba(14,18,16,${a})`); g.addColorStop(0.62, `rgba(14,18,16,${a * 0.8})`); g.addColorStop(1, 'rgba(14,18,16,0)'); ctx.fillStyle = g; ctx.fillRect(-480, -480, 960, 960); ctx.restore(); } }

    // a name on top of each ball
    if (balls) groups.forEach((g, gi) => {
      const a = sm((t - (qa + 0.5 + gi * 0.08)) / 0.3) * (1 - sm((t - (qb - 0.1)) / 0.25)); if (a <= 0) return;
      const [x, y] = QUAD[gi], top = y - quadR[gi] - 50;
      ctx.textAlign = 'center'; ctx.globalAlpha = a; ctx.fillStyle = '#F0F0EE'; ctx.font = '800 32px "Hanken Grotesk",Arial,sans-serif'; ctx.fillText(g.name.toUpperCase(), x, top);
      ctx.fillStyle = '#A3ADA6'; ctx.font = '500 24px "Hanken Grotesk",Arial,sans-serif'; ctx.fillText(g.sub, x, top + 30);
    });
    ctx.globalAlpha = 1;
  }

  // ---- the words. Built once; seek() only sets opacity, a short rise or pop, and the chart's growth.
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
  if (R.sample) over.appendChild(el('<div class="tag">Sample data</div>'));
  const brand = el('<div class="brand">AI Wrapped &middot; Code Meet AI</div>'); text.appendChild(brand);
  const open = el(`<div class="open"><p class="t">${R.title.map((w) => `<span class="${/^\d+$/.test(w) ? 'y' : ''}">${esc(w)}</span>`).join('')}</p><p class="sub">${esc(R.sub)}</p></div>`);
  text.appendChild(open);
  if (ST) { open.style.left = '140px'; brand.style.cssText = 'left:0;width:1080px;text-align:center;top:1530px'; }
  const chartHtml = (c) => {
    if (!c) return '';
    if (c.type === 'bars') { const mx = Math.max(...c.data, 1), n = c.data.length; return `<div class="chart"><div class="bars${c.dense ? ' dense' : ''}">${c.data.map((v, i) => `<span class="${i === c.peak ? 'peak' : ''}" style="height:${v > 0 ? Math.max(4, (v / mx) * 100) : c.dense ? 0 : 1.5}%"></span>`).join('')}</div><div class="ticks">${(c.ticks || []).map(([i, s]) => `<b class="${i === c.peak ? 'peak' : ''}" style="left:${((i + 0.5) / n) * 100}%">${esc(s)}</b>`).join('')}</div></div>`; }
    if (c.type === 'rows') return `<div class="chart rows">${c.rows.map((r) => `<span class="n">${esc(r.name)}</span><span class="b"><u style="width:${Math.max(1.5, r.v * 100)}%"></u></span><span class="t">${esc(r.text)}</span>`).join('')}</div>`;
    if (c.type === 'dots') return `<div class="chart dots">${'<span></span>'.repeat(c.n)}</div>`;
    if (c.type === 'track') return `<div class="chart track"><u style="width:${c.v * 100}%"></u><em style="left:${c.mark * 100}%"></em><s style="left:${c.mark * 100}%">${esc(c.markText)}</s><s class="end">${esc(c.endText)}</s></div>`;
    if (c.type === 'tiles') return `<div class="chart tiles">${c.tiles.map((x) => `<div><b>${esc(x.b)}</b><span>${esc(x.s)}</span></div>`).join('')}</div>`;
    return '';
  };
  // which months the number covers: 12 small cells (filled, faint for part of a month, empty for no data) and one line
  const covHtml = (c) => (c ? `<p class="cov"><span class="cs">${c.cells.map((x) => `<i class="c${x.s}">${esc(x.l)}</i>`).join('')}</span><span>${esc(c.text)}</span></p>` : '');
  const valueHtml = (b) => { const v = b.value; if (v.text !== undefined) return esc(v.text); return FMT[v.fmt](v.n) + (v.unit ? `<small>${esc(v.unit)}</small>` : ''); };
  beats.forEach((b, i) => {
    b.el = b.mode === 'ask'
      ? el(`<div class="beat ask" style="--a:${HEX[b.hue]}"><p class="label">${esc(b.label)}</p><p class="lead">${esc(b.lead)}</p><p class="big">${valueHtml(b)}</p><p class="line">${esc(b.line)}</p></div>`)
      : el(`<div class="beat" style="--a:${HEX[b.hue]}"><p class="label"><i>${String(i + 1).padStart(2, '0')}</i>${esc(b.label)}</p><p class="big">${valueHtml(b)}</p><p class="line">${esc(b.line)}</p>${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}${chartHtml(b.chart)}${covHtml(b.cov)}</div>`);
    text.appendChild(b.el);
    if (ST && b.mode === 'ask') b.el.style.left = '140px';
    b.big = b.el.querySelector('.big'); b.parts = [...b.el.children];
    b.marks = b.chart ? [...b.el.querySelectorAll(b.chart.type === 'bars' ? '.bars span' : b.chart.type === 'rows' ? '.rows u' : b.chart.type === 'dots' ? '.dots span' : b.chart.type === 'track' ? '.track u' : '.tiles div')] : [];
    // the section card: the scroll page's own card, in its own style scope, scaled into the safe area of the frame
    if (b.hasCard) {
      b.host = el('<div class="cardhost"></div>'); if (ST) { b.host.style.left = '0px'; b.host.style.top = '-25px'; } block.appendChild(b.host);
      const root = b.host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${R.cardCss}</style>${R.defs}${R.cards[b.card].html}`;
      const q = (sel) => [...root.querySelectorAll(sel)];
      if (ST) { b.alive = storyLife(root, b); const page = root.querySelector('.top span:last-child'); if (page) page.style.visibility = 'hidden'; } // the page number of the scroll page means nothing in a story
      b.cKick = q('.kick'); b.cBig = q('.big'); b.cRest = q('.say,.viz,.fine');
      b.cY = q('.bars i'); b.cX = q('.rows .t i,.stack i,.meter .t i,.cmp i'); b.cDots = q('.dots i,.cal .g i');
    }
  });
  // Story mode only: what keeps moving inside a held card. A second soft shape in the other half, both changing form
  // and breathing on the beat, signals running along the card's contour lines, and the lines themselves brightening.
  // Nothing scales, pans or drifts as a whole: the card and the colour block stay where they are.
  function storyLife(root, b) {
    const card = root.querySelector('.card'), blob = root.querySelector('.blob'), topo = root.querySelector('.topo');
    if (!card || !blob || !topo) return null;
    const twin = blob.cloneNode(true), top = parseFloat(blob.style.getPropertyValue('--by')) < 30;
    twin.style.setProperty('--by', top ? '96cqw' : '-34cqw'); twin.style.setProperty('--bx', parseFloat(blob.style.getPropertyValue('--bx')) < 0 ? '24cqw' : '-34cqw');
    card.insertBefore(twin, blob.nextSibling);
    const id = (topo.querySelector('use').getAttribute('href') || '').slice(1);
    const defs = new DOMParser().parseFromString(R.defs, 'text/html').getElementById(id);
    const d = defs && defs.querySelector('path');
    const SVG = 'http://www.w3.org/2000/svg';
    const path = document.createElementNS(SVG, 'path'); if (d) path.setAttribute('d', d.getAttribute('d'));
    const len = d ? path.getTotalLength() : 0;
    const dots = len ? Array.from({ length: 26 }, () => { const c = document.createElementNS(SVG, 'circle'); c.setAttribute('r', '1.1'); c.setAttribute('fill', 'currentColor'); topo.appendChild(c); return c; }) : [];
    return (t) => {
      const beatGlow = Math.exp(-frac(t / BEAT) * BEAT / 0.2);
      [blob, twin].forEach((e, k) => {
        const w = t * 1.5 + k * 3.1, r = (n) => (50 + 14 * Math.sin(w * (0.8 + 0.13 * n) + n * 1.9)).toFixed(1) + '%';
        e.style.borderRadius = `${r(0)} ${r(1)} ${r(2)} ${r(3)}/${r(4)} ${r(5)} ${r(6)} ${r(7)}`;
        e.style.opacity = (0.62 + 0.26 * Math.sin(t * 2.4 + k * Math.PI) + 0.12 * beatGlow).toFixed(3);
      });
      topo.style.opacity = (0.22 + 0.07 * Math.sin(t * 2.1) + 0.05 * beatGlow).toFixed(3);
      dots.forEach((c, i) => {
        const at = frac(i / dots.length + t * 0.012 * (1 + (i % 3) * 0.35)), p = path.getPointAtLength(at * len);
        c.setAttribute('cx', p.x.toFixed(2)); c.setAttribute('cy', p.y.toFixed(2));
        c.style.opacity = (Math.max(0, Math.sin(t * 1.9 + i * 2.4)) * 3).toFixed(2); c.style.fill = 'currentColor'; c.style.stroke = 'none';
      });
    };
  }
  function fit() { // the big word is as large as the safe width allows, measured with the real font
    beats.forEach((b) => { const max = b.mode === 'ask' ? 250 : 190; b.big.style.fontSize = max + 'px'; const w = b.big.scrollWidth; b.big.style.fontSize = Math.floor(Math.min(max, (max * 790) / w)) + 'px'; });
    [...open.querySelectorAll('.t span')].forEach((w) => { const max = w.classList.contains('y') ? 270 : 190; w.style.fontSize = max + 'px'; w.style.fontSize = Math.floor(Math.min(max, (max * 780) / w.scrollWidth)) + 'px'; });
  }
  const show = (e, o, rise) => { e.style.opacity = o; e.style.transform = rise ? `translateY(${rise}px)` : 'none'; };
  const pop = (e, local, dur) => { e.style.opacity = clamp(local / 0.1); e.style.transform = `scale(${0.55 + 0.45 * backOut(local / dur)})`; };
  const CARD_S = ST ? 0.71 : 0.76; // a story card: 767x1363 on y 253 to 1617, centred // 1080x1920 card shown 821x1459, on x 80 to 900 and y 122 to 1581 (Malik, 4 Dec: fill the empty bottom)
  let shown = null;
  function words(t) {
    // opening: the title lands in the middle, one word per beat, on top of the big brain
    const opOn = t < POSE;
    open.style.display = opOn ? '' : 'none'; brand.style.opacity = opOn && !ST ? 0 : 1; // the title already says the name (a story alone shows the brand too)
    if (opOn) {
      [...open.firstElementChild.children].forEach((w, i) => pop(w, t - WORD_AT[i], 0.28));
      const u = sm((t - SUB_AT) / 0.3); show(open.lastElementChild, u, (1 - u) * 14);
    }
    // the colour block and its card: in on a beat, out on a beat
    let cur = null;
    for (const b of beats) if (b.hasCard && t >= b.start - 0.001 && t < b.hold + (b.nextCard ? 0 : WIPE + 0.02)) cur = b;
    if (cur !== shown) { if (shown) shown.host.style.display = 'none'; if (cur) { cur.host.style.display = 'block'; block.style.backgroundColor = HEX[cur.hue]; } block.style.display = cur ? 'block' : 'none'; shown = cur; }
    if (cur) {
      const tc = t - cur.start;
      // card to card: the block stays, its colour cuts on the beat and the new card pops in; it wipes only in from the brain and out to it
      const y = tc < cur.cardDur ? (cur.prevCard ? 0 : (1 - easeOut(clamp(tc / WIPE))) * 1920) : -sm((tc - cur.cardDur) / WIPE) * 1920;
      block.style.transform = `translateY(${y.toFixed(1)}px)`;
      cur.host.style.opacity = clamp((tc - 0.06) / 0.12);
      cur.host.style.transform = `scale(${(CARD_S * (0.9 + 0.1 * backOut((tc - 0.06) / 0.32))).toFixed(4)})`;
      if (cur.alive) cur.alive(t);
      cur.cKick.forEach((e) => { const u = sm((tc - 0.16) / 0.22); show(e, u, (1 - u) * 40); });
      cur.cBig.forEach((e) => pop(e, tc - BEAT, 0.28)); // the number pops on the second beat of the card
      cur.cRest.forEach((e, k) => { const u = sm((tc - BEAT - 0.16 - k * 0.12) / 0.24); show(e, u, (1 - u) * 40); });
      const g = clamp((tc - BEAT - 0.3) / 0.75);
      cur.cY.forEach((m, i) => { m.style.transform = `scaleY(${Math.max(0.02, easeOut(clamp(g * 1.6 - (i / cur.cY.length) * 0.6)))})`; });
      cur.cX.forEach((m, i) => { m.style.transform = `scaleX(${easeOut(clamp(g * 1.5 - (i % 6) * 0.1))})`; });
      cur.cDots.forEach((m, i) => { m.style.opacity = clamp((g * 1.15 - i / cur.cDots.length) * cur.cDots.length * 0.25); });
    }
    // the hold: the words that say what the section shows, with the whole brain under them
    beats.forEach((b) => {
      const local = t - b.hold;
      if (b.hasCard || local < -0.05 || t > b.end + (b.cut ? 0 : WIPE + 0.05)) { if (b.on !== false) { b.parts.forEach((p) => show(p, 0)); b.on = false; } return; }
      b.on = true;
      const gone = b.cut ? 1 - sm((t - (b.end - 0.24)) / 0.2) : 1; // no colour block follows: the words leave just before the next ones land
      b.parts.forEach((p, k) => { const d = p.classList.contains('cov') ? 0.4 : p.classList.contains('chart') ? 0.3 : p.classList.contains('note') ? 0.26 : [0.04, 0.1, 0.2][Math.min(k, 2)]; const u = sm((local - d) / 0.28); show(p, u * gone, (1 - u) * 14); });
      const p = clamp((local - 0.36) / 0.7), c = b.chart, n = b.marks.length;
      if (!c) return;
      if (c.type === 'bars') b.marks.forEach((m, i) => { m.style.transform = `scaleY(${easeOut(clamp(p * 1.6 - (i / n) * 0.6))})`; });
      else if (c.type === 'rows') b.marks.forEach((m, i) => { m.style.transform = `scaleX(${easeOut(clamp(p * 1.5 - i * 0.22))})`; });
      else if (c.type === 'dots') b.marks.forEach((m, i) => { m.style.opacity = clamp((p * 1.15 - i / n) * n * 0.25); });
      else if (c.type === 'track') b.marks[0].style.transform = `scaleX(${easeOut(p)})`;
      else if (c.type === 'tiles') b.marks.forEach((m, i) => { const u = sm((local - 0.36 - i * 0.12) / 0.3); m.style.opacity = u; m.style.transform = `translateY(${(1 - u) * 14}px)`; });
    });
  }

  window.seek = (t) => { t = Math.max(0, Math.min(DUR, t)); draw(t); words(t); };
  // the sound plan: what kind of sound belongs where. The recorder maps a kind to a file (whoosh, hit, tick).
  // A whoosh leads each colour block in, a hit lands with each number, ticks follow the dots of the opening. Sounds lead the picture by 45 ms.
  const sfx = [];
  { const L = 0.045, cue = (at, kind, gain) => sfx.push({ at: Math.max(0, +(at - L).toFixed(3)), kind, gain });
    [0.02, 0.36, 0.62, 0.8].forEach((x) => cue(x * (TB(2) / 0.923), 'tick', -8));
    cue(WORD_AT[0], 'hit', -4); cue(WORD_AT[1], 'hit', -3); cue(WORD_AT[2] - 0.2, 'whoosh', -5); cue(WORD_AT[2], 'hit', 0);
    beats.forEach((b) => {
      if (b.hasCard) { cue(b.start, 'whoosh', -3); cue(b.start + BEAT, 'hit', b.id === 'money' ? 0 : -2); }
      if (b.mode === 'balls') cue(qa + 0.05, 'tick', -5);
      if (b.mode === 'ask') { cue(b.hold, 'whoosh', -5); cue(b.hold + 0.12, 'hit', -1); }
      if (b.chart && b.chart.type === 'tiles') { cue(b.hold + 0.36, 'tick', -6); cue(b.hold + 0.36 + 0.12 * (b.chart.tiles.length - 1), 'tick', -4); }
    }); }
  // what a reviewer needs to name each part of the film: one row per scene, with its times
  const cues = ST && ST.id !== 'opening' ? [] : [{ id: 'opening', card: 'brain-title', from: 0, to: T0, head: R.title.join(' '), idea: 'Opening', see: 'The film starts on the big second brain, full frame. Its dots light up one after another, the title lands in the middle one word per beat, and a burst leaves the core on the last word.', changes: R.sub }];
  beats.forEach((b) => {
    if (b.hasCard) cues.push({ id: b.id + '-card', card: 'section-card', from: b.start, to: b.hold, head: `${b.label}: the card`, idea: b.label, see: b.prevCard ? 'The colour cuts on the beat and the next card of the scroll page pops in: same layout, chart and colours. The number pops on the second beat, the chart grows after it, then it holds.' : 'A full-screen colour block wipes in with the matching card of the scroll page: same layout, chart and colours. The number pops on the second beat, the chart grows after it, then it holds.', changes: 'The whole section: the card is the only picture of it.' });
    if (!b.hasCard) cues.push({ id: b.id, card: b.mode === 'balls' ? 'brain-balls' : 'brain-hold', from: b.hold, to: b.end, head: b.mode === 'ask' ? `${b.lead} ${b.big.textContent} ${b.line}` : `${b.label}: ${b.big.textContent}`, idea: b.mode === 'ask' ? 'Closing ask' : b.label, see: b.mode === 'ask' ? 'The last numbers leave. On the whole brain, in the middle: the one ask of the film, with the keyword in the accent colour. It holds, dots still glowing.' : b.mode === 'balls' ? 'The block leaves. The brain splits into one ball per tool with its name on top and holds.' : 'The block leaves. The whole brain is on screen and holds still; dots glow, signals travel, the chart grows, the light follows the beat.', changes: b.line });
  });
  window.REEL = { duration: DUR, width: 1080, height: 1920, sample: R.sample, beat: BEAT, cues, sfx };
  const need = ['900 100px "Hanken Grotesk"', '800 30px "Hanken Grotesk"', '500 30px "Hanken Grotesk"', '100px "Instrument Serif"', 'italic 100px "Instrument Serif"'];
  window.reelReady = (document.fonts && document.fonts.load ? Promise.all(need.map((f) => document.fonts.load(f).catch(() => 0))).then(() => document.fonts.ready) : Promise.resolve()).then(() => { fit(); window.seek(0); return window.REEL; });

  if (/[?&]play/.test(location.search)) { // watch it in a browser, scaled to the window
    const stage = document.getElementById('stage');
    const size = () => { const k = Math.min(innerWidth / 1080, innerHeight / 1920); stage.style.transform = `scale(${k})`; };
    size(); addEventListener('resize', size);
    window.reelReady.then(() => { const t0 = performance.now(); const loop = (now) => { window.seek(((now - t0) / 1000) % (DUR + 1)); requestAnimationFrame(loop); }; requestAnimationFrame(loop); });
  }
})();
