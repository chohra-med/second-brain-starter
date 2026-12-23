// kit.js: what every object shares. Stage, light, materials, raised letters, the floor, the robot, sound, springs. No change needed for a new object.
// Colours: one colour, one job, see references/colours.md. The green part is the part you press.
import * as THREE from './three.module.min.js';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';
import { mergeGeometries } from './BufferGeometryUtils.js';
import { GLYPHS, UPM } from './letters.js';
export { THREE, RoundedBoxGeometry, mergeGeometries };

/* One colour, one job, in all objects. Blue and violet are signal green turned round the colour wheel; red is the brand's own.
   lime: go, yes, done. red: stop, fix, clear. blue: check it, one shade per checker. violet: think, plan, remember. white: make. */
export const C = { violet: '#BA8FF5', blue: '#4CABF9', sky: '#A8D6FF', navy: '#1560C8', lime: '#CCF63A', ink: '#0C0F0A', paper: '#F6F6F2', white: '#FFFFFF', bone: '#EDEFE6', graphite: '#1D221A', raised: '#171B14', mute: '#3F4638', soft: '#A4AD98', red: '#E6261F', redDark: '#FF4D4F' };
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const outBack = (t, s = 1.5) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; };
export const outBounce = t => { t = clamp(t); const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* a damped spring: every moving part uses one, so nothing starts or stops dead */
export class Spring {
  constructor(x = 0, k = 120, d = 14) { this.x = x; this.v = 0; this.to = x; this.k = k; this.d = d; }
  step(dt) { let n = Math.max(1, Math.ceil(dt / .008)); const h = dt / n; while (n--) { this.v += (this.k * (this.to - this.x) - this.d * this.v) * h; this.x += this.v * h; } return this.x; }
  set(x) { this.x = this.to = x; this.v = 0; return this; }
}

/* Khronos neutral tone mapping, so #CCF63A stays #CCF63A under studio light */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float x = min(color.r, min(color.g, color.b));
    float o = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= o;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < 0.76) return color;
    float d = 0.24; float np = 1.0 - d * d / (peak + d - 0.76);
    color *= np / peak;
    float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
    return mix(color, vec3(np), g);
  }`);

/* ---------- materials ---------- */
const phys = o => new THREE.MeshPhysicalMaterial(o);
export const M = {
  violet: phys({ color: C.violet, roughness: .42, clearcoat: .6, clearcoatRoughness: .28, envMapIntensity: .7 }),
  sky: phys({ color: C.sky, roughness: .42, clearcoat: .6, clearcoatRoughness: .28, envMapIntensity: .7 }),
  navy: phys({ color: C.navy, roughness: .42, clearcoat: .6, clearcoatRoughness: .28, envMapIntensity: .7 }),
  blue: phys({ color: C.blue, roughness: .42, clearcoat: .6, clearcoatRoughness: .28, envMapIntensity: .7 }),
  red: phys({ color: C.red, roughness: .38, clearcoat: .8, clearcoatRoughness: .24, envMapIntensity: .6 }),
  lime: phys({ color: C.lime, roughness: .34, clearcoat: .9, clearcoatRoughness: .22, envMapIntensity: .75 }),
  bone: phys({ color: '#E9EBE1', roughness: .5, clearcoat: .35, clearcoatRoughness: .4, envMapIntensity: .85 }),
  white: phys({ color: '#F7F8F2', roughness: .55, clearcoat: .2, clearcoatRoughness: .5, envMapIntensity: .8 }),
  ink: phys({ color: '#0E110C', roughness: .46, clearcoat: .55, clearcoatRoughness: .3, envMapIntensity: .55 }),
  rubber: phys({ color: '#191D16', roughness: .85, envMapIntensity: .45 }),
  steel: phys({ color: '#CDD2C8', metalness: 1, roughness: .26, envMapIntensity: 1.25 }),
  black: phys({ color: '#060805', roughness: .14, clearcoat: 1, clearcoatRoughness: .07, envMapIntensity: .8 }),
  grey: phys({ color: '#8E9686', roughness: .6, envMapIntensity: .8 }),
  glass: phys({ color: '#E8F2E6', transparent: true, opacity: .16, roughness: .05, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.9, side: THREE.DoubleSide, depthWrite: false }),
};
export const glow = (c, i = 1) => { const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false }); m.color.multiplyScalar(i); return m; };

/* ---------- geometry helpers ---------- */
export const box = (w, h, d, r = .08, s = 4) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001));
export const cyl = (r, h, s = 40, r2 = r) => new THREE.CylinderGeometry(r2, r, h, s);
export const capsule = (r, l, s = 14) => { const g = new THREE.CapsuleGeometry(r, l, 6, s); g.translate(0, l / 2, 0); return g; };
export function mesh(geo, mat, parent, x = 0, y = 0, z = 0, cast = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; if (parent) parent.add(m); return m; }
export function lathe(pts, s = 64) { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), s); }
export function roundedPoly(pts, r) {
  const s = new THREE.Shape(), n = pts.length;
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], rr = p[2] ?? r;
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]), q = Math.min(rr, da / 2.05, db / 2.05);
    const p1 = [p[0] + (a[0] - p[0]) / da * q, p[1] + (a[1] - p[1]) / da * q], p2 = [p[0] + (b[0] - p[0]) / db * q, p[1] + (b[1] - p[1]) / db * q];
    i ? s.lineTo(...p1) : s.moveTo(...p1); s.quadraticCurveTo(p[0], p[1], ...p2);
  });
  s.closePath(); return s;
}
/* a side profile [z, y] pulled along x */
export function profile(pts, width, r = .15, bevel = .06) {
  const g = new THREE.ExtrudeGeometry(roundedPoly(pts, r), { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, -(width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); return g;
}
/* a front outline [x, y] pulled along z */
export function plate(shape, depth, bevel = .04, seg = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.001, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: seg });
  g.translate(0, 0, -Math.max(.001, depth - 2 * bevel) / 2); return g;
}
export function rrect(w, h, r) { return roundedPoly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r); }
const area = c => { let a = 0, p = c[0]; const pt = s => [s[s.length - 2], s[s.length - 1]]; let q = pt(p); for (let i = 1; i <= c.length; i++) { const n = pt(c[i % c.length]); a += q[0] * n[1] - n[0] * q[1]; q = n; } return a / 2; };
/* raised letters from the brand font, centred, width = total width */
export function letters(str, height = 1, depth = .12, bevel = .012, track = -.03) {
  const geos = []; let x = 0;
  for (const ch of str) {
    if (ch === ' ') { x += 260; continue; }
    const g = GLYPHS[ch]; if (!g) continue;
    const main = Math.sign(g.c.map(area).reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0));
    const outer = [], holes = [];
    for (const c of g.c) { const p = Math.sign(area(c)) === main ? new THREE.Shape() : new THREE.Path(); for (const s of c) s[0] === 'M' ? p.moveTo(s[1] + x, s[2]) : s[0] === 'L' ? p.lineTo(s[1] + x, s[2]) : s[0] === 'Q' ? p.quadraticCurveTo(s[1] + x, s[2], s[3] + x, s[4]) : p.bezierCurveTo(s[1] + x, s[2], s[3] + x, s[4], s[5] + x, s[6]); (Math.sign(area(c)) === main ? outer : holes).push(p); }
    /* every hole goes into the outline around it (a letter such as % or ä has more than one outline) */
    const pt = q => q.getPoints(4), inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < (poly[j].x - poly[i].x) * (p.y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
    if (outer.length === 1) outer[0].holes = holes; else { const polys = outer.map(pt); for (const q of holes) { const p = pt(q)[0], i = polys.findIndex(o => inside(p, o)); outer[Math.max(0, i)].holes.push(q); } }
    const k = height / 700; const e = new THREE.ExtrudeGeometry(outer, { depth: depth / k, bevelEnabled: bevel > 0, bevelThickness: bevel / k, bevelSize: bevel / k, bevelOffset: -bevel / k * .6, bevelSegments: 2, curveSegments: 8 });
    geos.push(e); x += g.w + track * UPM;
  }
  const k = height / 700, m = mergeGeometries(geos); m.scale(k, k, k); m.computeBoundingBox(); const b = m.boundingBox; m.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0); return m;
}
/* a canvas you can redraw, as a texture */
export function screen(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.draw = (...a) => { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); draw(x, w, h, ...a); t.needsUpdate = true; };
  return t;
}
export const FONT = '"Hanken Grotesk",system-ui,sans-serif', SERIF = '"Instrument Serif",Georgia,serif';
export function rr(x, a, b, w, h, r) { x.beginPath(); x.roundRect(a, b, w, h, r); }
export function fitText(x, s, max, size, weight = 800, fam = FONT) { do { x.font = `${weight} ${size}px ${fam}`; size -= 2; } while (x.measureText(s).width > max && size > 10); return size + 2; }

/* one draw call per material: moving parts stay in their own group */
export function bake(group) {
  const by = new Map(), keep = [];
  for (const m of [...group.children]) { if (m.isMesh && !m.userData.keep && !Array.isArray(m.material) && !m.material.transparent) { const k = m.material.uuid + (m.castShadow ? 1 : 0); (by.get(k) || by.set(k, []).get(k)).push(m); } else keep.push(m); }
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const gs = list.map(m => { m.updateMatrix(); let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g.applyMatrix4(m.matrix); });
    const b = new THREE.Mesh(mergeGeometries(gs), list[0].material); b.castShadow = list[0].castShadow; b.receiveShadow = true; list.forEach(m => group.remove(m)); group.add(b);
  }
  return group;
}

/* ---------- studio light, made in code ---------- */
export function studio(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float t=p.y*.5+.5;vec3 c=mix(vec3(.30,.32,.27),vec3(.62,.64,.58),smoothstep(.1,.95,t));gl_FragColor=vec4(c,1.);}' })));
  const soft = (x, y, z, w, h, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.material.color.setScalar(i); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  soft(-4, 9, 1, 6, 4, 6.5); soft(-10, 3, 2, 2.2, 10, 6); soft(10, 4, -2, 2, 9, 5); soft(3, 3, 11, 5, 3, 1.6); soft(0, 5, -11, 12, 1.6, 4);
  const rt = pm.fromScene(s, .035); pm.dispose(); return rt.texture;
}

/* the same speech bubble, drawn into a saved picture */
function bubble(x, t, px, py, dark) { const z = 38; x.save(); x.font = `700 ${z}px ${FONT}`; x.letterSpacing = '-.5px'; const w = x.measureText(t).width + 64, h = z * 1.2 + 42, X = Math.max(24, px - w - 6), Y = Math.max(24, py - h - 8); x.beginPath(); x.roundRect(X, Y, w, h, [40, 40, 9, 40]); x.fillStyle = dark ? '#FFFFFF' : C.ink; x.fill(); x.fillStyle = dark ? C.ink : '#FFFFFF'; x.textBaseline = 'middle'; x.fillText(t, X + 32, Y + h / 2 + 3); x.restore(); }

/* ---------- stage: canvas, camera, pointer, loop ---------- */
export function createStage(host, o) {
  const stage = { host, name: o.name, theme: 'light', t: 0, anchors: [], picks: [], hover: null, dead: false };
  const canvas = document.createElement('canvas'); canvas.className = 'o3-canvas'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', o.label); host.prepend(canvas);
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch (e) { host.dataset.o3 = 'off'; stage.dead = true; }
  if (stage.dead) return stage;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(o.fov || 24, 1, .1, 200);
  scene.environment = studio(renderer);
  const S = o.shadow || 7, at = new THREE.Vector3(...(o.at || [0, 1, 0]));
  const key = new THREE.DirectionalLight('#FFFDF4', 2.5); key.position.set(-6, 11, 7).add(at); key.target.position.copy(at); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.normalBias = .025; key.shadow.bias = -.0004;
  Object.assign(key.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 40 }); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#F2FFE0', 1.1); rim.position.set(7, 5, -8); scene.add(rim);
  const floorMat = new THREE.ShadowMaterial({ opacity: o.floor ?? .34 }), floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  Object.assign(stage, { renderer, scene, cam, key, rim, floor, canvas, at, want: o.size || [6, 5] });

  /* soft contact shadow under a footprint w x d */
  const blobT = screen(256, 256, x => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, 'rgba(12,15,10,.95)'); g.addColorStop(.55, 'rgba(12,15,10,.55)'); g.addColorStop(1, 'rgba(12,15,10,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }); blobT.draw();
  stage.blob = (w, d, x = 0, z = 0, op = .5, y = .006, parent = scene) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; m.userData.op = op; parent.add(m); (stage.blobs = stage.blobs || []).push(m); return m; };

  const reduce = matchMedia('(prefers-reduced-motion: reduce)'); stage.still = () => reduce.matches;
  const yaw = new Spring(0, 60, 13), pitch = new Spring(0, 60, 13), px = new Spring(0, 30, 11), py = new Spring(0, 30, 11), zoom = new Spring(1, 70, 15); stage.zoom = zoom; stage.yaw = yaw; stage.pitch = pitch;
  const off = new THREE.Vector3(), focus = new THREE.Vector3().copy(at), fTo = new THREE.Vector3().copy(at); stage.focus = (v, now) => { fTo.copy(v || at); if (now) focus.copy(fTo); };
  /* a shot: where the object stands on the canvas (box: x, y, width, height as parts of it), what it looks at, how close and from which side. Springs carry it there */
  const vb = [0, 0, 1, 1].map(x => new Spring(x, 44, 13.2)), sy = new Spring(0, 40, 12.6), sp = new Spring(0, 40, 12.6); let live = false;
  stage.shot = ({ box: b, at: a, zoom: z, yaw: y = 0, pitch: p = 0 }, now) => { if (b) { now = now || !live; live = true; b.forEach((x, i) => now ? vb[i].set(x) : vb[i].to = x); } stage.focus(a ? new THREE.Vector3(...a) : null, now); now ? zoom.set(z || 1) : zoom.to = z || 1; now ? sy.set(y) : sy.to = y; now ? sp.set(p) : sp.to = p; };
  const PIXELS = [2.3e6, 1.6e6, 1.05e6, .72e6], KEEP = 'o3-level'; let level = 0; try { level = clamp(+sessionStorage.getItem(KEEP) || 0, 0, 3); } catch (e) {} renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  let W = 0, H = 0, dpr = Math.min(devicePixelRatio || 1, 2);
  function size() { const r = host.getBoundingClientRect(); W = Math.max(2, r.width); H = Math.max(2, r.height); renderer.setPixelRatio(Math.min(dpr, Math.max(level > 1 ? .7 : 1, Math.sqrt((window.__film ? 1e9 : o.pixels || PIXELS[level]) / (W * H))))); renderer.setSize(W, H, false); renderer.shadowMap.needsUpdate = true; }
  function place() {
    let cx, cy, sw0, sh0; const f = stage.box || (live && vb.map(s => s.x)); if (f) { cx = (f[0] + f[2] / 2) * W; cy = (f[1] + f[3] / 2) * H; sw0 = f[2] * W; sh0 = f[3] * H; } else { const h = host.getBoundingClientRect(), s = (o.spot || host).getBoundingClientRect(); cx = s.left - h.left + s.width / 2; cy = s.top - h.top + s.height / 2; sw0 = s.width; sh0 = s.height; } const tan = Math.tan(cam.fov * Math.PI / 360);
    const [sw, sh] = o.size || [6, 5], need = Math.max(sh * H / sh0 / 2 / tan, sw * H / sw0 / 2 / tan) / (stage.box ? 1 : zoom.x);
    cam.aspect = W / H; cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    const y = (o.yaw || 0) + sy.x + yaw.x + px.x, p = clamp((o.pitch ?? .4) + sp.x + pitch.x + py.x, .02, 1.35);
    off.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(need); cam.position.copy(focus).add(off); cam.lookAt(focus); cam.updateMatrixWorld();
  }
  const ro = new ResizeObserver(() => { size(); if (!running) draw(); }); ro.observe(host);

  /* pointer: sideways drag turns the object, a tap touches it, vertical swipes keep scrolling the page */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let drag = null, idle = 0;
  const hit = e => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, cam); const h = ray.intersectObjects(stage.picks, true).find(h => { for (let n = h.object; n; n = n.parent) if (!n.visible) return false; return true; }); if (!h) return null; let n = h.object; while (n && !n.userData.pick) n = n.parent; return n ? { id: n.userData.pick, point: h.point } : null; };
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, a: yaw.to, b: pitch.to, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect(); stage.pointer = { x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 };
    if (e.pointerType === 'mouse' && !drag) { px.to = -stage.pointer.x * .07; py.to = -stage.pointer.y * .04; const h = hit(e); const id = h && h.id; if (id !== stage.hover) { stage.hover = id; canvas.style.cursor = id ? 'pointer' : 'grab'; o.onHover && o.onHover(id); } stage.point = h && h.point; }
    if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far = Math.max(drag.far, Math.hypot(dx, dy)); if (drag.far > 6) { yaw.to = clamp(drag.a - dx * .008, -(o.turn ?? 1.1), o.turn ?? 1.1); pitch.to = clamp(drag.b + dy * .004, -.3, .5); canvas.style.cursor = 'grabbing'; } idle = 0; }
  });
  const up = e => { if (!drag) return; const d = drag; drag = null; canvas.style.cursor = 'grab'; if (d.far <= 6) { const h = hit(e); o.onPick && o.onPick(h && h.id, h && h.point, e); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; }); canvas.addEventListener('pointerleave', () => { px.to = py.to = 0; stage.pointer = null; stage.point = null; if (stage.hover) { stage.hover = null; o.onHover && o.onHover(null); } });
  stage.pick = (obj, id) => { obj.userData.pick = id; stage.picks.push(obj); };

  /* a point of the object as a place on the screen */
  stage.where = q => { const r = canvas.getBoundingClientRect(); place(); const u = q.clone().project(cam); return { x: r.left + (u.x + 1) / 2 * r.width, y: r.top + (1 - u.y) / 2 * r.height }; };
  const v = new THREE.Vector3();
  stage.anchor = (el, fn) => stage.anchors.push([el, fn]);
  function labels() { for (const [el, fn] of stage.anchors) { const p = fn(v); if (!p) { el.style.visibility = 'hidden'; continue; } v.copy(p).project(cam); el.style.visibility = 'visible'; el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px)`; } }

  let running = false, seen = false, last = 0, count = 0, avg = 16; const rate = o.rate || 1; /* rate: how fast the object lives, 2 = twice */
  function step(dt) { stage.t += dt; idle += dt; if (!drag && idle > 2.6) { yaw.to *= Math.pow(.2, dt); pitch.to *= Math.pow(.2, dt); } for (const s of [yaw, pitch, px, py, zoom, sy, sp, ...vb]) s.step(dt); focus.lerp(fTo, 1 - Math.exp(-dt * 6)); o.frame && o.frame(dt, reduce.matches ? 0 : stage.t); }
  function draw() { if (!W) size(); place(); if (!running || count % (level + 2) === 0) renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); labels(); }
  /* time is real time: on a slow computer there are fewer pictures, never slow motion */
  function loop(now) { if (!running) return; const gap = clamp(now - last, 1, 260); last = now; for (let t = gap / 1000 * rate, n = Math.min(6, Math.ceil(t / .042)), i = 0; i < n; i++) step(t / n); draw(); count++; if (gap < 250) avg += (gap - avg) * .09; if (count > 14 && avg > 22.5 && level < 3) { level++; count = 0; avg = 16; try { sessionStorage.setItem(KEEP, level); } catch (e) {} size(); } requestAnimationFrame(loop); }
  stage.play = () => { if (running || stage.dead || window.__film) return; running = true; last = performance.now(); requestAnimationFrame(loop); };
  stage.stop = () => { running = false; };
  stage.step = (dt, paint = true) => { step(dt); if (paint) draw(); };
  stage.draw = draw; stage.size = size; stage.rate = rate; stage.quality = () => ({ level, avg, ratio: renderer.getPixelRatio() });
  const wake = () => seen && !document.hidden ? stage.play() : stage.stop();
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { rootMargin: '80px' }).observe(host); document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stage.stop(); host.dataset.o3 = 'off'; });
  stage.setTheme = th => { stage.theme = th; const d = th === 'dark'; scene.traverse(n => { if (n.isMesh && n.userData.theme) n.userData.theme(d); }); floorMat.opacity = d ? .7 : o.floor ?? .34; (stage.blobs || []).forEach(b => { b.material.opacity = b.userData.op * (d ? 1.5 : 1); }); key.intensity = d ? 2.1 : 2.5; rim.intensity = d ? 2 : 1.1; renderer.toneMappingExposure = d ? .94 : 1; o.onTheme && o.onTheme(d); if (!running) draw(); };
  /* a still at any size, for the share picture */
  stage.snap = (w, h, paint, box = [.04, .04, .92, .73]) => { const keep = [W, H], f0 = focus.clone(); stage.box = box; focus.copy(at); W = w; H = h; renderer.setPixelRatio(1); renderer.setSize(w, h, false); place(); renderer.render(scene, cam); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); paint(x, () => { x.drawImage(canvas, 0, 0, w, h); for (const [el, fn] of stage.anchors) if (el.classList.contains('o3-bub') && el.classList.contains('on')) { const p = fn(v); if (!p) continue; v.copy(p).project(cam); bubble(x, el.textContent, (v.x + 1) / 2 * w, (1 - v.y) / 2 * h, stage.theme === 'dark'); } }); stage.box = null; focus.copy(f0); [W, H] = keep; size(); draw(); return c; };
  /* the object as points, for the dot field: its edges, sorted by colour (white, green, grey, blue, violet, dark) */
  stage.mask = (w = 420) => {
    draw(); const h = Math.round(w * H / W), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, bag = [[], [], [], [], [], []], all = [];
    const lum = i => d[i + 3] / 255 * (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) + d[i + 3] * .12; for (let Y = 1; Y < h - 1; Y++) for (let X = 1; X < w - 1; X++) { const p = Y * w + X, i = p * 4; if (d[i + 3] < 70) continue; const e = Math.abs(lum(i) - lum(i + 4)) + Math.abs(lum(i) - lum(i + w * 4)); if (e < 22 && (p * 7) % 31) continue; const r = d[i], g = d[i + 1], b = d[i + 2], q = g > b * 1.5 && g > r * 1.02 && g > 90 ? 1 : b > r * 1.35 && b > 90 ? 3 : b > g * 1.22 && r > g * 1.02 && b > 90 ? 4 : r + g + b > 480 ? 0 : r + g + b > 210 ? 2 : 5; bag[q].push(p); all.push(p); }
    if (!all.length) return null; const gold = .61803398875, at = j => { const l = bag[j % 6].length > 30 ? bag[j % 6] : all; return l[Math.floor((j * gold + .37) % 1 * l.length)]; }; return { at: j => j, x: { }, y: { }, fill(n) { this.x = new Float32Array(n); this.y = new Float32Array(n); for (let j = 0; j < n; j++) { const p = at(j); this.x[j] = (p % w + .5) / w; this.y[j] = (Math.floor(p / w) + .5) / h; } return this; } };
  };
  (window.__stages = window.__stages || {})[o.name] = stage;
  size();
  return stage;
}

/* ---------- a floor of square 3D tiles, each with a signal green border. The tops lie at y = 0 ---------- */
/* one size of square on the screen for every object: s, h and line grow with the object, y is the height of the tops */
export function makeFloor(st, { x = 0, y = 0, z = 0, nx = 9, nz = 7, s = 1, h = .2 * s, line = .075 * s, gap = '', solid = () => false, only = () => true, near = null }) {
  const holes = new Set(gap.split(' ')), skip = (i, j) => holes.has(i + ',' + j);
  const list = []; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const X = x + (i - (nx - 1) / 2) * s, Z = z + (j - (nz - 1) / 2) * s; if (!skip(i, j) && only(X, Z)) list.push({ X, Z, y: new Spring(0, 170, 10), hold: solid(X, Z), go: 9, amp: 0, k: 1, born: 0 }); }
  const N = list.length, w = s * .955, flat = (a, r, d, bevel, top) => { const g = plate(rrect(a, a, r), d, bevel, 5); g.rotateX(-Math.PI / 2); g.translate(0, top - d / 2, 0); return g; };
  const bodyM = phys({ color: '#E9EBE1', roughness: .6, clearcoat: .2, clearcoatRoughness: .5, envMapIntensity: .8 }), topM = phys({ color: '#FFFFFF', roughness: .5, clearcoat: .3, clearcoatRoughness: .4, envMapIntensity: .85 });
  const parts = [[flat(w, .13 * s, h - .05 * s, .012 * s, -.05 * s), bodyM], [flat(w, .13 * s, .05 * s, .012 * s, -.018 * s), M.lime], [flat(w - line * 2, .085 * s, .05 * s, .014 * s, 0), topM]].map(([g, m], k) => { const q = new THREE.InstancedMesh(g, m, N); q.castShadow = k !== 1; q.receiveShadow = true; q.frustumCulled = false; st.scene.add(q); return q; });
  let paintTile = null, hue = C.lime, turning = 0; /* a floor over the whole first screen: signal green only near the object, the border goes quiet further out */
  if (near) { parts[1].material = M.lime.clone(); parts[1].material.color.set('#FFFFFF'); parts[0].material.roughness = topM.roughness = .86; topM.clearcoat = 0; topM.envMapIntensity = .55; const b = new THREE.Color(), c = new THREE.Color(); paintTile = (t, i) => parts[1].setColorAt(i, c.copy(t.hue).lerp(b, t.far)); list.forEach(t => { t.hue = new THREE.Color(C.lime); t.far = ease((near(t.X, t.Z) - .5) / .4); }); parts[1].userData.theme = d => { b.set(d ? '#262D21' : '#D3D7CA'); list.forEach(paintTile); parts[1].instanceColor.needsUpdate = true; }; parts[1].userData.theme(false); }
  st.floor.position.y = y - h - .002; st.pick(parts[2], 'floor'); parts[2].userData.theme = d => { topM.color.set(d ? '#1B2017' : '#FFFFFF'); bodyM.color.set(d ? '#0E110C' : '#E9EBE1'); };
  const m = new THREE.Matrix4(); let busy = 1; const put = () => { list.forEach((t, i) => { m.makeScale(t.k, t.k, t.k).setPosition(t.X, y + t.y.x * s, t.Z); for (const q of parts) q.setMatrixAt(i, m); }); parts.forEach(q => { q.instanceMatrix.needsUpdate = true; }); }; put();
  return { parts, list, y, s,
    /* the borders take the colour of the step, from (X, Z) outwards: violet plans, white makes, blue checks, red stops, green goes */
    tint(to = C.lime, X = x, Z = z, speed = 15) { if (to === 'make') to = st.theme === 'dark' ? '#F7F8F2' : '#59604F'; if (!paintTile || to === hue || st.still()) return; hue = to; turning = 2; list.forEach(t => { t.due = .001 + Math.hypot(t.X - X, t.Z - Z) / s / speed; }); }, gone() { list.forEach(t => { t.k = 0; }); put(); }, all() { list.forEach(t => { t.k = 1; t.born = 0; t.y.set(0); }); put(); },
    /* every tile falls to its place, from (X, Z) outwards */
    lay(X = x, Z = z, speed = 11) { list.forEach((t, i) => { t.k = 0; t.born = .001 + Math.hypot(t.X - X, t.Z - Z) / s / speed + (i * 7 % 5) * .02; }); busy = 4; },
    wave(X, Z, amp = 2.8, speed = 7) { if (st.still()) return; st.waves = (st.waves || 0) + 1; list.forEach(t => { if (t.born > 0) return; const d = Math.hypot(t.X - X, t.Z - Z) / s; t.go = d / speed; t.amp = amp * Math.exp(-d * .16); }); busy = 3; },
    press(X, Z) { const t = list.find(t => Math.abs(t.X - X) < s / 2 && Math.abs(t.Z - Z) < s / 2); list.forEach(q => { q.y.to = q === t && !q.hold ? -.07 : 0; }); busy = Math.max(busy, 1); },
    step(dt) { const q = st.hover === 'floor' && st.point; this.press(q ? q.x : 1e9, q ? q.z : 1e9); if (turning > 0) { turning -= dt; let any = false; list.forEach((t, i) => { if (t.due > 0 && (t.due -= dt) <= 0) { t.hue.set(hue); paintTile(t, i); any = true; if (!t.hold) t.y.v += .9; } }); if (any) { parts[1].instanceColor.needsUpdate = true; busy = Math.max(busy, 1.2); } } if (busy <= 0) return; busy -= dt; for (const t of list) { if (t.born > 0) { t.born -= dt; if (t.born <= 0) { t.k = 1; t.y.x = 3.4; t.y.v = -6; } continue; } if (t.go < 9) { t.go -= dt; if (t.go <= 0) { t.go = 9; if (!t.hold) t.y.v += t.amp; } } if (t.y.step(dt) < -.09) { t.y.x = -.09; t.y.v *= -.3; } } put(); } };
}

/* ---------- parts that fall into place, one after the other: [part, second, height, land()]. A part is any 3D group, or a robot ---------- */
export function build(parts) {
  const FALL = .46, REST = .26, L = parts.map(([p, at, h = 9, land]) => { const g = p.g || p; return { p, g, at, h, land, y: g.position.y, bot: !!p.g, sy: g.scale.y }; }); let t = 1e9;
  const put = (q, u) => { g(q).visible = u > 0; if (u <= 0) return; const a = u / FALL, b = (u - FALL) / REST, lift = a < 1 ? q.h * (1 - a * a) : b < 1 ? q.h * .035 * 4 * b * (1 - b) : 0, k = a < 1 ? 1.05 : b < 1 ? 1 - .1 * Math.sin(Math.min(1, b * 1.6) * Math.PI) : 1; if (q.bot) { q.p.air = lift; } else q.g.position.y = q.y + lift; q.g.scale.y = q.sy * k; }, g = q => q.g;
  return { end: Math.max(...L.map(q => q.at)) + FALL + REST, get on() { return t < this.end; }, get t() { return t; }, hide() { t = -1; L.forEach(q => put(q, 0)); }, start() { t = 0; L.forEach(q => { q.hit = false; }); }, finish() { t = 1e9; L.forEach(q => put(q, 9)); },
    step(dt) { if (t < 0 || t > this.end + .1) return; t += dt; for (const q of L) { const u = t - q.at; put(q, u); if (!q.hit && u >= FALL) { q.hit = true; if (q.bot) { q.p.hop.x = -.2; q.p.hop.v = 1.5; } q.land && q.land(); } } } };
}

/* ---------- the robot: one character for all objects ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)'); /* these visitors get no breathing, no blinking and nothing that swings by itself */
export function makeBot(tint) {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), legs = new THREE.Group(), bot = { g, body, head };
  g.add(legs, body); body.add(head);
  for (const s of [-1, 1]) { mesh(cyl(.1, .3, 20), M.ink, legs, s * .2, .28, 0); mesh(box(.3, .17, .42, .08), M.ink, legs, s * .2, .085, .05); }
  const tr = new THREE.Group(); body.add(tr);
  mesh(box(.8, .74, .6, .22, 6), M.bone, tr, 0, .76, 0); mesh(box(.46, .3, .08, .035), M.ink, tr, 0, .8, .285); mesh(cyl(.17, .14, 24), M.ink, tr, 0, 1.15, 0); bake(tr);
  bot.lamp = mesh(new THREE.SphereGeometry(.045, 16, 10), glow('#F5F7EE'), body, 0, .8, .325, false);
  head.position.set(0, 1.62, 0); const hd = new THREE.Group(); head.add(hd);
  mesh(box(1.16, .9, .96, .32, 8), M.bone, hd); mesh(box(.94, .58, .3, .14, 6), M.black, hd, 0, -.01, .37);
  for (const s of [-1, 1]) { const e = mesh(cyl(.19, .12, 32), M.ink, hd, s * .61, 0, 0); e.rotation.z = Math.PI / 2; const f = mesh(cyl(.13, .15, 32), tint || M.bone, hd, s * .62, 0, 0); f.rotation.z = Math.PI / 2; }
  mesh(cyl(.022, .3, 10), M.ink, hd, .24, .56, -.05); mesh(new THREE.SphereGeometry(.09, 20, 14), tint || M.lime, hd, .24, .73, -.05); bake(hd);
  const face = screen(512, 300, (x, w, h, mood, gx, gy) => {
    x.fillStyle = x.strokeStyle = C.lime; x.lineCap = 'round'; x.lineWidth = 32;
    const L = w / 2 - 112 + gx * 46, R = w / 2 + 112 + gx * 46, Y = h / 2 - gy * 34;
    const pill = (cx, cy, a, b) => { rr(x, cx - a / 2, cy - b / 2, a, b, Math.min(a, b) / 2); x.fill(); }, arc = (cx, cy, r, a, b) => { x.beginPath(); x.arc(cx, cy, r, a, b); x.stroke(); };
    if (mood === 'happy') { arc(L, Y + 24, 50, Math.PI * 1.1, Math.PI * 1.9); arc(R, Y + 24, 50, Math.PI * 1.1, Math.PI * 1.9); }
    else if (mood === 'shock') { x.lineWidth = 24; arc(L, Y, 52, 0, 7); arc(R, Y, 52, 0, 7); }
    else if (mood === 'sad') { x.beginPath(); x.moveTo(L - 44, Y + 26); x.lineTo(L + 38, Y - 14); x.moveTo(R + 44, Y + 26); x.lineTo(R - 38, Y - 14); x.stroke(); }
    else if (mood === 'busy') { pill(L, Y + 10, 96, 34); pill(R, Y + 10, 96, 34); }
    else if (mood === 'sly') { pill(L, Y + 10, 84, 84); pill(R, Y + 10, 84, 84); x.globalCompositeOperation = 'destination-out'; x.fillRect(L - 80, Y - 60, 420, 58); x.globalCompositeOperation = 'source-over'; }
    else { pill(L, Y, 70, 128); pill(R, Y, 70, 128); }
  });
  const eyes = mesh(new THREE.PlaneGeometry(.88, .516), new THREE.MeshBasicMaterial({ map: face, transparent: true, toneMapped: false }), head, 0, -.01, .528, false); eyes.receiveShadow = false;
  let mood = '', gx = 0, gy = 0; bot.mood = (m, x = gx, y = gy) => { x = Math.round(x * 10) / 10; y = Math.round(y * 10) / 10; if (m !== mood || x !== gx || y !== gy) { mood = m; gx = x; gy = y; face.draw(m, x, y); } }; bot.mood('open', 0, 0);
  const Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Vector3(), L1 = .46, L2 = .46;
  const arm = s => {
    const a = new THREE.Group(); body.add(a); const sh = new THREE.Vector3(s * .45, 1.0, 0); mesh(new THREE.SphereGeometry(.15, 24, 16), M.ink, a).position.copy(sh);
    const up = mesh(capsule(.085, L1), M.bone, a), lo = mesh(capsule(.08, L2 - .08), M.bone, a), el = mesh(new THREE.SphereGeometry(.105, 20, 14), M.ink, a), ha = new THREE.Group(); a.add(ha);
    mesh(new THREE.SphereGeometry(.15, 24, 16), tint || M.ink, ha).scale.set(1, .92, 1.08); mesh(capsule(.05, .1), tint || M.ink, ha, -s * .1, .02, .08).rotation.set(.9, 0, s * .6); bake(ha);
    const t = [new Spring(s * .62, 150, 17), new Spring(.42, 150, 17), new Spring(.12, 150, 17)], pole = new THREE.Vector3(s * .9, -.7, -.5);
    return { to(x, y, z) { t[0].to = x; t[1].to = y; t[2].to = z; }, stiff(k, dd) { t.forEach(q => { q.k = k; q.d = dd; }); }, hand: ha, step(dt) {
      q.set(t[0].step(dt), t[1].step(dt), t[2].step(dt)); d.copy(q).sub(sh); const len = clamp(d.length(), .12, L1 + L2 - .005); d.normalize(); const ang = Math.acos(clamp((L1 * L1 + len * len - L2 * L2) / (2 * L1 * len), -1, 1));
      p.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); e.copy(sh).addScaledVector(d, Math.cos(ang) * L1).addScaledVector(p, Math.sin(ang) * L1); q.copy(sh).addScaledVector(d, len);
      up.position.copy(sh); up.quaternion.setFromUnitVectors(Y, p.copy(e).sub(sh).normalize()); el.position.copy(e); lo.position.copy(e); lo.quaternion.setFromUnitVectors(Y, p.copy(q).sub(e).normalize()); ha.position.copy(q); } };
  };
  bot.L = arm(-1); bot.R = arm(1);
  bot.hy = new Spring(0, 90, 13); bot.hx = new Spring(0, 90, 13); bot.hz = new Spring(0, 90, 11); bot.lean = new Spring(0, 90, 12); bot.bow = new Spring(0, 90, 12); bot.hop = new Spring(0, 260, 13); let blink = 2;
  bot.step = (dt, t) => { if (calm.matches) { t = 0; blink = 3; } head.rotation.set(bot.hx.step(dt), bot.hy.step(dt), bot.hz.step(dt)); body.rotation.set(bot.bow.step(dt), 0, bot.lean.step(dt)); body.position.y = Math.max(-.12, bot.hop.step(dt)) + Math.sin(t * 2.1) * .012; g.position.y = (bot.y0 || 0) + Math.max(0, bot.hop.x) * .55 + (bot.air || 0); bot.L.step(dt); bot.R.step(dt); blink -= dt; if (blink < 0) blink = 2.2 + Math.abs(Math.sin(t * 9.7)) * 3; eyes.scale.y = blink < .11 && mood !== 'happy' ? .1 : 1; };
  bot.rest = () => { bot.L.to(-.62, .44, .14); bot.R.to(.62, .44, .14); };
  return bot;
}

/* ---------- sound, off until the visitor turns it on ---------- */
let ac = null; export const sound = { on: false, toggle(v = !sound.on) { sound.on = v; if (v) { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } return v; } };
function tone(f, d, type = 'sine', vol = .18, to = f, when = 0) { if (!sound.on || !ac) return; const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02); }
function hiss(d, vol = .2, f = 1800, q = .7, when = 0) { if (!sound.on || !ac) return; const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / a.length, 3); n.buffer = b; const l = ac.createBiquadFilter(); l.type = 'bandpass'; l.frequency.value = f; l.Q.value = q; const g = ac.createGain(); g.gain.value = vol; n.connect(l).connect(g).connect(ac.destination); n.start(ac.currentTime + when); }
Object.assign(sound, {
  tick() { hiss(.03, .35, 3200, 1.2); tone(1700, .03, 'square', .02); }, clunk() { hiss(.09, .7, 420, .8); tone(150, .16, 'sine', .4, 62); }, slam() { hiss(.05, .9, 2400, .6); hiss(.16, .9, 260, .7); tone(110, .22, 'sine', .5, 44); },
  no() { tone(196, .13, 'square', .05, 185); tone(147, .22, 'square', .05, 139, .13); }, yes() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .3, 'triangle', .11, f, i * .07)); }, whoosh() { hiss(.4, .25, 900, .4); }, flutter() { hiss(.025, .16, 4200, 2); }, note(i) { const f = 220 * Math.pow(2, [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27][i % 12] / 12); tone(f, .5, 'triangle', .14); tone(f * 2, .22, 'sine', .05); }
});
