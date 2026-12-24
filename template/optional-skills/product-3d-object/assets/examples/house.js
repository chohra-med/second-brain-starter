// house.js: a software factory as one object. Two sawtooth bays run into a house with a gable.
// A request goes down the chimney, gets planned, built and reviewed, and stops at the door until a person decides.
import { THREE, C, M, glow, box, cyl, lathe, plate, rrect, roundedPoly, mesh, bake, letters, screen, rr, fitText, FONT, SERIF, Spring, clamp, mix, ease, outBack, makeBot, makeFloor, createStage, sound } from './kit.js';

export const REQUESTS = {
  dark: { t: 'Add dark mode', bad: 'Save is hard to read in the dark.', fix: 'Dark label on a light button.' },
  login: { t: 'Add Apple login', bad: 'Cancel leaves an empty screen.', fix: 'Cancel goes back to sign-in.' },
  german: { t: 'Add the German language', bad: '“Speichern” is cut off.', fix: 'The button grows with its label.' },
};
/* outline of the logo, in world units: left bays, flat link, gable */
const WALL = 3.5, L = -5, G = .15, R = 5.05, OUT = [[L, 0], [L, WALL + 1.25], [L + 2.5, WALL], [L + 2.5, WALL + 1.25], [G, WALL], [(G + R) / 2, WALL + 2.35], [R, WALL], [R, 0]].map(p => p).reverse();
const CX = (G + R) / 2, D = 4.3, Z0 = .72, TOP = .82;
function inset(p, t) { const n = p.length, e = p.map((a, i) => { const b = p[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return { x: a[0] - dy / l * t, y: a[1] + dx / l * t, dx: dx / l, dy: dy / l }; }); return p.map((_, i) => { const a = e[(i + n - 1) % n], b = e[i], k = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / (a.dx * b.dy - a.dy * b.dx); return [a.x + a.dx * k, a.y + a.dy * k]; }); }
const path = pts => { const s = new THREE.Path(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); return s; }, shape = pts => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); return s; };

/* the belt: along the workshop, round a corner, out of the door */
const A0 = -4.15, RAD = .8, LEN1 = CX - RAD - A0, ARC = RAD * Math.PI / 2, LEN2 = 3.15, FULL = LEN1 + ARC + LEN2;
function along(s, v) { s = clamp(s, 0, FULL); if (s < LEN1) { v.set(A0 + s, TOP, Z0); return 0; } s -= LEN1; if (s < ARC) { const a = s / RAD; v.set(CX - RAD + Math.sin(a) * RAD, TOP, Z0 + RAD - Math.cos(a) * RAD); return a; } s -= ARC; v.set(CX, TOP, Z0 + RAD + s); return Math.PI / 2; }
const X_PLAN = -3.7, X_BUILD = -2.0, X_REV = -.3, at = x => x - A0;

export function mountHouse(host, o = {}) {
  const bub = document.createElement('div'); bub.className = 'o3-bub'; bub.setAttribute('aria-hidden', 'true'); bub.innerHTML = '<b></b>'; let who = null;
  const say = (t, b) => { bub.firstChild.textContent = t || ''; bub.classList.toggle('on', !!t); if (b) who = b; };
  let req = REQUESTS.dark, kind = 'dark', name = 'Your app here', ph = 0, clock = 0, line = ['', ''], shipped = 0, night = false;
  const small = (o.spot || host).clientWidth < 560; const st = createStage(host, { name: 'house', label: 'A toy factory shaped like a house. Small robots plan, build and review a request on a belt.', spot: o.spot, at: [.1, 2.6, .8], size: [14.6, 10.4], yaw: -.38, pitch: .3, fov: 23, shadow: 9.5, turn: .75, frame, onPick: (id, p) => { if (id === 'floor') stomp(p.x, p.z); else if (id === 'gate' || id === 'item') merge(); else if (id === 'chimney') drop(); else if (id && id.startsWith('bot')) { const b = bots[+id[3]]; b.hop.v = 4; b.mood('happy', 0, 0); sound.tick(); } }, onTheme: d => lights(d || night) });
  if (st.dead) return null; host.append(bub); const { scene } = st, v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const show = (a, b, tone) => { line = [a, b]; o.onState && o.onState({ line, tone, phase: PH[ph][0], request: req.t, shipped }); };

  /* ---------- building ---------- */
  const hs = new THREE.Group(); scene.add(hs);
  /* the floor the house stands on: the same squares as under the DONE button */
  const floor = makeFloor(st, { x: 0, y: .22, z: .75, nx: 9, nz: 6, s: 1.5, gap: '0,0 8,0 0,5 1,5 2,5 8,5 0,4', solid: (X, Z) => (Math.abs(X) < 5.6 && Z < 2.4) || (X > .2 && X < 5 && Z < 4.6) }); st.blob(15.6, 11, 0, .75, .22, -.07); st.blob(12.6, 5.6, 0, .1, .5, .228);
  const stomp = (X, Z) => { floor.wave(X, Z); bots.forEach(b => { b.wait = Math.hypot(X - b.g.position.x, Z - b.g.position.z) / 10; }); sound.clunk(); };
  const shell = shape(OUT); shell.holes.push(path(inset(OUT, .2))); mesh(plate(shell, D, .035), M.bone, hs, 0, .22, 0);
  const backS = shape(inset(OUT, .1)); for (const [x, y, w, h] of [[-4.35, 1.95, .95, 1.05], [-2.65, 1.95, .95, 1.05], [-.95, 1.95, .95, 1.05]]) backS.holes.push(path([[x, y], [x, y + h], [x + w, y + h], [x + w, y]])); const back = new THREE.MeshStandardMaterial({ color: '#2A3024', roughness: .9, envMapIntensity: .5 }); mesh(plate(backS, .12, .02), back, hs, 0, .22, -D / 2 + .1);
  const pane = glow('#F5F7EE', .9); mesh(new THREE.PlaneGeometry(4.8, 1.5), pane, hs, -2.4, 2.7, -D / 2 + .04, false);
  /* roof: ink planks that follow the outline and overhang a little */
  const roofM = new THREE.MeshPhysicalMaterial({ color: '#12150E', roughness: .72, clearcoat: .18, clearcoatRoughness: .6, envMapIntensity: .32 }); const roof = (a, b, over = .16, th = .17) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); const m = mesh(box(l + over * 2, th, D + .36, .05), roofM, hs, (a[0] + b[0]) / 2 - dy / l * -th * .5, (a[1] + b[1]) / 2 + .22 + Math.abs(dx) / l * th * .5, 0); m.rotation.z = Math.atan2(dy, dx); };
  /* a lighter ink in dark mode, or nobody sees the roof on a dark page */
  const roofTheme = new THREE.Mesh(new THREE.BufferGeometry(), roofM); roofTheme.visible = false; roofTheme.userData = { keep: true, theme: d => { roofM.color.set(d ? '#3B4433' : '#12150E'); } }; hs.add(roofTheme);
  roof([L, WALL + 1.25], [L + 2.5, WALL], .08); roof([L + 2.5, WALL + 1.25], [G, WALL], .08); roof([G - .05, WALL - .05], [CX, WALL + 2.35], .12); roof([CX, WALL + 2.35], [R + .05, WALL - .05], .12);
  const sky = glow('#F5F7EE', .9); for (const x of [L, L + 2.5]) { mesh(box(.06, .85, D - .7, .02, 1), sky, hs, x + .21, WALL + .75, 0, false); }
  /* gable front with the arched door and the round window */
  const door = new THREE.Path(); door.moveTo(CX - .92, .2); door.lineTo(CX - .92, 1.75); door.absarc(CX, 1.75, .92, Math.PI, 0, true); door.lineTo(CX + .92, .2); door.closePath(); const win = new THREE.Path(); win.absarc(CX, WALL + .62, .52, 0, Math.PI * 2, false);
  const front = shape(inset([[G, 0], [R, 0], [R, WALL], [CX, WALL + 2.35], [G, WALL]], .1)); front.holes.push(door, win); mesh(plate(front, .16, .03, 24), M.bone, hs, 0, .22, D / 2 - .1);
  const wring = mesh(new THREE.TorusGeometry(.55, .07, 14, 60), M.ink, hs, CX, WALL + .84, D / 2 + .02); mesh(box(.05, 1.04, .05, .02, 1), M.ink, hs, CX, WALL + .84, D / 2 - .06); mesh(box(1.04, .05, .05, .02, 1), M.ink, hs, CX, WALL + .84, D / 2 - .06);
  const lampM = glow('#FFFFFF', .9); mesh(new THREE.CircleGeometry(.52, 40), lampM, hs, CX, WALL + .84, D / 2 - .16, false);
  mesh(box(.2, 3.5, .2, .05), M.bone, hs, G + .02, 1.75, D / 2 - .14);
  /* chimneys: the tall one is the letterbox */
  const chim = new THREE.Group(); scene.add(chim); const pipe = (x, h, r) => { mesh(cyl(r, h, 40), M.bone, chim, x, WALL + h / 2 + .2, -.55); mesh(lathe([[r * .74, 0], [r * 1.24, 0], [r * 1.24, .2], [r * .74, .2], [r * .74, 0]]), M.ink, chim, x, WALL + h + .18, -.55); mesh(cyl(r * .74, .02, 30), M.rubber, chim, x, WALL + h + .24, -.55); }; pipe(X_PLAN, 2.55, .46); pipe(-1.15, 1.75, .34); st.pick(chim, 'chimney');
  const TIP = WALL + 2.8; mesh(cyl(.36, 1.15, 30), M.rubber, hs, X_PLAN, WALL - .25, -.55);
  /* sign over the open front */
  const signT = screen(2048, 300, (x, w, h, s) => { x.fillStyle = C.lime; x.textBaseline = 'middle'; x.textAlign = 'center'; x.letterSpacing = '-6px'; fitText(x, s, w - 220, 206); x.fillText(s, w / 2, h / 2 + 12); });
  mesh(box(4.75, .66, .2, .07), M.ink, hs, (L + G) / 2 + .06, WALL + .16, D / 2 + .1); const signM = new THREE.MeshBasicMaterial({ map: signT, transparent: true, toneMapped: false }); mesh(new THREE.PlaneGeometry(4.2, .615), signM, hs, (L + G) / 2 + .06, WALL + .16, D / 2 + .206, false);
  bake(hs);

  /* ---------- belt ---------- */
  const belt = new THREE.Group(); scene.add(belt); const n1 = LEN1 + .55;
  mesh(box(n1, .16, .98, .07), M.rubber, belt, A0 - .3 + n1 / 2, TOP - .1, Z0); mesh(box(.98, .16, LEN2 + 1.0, .07), M.rubber, belt, CX, TOP - .1, Z0 + RAD + LEN2 / 2 - .42); mesh(cyl(.98, .155, 40), M.rubber, belt, CX - .32, TOP - .1, Z0 + .32);
  const skirt = mesh(box(n1 - .2, .58, .1, .04), M.bone, belt, A0 - .3 + n1 / 2 - .1, .5, Z0 + .47); for (let i = 0; i < 4; i++) mesh(box(.14, .55, .14, .04), M.ink, belt, A0 + i * 1.75, .46, Z0 - .4); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) mesh(box(.12, .55, .12, .04), M.ink, belt, CX + s * .4, .46, 2.6 + i * 1.35);
  mesh(box(.07, .1, LEN2 - .2, .03), M.steel, belt, CX - .5, TOP - .02, Z0 + RAD + LEN2 / 2 + .1); mesh(box(.07, .1, LEN2 + .6, .03), M.steel, belt, CX + .5, TOP - .02, Z0 + RAD + LEN2 / 2 - .3); mesh(box(n1 - .1, .1, .07, .03), M.steel, belt, A0 - .3 + n1 / 2 - .1, TOP - .02, Z0 + .5); bake(belt);
  const NC = 34, cleat = new THREE.InstancedMesh(box(.05, .03, .8, .012, 1), M.grey, NC); scene.add(cleat); cleat.frustumCulled = false; cleat.receiveShadow = true; const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1); let roll = 0;
  const names = [['Plan', X_PLAN, 'violet'], ['Build', X_BUILD, 'white'], ['Review', X_REV, 'blue']]; const tags = names.map(([n, x, job]) => { const t = screen(420, 150, (c, w, h, s) => { rr(c, 6, 6, w - 12, h - 12, 40); c.fillStyle = s === 'fail' ? C.red : s === 'pass' ? C.lime : C[job]; c.fill(); c.lineWidth = 9; c.strokeStyle = '#0C0F0A'; c.stroke(); c.fillStyle = s === 'fail' ? '#FFFFFF' : '#0C0F0A'; c.font = `800 84px ${FONT}`; c.letterSpacing = '-3px'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, w / 2, h / 2 + 6); }); t.draw(''); mesh(new THREE.PlaneGeometry(1.16, .415), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }), scene, x, .66, Z0 + .53, false); return t; });

  /* ---------- crew ---------- */
  const bots = names.map(([, x, job], i) => { const b = makeBot(M[job]); scene.add(b.g); b.g.scale.setScalar(.9); b.g.position.set(x, .42, -.58); b.y0 = .42; b.rest(); b.hop.x = i * .02; st.pick(b.g, 'bot' + i); st.blob(1.25, 1.1, x, -.56, .55, .43); return b; });
  const prop = (b, side, ...parts) => { const g = new THREE.Group(); parts.forEach(p => g.add(p)); (side < 0 ? b.L : b.R).hand.add(g); return g; };
  const pencil = prop(bots[0], 1, mesh(cyl(.045, .62, 12), M.white, null, 0, .22, 0), mesh(cyl(.045, .13, 12, .004), M.ink, null, 0, -.15, 0)); pencil.children[1].rotation.x = Math.PI; pencil.rotation.set(.4, 0, .5); pencil.position.set(0, .05, .08);
  const wrench = prop(bots[1], 1, mesh(box(.1, .62, .06, .03), M.steel, null, 0, .26, 0), mesh(new THREE.TorusGeometry(.12, .05, 10, 24, 4.6), M.steel, null, 0, .66, 0)); wrench.children[1].rotation.z = -.75; wrench.position.set(0, .02, .08); wrench.rotation.x = .5;
  const lens = prop(bots[2], 1, mesh(cyl(.035, .3, 12), M.ink, null, 0, .16, 0), mesh(new THREE.TorusGeometry(.21, .035, 12, 40), M.steel, null, 0, .5, 0), mesh(new THREE.CircleGeometry(.2, 30), M.glass, null, 0, .5, 0, false)); lens.position.set(0, .04, .08);
  /* review scanner over the belt */
  const scan = new THREE.Group(); scene.add(scan); scan.position.set(X_REV + .02, 0, Z0); mesh(box(.13, 2.25, .13, .04), M.steel, scan, .42, 1.3, -.56); mesh(box(.6, .13, .13, .04), M.steel, scan, .2, 2.4, -.56); mesh(box(.17, .2, 1.1, .07), M.steel, scan, 0, 2.4, -.1); const beam = mesh(new THREE.PlaneGeometry(1.05, .05), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), scan, 0, 1.45, .12, false); const lampR = mesh(new THREE.SphereGeometry(.1, 20, 14), glow('#8E9686'), scan, 0, 2.56, .3, false); bake(scan);

  /* ---------- the gate and the button only a person presses ---------- */
  const gate = new THREE.Group(); scene.add(gate); gate.position.set(CX + .86, .22, 3.72); mesh(box(.42, 1.1, .42, .1), M.ink, gate, 0, .55, 0); const armG = new THREE.Group(); gate.add(armG); armG.position.set(0, 1.22, 0); for (let i = 0; i < 6; i++) mesh(box(.3, .13, .1, .02), i % 2 ? M.ink : M.white, armG, -.16 - i * .29, 0, 0); mesh(cyl(.13, .2, 24), M.steel, armG).rotation.x = Math.PI / 2; bake(armG);
  const go = new THREE.Group(); gate.add(go); go.position.set(.0, .74, .22); const goBase = mesh(cyl(.2, .07, 36), M.steel, go); goBase.rotation.x = Math.PI / 2; const goMat = M.lime.clone(), goCap = mesh(cyl(.155, .12, 36, .14), goMat, go, 0, 0, .07); goCap.rotation.x = Math.PI / 2; st.pick(gate, 'gate'); const armR = new Spring(0, 60, 9), pushz = new Spring(0, 300, 18); st.blob(1, 1, CX + .86, 3.72, .5, .235);

  /* ---------- the item: a ticket that becomes a phone ---------- */
  const item = new THREE.Group(); scene.add(item); st.pick(item, 'item'); const card = new THREE.Group(), phone = new THREE.Group(); item.add(card, phone);
  mesh(box(.9, 1.1, .07, .05), M.white, card, 0, .56, 0); const cardT = screen(450, 550, (x, w, h, s, ticks) => { x.fillStyle = '#0C0F0A'; x.font = `600 34px ${FONT}`; x.fillText('Request', 40, 70); x.font = `800 74px ${FONT}`; x.letterSpacing = '-3px'; let y = 152, l = ''; for (const wd of s.split(' ')) { if (x.measureText(l + wd).width > w - 80 && l) { x.fillText(l.trim(), 40, y); y += 74; l = ''; } l += wd + ' '; if (y > 330) break; } x.fillText(l.trim().slice(0, 14), 40, y); for (let i = 0; i < ticks; i++) { const Y = 408 + i * 44; x.lineWidth = 9; x.lineCap = 'round'; x.strokeStyle = '#0C0F0A'; x.beginPath(); x.moveTo(44, Y); x.lineTo(54, Y + 11); x.lineTo(74, Y - 12); x.stroke(); x.fillRect(96, Y - 6, [230, 290, 190][i], 11); } }); mesh(new THREE.PlaneGeometry(.9, 1.1), new THREE.MeshBasicMaterial({ map: cardT, transparent: true, toneMapped: false }), card, 0, .56, .037, false);
  mesh(box(.72, 1.36, .1, .1, 6), M.ink, phone, 0, .7, 0); const rimM = M.white.clone(); mesh(box(.8, 1.44, .07, .1, 6), rimM, phone, 0, .7, -.012); const phT = screen(540, 1060, drawPhone); mesh(new THREE.PlaneGeometry(.645, 1.266), new THREE.MeshBasicMaterial({ map: phT, transparent: true, toneMapped: false }), phone, 0, .7, .0515, false); const pt = mesh(box(.8, .06, .5, .03), M.steel, item, 0, .03, 0);
  function drawPhone(x, w, h, k, p = 0, bad = false) {
    const dk = k === 'dark' ? p : 0, bg = dk > .5 ? '#0C0F0A' : '#F6F6F2', fg = dk > .5 ? '#F5F7EE' : '#0C0F0A', sf = dk > .5 ? '#1E241B' : '#FFFFFF'; rr(x, 0, 0, w, h, 64); x.fillStyle = bg; x.fill(); x.save(); x.clip(); x.fillStyle = '#0C0F0A'; rr(x, w / 2 - 74, 22, 148, 34, 17); x.fill(); if (dk > .5) { x.strokeStyle = '#3F4638'; x.lineWidth = 2; x.stroke(); }
    x.textBaseline = 'middle'; const T = (s, X, Y, z, wt = 700, c = fg, al = 'left') => { x.fillStyle = c; x.textAlign = al; x.font = `${wt} ${z}px ${FONT}`; x.letterSpacing = '-1px'; x.fillText(s, X, Y); }; const row = (Y, s, on) => { rr(x, 34, Y, w - 68, 108, 26); x.fillStyle = sf; x.fill(); T(s, 66, Y + 56, 38); if (on !== undefined) { rr(x, w - 160, Y + 32, 86, 46, 23); x.fillStyle = on ? C.lime : '#8E9686'; x.fill(); x.fillStyle = on ? '#0C0F0A' : '#fff'; x.beginPath(); x.arc(w - (on ? 98 : 136), Y + 55, 17, 0, 7); x.fill(); } }; const btn = (Y, s, f, c, H = 112) => { rr(x, 34, Y, w - 68, H, H / 2); x.fillStyle = f; x.fill(); T(s, w / 2, Y + H / 2 + 3, 42, 800, c, 'center'); };
    if (k === 'login') { T('Welcome', 44, 210, 80, 800); T('back.', 44, 292, 80, 800); btn(p > .5 ? 640 : 760, 'Sign in with email', '#E4E7DC', '#0C0F0A'); if (p > .5) btn(780, 'Sign in with Apple', '#0C0F0A', '#FFFFFF'); }
    else if (k === 'german') { const de = p > .5; T(de ? 'Einstellungen' : 'Settings', 40, 160, de ? 64 : 76, 800); row(240, de ? 'Sprache' : 'Language'); T(de ? 'Deutsch' : 'English', w - 66, 296, 34, 500, fg, 'right'); row(368, de ? 'Textgröße' : 'Text size'); row(496, de ? 'Mitteilungen' : 'Alerts', true); if (bad) { rr(x, 170, 850, 200, 112, 56); x.fillStyle = '#0C0F0A'; x.fill(); x.save(); rr(x, 196, 850, 148, 112, 10); x.clip(); T('Speichern', 196, 908, 46, 800, '#fff'); x.restore(); } else btn(850, de ? 'Speichern' : 'Save', '#0C0F0A', '#fff'); }
    else if (k === 'dark') { T('Settings', 40, 160, 76, 800); row(240, 'Dark mode', dk > .5); row(368, 'Text size'); row(496, 'Alerts', true); btn(850, 'Save', bad ? '#262D22' : dk > .5 ? C.lime : '#0C0F0A', bad ? '#3B4435' : dk > .5 ? '#0C0F0A' : '#fff'); }
    else { x.fillStyle = C.lime; x.beginPath(); x.arc(w / 2, 330, 118, 0, 7); x.fill(); x.strokeStyle = '#0C0F0A'; x.lineWidth = 24; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(w / 2 - 50, 334); x.lineTo(w / 2 - 12, 374); x.lineTo(w / 2 + 56, 290); x.stroke(); x.fillStyle = fg; x.textAlign = 'center'; x.font = `800 58px ${FONT}`; let y = 560, l = ''; for (const wd of k.split(' ')) { if (x.measureText(l + wd).width > w - 90 && l) { x.fillText(l.trim(), w / 2, y); y += 66; l = ''; } l += wd + ' '; if (y > 800) break; } x.fillText(l.trim(), w / 2, y); }
    if (bad) { x.strokeStyle = C.red; x.lineWidth = 10; x.setLineDash([22, 16]); rr(x, 22, 836, w - 44, 140, 40); x.stroke(); } x.restore();
  }
  let form = new Spring(0, 90, 12), spin = 0, s = at(X_BUILD), sTo = s, hero = new Spring(0, 34, 10), out = new Spring(0, 60, 14), feat = -1; const draw = (p, b) => { const k = `${kind}${p}${b}`; if (k !== feat) { feat = k; phT.draw(kind, p, b); } };

  /* ---------- smoke and sparks ---------- */
  const NP = 14, puff = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), M.white, NP); puff.castShadow = true; puff.frustumCulled = false; scene.add(puff); const NS = 26, sparks = new THREE.InstancedMesh(box(.09, .09, .09, .02, 1), glow('#FFFFFF'), NS); sparks.frustumCulled = false; scene.add(sparks); const sp = Array.from({ length: NS }, (_, i) => ({ t: 9, a: i * 2.399, k: .6 + (i * 37 % 11) / 11 })); const spark = (x, y) => { sparks.position.set(x, y, Z0); sp.forEach(q => q.t = 0); };

  /* ---------- light: day outside, or the night shift ---------- */
  const fill = new THREE.DirectionalLight('#FFFFFF', .7); fill.position.set(6, 4, 14); scene.add(fill); mesh(box(.34, .3, D + .3, .06), M.ink, scene, G - .02, WALL + .2, 0);
  const inL = new THREE.PointLight('#FBFCF3', 0, 9, 1.6); inL.position.set(-2.4, 3.1, 1.1); scene.add(inL); const inR = new THREE.PointLight('#FBFCF3', 0, 7, 1.6); inR.position.set(CX, 2.5, .8); scene.add(inR);
  function lights(d) { inL.intensity = d ? 34 : 9; inR.intensity = d ? 30 : 12; sky.color.set('#F8FAF0').multiplyScalar(d ? 1 : .9); pane.color.set(d ? '#1A2016' : '#EEF1E6'); lampM.color.set(d ? '#FBFCF3' : '#1D231A'); fill.intensity = d ? .3 : .75; st.key.intensity = d ? 1.25 : 2.5; st.rim.intensity = d ? 1.3 : 1.1; scene.traverse(n => { if (n.isMesh && n.material.envMapIntensity !== undefined && n.userData.env === undefined) n.userData.env = n.material.envMapIntensity; }); st.renderer.toneMappingExposure = d ? .8 : 1; }

  /* ---------- the run ---------- */
  const PH = [
    ['drop', 1.0, () => { form.set(0); s = sTo = at(X_PLAN); out.set(0); hero.set(0); armR.to = 0; tags.forEach(t => t.draw('')); lampR.material.color.set('#8E9686'); cardT.draw(req.t, 0); draw(0, false); show('Request in.', req.t); sound.whoosh(); }],
    ['plan', 2.0, () => { sound.clunk(); bots[0].hop.v = 2.5; show('Plan.', 'What should change, and how do we test it?'); }],
    ['toBuild', .8, () => { sTo = at(X_BUILD); cardT.draw(req.t, 3); }],
    ['build', 1.9, () => { show('Build.', 'First version, from the plan.'); }],
    ['toReview', .8, () => { sTo = at(X_REV); }],
    ['scan', 1.3, () => { show('Review.', 'A second agent, not the one who built it.'); sound.tick(); }],
    ['fail', 1.5, () => { tags[2].draw('fail'); lampR.material.color.set(C.redDark); show('Review: FAIL.', req.bad, 'fail'); sound.no(); bots[2].mood('sad', 0, .2); bots[1].mood('shock', .3, 0); say('Nope.', bots[2]); }],
    ['back', .9, () => { say(''); sTo = at(X_BUILD); }],
    ['fix', 1.6, () => { show('Back to build.', req.fix); tags[2].draw(''); lampR.material.color.set('#8E9686'); }],
    ['toReview2', .8, () => { sTo = at(X_REV); draw(1, false); }],
    ['scan2', 1.2, () => { show('Review again.', 'Same test, second try.'); sound.tick(); }],
    ['pass', .7, () => { tags[2].draw('pass'); lampR.material.color.set(C.lime); show('Review: PASS.', 'The proof is on the screen.', 'pass'); sound.note(8); bots[2].mood('happy', 0, 0); bots[2].hop.v = 3.5; }],
    ['toDoor', 1.9, () => { sTo = FULL - .42; }],
    ['wait', 1e9, () => { show('Waiting for you.', 'Nothing ships until a person says so.', 'wait'); bots.forEach(b => b.mood('open', .3, 0)); }],
    ['merge', .9, () => { armR.to = 1.35; pushz.v = -4; sound.clunk(); floor.wave(CX, 3.4, 3.6); shipped++; show('You said yes.', req.t + ' is in the app.', 'pass'); bots.forEach((b, i) => { b.mood('happy', 0, 0); b.hop.v = 3 + i * .5; }); }],
    ['ship', 1e9, () => { hero.to = 1; sound.yes(); }],
  ];
  const go2 = n => { ph = PH.findIndex(p => p[0] === n); clock = 0; PH[ph][2](); }; const drop = () => { begun = true; say(''); go2('drop'); }; const merge = () => { if (PH[ph][0] === 'wait') go2('merge'); else if (PH[ph][0] === 'ship') drop(); else { pushz.v = -4; sound.no(); say('Not reviewed yet.', bots[2]); setTimeout(() => say(''), 1500); } };
  st.anchor(bub, q => bub.classList.contains('on') && who ? q.copy(who.g.position).add(v2.set(.1, 2.5, 0)) : null);
  document.fonts.ready.then(() => { signT.draw(name); tags.forEach(t => t.draw('')); feat = -1; draw(0, false); cardT.draw(req.t, 3); if (window.__film) st.draw(); }); signT.draw(name); cardT.draw(req.t, 3); draw(0, false);

  let begun = false;
  function frame(dt, t) {
    if (!begun && st.still()) { dt = 1e-7; t = 0; } clock += dt; const p = PH[ph][0]; if (clock > PH[ph][1]) go2(PH[ph + 1][0]); const u = clock / Math.min(PH[ph][1], 99);
    const mv = clamp((sTo - s) / dt, -2.6, 2.6); s += mv * dt; if (Math.abs(sTo - s) < .01) s = sTo; roll = (roll + (Math.abs(sTo - s) > .02 || p === 'drop' ? Math.sign(sTo - s || 1) * 2.6 : .32) * dt + FULL) % (FULL / NC);
    for (let i = 0; i < NC; i++) { const a = along(i * FULL / NC + roll, v); mm.compose(v.setY(TOP - .008), qq.setFromAxisAngle(UP, -a), ONE); cleat.setMatrixAt(i, mm); } cleat.instanceMatrix.needsUpdate = true;
    /* item */
    form.to = ph >= 3 && p !== 'drop' ? (p === 'build' ? ease((u - .45) * 4) : 1) : 0; form.step(dt); hero.step(dt); armR.step(dt); pushz.step(dt); const a = along(s, v); let y = TOP + .0;
    if (p === 'drop') { const f = Math.min(1, u * 1.15), top = TIP + 4.2; if (f < .72) { v.set(X_PLAN, mix(top, TIP - .8, (f / .72) ** 2), -.55); item.rotation.set(0, 0, Math.sin(f * 9) * .12); item.scale.setScalar(.62); } else { const g = (f - .72) / .28; v.set(X_PLAN, mix(WALL - .7, TOP, g * g), mix(-.55, Z0, ease(g))); item.rotation.set(0, 0, 0); item.scale.setScalar(mix(.62, 1.12, g)); } y = v.y; } else { item.rotation.set(0, a * (hero.x < .5 ? 0 : 0), 0); item.scale.setScalar(1.12); }
    const bob = p === 'plan' ? Math.max(0, Math.sin(clock * 9)) * .03 : p === 'build' || p === 'fix' ? Math.abs(Math.sin(clock * 14)) * .04 : 0; const h = ease(hero.x);
    item.position.set(mix(v.x, st.host.clientWidth > 700 ? 1.2 : 1.0, h), mix(y + bob, 1.5, h), mix(v.z, 5.6, h)); const sc = item.scale.x * mix(1, 2.35, h); item.scale.setScalar(sc); if (h > 0) item.rotation.set(-.12 * h, mix(0, -.38 + Math.sin(t * .9) * .16, h), 0); pt.scale.setScalar(Math.max(.001, 1 - h * 1.4));
    const f = clamp(form.x, 0, 1.15); card.scale.setScalar(Math.max(.001, 1 - f)); phone.scale.setScalar(Math.max(.001, f)); card.rotation.y = f * 3; phone.rotation.y = (1 - Math.min(1, f)) * -3; card.visible = f < .98; phone.visible = f > .02;
    if (p === 'build' && clock > .86 && clock - dt <= .86) { spark(X_BUILD, TOP + .7); sound.slam(); floor.wave(X_BUILD, .7, 2.2); } if ((p === 'build' || p === 'fix') && Math.floor(clock * 4.4) !== Math.floor((clock - dt) * 4.4)) sound.tick(); if (p === 'fix' && clock > 1 && clock - dt <= 1) { spark(X_BUILD, TOP + .5); draw(1, false); }
    if (p === 'toReview') draw(1, true); if (p === 'ship') draw(clock > .9 ? 1 : 0, false);
    if (small) { const f = p === 'drop' ? [X_PLAN + 1.5, 4.3, 0, 1.28] : ph < 12 ? [mix(item.position.x, -1.8, .5), 1.95, .6, 1.5] : p === 'ship' ? [.6, 2.6, .7, 1.12] : [CX - 1.2, 2.0, 1.6, 1.36]; st.focus(v2.set(f[0], f[1], f[2])); st.zoom.to = f[3]; }
    rimM.color.set(['fail', 'back', 'fix'].includes(p) ? C.red : ['pass', 'toDoor', 'wait', 'merge', 'ship'].includes(p) ? C.lime : '#F7F8F2');
    floor.step(dt); bots.forEach(b => { if (b.wait > 0 && (b.wait -= dt) <= 0) b.hop.v = 3; });
    /* crew */
    const [b0, b1, b2] = bots; const near = (b, x) => clamp((item.position.x - b.g.position.x) * .5, -.7, .7);
    bots.forEach((b, i) => { const idle = 1 - h; b.hy.to = near(b) * idle; b.R.to(.5, .95 + Math.sin(t * 1.3 + i * 2) * .03, .52); b.L.to(-.5, .62 + Math.sin(t * 1.1 + i) * .03, .4); if (!['fail', 'back', 'wait', 'merge', 'ship', 'pass'].includes(p)) b.mood(i === 1 && (p === 'build' || p === 'fix') || i === 0 && p === 'plan' ? 'busy' : 'open', near(b), -.3); });
    if (p === 'plan') { b0.R.to(.14 + Math.sin(clock * 11) * .16, .98 + Math.cos(clock * 17) * .05, .95); b0.bow.to = .12; if (clock > .5) cardT.k !== (cardT.k = Math.min(3, Math.floor((clock - .2) * 1.9))) && cardT.draw(req.t, cardT.k); } else b0.bow.to = 0;
    if (p === 'build' || p === 'fix') { b1.R.to(.2, 1.12 + Math.sin(clock * 14) * .3, .9); b1.L.to(-.34, .85, .86); b1.bow.to = .1; } else b1.bow.to = 0;
    if (p === 'scan' || p === 'scan2') { b2.R.to(.14 + Math.sin(clock * 3) * .26, 1.05, .92); beam.material.opacity = 1; beam.position.y = 1.62 + Math.sin(clock * 6) * .62; } else beam.material.opacity *= Math.pow(.001, dt);
    if (p === 'fail') { b2.hz.to = 0; b2.hy.to = Math.sin(clock * 13) * .35; } if (p === 'merge' || p === 'ship') bots.forEach((b, i) => { b.R.to(.66, 1.55 + Math.sin(t * 9 + i) * .13, .15); b.hy.to = .3; if (Math.sin(t * 2.2 + i * 2) > .995) b.hop.v = 3; }); bots.forEach(b => b.step(dt, t));
    armG.rotation.z = -clamp(armR.x, -.1, 1.5); go.position.z = .22 + clamp(pushz.x, -.06, .02); const w = p === 'wait'; goMat.color.set(w ? C.lime : '#59604F'); goMat.emissive.set(C.lime); goMat.emissiveIntensity = w ? .22 + Math.sin(t * 5) * .22 : 0; go.scale.setScalar(w ? 1.12 + Math.sin(t * 5) * .07 : 1);
    for (let i = 0; i < NP; i++) { const big = i < 9, k = ((t * (big ? .26 : .2) + i / (big ? 9 : 5)) % 1), X = big ? X_PLAN : -1.15, Y = big ? TIP : WALL + 2.0, r = Math.sin(k * Math.PI) ** .7 * (big ? .3 : .22) * (p === 'drop' && big ? 1.5 : 1); mm.makeScale(r, r * .92, r).setPosition(X + k * .9 + Math.sin(k * 5 + i) * .1, Y + k * 1.9, -.55 + Math.sin(i * 3 + k * 3) * .12); puff.setMatrixAt(i, mm); } puff.instanceMatrix.needsUpdate = true;
    sp.forEach((q, i) => { q.t += dt; const k = q.t / .5, r = Math.max(0, 1 - k); mm.makeScale(r, r, r).setPosition(Math.cos(q.a) * q.k * k * 1.5, Math.sin(q.a * 1.7) * q.k * k * 1.1 + .2 - k * k * .5, Math.sin(q.a) * q.k * k); sparks.setMatrixAt(i, mm); }); sparks.instanceMatrix.needsUpdate = true;
  }
  ph = 4; PH[ph][2](); s = at(X_BUILD) + .1; form.set(1); clock = .1; show('Build.', 'First version, from the plan.'); lights(false);
  return { stage: st, act(n, a) { if (n === 'merge') merge(); else if (n === 'drop') drop(); else if (n === 'request') { kind = REQUESTS[a] ? a : a.slice(0, 40); req = REQUESTS[a] || { t: a.slice(0, 40), bad: 'It works, but not on a small phone.', fix: 'Fixed for the small phone.' }; feat = -1; drop(); } else if (n === 'sign') { name = (a || 'Your app here').slice(0, 22); signT.draw(name); } else if (n === 'night') { night = a !== undefined ? !!a : !night; lights(night || st.theme === 'dark'); } else if (n === 'goto') go2(a); }, setTheme: st.setTheme, state: () => ({ phase: PH[ph][0], line, request: req.t, shipped, name }), share: () => st.snap(1200, 1200, (x, r) => { x.fillStyle = night || st.theme === 'dark' ? C.ink : C.white; x.fillRect(0, 0, 1200, 1200); r(); }) };
}
