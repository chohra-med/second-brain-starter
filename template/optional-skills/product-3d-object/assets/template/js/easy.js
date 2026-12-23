// easy.js: one function on top of kit.js. You describe the object, this file does the rest:
// stage, floor, robot, speech bubble, line under the buttons, timers, quiet mode and the saved picture.
import { THREE, C, Spring, makeBot, makeFloor, createStage, sound } from './kit.js';

export function object({ name, label, view = {}, floor: F = {}, robot: R = {}, build }) {
  return function mount(host, o = {}) {
    const bub = document.createElement('div'); bub.className = 'o3-bub'; bub.setAttribute('aria-hidden', 'true'); bub.innerHTML = '<b></b>';
    let me = {}, jobs = [], line = ['', ''], tone = '', hush = 0, runs = 0; /* runs counts what visitors did, the check and your statistics can read it */

    const st = createStage(host, { name, label, spot: o.spot, fov: 24, shadow: 6.5, ...view, frame,
      onPick(id, p) { if (id === 'floor') act('floor', p.x + '/' + p.z); else if (id) { const to = (me.tap || {})[id]; if (typeof to === 'function') to(p); else if (to) act(...String(to).split(':')); } },
      onHover(id) { me.hover && me.hover(id); }, onTheme(d) { me.theme && me.theme(d); } });
    if (st.dead) return null;
    host.append(bub);

    /* the floor and the robot come for free; write floor: false or robot: false to leave one out */
    const floor = F && makeFloor(st, { nx: 8, nz: 7, ...F }), bot = R && makeBot(), size = (R && R.size) || 1.42;
    if (bot) {
      bot.x = new Spring(R.x ?? 3, 60, 12); bot.z = new Spring(R.z ?? 0, 60, 12); bot.g.scale.setScalar(size); bot.g.rotation.y = R.turn ?? -.6; bot.rest(); st.scene.add(bot.g); st.pick(bot.g, 'robot');
      bot.foot = st.blob(1.34 * size, 1.2 * size, bot.x.x, bot.z.x, .5);
      const inv = new THREE.Matrix4(), v = new THREE.Vector3(); /* point a hand at a place in the room: bot.reach('L', x, y, z) */
      bot.reach = (side, x, y, z) => { bot.body.updateWorldMatrix(true, false); inv.copy(bot.body.matrixWorld).invert(); v.set(x, y, z).applyMatrix4(inv); bot[side].to(v.x, v.y, v.z); };
    }
    st.anchor(bub, v => { if (!bub.classList.contains('on')) return null; if (bot) return v.set(bot.g.position.x - .1, bot.g.position.y + 2.41 * size, bot.g.position.z); return v.set(...(view.bubble || [0, 3, 0])); });

    /* what your build() gets */
    const say = (text, seconds = 0) => { bub.firstChild.textContent = text || ''; bub.classList.toggle('on', !!text); hush = text ? seconds : 0; };
    const state = () => ({ line, tone, runs, ...(me.state ? me.state() : {}) }), tell = () => o.onState && o.onState(state());
    const kit = { THREE, C, stage: st, scene: st.scene, floor, bot, say, sound, still: st.still,
      touch: (part, id) => { st.pick(part, id); return part; },
      line: (bold, rest = '', t = '') => { line = [bold, rest]; tone = t; tell(); },
      after: (seconds, fn) => { const j = { left: seconds, fn }; jobs.push(j); return () => { jobs = jobs.filter(q => q !== j); }; }, /* use this and never setTimeout: films and tests run on the object's own clock */
      cancel: () => { jobs = []; },
      wave: (x = 0, z = 0, amp = 3, speed = 7) => { if (floor) floor.wave(x, z, amp, speed); if (bot && !st.still()) kit.after(.02 + Math.hypot(x - bot.x.x, z - bot.z.x) / speed / (floor ? floor.s : 1), () => { bot.hop.v = Math.max(bot.hop.v, amp * .95); }); } };
    me = build(kit) || {};
    if (floor && me.solid) floor.list.forEach(t => { t.hold = me.solid(t.X, t.Z); });

    function act(id, arg) {
      runs++;
      if (id === 'floor') { const [x, z] = String(arg ?? '0/0').split('/').map(Number); kit.wave(x, z, 2.8); sound.clunk(); return; }
      if (id === 'robot' && !(me.acts || {}).robot) { if (bot) { bot.hop.v = 4; bot.mood('happy', 0, 0); kit.after(.9, () => bot.mood('open', 0, 0)); } sound.tick(); return; }
      const f = (me.acts || {})[id]; if (f) f(arg); else { runs--; console.warn(name + ': no act called ' + id); } tell();
    }
    function frame(dt, t) {
      for (const j of [...jobs]) if ((j.left -= dt) <= 0) { jobs = jobs.filter(q => q !== j); j.fn(); }
      if (hush > 0 && (hush -= dt) <= 0) say('');
      me.frame && me.frame(dt, t);
      if (floor) floor.step(dt);
      if (bot) { bot.g.position.x = bot.foot.position.x = bot.x.step(dt); bot.g.position.z = bot.foot.position.z = bot.z.step(dt); bot.step(dt, t); }
    }
    if (me.first) me.first(); for (let i = 0; i < 40; i++) { if (bot) { bot.L.step(.016); bot.R.step(.016); } } /* the arms are in place in the very first picture */
    tell();
    return { stage: st, act, setTheme: st.setTheme, state,
      share: () => st.snap(1200, 1200, (x, draw) => { x.fillStyle = st.theme === 'dark' ? C.ink : C.white; x.fillRect(0, 0, 1200, 1200); draw(); }) };
  };
}
