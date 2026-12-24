// object.js: the starter. A box that says "Do not open." This is the only script you change.
// Five places, in this order: 1 THE THING, 2 WHAT YOU CAN TOUCH, 3 WHAT HAPPENS, 4 THE LOOP, 5 EVERY FRAME.
import { THREE, C, M, box, cyl, plate, rrect, mesh, letters, screen, rr, fitText, FONT, SERIF, Spring, clamp } from './kit.js';
import { object } from './easy.js';

export const mount = object({
  name: 'box',
  label: 'A white box on a floor of squares. The lid says do not open. A small robot looks at the green key.', // for people who cannot see the picture
  view: { at: [.45, 1.36, .25], size: [9.5, 7.7], yaw: -.32, pitch: .44 },    // middle of the picture, width and height it must show, turn, camera height
  floor: { x: .5, nx: 8, nz: 7, gap: '0,0 7,0 0,6 7,6' },                   // squares across and deep; gap leaves squares out: "column,row"
  robot: { x: 3.1, z: .55, turn: -.62 },                                     // where it stands, how far it turns

  build({ scene, stage, bot, touch, say, line, after, cancel, wave, sound, still }) {

    /* 1. THE THING. White makes, black holds, one part is green: the part you press. */
    const body = new THREE.Group(); scene.add(body); stage.blob(5.2, 4.6, 0, 0, .5);
    mesh(box(3.4, 1.9, 2.6, .24, 6), M.bone, body, 0, 1.02, 0); mesh(box(3.44, .16, 2.64, .06), M.ink, body, 0, .12, 0);
    const hole = mesh(plate(rrect(3.0, 2.2, .18), .06, .02), M.ink, body, 0, 1.95, 0); hole.rotation.x = -Math.PI / 2;

    const lid = new THREE.Group(); body.add(lid); lid.position.set(0, 2.0, -1.28); /* it turns on the back edge */
    mesh(box(3.54, .34, 2.74, .15, 6), M.ink, lid, 0, .16, 1.28);
    const words = screen(1024, 760, x => { x.fillStyle = '#F5F7EE'; x.textAlign = 'center'; x.font = `800 210px ${FONT}`; x.letterSpacing = '-8px'; x.fillText('Do not', 512, 330); x.font = `400 236px ${SERIF}`; x.letterSpacing = '-4px'; x.fillText('open.', 512, 560); });
    const top = mesh(new THREE.PlaneGeometry(3.0, 2.23), new THREE.MeshStandardMaterial({ map: words, transparent: true, roughness: .5 }), lid, 0, .336, 1.3, false); top.rotation.x = -Math.PI / 2;

    const key = new THREE.Group(); body.add(key); key.position.set(0, 1.42, 1.32); mesh(box(1.7, .62, .3, .12), M.lime, key); mesh(letters('OPEN', .3, .05, .01), M.ink, key, 0, 0, .13);
    const name = screen(1200, 200, (x, w, h, who) => { const t = who ? 'For ' + who : 'For nobody'; x.fillStyle = C.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; fitText(x, t, w - 60, 128, 700); x.letterSpacing = '-3px'; x.fillText(t, w / 2, h / 2 + 6); });
    mesh(new THREE.PlaneGeometry(2.6, .433), new THREE.MeshStandardMaterial({ map: name, transparent: true, roughness: .6 }), body, 0, .72, 1.306, false);

    /* what is inside: change this part first, it is your product */
    const gift = new THREE.Group(); scene.add(gift); mesh(plate(rrect(1.12, 2.1, .2), .17, .05), M.ink, gift);
    const app = screen(560, 1080, (x, w, h) => { x.fillStyle = '#fff'; rr(x, 0, 0, w, h, 76); x.fill(); x.fillStyle = C.ink; x.font = `800 104px ${FONT}`; x.letterSpacing = '-5px'; x.fillText('Your', 52, 250); x.fillText('product', 52, 352); x.fillStyle = C.lime; rr(x, 40, 392, 380, 134, 14); x.fill(); x.fillStyle = C.ink; x.font = `400 118px ${SERIF}`; x.letterSpacing = '-3px'; x.fillText('goes here.', 58, 494, 344); x.fillStyle = '#EDEFE6'; [620, 740, 860].forEach(y => { rr(x, 52, y, w - 104, 84, 24); x.fill(); }); });
    mesh(new THREE.PlaneGeometry(1.0, 1.93), new THREE.MeshBasicMaterial({ map: app, transparent: true, toneMapped: false }), gift, 0, 0, .09, false);
    const paint = () => { words.draw(); name.draw(who); app.draw(); }; let who = ''; paint(); document.fonts.ready.then(paint);

    /* 2. WHAT YOU CAN TOUCH. touch(part, id); below, tap says which act each id calls. */
    touch(key, 'key'); touch(lid, 'lid'); touch(gift, 'gift');

    /* 3. WHAT HAPPENS. Every act works from a button on the page, from a finger on the object, and in a film. */
    const lidA = new Spring(.05, 60, 9), up = new Spring(-.2, 46, 8), spin = new Spring(0, 26, 6), push = new Spring(0, 420, 20), shake = new Spring(0, 300, 9); let open = false, count = 0, clock = .9;
    const peek = () => { bot.mood('sly', -.6, 0); bot.lean.to = .1; bot.reach('L', 1.76, 2.62, .75); }; /* one hand on the lid */
    const acts = {
      open() {
        if (open) return acts.close(); open = true; count++; cancel(); push.v = -3.4; lidA.to = 1.95; lidA.v = 9; up.to = 3.55; spin.to += Math.PI * 2; wave(0, 0, 3.8); sound.yes();
        bot.mood('shock', -.4, .3); bot.lean.to = 0; bot.L.to(-.42, 1.18, .62); bot.R.to(.42, 1.18, .62); say('Oh!', 1.3); line('Open.', count > 1 ? 'You really like this.' : 'This is where your product steps out.', 'ok');
        after(1.3, () => { bot.mood('happy', -.3, .2); bot.rest(); bot.hop.v = 4; }); after(7, () => acts.close());
      },
      close() { if (!open) return; open = false; cancel(); clock = 0; up.to = -.2; after(.45, () => { lidA.to = 0; }); after(.85, () => { wave(0, 0, 3); sound.slam(); shake.v = 2; peek(); say('Nothing happened.', 1.6); line('Closed.', 'Nobody saw it.'); }); },
      knock() { if (open) { acts.turn(); say('It is out already.', 1.6); return; } lidA.v = 3.2; shake.v = 3; wave(0, 0, 1.6); sound.clunk(); bot.mood('shock', -.5, 0); say('It knocked back!', 1.6); line('Knock, knock.', 'Something is in there.'); after(1.6, peek); },
      sign(text) { who = String(text || '').slice(0, 18); name.draw(who); },
      turn() { spin.to += Math.PI * 2; sound.tick(); },
    };

    /* 4. THE LOOP nobody has to start. It stays quiet for people who asked for less motion. */
    const LINES = ['Did it move?', 'Just a small look?', 'I heard something.'];
    function loop(dt) { if (open || still()) return; const was = clock; clock += dt; const at = t => was < t && clock >= t;
      if (at(1.2)) { lidA.v = 2.6; shake.v = 2.4; wave(0, 0, 1.1); sound.tick(); } if (at(1.5)) { lidA.v = 2; bot.mood('shock', -.5, .1); }
      if (at(2.3)) { peek(); say(LINES[count++ % LINES.length], 1.9); } if (clock > 6) clock = 0; }

    return { acts, tap: { key: 'open', lid: 'open', gift: 'turn' },
      solid: (x, z) => Math.abs(x) < 2.3 && Math.abs(z) < 1.8,              // squares under the thing stay still
      state: () => ({ open, who, turns: Math.round(spin.to / 6.28) }),
      first() { bot.hy.set(.25); bot.lean.set(.1); lidA.set(.16); lidA.to = .05; peek(); line('Closed.', 'It says do not open.'); }, // the first picture has to tell the joke alone

      /* 5. EVERY FRAME. Springs move, nothing jumps. */
      frame(dt, t) {
        loop(dt); lid.rotation.x = -clamp(lidA.step(dt), 0, 2.2); if (lidA.x < 0) { lidA.x = 0; lidA.v *= -.35; }
        gift.position.set(0, up.step(dt) + (open ? Math.sin(t * 2) * .05 : 0), 0); gift.rotation.y = spin.step(dt) + (open ? Math.sin(t * 1.3) * .22 : 0); gift.visible = up.x > .75; gift.scale.setScalar(clamp((up.x - .4) / 1.6, .3, 1));
        key.position.z = 1.32 + clamp(push.step(dt), -.14, .03); body.rotation.z = shake.step(dt) * .035; bot.hy.to = open ? .1 : .3;
      } };
  },
});
