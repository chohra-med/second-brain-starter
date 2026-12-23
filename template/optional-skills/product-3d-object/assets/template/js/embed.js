// embed.js: puts an object on any page. No change needed here.
//   <section data-o3>
//     <button data-act="open">Open it</button>            calls the act "open" of the object ("name:value" passes a value along)
//     <input data-act="sign">                              calls it with what the visitor types
//     <p data-say role="status"></p>                       shows what the object says
//     <button data-act="merge" data-show="phase:wait">     only there while the object's state "phase" is "wait"
//     <div class="o3" data-object="js/object.js"><img class="o3-poster" src="img/poster.webp" alt="..."></div>
//   </section>
// The 3D part loads after the page, only when it is near the screen. Without 3D the poster stays.
// Two posters for a page with a dark mode: <img class="o3-poster" src="a.webp" data-light="a.webp" data-dark="a-dark.webp">
// A page that builds itself later (React, Next.js) calls window.o3scan() when its markup is there.
const root = document.documentElement, live = window.__live = window.__live || {}, $$ = (s, n) => [...n.querySelectorAll(s)];
const dark = () => { const m = root.dataset.mode || root.dataset.theme; return m ? m === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; };

window.o3scan = () => { for (const spot of document.querySelectorAll('.o3[data-object]')) if (!spot.dataset.on) { spot.dataset.on = 1; put(spot); } };
function put(spot) {
  const block = spot.closest('[data-o3]') || spot.parentElement, says = $$('[data-say]', block); let going = null, obj = null;
  const pic = spot.querySelector('.o3-poster[data-dark]'), posters = () => { const u = pic && (dark() ? pic.dataset.dark : pic.dataset.light); if (u && pic.getAttribute('src') !== u) pic.src = u; }; posters();
  const read = s => { says.forEach(p => { p.replaceChildren(Object.assign(document.createElement('b'), { textContent: s.line[0] }), ' ', Object.assign(document.createElement('span'), { textContent: s.line[1] })); }); $$('[data-show]', block).forEach(e => { const [k, v] = e.dataset.show.split(':'); e.hidden = String(s[k]) !== v; }); };
  const get = () => going || (going = (async () => {
    const m = await import(new URL(spot.dataset.object, document.baseURI).href), mount = Object.entries(m).find(([k]) => k.startsWith('mount'))[1];
    await Promise.all(['800 20px "Hanken Grotesk"', '700 20px "Hanken Grotesk"', '500 20px "Hanken Grotesk"', '400 20px "Instrument Serif"'].map(f => document.fonts.load(f))).catch(() => {});
    const room = Object.assign(document.createElement('div'), { className: 'o3-room' }); spot.append(room);
    obj = mount(room, { spot, onState: s => { read(s); block.dispatchEvent(new CustomEvent('o3', { detail: s })); } });
    if (!obj) { read({ line: ['This is a picture.', 'Your browser has 3D turned off.'] }); return { act() {}, state: () => ({}), off: true }; }
    live[spot.dataset.name || obj.stage.name] = obj; const paint = () => { spot.classList.toggle('dark', dark()); obj.setTheme(dark() ? 'dark' : 'light'); posters(); }; paint();
    new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['data-mode', 'data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', paint);
    obj.stage.step(.016); requestAnimationFrame(() => spot.classList.add('live')); return obj;
  })());
  const run = async (what, value) => { const [n, ...r] = what.split(':'); (await get()).act(n, value ?? (r.length ? r.join(':') : undefined)); };
  $$('[data-act]', block).forEach(e => { if (e.matches('input,textarea')) e.addEventListener('input', () => run(e.dataset.act, e.value.trim())); else e.addEventListener('click', () => run(e.dataset.act)); });
  $$('[data-picture]', block).forEach(b => { b.hidden = !(window.claude && window.claude.use) && !b.hasAttribute('data-anywhere'); b.addEventListener('click', async () => save(b, await get())); });
  /* start: after the page itself has loaded, when the object comes near the screen; people who save data start it with their first press */
  const near = () => { if (!(navigator.connection && navigator.connection.saveData)) new IntersectionObserver((e, ob) => { if (e.some(x => x.isIntersecting)) { ob.disconnect(); get(); } }, { rootMargin: '50% 0px' }).observe(spot); };
  document.readyState === 'complete' ? near() : addEventListener('load', near, { once: true });

  async function save(b, o) {
    if (o.off) return; const { C, FONT, SERIF } = await import(new URL('kit.js', import.meta.url).href), c = o.share(), x = c.getContext('2d'), W = c.width, H = c.height, h = block.querySelector('h1,h2'), i = h && h.querySelector('i,em,mark,.ci-mark');
    const a = h ? (i ? h.textContent.replace(i.textContent, '') : h.textContent).trim() : '', z0 = i ? i.textContent.trim() : '', who = (block.querySelector('[data-name]') || {}).textContent || document.title, on = o.stage.theme !== 'dark';
    x.fillStyle = on ? C.ink : '#F5F7EE'; let z = 86; const set = (w, f, k) => { x.font = `${w} ${z * k}px ${f}`; x.letterSpacing = `${-z * (f === SERIF ? .025 : .045)}px`; }, wide = () => { set(800, FONT, 1); const p = x.measureText(a + ' ').width; set(400, SERIF, 1.08); return [p, x.measureText(z0).width]; };
    let [p, q] = wide(); while (p + q > W - 130 && z > 30) { z -= 2; [p, q] = wide(); } set(800, FONT, 1); x.fillText(a, 62, H - 128); set(400, SERIF, 1.08); x.fillText(z0, 62 + p, H - 128); x.font = `700 34px ${FONT}`; x.letterSpacing = '-.5px'; x.fillText(who, 64, H - 60);
    const png = await new Promise(r => c.toBlob(r, 'image/png')), file = (spot.dataset.name || o.stage.name) + '.png', old = b.textContent; let said = 'Saved';
    try { const d = window.claude && window.claude.use ? await window.claude.use('downloads') : null; if (d) await d.save({ filename: file, data: new Uint8Array(await png.arrayBuffer()) }); else { const l = Object.assign(document.createElement('a'), { href: URL.createObjectURL(png), download: file }); l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); } } catch (e) { said = e && e.code === 'declined' ? old : 'It could not be saved here'; }
    b.textContent = said; setTimeout(() => { b.textContent = old; }, 2200);
  }
}
window.o3scan();
/* optional switches on the page: [data-sound] and [data-light] */
$$('[data-sound]', document).forEach(b => b.addEventListener('click', async () => { const { sound } = await import(new URL('kit.js', import.meta.url).href), v = sound.toggle(); b.setAttribute('aria-pressed', v); if (v) sound.note(4); }));
$$('[data-light]', document).forEach(b => b.addEventListener('click', () => { const v = dark() ? 'light' : 'dark'; root.dataset.theme = v; if (root.dataset.mode) root.dataset.mode = v; try { localStorage.setItem('o3-theme', v); } catch (e) {} }));
