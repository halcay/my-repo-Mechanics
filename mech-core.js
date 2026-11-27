// mech-core.js — shared engine for the Mechanics pages
// Two layers: a quiet 3D scene for everyone, and an expert panel (equations, parameters,
// live plots, integrator choice, analytic check, CSV export) opened with ⌘ / the E key.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { THREE };

// ---------- numerics ----------
// state y = [q0..qn-1, v0..vn-1] for second-order systems; f(t, y) returns dy/dt
export function rk4(f, y, t, h) {
  const k1 = f(t, y);
  const k2 = f(t + h / 2, y.map((v, i) => v + h / 2 * k1[i]));
  const k3 = f(t + h / 2, y.map((v, i) => v + h / 2 * k2[i]));
  const k4 = f(t + h, y.map((v, i) => v + h * k3[i]));
  return y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}
export function euler(f, y, t, h) { const d = f(t, y); return y.map((v, i) => v + h * d[i]); }
export function verlet(f, y, t, h) {   // velocity Verlet (symplectic for conservative forces)
  const n = y.length / 2, a0 = f(t, y).slice(n);
  const vh = y.slice(n).map((v, i) => v + h / 2 * a0[i]);
  const x1 = y.slice(0, n).map((x, i) => x + h * vh[i]);
  const a1 = f(t + h, [...x1, ...vh]).slice(n);
  return [...x1, ...vh.map((v, i) => v + h / 2 * a1[i])];
}
export const INTEGRATORS = { rk4, verlet, euler };

// ---------- slow random walk (never loops) ----------
export class Drift {
  constructor(lo, hi, tmin = 6, tmax = 20) { Object.assign(this, { lo, hi, tmin, tmax }); this.a = this.b = lo + Math.random() * (hi - lo); this.t = this.d = 1; }
  update(dt) {
    if ((this.t += dt) >= this.d) { this.a = this.b; this.b = this.lo + Math.random() * (this.hi - this.lo); this.t = 0; this.d = this.tmin + Math.random() * (this.tmax - this.tmin); }
    const k = this.t / this.d, e = k * k * (3 - 2 * k); return this.v = this.a + (this.b - this.a) * e;
  }
}
export const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- styles ----------
const CSS = `
:root{--fg:#e9e7f5;--mute:#8d8aa8;--line:#ffffff1f;--glass:#0c0b16cc;--acc:#8fb8ff}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;overflow:hidden;background:#06060b;color:var(--fg);font-family:"Segoe UI",-apple-system,Roboto,sans-serif}
canvas.gl{display:block;position:fixed;inset:0;touch-action:none}
.mc-top{position:fixed;left:20px;top:max(18px,env(safe-area-inset-top));pointer-events:none}
.mc-top a{pointer-events:auto;color:var(--mute);text-decoration:none;font-size:11px;letter-spacing:.4em;opacity:.7}
.mc-top h1{margin-top:10px;font-size:15px;font-weight:300;letter-spacing:.32em;opacity:.8;text-transform:lowercase}
.mc-top p{margin-top:6px;font-size:12px;color:var(--mute);opacity:.8;max-width:min(70vw,360px);line-height:1.6}
.mc-btns{position:fixed;right:16px;bottom:max(16px,env(safe-area-inset-bottom));display:flex;gap:6px;opacity:.6;transition:opacity .3s;flex-wrap:wrap;justify-content:flex-end;max-width:60vw}
.mc-btns:hover{opacity:1}
.mc-btns button,.mc-panel button{padding:6px 12px;border-radius:99px;border:1px solid var(--line);background:#ffffff0d;color:var(--fg);font:inherit;font-size:12px;cursor:pointer}
.mc-btns button:hover,.mc-panel button:hover{background:#ffffff24}
.mc-panel{position:fixed;top:0;right:0;bottom:0;width:min(380px,100vw);background:var(--glass);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  border-left:1px solid var(--line);transform:translateX(100%);transition:transform .35s;overflow-y:auto;padding:18px 18px 80px;font-size:12.5px}
.mc-panel.open{transform:none}
.mc-panel h2{font-size:11px;letter-spacing:.25em;color:var(--mute);font-weight:500;margin:18px 0 8px;text-transform:uppercase}
.mc-panel .eq{line-height:1.9;overflow-x:auto}
.mc-panel .note{color:var(--mute);line-height:1.6;margin-top:6px}
.mc-row{display:grid;grid-template-columns:92px 1fr 64px;gap:8px;align-items:center;margin:5px 0}
.mc-row label{color:var(--mute)}
.mc-row input[type=range]{width:100%;accent-color:var(--acc)}
.mc-row output{text-align:right;font-variant-numeric:tabular-nums}
.mc-panel select{background:#0000;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:4px;font:inherit}
.mc-panel select option{background:#111}
.mc-plot{width:100%;height:120px;display:block;border:1px solid var(--line);border-radius:6px;margin-top:4px}
.mc-legend{display:flex;gap:10px;flex-wrap:wrap;color:var(--mute);font-size:11px;margin-top:4px}
.mc-legend i{display:inline-block;width:10px;height:2px;vertical-align:middle;margin-right:4px}
.mc-check{font-family:Consolas,monospace;font-size:11.5px;line-height:1.7;white-space:pre-wrap;color:#b9f6ca}
.mc-x{position:absolute;right:14px;top:12px}
#mc-toast{position:fixed;left:50%;bottom:18%;transform:translateX(-50%);font-size:12px;color:var(--mute);letter-spacing:.15em;opacity:0;transition:opacity .6s;pointer-events:none}
#mc-toast.show{opacity:.9}
@media (max-width:600px){.mc-panel{width:100vw}}
`;
const COLORS = ['#8fb8ff', '#ffb38f', '#a8f0b0', '#f0a8e0', '#f5e08a', '#9ee7f0'];

// ---------- the world ----------
/* opt: { title, line, eq (HTML w/ $..$ / $$..$$), notes, params: {k:{v,min,max,step,label,unit}},
          plots: [{label, keys:[..], xy:false}], cam:[x,y,z], target:[x,y,z], integrator:'rk4'|null,
          buttons: [{label, title, fn}], onParam(k,v), reset() } */
export function world(opt) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  document.title = opt.title.toLowerCase() + ' · mechanics';

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'gl'; document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x06060b); scene.fog = new THREE.Fog(0x06060b, 30, 90);
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, .05, 400);
  camera.position.set(...(opt.cam || [0, 3, 10]));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...(opt.target || [0, 1, 0])); controls.enableDamping = true; controls.maxDistance = 120; controls.update();
  // on narrow (portrait) screens pull the camera back so wide scenes still fit
  const camBase = camera.position.clone().sub(controls.target);
  const fitCam = () => { const k = Math.max(1, 1.4 / camera.aspect); camera.position.copy(controls.target).addScaledVector(camBase, k); };
  fitCam();

  scene.add(new THREE.HemisphereLight(0xb8c4ff, 0x10101a, .55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(6, 12, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 }); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x0b0b12, roughness: .95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(60, 60, 0x24243a, 0x15151f); grid.position.y = .002; scene.add(grid);

  // ---- UI ----
  const top = document.createElement('div'); top.className = 'mc-top';
  top.innerHTML = `<a href="./">MECHANICS</a><h1>${opt.title}</h1><p>${opt.line || ''}</p>`;
  document.body.appendChild(top);
  const toastEl = document.createElement('div'); toastEl.id = 'mc-toast'; document.body.appendChild(toastEl);
  const toast = t => { toastEl.textContent = t; toastEl.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => toastEl.classList.remove('show'), 2200); };

  const btns = document.createElement('div'); btns.className = 'mc-btns'; document.body.appendChild(btns);
  const addBtn = (label, title, fn) => { const b = document.createElement('button'); b.textContent = label; b.title = title; b.onclick = fn; btns.appendChild(b); return b; };

  const P = {}; for (const [k, d] of Object.entries(opt.params || {})) P[k] = d.v;
  const panel = document.createElement('div'); panel.className = 'mc-panel';
  let html = `<button class="mc-x">×</button><h2>model</h2><div class="eq">${opt.eq || ''}</div>`;
  if (opt.notes) html += `<div class="note">${opt.notes}</div>`;
  if (opt.params) {
    html += `<h2>parameters</h2>`;
    for (const [k, d] of Object.entries(opt.params))
      html += `<div class="mc-row"><label>${d.label || k}</label><input type="range" data-k="${k}" min="${d.min}" max="${d.max}" step="${d.step || (d.max - d.min) / 200}" value="${d.v}"><output data-o="${k}"></output></div>`;
  }
  if (opt.integrator) html += `<h2>integrator</h2><div class="mc-row"><label>method</label><select data-int>${['rk4', 'verlet', 'euler'].map(m => `<option ${m === opt.integrator ? 'selected' : ''}>${m}</option>`).join('')}</select><span></span></div><div class="mc-row"><label>dt (s)</label><input type="range" data-dt min="0.0005" max="0.05" step="0.0005" value="${opt.dt || 0.004}"><output data-dto></output></div>`;
  (opt.plots || []).forEach((p, i) => {
    html += `<h2>${p.label}</h2><canvas class="mc-plot" data-p="${i}"></canvas><div class="mc-legend">${p.xy ? `<span><i style="background:${COLORS[0]}"></i>${p.keys[1]} vs ${p.keys[0]}</span>` : p.keys.map((k, j) => `<span><i style="background:${COLORS[j]}"></i>${k}</span>`).join('')}</div>`;
  });
  html += `<h2>check</h2><div class="mc-check" data-check>—</div><h2>data</h2><button data-csv>export csv</button> <button data-reset>reset</button>`;
  panel.innerHTML = html; document.body.appendChild(panel);

  const fmt = (v, d) => { const a = Math.abs(v); const s = a !== 0 && (a < .01 || a >= 1e4) ? v.toExponential(2) : (+v.toFixed(3)).toString(); return s + (d.unit ? ' ' + d.unit : ''); };
  panel.querySelectorAll('input[data-k]').forEach(inp => {
    const k = inp.dataset.k, d = opt.params[k], out = panel.querySelector(`[data-o="${k}"]`);
    out.textContent = fmt(P[k], d);
    inp.oninput = () => { P[k] = +inp.value; out.textContent = fmt(P[k], d); opt.onParam?.(k, P[k]); };
  });
  const setParam = (k, v) => { P[k] = v; const inp = panel.querySelector(`input[data-k="${k}"]`); if (inp) { inp.value = v; panel.querySelector(`[data-o="${k}"]`).textContent = fmt(v, opt.params[k]); } };

  const W = { THREE, scene, camera, renderer, controls, P, setParam, toast, addBtn, floor, grid, sun,
    method: opt.integrator || 'rk4', dt: opt.dt || 0.004, t: 0, idle: false, rows: [], keys: [] };
  const sel = panel.querySelector('[data-int]'); if (sel) sel.onchange = () => { W.method = sel.value; opt.reset?.(); };
  const dtIn = panel.querySelector('[data-dt]');
  if (dtIn) { const o = panel.querySelector('[data-dto]'); o.textContent = W.dt; dtIn.oninput = () => { W.dt = +dtIn.value; o.textContent = W.dt; }; }
  W.integrate = (f, y, t, h) => INTEGRATORS[W.method](f, y, t, h);

  let katexLoaded = false;
  function loadKatex() {
    if (katexLoaded) return; katexLoaded = true;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
    s.onload = () => { const a = document.createElement('script'); a.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js';
      a.onload = () => renderMathInElement(panel, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false }); document.head.appendChild(a); };
    document.head.appendChild(s);
  }
  const togglePanel = () => { panel.classList.toggle('open'); if (panel.classList.contains('open')) { loadKatex(); sizePlots(); } };
  panel.querySelector('.mc-x').onclick = togglePanel;
  addBtn('⌘', 'expert panel (E)', togglePanel);
  addBtn('↺', 'reset (R)', () => { opt.reset?.(); W.clear(); });
  panel.querySelector('[data-reset]').onclick = () => { opt.reset?.(); W.clear(); };
  // ---- keyboard ----
  // W.key('a', 'label', fn)            → fn() on press
  // W.key('Space', 'label', fn, true)  → hold key: fn(true) on press, fn(false) on release
  // keys: single chars (case-insensitive) or KeyboardEvent.code / key names ('Space', 'ArrowLeft', 'Enter' …)
  const KEYS = new Map();
  const norm = k => k.length === 1 ? k.toLowerCase() : k;
  W.key = (k, label, fn, hold = false) => { for (const kk of [].concat(k)) KEYS.set(norm(kk), { label, fn, hold, shown: [].concat(k).join(' / ') }); refreshHelp(); };
  const held = new Set();
  const match = e => KEYS.get(norm(e.key)) || KEYS.get(e.code) || (e.key === ' ' ? KEYS.get('Space') : null);
  const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range';
  addEventListener('keydown', e => {
    if (typing(e)) return;
    const b = match(e);
    if (b) { e.preventDefault(); if (b.hold) { if (!held.has(b)) { held.add(b); b.fn(true); } } else if (!e.repeat || b.repeat) b.fn(); return; }
    const k = norm(e.key);
    if (k === 'e') togglePanel();
    else if (k === 'r') { opt.reset?.(); W.clear(); }
    else if (k === '?' || k === 'h') help.classList.toggle('show');
    else if (k === '[' || k === ']') nudgeBar(k === ']' ? 1 : -1, e.shiftKey);
    else if (e.key.startsWith('Arrow') && !e.target.closest?.('.fbar')) { e.preventDefault(); orbitKey(e.key, e.shiftKey); }
    else if (k === '+' || k === '=' || k === '-') { const d = camera.position.clone().sub(controls.target); camera.position.copy(controls.target).addScaledVector(d, k === '-' ? 1.12 : 1 / 1.12); }
  });
  addEventListener('keyup', e => { const b = match(e); if (b?.hold && held.has(b)) { held.delete(b); b.fn(false); } });
  addEventListener('blur', () => { held.forEach(b => b.fn(false)); held.clear(); });
  // arrow keys orbit the camera (unless the page claims them with W.key)
  const sph = new THREE.Spherical();
  function orbitKey(k, fast) {
    const d = camera.position.clone().sub(controls.target); sph.setFromVector3(d); const s = fast ? .2 : .06;
    if (k === 'ArrowLeft') sph.theta -= s; if (k === 'ArrowRight') sph.theta += s;
    if (k === 'ArrowUp') sph.phi = Math.max(.1, sph.phi - s); if (k === 'ArrowDown') sph.phi = Math.min(Math.PI / 2 - .02, sph.phi + s);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  }
  // [ ] nudge the page's main bottom slider (any .fbar range input), shift = bigger steps
  function nudgeBar(dir, big) {
    const r = document.querySelector('.fbar input[type=range]'); if (!r) return;
    const min = +r.min, max = +r.max, st = r.step && r.step !== 'any' ? +r.step : (max - min) / 200;
    r.value = Math.max(min, Math.min(max, +r.value + dir * Math.max(st, (max - min) / (big ? 20 : 100))));
    r.dispatchEvent(new Event('input', { bubbles: true })); clearTimeout(nudgeBar.t); nudgeBar.t = setTimeout(() => r.dispatchEvent(new Event('change', { bubbles: true })), 350);
  }
  // help overlay: ? or H
  const help = document.createElement('div'); help.className = 'mc-help';
  const hs = document.createElement('style');
  hs.textContent = `.mc-help{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);background:#0c0b16ee;border:1px solid var(--line);border-radius:12px;padding:16px 20px;font-size:12px;line-height:1.9;color:var(--fg);display:none;z-index:20;min-width:240px;backdrop-filter:blur(10px)}
.mc-help.show{display:block}.mc-help kbd{display:inline-block;min-width:22px;padding:0 6px;margin-right:8px;border:1px solid var(--line);border-radius:5px;text-align:center;font:11px/18px Consolas,monospace;color:var(--fg)}
.mc-help b{display:block;font-weight:400;letter-spacing:.25em;font-size:10px;color:var(--mute);margin:6px 0 2px}
.mc-keyhint{position:fixed;left:20px;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 24px);font-size:10.5px;color:var(--mute);opacity:.45;letter-spacing:.1em;pointer-events:none}
@media (hover:none){.mc-keyhint{display:none}}`;
  document.head.appendChild(hs); document.body.appendChild(help);
  const hint = document.createElement('div'); hint.className = 'mc-keyhint'; hint.textContent = '? keys'; document.body.appendChild(hint);
  help.onclick = () => help.classList.remove('show');
  function refreshHelp() {
    const pk = [...new Set([...KEYS.values()])].map(b => `<div><kbd>${b.shown.replace('Space', 'space').replace(/Arrow/g, '')}</kbd>${b.label}${b.hold ? ' (hold)' : ''}</div>`).join('');
    help.innerHTML = (pk ? `<b>THIS SCENE</b>${pk}` : '') + `<b>ALWAYS</b><div><kbd>[ ]</kbd>main slider (shift: faster)</div><div><kbd>← →↑↓</kbd>turn the view</div><div><kbd>+ −</kbd>zoom</div><div><kbd>R</kbd>reset</div><div><kbd>E</kbd>expert panel</div><div><kbd>?</kbd>this list</div>`;
  }
  refreshHelp();

  // ---- recording / plots ----
  const plots = [...panel.querySelectorAll('canvas[data-p]')];
  function sizePlots() { plots.forEach(c => { c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio; }); }
  const MAXR = 4000;
  W.record = row => { if (!W.keys.length) W.keys = Object.keys(row); W.rows.push(row); if (W.rows.length > MAXR) W.rows.splice(0, W.rows.length - MAXR); };
  W.clear = () => { W.rows.length = 0; W.t = 0; };
  W.check = txt => { checkEl.textContent = txt; };
  const checkEl = panel.querySelector('[data-check]');
  panel.querySelector('[data-csv]').onclick = () => {
    const csv = [W.keys.join(','), ...W.rows.map(r => W.keys.map(k => r[k]).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = opt.title.toLowerCase().replace(/\W+/g, '-') + '.csv'; a.click();
  };
  function drawPlots() {
    if (!panel.classList.contains('open')) return;
    const N = 600, rows = W.rows.slice(-N);
    (opt.plots || []).forEach((p, i) => {
      const c = plots[i], g = c.getContext('2d'), w = c.width, h = c.height; g.clearRect(0, 0, w, h);
      if (rows.length < 2) return;
      g.lineWidth = 1.3 * devicePixelRatio;
      const range = keys => { let lo = Infinity, hi = -Infinity; for (const r of rows) for (const k of keys) { const v = r[k]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < 1e-9) { hi += 1; lo -= 1; } const m = (hi - lo) * .08; return [lo - m, hi + m]; };
      g.strokeStyle = '#ffffff14'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      if (p.xy) {
        const [x0, x1] = range([p.keys[0]]), [y0, y1] = range([p.keys[1]]);
        g.strokeStyle = COLORS[0]; g.beginPath();
        rows.forEach((r, j) => { const X = (r[p.keys[0]] - x0) / (x1 - x0) * w, Y = h - (r[p.keys[1]] - y0) / (y1 - y0) * h; j ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke();
      } else {
        const [y0, y1] = p.range || range(p.keys);
        p.keys.forEach((k, j) => {
          g.strokeStyle = COLORS[j % COLORS.length]; g.beginPath();
          rows.forEach((r, n) => { const X = n / (N - 1) * w, Y = h - (r[k] - y0) / (y1 - y0) * h; n ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke();
        });
        g.fillStyle = '#8d8aa8'; g.font = `${10 * devicePixelRatio}px sans-serif`;
        g.fillText((+y1.toPrecision(3)).toString(), 4, 12 * devicePixelRatio); g.fillText((+y0.toPrecision(3)).toString(), 4, h - 4);
      }
    });
  }

  // ---- idle detection ----
  let lastInput = performance.now();
  ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => { lastInput = performance.now(); if (W.idle) { W.idle = false; } }, { passive: true }));

  // ---- pointer picking helper ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  W.pick = (e, objs) => { ndc.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); ray.setFromCamera(ndc, camera); return ray.intersectObjects(objs, true)[0]; };
  W.rayPlane = (e, plane) => { ndc.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); ray.setFromCamera(ndc, camera); const p = new THREE.Vector3(); return ray.ray.intersectPlane(plane, p) ? p : null; };
  // drag helper: grab objects, gives plane hit points; disables orbit while dragging
  W.drag = (objs, { plane = () => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), start, move, end } = {}) => {
    let on = null, pl = null;
    renderer.domElement.addEventListener('pointerdown', e => {
      const hit = W.pick(e, typeof objs === 'function' ? objs() : objs); if (!hit) return;
      on = hit; pl = plane(hit); controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId); start?.(hit, e);
    });
    renderer.domElement.addEventListener('pointermove', e => { if (!on) return; const p = W.rayPlane(e, pl); if (p) move?.(p, on, e); });
    const up = e => { if (!on) return; on = null; controls.enabled = true; end?.(e); };
    renderer.domElement.addEventListener('pointerup', up); renderer.domElement.addEventListener('pointercancel', up);
  };

  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); sizePlots(); if (!W.noFit) fitCam(); });

  // ---- loop ----
  // W.run(step(dtFrame) -> called each frame; page advances its physics with substeps of W.dt)
  W.run = step => {
    const clock = new THREE.Clock(); let pt = 0;
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 1 / 20);
      W.idle = performance.now() - lastInput > 25000;
      step(dt);
      controls.update(); renderer.render(scene, camera);
      if ((pt += dt) > .1) { pt = 0; drawPlots(); }
    });
  };
  // advance physics in fixed substeps of W.dt covering frame time
  W.substeps = (dtFrame, fn) => { const n = Math.max(1, Math.min(2000, Math.round(dtFrame / W.dt))); for (let i = 0; i < n; i++) { fn(W.dt); W.t += W.dt; } };

  // ---- small material / mesh helpers ----
  W.mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .35, metalness: .3, ...o });
  W.ball = (r, color, o) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), W.mat(color, o)); m.castShadow = true; scene.add(m); return m; };
  W.rod = (color = 0x9a9ab8, r = .02) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), W.mat(color)); m.castShadow = true; scene.add(m); return m; };
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
  W.setRod = (m, a, b) => { tmp.subVectors(b, a); const L = tmp.length(); m.position.copy(a).addScaledVector(tmp, .5); m.scale.set(1, L || 1e-4, 1); m.quaternion.setFromUnitVectors(up, tmp.normalize()); };
  // helix spring between a and b
  W.spring = (color = 0xb8b8d0, coils = 14, R = .14) => {
    const N = coils * 16 + 1, pos = new Float32Array(N * 3), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color })); scene.add(line);
    const ax = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    line.set = (a, b) => {
      ax.subVectors(b, a); const L = ax.length(); ax.normalize();
      u.set(1, 0, 0); if (Math.abs(ax.x) > .9) u.set(0, 1, 0); u.cross(ax).normalize(); v.crossVectors(ax, u);
      for (let i = 0; i < N; i++) { const s = i / (N - 1), th = s * coils * Math.PI * 2, r = (i < 8 || i > N - 9) ? 0 : R;
        pos[i * 3] = a.x + ax.x * L * s + (u.x * Math.cos(th) + v.x * Math.sin(th)) * r;
        pos[i * 3 + 1] = a.y + ax.y * L * s + (u.y * Math.cos(th) + v.y * Math.sin(th)) * r;
        pos[i * 3 + 2] = a.z + ax.z * L * s + (u.z * Math.cos(th) + v.z * Math.sin(th)) * r; }
      g.attributes.position.needsUpdate = true; g.computeBoundingSphere();
    };
    return line;
  };
  // fading trail
  W.trail = (color = 0x8fb8ff, n = 400) => {
    const pos = new Float32Array(n * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: .55 })); line.frustumCulled = false; scene.add(line);
    let k = 0; line.push = p => { if (k < n) { pos.set([p.x, p.y, p.z], k * 3); k++; } else { pos.copyWithin(0, 3); pos.set([p.x, p.y, p.z], (n - 1) * 3); } g.setDrawRange(0, k); g.attributes.position.needsUpdate = true; };
    line.reset = () => { k = 0; g.setDrawRange(0, 0); }; return line;
  };
  return W;
}
