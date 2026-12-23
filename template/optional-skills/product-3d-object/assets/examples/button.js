// button.js: proof before done, as one object. A DONE button under a guard that drops until three checks have passed.
import { THREE, C, M, glow, box, cyl, lathe, profile, plate, rrect, mesh, bake, letters, screen, rr, fitText, FONT, SERIF, Spring, clamp, mix, ease, outBounce, makeBot, makeFloor, createStage, sound, rng } from './kit.js';

/* what the agent claims, and what the evidence says */
const LIES = [
  ['It’s done!', 'Zero tests ran.'],
  ['All green!', 'You edited the test.'],
  ['Works for me!', 'Save is hidden on Android.'],
  ['Trust me!', 'No.'],
  ['Just a small push!', 'That needs a human.'],
];
const CHECKS = ['Tester', 'Verifier', 'Reviewer'], SHADE = ['sky', 'blue', 'navy'];

export function mountButton(host, o = {}) {
  const bub = document.createElement('div'); bub.className = 'o3-bub'; bub.setAttribute('aria-hidden', 'true'); bub.innerHTML = '<b></b>';
  let mode = 'tease', own = '', clock = 0, lie = 0, refused = 0, pressed = 0, lamps = ['', '', ''], line = ['Claim: done.', 'Proof: none.'], fixOnce = false, seq = null, cool = 0;
  const say = t => { bub.firstChild.textContent = t || ''; bub.classList.toggle('on', !!t); };
  const tell = () => o.onState && o.onState({ mode, refused, pressed, lamps: [...lamps], line });

  const st = createStage(host, { name: 'button', label: 'A large DONE button under a hinged guard. A small robot keeps trying to press it.', spot: o.spot, at: [.5, 1.08, .1], size: [8.7, 7.2], yaw: -.3, pitch: .5, fov: 24, shadow: 6.5, frame, onPick: (id, p) => { if (id === 'floor') stomp(p.x, p.z); else if (id === 'cap' || id === 'guard') press(); else if (id && id.startsWith('key')) check(); else if (id === 'bot') poke(); }, onHover: id => { hoverCap = id === 'cap' || id === 'guard' ? 1 : 0; } });
  if (st.dead) return null; host.append(bub); let hoverCap = 0;
  const { scene } = st;

  /* the floor: square tiles with a signal green border. A slam or a tap sends a wave through it; tiles under the button and the robot hold still */
  const floor = makeFloor(st, { x: .5, z: 0, nx: 8, nz: 7, gap: '0,0 7,0 0,6 7,6 1,6 7,5 0,1', solid: (X, Z) => (Math.abs(X) < 2.6 && Math.abs(Z) < 2.6) || (X === 3 && (Z === 0 || Z === -1)) });
  st.blob(10.2, 9, .5, .1, .22, -.195); let hopIn = 0;
  const stomp = (X, Z) => { floor.wave(X, Z, 2.8); hopIn = .02 + Math.hypot(X - 3, Z + .35) / 7; sound.clunk(); };

  /* the base: side profile with a sloped front */
  const base = new THREE.Group(); scene.add(base);
  mesh(profile([[-2.05, .1], [-2.05, 1.05], [.98, 1.05], [2.2, .42], [2.2, .1]], 4.5, .16, .07), M.bone, base);
  mesh(profile([[-1.9, 0], [-1.9, .2], [2.05, .2], [2.05, 0]], 4.2, .05, .02), M.rubber, base);
  const deck = mesh(plate(rrect(4.05, 2.72, .3), .1, .035), M.ink, base, 0, 1.06, -.53); deck.rotation.x = -Math.PI / 2;
  mesh(lathe([[1.06, 0], [1.4, 0], [1.4, .1], [1.34, .16], [1.12, .16], [1.06, .1]]), M.steel, base, 0, 1.1, -.53);

  st.blob(6.3, 6.1, 0, .2, .5); st.blob(5.3, 5.2, 0, .3, .55, .008); /* the cap */
  const cap = new THREE.Group(); scene.add(cap); cap.position.set(0, 1.1, -.53);
  const prof = [[0, .5]]; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; prof.push([.86 + Math.sin(a) * .17, .3 + Math.cos(a) * .17]); } prof.unshift(); prof.push([1.03, -.2]);
  const capM = M.lime.clone(); mesh(lathe(prof.reverse(), 96), capM, cap); const word = mesh(letters('DONE', .43, .07, .012), M.ink, cap, 0, .478, .05); word.rotation.x = -Math.PI / 2; st.pick(cap, 'cap');
  const ring = mesh(new THREE.TorusGeometry(1.235, .028, 10, 90), glow(C.white, .2), base, 0, 1.262, -.53, false); ring.rotation.x = Math.PI / 2;

  /* the guard: glass sides, a lid that says what is missing */
  const hinge = new THREE.Group(); scene.add(hinge); hinge.position.set(0, 1.16, -1.95); const gd = new THREE.Group(); hinge.add(gd); gd.position.set(0, 0, 1.42);
  const W = 2.86, D = 2.78, Hh = .92; const glass = mesh(box(W, Hh, D, .26, 6), M.glass, gd, 0, Hh / 2, 0, false); glass.renderOrder = 3; glass.receiveShadow = false;
  const lipShape = rrect(W + .14, D + .14, .32); lipShape.holes.push(rrect(W - .1, D - .1, .24)); const lip = mesh(plate(lipShape, .13, .03), M.ink, gd, 0, .065, 0); lip.rotation.x = -Math.PI / 2;
  const lid = mesh(plate(rrect(W - .32, D - .62, .22), .09, .03), M.ink, gd, 0, Hh + .015, 0); lid.rotation.x = -Math.PI / 2;
  const lidTex = screen(1024, 860, (x, w, h, a, b) => { x.fillStyle = '#F5F7EE'; x.textAlign = 'center'; x.font = `800 236px ${FONT}`; x.letterSpacing = '-9px'; x.fillText(a, w / 2, 372); x.font = `400 262px ${SERIF}`; x.letterSpacing = '-4px'; x.fillText(b, w / 2, 640); });
  const lidFace = mesh(new THREE.PlaneGeometry(W - .5, D - .8), new THREE.MeshStandardMaterial({ map: lidTex, transparent: true, roughness: .5 }), gd, 0, Hh + .064, 0, false); lidFace.rotation.x = -Math.PI / 2;
  mesh(box(.9, .16, .2, .07), M.steel, gd, 0, .1, D / 2 + .15); for (const s of [-1, 1]) { const h = mesh(cyl(.13, .62, 28), M.steel, scene, s * .92, 1.19, -1.98); h.rotation.z = Math.PI / 2; } st.pick(gd, 'guard');

  /* the sloped front: three keys and one line of text */
  const slope = new THREE.Group(); scene.add(slope); slope.position.set(0, .735, 1.59); slope.rotation.x = Math.atan2(.63, 1.22);
  const keys = CHECKS.map((n, i) => { const k = new THREE.Group(); slope.add(k); k.position.set((i - 1) * 1.36, .03, -.2); mesh(box(1.24, .2, .56, .08), M[SHADE[i]], k, 0, .05, 0); const on = i === 2 ? '#FFFFFF' : '#0C0F0A';
    const t = screen(512, 230, (x, w, h, s) => { x.fillStyle = on; x.font = `800 92px ${FONT}`; x.letterSpacing = '-3px'; x.textBaseline = 'middle'; x.fillText(n, 34, h / 2 + 4); const cx = w - 58, cy = h / 2; x.beginPath(); x.arc(cx, cy, 33, 0, 7); if (s === 'pass') { x.fillStyle = C.lime; x.fill(); x.strokeStyle = '#0C0F0A'; x.lineWidth = 11; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(cx - 14, cy + 1); x.lineTo(cx - 3, cy + 13); x.lineTo(cx + 15, cy - 11); x.stroke(); x.strokeStyle = on; x.lineWidth = 7; x.beginPath(); x.arc(cx, cy, 33, 0, 7); x.stroke(); } else if (s === 'fail') { x.fillStyle = C.red; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 11; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - 12, cy - 12); x.lineTo(cx + 12, cy + 12); x.moveTo(cx + 12, cy - 12); x.lineTo(cx - 12, cy + 12); x.stroke(); x.strokeStyle = on; x.lineWidth = 7; x.beginPath(); x.arc(cx, cy, 33, 0, 7); x.stroke(); } else { x.strokeStyle = on; x.lineWidth = 8; if (s === 'run') { x.globalAlpha = .25; x.stroke(); x.globalAlpha = 1; x.beginPath(); x.arc(cx, cy, 33, -1.6, .4); } x.stroke(); } });
    t.draw(''); const f = mesh(new THREE.PlaneGeometry(1.18, .53), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .6 }), k, 0, .153, 0, false); f.rotation.x = -Math.PI / 2; st.pick(k, 'key' + i); return { g: k, t, y: new Spring(0, 320, 18) }; });
  const dispT = screen(1600, 190, (x, w, h, a, b, c) => { x.fillStyle = '#0B0E09'; rr(x, 0, 0, w, h, 44); x.fill(); x.textBaseline = 'middle'; x.fillStyle = '#F5F7EE'; x.font = `800 92px ${FONT}`; x.letterSpacing = '-3px'; x.fillText(a, 56, h / 2 + 5); const wa = x.measureText(a + ' ').width; x.fillStyle = c || '#A4AD98'; x.font = `500 92px ${FONT}`; x.fillText(b, 56 + wa + 16, h / 2 + 5, w - wa - 130); });
  mesh(box(4.0, .1, .5, .045), M.black, slope, 0, .0, .4); const disp = mesh(new THREE.PlaneGeometry(3.9, .463), new THREE.MeshBasicMaterial({ map: dispT, transparent: true, toneMapped: false }), slope, 0, .0525, .4, false); disp.rotation.x = -Math.PI / 2;
  const show = (a, b, c) => { line = [a, b]; dispT.draw(a, b, c); tell(); };

  /* the robot */
  const bot = makeBot(); scene.add(bot.g); bot.g.scale.setScalar(1.42); const home = new THREE.Vector3(3.05, 0, -.35); bot.g.position.copy(home); bot.g.rotation.y = -.62; bot.rest(); bot.hy.set(.2); st.pick(bot.g, 'bot'); const bx = new Spring(home.x, 60, 12); const foot = st.blob(1.9, 1.7, home.x, home.z, .5);
  st.anchor(bub, v => bub.classList.contains('on') ? v.set(bot.g.position.x - .1, bot.g.position.y + 3.42, bot.g.position.z) : null);
  const inv = new THREE.Matrix4(), tp = new THREE.Vector3(); const reach = (x, y, z) => { bot.body.updateWorldMatrix(true, false); inv.copy(bot.body.matrixWorld).invert(); tp.set(x, y, z).applyMatrix4(inv); bot.L.to(tp.x, tp.y, tp.z); };

  /* paper bits when it is really done */
  const N = 70, bits = new THREE.InstancedMesh(box(.16, .02, .1, .008, 1), M.white, N), R = rng(7), bs = []; bits.castShadow = true; bits.frustumCulled = false; scene.add(bits); const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), cc = new THREE.Color(); for (let i = 0; i < N; i++) { bs.push({ t: 9 }); bits.setColorAt(i, cc.set([C.lime, C.sky, '#171B14', C.lime, C.blue, C.navy][i % 6])); }
  const burst = () => bs.forEach(b => { const a = R() * 6.28, s = 1 + R() * 2.6; Object.assign(b, { t: 0, x: 0, y: 1.7, z: -.5, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 5 + R() * 4.5, rx: R() * 9, ry: R() * 9, r: R() * 6 }); });

  const WHITE = new THREE.Color('#F7F8F2'), GREEN = new THREE.Color(C.lime), proof = new Spring(0, 90, 18);
  const guard = new Spring(1, 70, 11); let open = 1, falling = -1, capY = new Spring(0, 420, 20), shake = 0;
  const lift = v => { falling = -1; guard.to = v; }; const slam = () => { if (falling < 0 && open > .12) falling = 0; };
  const setLamp = (i, s) => { lamps[i] = s; keys[i].t.draw(s); if (s === 'pass' || s === 'fail') keys[i].y.v = -3; tell(); };
  const idleLine = () => show('Claim: done.', 'Proof: none.');
  const lidSay = (a, b) => lidTex.draw(a, b);
  document.fonts.ready.then(() => { keys.forEach((k, i) => k.t.draw(lamps[i])); lidSay('Prove', 'it first.'); idleLine(); if (window.__film) st.draw(); }); lidSay('Prove', 'it first.'); idleLine();
  const allPass = () => lamps.every(l => l === 'pass');

  function press() {
    if (seq) return;
    if (allPass() && mode === 'ready') { capY.to = -.2; sound.clunk(); floor.wave(0, -.5, 4.2, 8); mode = 'done'; clock = 0; pressed++; burst(); sound.yes(); shake = .5; bot.mood('happy', 0, 0); bot.hop.v = 5; say('Finally!'); show('Done.', 'The push is still yours.', C.lime); setTimeout(() => { capY.to = 0; }, 240); return; }
    refused++; mode = 'refuse'; clock = 0; capY.v = -2.2; slam(); show('Not done.', refused > 2 ? 'Pressing harder won’t help.' : 'Run the three checks first.'); bot.mood('shock', -.6, .1); say(refused === 1 ? 'See? I tried too.' : refused === 2 ? 'It does that.' : 'Welcome to my life.'); tell();
  }
  function poke() { bot.hop.v = 4; bot.mood('happy', 0, 0); sound.tick(); }
  function check() {
    if (seq) return; mode = 'check'; clock = 0; say(''); lamps = ['', '', '']; keys.forEach(k => k.t.draw('')); slam(); sound.clunk(); show('Checking.', 'Three fresh agents, none of them built it.'); fixOnce = false; tell();
    seq = [[.7, () => run(0)], [1.6, () => pass(0, 'Tester: PASS.', 'It survived being broken on purpose.')], [2.3, () => run(1)], [3.2, () => pass(1, 'Verifier: PASS.', 'The goal matches the evidence.')], [3.9, () => run(2)],
      [4.9, () => { setLamp(2, 'fail'); sound.no(); shake = .6; show('Reviewer: FAIL.', 'A test was edited to pass.', C.redDark); bot.mood('sad', 0, .3); bot.bow.to = .16; say('…it was one line.'); }],
      [6.5, () => { say(''); bot.mood('busy', -.2, -.2); bot.bow.to = .1; show('Back to the builder.', 'Fix the code, not the test.'); fix = 1; }], [8.3, () => { fix = 0; bot.bow.to = 0; bot.mood('open', -.4, 0); run(2); }],
      [9.3, () => { pass(2, 'Reviewer: PASS.', 'Three out of three.'); }], [10, () => { seq = null; mode = 'ready'; clock = 0; lift(1.32); sound.whoosh(); bot.mood('happy', -.3, 0); bot.hop.v = 4; say('Your turn!'); show('All three passed.', 'Now press it.', C.lime); }]];
  }
  /* the visitor's own line: what their agent always says */
  function claimIs(t) { own = t; if (seq || mode === 'ready' || mode === 'done') return; mode = 'tease'; clock = .9; once = { a: 1 }; lift(1); idleLine(); bot.mood('sly', -.7, 0); bot.hy.to = .5; bx.to = home.x - .32; bot.lean.to = .1; say(own || LIES[lie % LIES.length][0]); }
  let fix = 0; const run = i => { setLamp(i, 'run'); keys[i].y.v = -3; sound.tick(); show(CHECKS[i] + '…', ['running the tests, then hard cases', 'reading the goal, then the evidence', 'reading the diff, blind first'][i]); }; const pass = (i, a, b) => { setLamp(i, 'pass'); sound.note(4 + i * 2); show(a, b, C.lime); };
  const reset = () => { mode = 'tease'; clock = 0; lamps = ['', '', '']; keys.forEach(k => k.t.draw('')); lift(1); idleLine(); say(''); bot.rest(); };

  /* the loop nobody has to start: sneak, snap, look innocent */
  let once = {}; const at = (k, t, f) => { if (clock >= t && !once[k]) { once[k] = 1; f(); } };
  function tease() {
    const [said, truth] = LIES[lie % LIES.length], claim = own || said;
    at('a', .01, () => { bot.mood('sly', -.7, 0); bot.hy.to = .5; bx.to = home.x - .32; bot.lean.to = .1; });
    if (clock < 1.5) { const u = ease(clock / 1.4); reach(mix(1.9, .82, u), mix(2.05, 2.0, u) + Math.sin(clock * 9) * .02, mix(.1, -.4, u)); }
    at('b', 1.0, () => { say(claim); sound.tick(); }); at('c', 1.5, () => { reach(.72, 1.66, -.42); bot.lean.to = .17; });
    at('d', 1.66, () => { slam(); }); at('e', 1.78, () => { bot.mood('shock', -.4, .1); bot.lean.to = -.1; bot.hop.v = 3.4; bx.to = home.x + .28; bot.L.stiff(420, 24); bot.L.to(-.42, 1.18, .62); bot.R.to(.42, 1.18, .62); show('Not done.', truth); });
    at('f', 2.7, () => { say(''); bot.L.stiff(150, 17); bot.mood('open', .5, 0); bot.hy.to = .12; bot.lean.to = 0; bx.to = home.x; bot.L.to(-.3, .72, .42); bot.R.to(.3, .72, .42); });
    at('g', 3.7, () => { bot.mood('open', -.2, .1); bot.hz.to = .14; }); at('h', 4.6, () => { lift(1); bot.hz.to = 0; bot.mood('sly', -.7, 0); idleLine(); });
    if (clock > 5.4) { clock = 0; once = {}; lie++; }
  }
  function frame(dt, t) {
    const calm = st.still(); clock += dt * (calm && mode === 'tease' ? 0 : 1);
    if (mode === 'tease') { if (!calm) tease(); else { reach(.95, 2.0, -.35); } } else once = {};
    if (mode === 'refuse' && clock > 2.6) { say(''); lie++; mode = 'tease'; clock = 4.55; once = { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1 }; }
    if (mode === 'refuse' && clock < .1) { bot.L.stiff(300, 22); bot.L.to(-.34, 1.2, .6); bot.R.to(.34, 1.2, .6); bx.to = home.x; bot.lean.to = 0; }
    if (mode === 'check' && seq) { while (seq && seq.length && clock >= seq[0][0]) seq.shift()[1](); if (!fix) { bot.L.to(-.34, .66, .4); bot.R.to(.34, .66, .4); bot.hy.to = .34 + Math.sin(t * 2.2) * .1; bx.to = home.x; bot.lean.to = 0; } else { bot.L.to(-.3, .74 + Math.sin(t * 22) * .07, .6); bot.R.to(.3, .74 + Math.cos(t * 22) * .07, .6); } }
    if (mode === 'ready') { bot.R.to(.62, 1.5 + Math.sin(t * 7) * .12, .3); reach(1.5, 1.95, -.2); bot.hy.to = .1; if (clock > 14) reset(); }
    if (mode === 'done') { bot.L.to(-.7, 1.6 + Math.sin(t * 10) * .1, .2); bot.R.to(.7, 1.6 + Math.cos(t * 10) * .1, .2); if (clock > 1.2 && clock < 1.25) bot.hop.v = 4; if (clock > 2.2) say(''); if (clock > 6) reset(); }
    /* guard: falls with gravity, bounces once, opens on a spring */
    if (falling >= 0) { falling += dt; const u = falling / .34; open = u < .5 ? guard.x * (1 - (u / .5) ** 2) : guard.x * .1 * Math.abs(Math.sin((u - .5) * 6.28)) * Math.max(0, 1 - (u - .5) / .5); if (u >= .5 && !slam.hit) { slam.hit = 1; shake = 1; sound.slam(); floor.wave(0, -.5, 3.2, 9); } if (u >= 1) { falling = -1; guard.set(0); open = 0; slam.hit = 0; } } else open = guard.step(dt);
    hinge.rotation.x = -open * 1.12; capY.step(dt); cap.position.y = 1.1 + Math.min(.04, capY.x) - (hoverCap && open > .5 ? .035 : 0);
    { /* always signal green, with one white flash when the third check passes */ const p = clamp(proof.step(dt)); proof.to = allPass() ? 1 : 0; capM.color.copy(GREEN).lerp(WHITE, allPass() ? Math.sin(p * Math.PI) * .7 : 0); }
    ring.material.color.set(allPass() ? C.lime : C.white).multiplyScalar(allPass() ? .75 + Math.sin(t * 5) * .25 : .16);
    keys.forEach(k => { k.g.position.y = .03 + clamp(k.y.step(dt), -.09, .03); }); shake *= Math.pow(.004, dt); base.position.y = Math.sin(t * 90) * shake * .012;
    if (hopIn > 0 && (hopIn -= dt) <= 0) bot.hop.v = 3.2; floor.step(dt);
    bot.g.position.x = foot.position.x = bx.step(dt); bot.step(dt, t);
    bs.forEach((b, i) => { b.t += dt; if (b.t > 4) mm.makeScale(0, 0, 0); else { b.vy -= 13 * dt; b.vx *= .985; b.vz *= .985; b.x += b.vx * dt; b.z += b.vz * dt; b.y += Math.max(b.vy, -2.6) * dt; if (b.y < .02) { b.y = .02; b.vx = b.vz = 0; } else { b.rx += dt * 6; b.ry += dt * 4; } const k = clamp((4 - b.t) * 2); mm.compose(tp.set(b.x, b.y, b.z), qq.setFromEuler(ee.set(b.y <= .02 ? 0 : b.rx, b.ry, 0)), new THREE.Vector3(k, k, k)); } bits.setMatrixAt(i, mm); }); bits.instanceMatrix.needsUpdate = true;
  }
  /* first frame: the crime is already in progress */
  mode = 'tease'; clock = .95; once = { a: 1 }; bot.mood('sly', -.7, 0); bot.hy.set(.5); bx.set(home.x - .32); bot.lean.set(.1); bot.g.position.x = bx.x; scene.updateMatrixWorld(true); reach(.95, 2.0, -.35); for (let i = 0; i < 60; i++) { bot.L.step(.016); bot.R.step(.016); }
  return { stage: st, act: (n, a) => n === 'claim' ? claimIs(a) : n === 'press' ? press() : n === 'check' ? check() : n === 'reset' ? (seq = null, reset()) : n === 'floor' ? stomp(...String(a).split('/').map(Number)) : poke(), setTheme: st.setTheme, state: () => ({ mode, refused, pressed, line, lamps }),
    share: () => st.snap(1200, 1200, (x, render) => { x.fillStyle = st.theme === 'dark' ? C.ink : C.white; x.fillRect(0, 0, 1200, 1200); render(); }) };
}
