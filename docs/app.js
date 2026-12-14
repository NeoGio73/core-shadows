// Core Shadows page script
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { certCode, dayKey, normalizeUser } from './code.js';
import { A, RC, fieldAt, makeGrid as makeFieldGrid, computeGrid as computeField, gcKm } from './geofield.js';

const CONFIG = {
  codePrefix: 'CS',
  codeSecret: '0B45lC9H8tBOADbYWBIKfIc7',  // ships in the public page, like the other games; add CS + this secret to the private checker
  codeRegistered: true,                    // false shows a test-build warning under the code; set false in a fork until its own secret is in use
  points: 6,                               // extra-credit points for finishing both modules
};

const CORE = RC / A;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------- storage (may be blocked inside the D2L frame: falls back to memory)
const SAVE_KEY = 'coreshadows.v1';
const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(v)); } catch (e) { /* memory only */ } },
};
const NEW_M1 = () => ({ done: [false, false, false, false, false], ans3: '', fc: null, seen: {} });
const NEW_M2 = () => ({ done: [false, false, false, false], q2: ['', ''], tap: null, ans4: '', seen: {} });
const S = Object.assign({ tier: 'auto', m1: NEW_M1(), m2: NEW_M2() },
  params.has('fresh') ? {} : (store.get() || {}));
if (!S.m2) S.m2 = NEW_M2();
const save = () => store.set(S);

// ---------- data
const [core, poles, coast, fc, saa] = await Promise.all(
  ['data/core_field.json', 'data/pole_track.json', 'data/coastlines.json', 'data/forecasts.json', 'data/saa_track.json'].map(u => fetch(u).then(r => r.json())));
const N = core.nmax, T = core.times;
const I2020 = T.indexOf(2020), I2025 = T.indexOf(2025);

// ---------- field (the math lives in geofield.js, shared with the tests)
const brAt = (c, lat, lon, r) => fieldAt(c, N, lat, lon, r).Br;
let G = null;   // field grid from geofield.js plus its texture: { step, nlat, nlon, out, pixels, tex, ... }
function makeGrid(step) {
  const g = makeFieldGrid(N, step);
  g.pixels = new Uint8Array(g.nlat * g.nlon * 4);
  g.tex = new THREE.DataTexture(g.pixels, g.nlon, g.nlat, THREE.RGBAFormat);
  g.tex.colorSpace = THREE.SRGBColorSpace; g.tex.magFilter = THREE.LinearFilter; g.tex.minFilter = THREE.LinearFilter;
  return g;
}
let depthR = RC;   // radius (km) shown in the radial-field view: the core-mantle boundary unless the depth slider is moved
const computeGrid = (c, which) => computeField(G, c, which === 'core' ? depthR : A, which === 'core' ? 'Br' : 'F');
// color range for the radial field at radius r: ±800 µT at the core, shrinking roughly as the dipole does (r^-3)
const radialLimit = r => { const v = 800 * (RC / r) ** 3, p = 10 ** Math.floor(Math.log10(v)); return Math.round(v / p * 2) / 2 * p; };
const depthText = r => r <= RC + 1 ? 'top of the core (2,886 km deep)' : r >= A - 1 ? "Earth's surface" : `${Math.round((A - r) / 10) * 10} km deep`;

// ---------- color maps
const RDBU = ['053061','2166ac','4393c3','92c5de','d1e5f0','f7f7f7','fddbc7','f4a582','d6604d','b2182b','67001f'];
const VIRIDIS = ['440154','472c7a','3b518b','2c718e','21908d','27ad81','5cc863','aadc32','fde725'];
const hex = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
function makeMap(stops) { const c = stops.map(hex); return x => { x = Math.min(1, Math.max(0, x)) * (c.length - 1); const i = Math.min(c.length - 2, Math.floor(x)), f = x - i; return [0, 1, 2].map(q => c[i][q] + f * (c[i + 1][q] - c[i][q])); }; }
const VIEWS = {
  surface: { map: makeMap(VIRIDIS), lo: 20, hi: 66, ticks: ['20', '43', '66'], label: "Field strength at Earth's surface (µT)",
             caption: 'The dark region over South America and the South Atlantic is the South Atlantic Anomaly.' },
  core:    { map: makeMap(RDBU), lo: -800, hi: 800, ticks: ['−800', '0', '+800'], label: 'Radial field at the top of the core (µT)',
             caption: 'Blue: field pointing into the core. Red: pointing out. Blue patches in the south and red in the north are reversed flux.' },
};

// ---------- graphics tiers (pattern from Daughter: Auto measures, then steps down if play stays slow)
const TIERS = {
  high:   { label: 'High',   grid: 1, seg: [192, 96], dpr: 2 },
  medium: { label: 'Medium', grid: 1, seg: [128, 64], dpr: 1.5 },
  low:    { label: 'Low',    grid: 2, seg: [96, 48],  dpr: 1 },
};
const ORDER = ['low', 'medium', 'high'];

// ---------- scene
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
catch (e) { $('fail').style.display = 'flex'; throw e; }
renderer.setSize(innerWidth, innerHeight);
$('scene').appendChild(renderer.domElement);
// A browser can drop the 3D context (a backgrounded tab, a busy phone). Say so, and redraw once it is back.
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); $('ctxLost').hidden = false; });
renderer.domElement.addEventListener('webglcontextrestored', () => { $('ctxLost').hidden = true; if (G) { G.tex.needsUpdate = true; draw(); } });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.minDistance = 1.12; controls.maxDistance = 8; controls.enablePan = false;

function xyz(lat, lon, r = 1) {   // matches THREE.SphereGeometry's equirectangular UVs
  const u = (lon + 180) / 360, v = (90 - lat) / 180;
  return new THREE.Vector3(-r * Math.cos(u * 2 * Math.PI) * Math.sin(v * Math.PI), r * Math.cos(v * Math.PI), r * Math.sin(u * 2 * Math.PI) * Math.sin(v * Math.PI));
}
function latlon(p) {
  const r = p.length(), lat = 90 - Math.acos(p.y / r) * 180 / Math.PI;
  let u = Math.atan2(p.z, -p.x) / (2 * Math.PI); if (u < 0) u += 1;
  return [lat, u * 360 - 180];
}
// Keep the globe in the part of the screen the panel leaves free: beside it on wide screens, above it on phones.
let fitDist = 3.4;
function layout() {
  const w = innerWidth, h = innerHeight, phone = matchMedia('(max-width: 640px)').matches;
  const pw = phone ? 0 : Math.min(364, w * 0.45), ph = phone ? Math.round(h * 0.5) : 0;
  const fw = w + pw, fh = h + ph;
  camera.aspect = fw / fh;
  camera.setViewOffset(fw, fh, 0, ph, w, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  const t = Math.tan(camera.fov * Math.PI / 360) / (fh / 2);
  const half = Math.min((w - pw) / 2, (h - ph) / 2) * t;
  fitDist = Math.max(2.2, 1.06 / Math.sin(Math.atan(half)));
  controls.maxDistance = Math.max(8, fitDist * 1.6);
}
layout();
const OVERVIEW = () => fitDist;
function placeCamera(lat, lon, dist) { camera.position.copy(xyz(lat, lon, dist)); controls.target.set(0, 0, 0); controls.update(); }

const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), new THREE.MeshBasicMaterial());
scene.add(globe);
const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.MeshBasicMaterial({ color: 0x8fb3ff, transparent: true, opacity: 0.07 }));
shell.renderOrder = 2;   // drawn after the core: hides the far side of the outer coastlines, not the core
scene.add(shell);
function coastGroup(r, color, opacity, order = 0) {
  const g = new THREE.Group();
  for (const line of coast.lines) {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.map(([lo, la]) => xyz(la, lo, r))),
      new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
    l.renderOrder = order; g.add(l);
  }
  return g;
}
const coastSurface = coastGroup(1.0008, 0xffffff, 0.75), coastOnShell = coastGroup(1.0008, 0x9fb6d9, 0.35, 3), coastOnCore = coastGroup(1.002, 0x2b2b2b, 0.55);
scene.add(coastSurface, coastOnShell, coastOnCore);

const track = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2b134 }));
scene.add(track);
const dot = (color) => new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color }));
const marker = dot(0xf2b134); scene.add(marker);
const drop = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xf2b134, dashSize: 0.02, gapSize: 0.015 }));
scene.add(drop);
const youDot = dot(0x46d1ff); youDot.visible = false; scene.add(youDot);
const FC_COLORS = [0xffffff, 0xff7ad9];
const fcDots = fc.forecasts.map((f, i) => { const d = dot(FC_COLORS[i]); d.visible = false; d.position.copy(xyz(...f.pos, 1.0015)); scene.add(d); return d; });
const saaTrack = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc58bff }));
scene.add(saaTrack);
const saaDot = dot(0xc58bff); scene.add(saaDot);
const tapDot = dot(0x46d1ff); tapDot.visible = false; scene.add(tapDot);
const allDots = [marker, youDot, ...fcDots, saaDot, tapDot];

// ---------- text labels (sprites that keep their size on screen)
function textSprite(order) {
  const canvas = document.createElement('canvas'), tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false }));
  sp.renderOrder = order; sp.userData = { canvas, tex, text: null };
  sp.setText = (lines, color, px = 26) => {
    const key = lines.join('|') + color + px; if (sp.userData.text === key) return; sp.userData.text = key;
    const ctx = canvas.getContext('2d'), font = `600 ${px}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.font = font;
    const w = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width))) + 16, h = lines.length * px * 1.25 + 10;
    canvas.width = w; canvas.height = h; ctx.font = font; ctx.textBaseline = 'top';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(8,11,18,0.85)'; ctx.fillStyle = color;
    lines.forEach((l, i) => { ctx.strokeText(l, 8, 5 + i * px * 1.25); ctx.fillText(l, 8, 5 + i * px * 1.25); });
    tex.needsUpdate = true; sp.scale.set(0.0006 * w, 0.0006 * h, 1);
  };
  scene.add(sp); return sp;
}
const PLACES = [['Canada', 60, -100], ['Siberia', 66, 105], ['South America', -12, -58], ['Africa', 5, 20]];
const placeLabels = PLACES.map(([name, lat, lon]) => { const sp = textSprite(5); sp.setText([name], '#c9d4e6', 22); sp.userData.ll = [lat, lon]; return sp; });
const LOBES = [['Canadian lobe', -150, -40], ['Siberian lobe', 60, 180]];
const lobeLabels = LOBES.map(() => textSprite(1));
// strongest downward (most negative) radial field north of 45°N inside a longitude window, from the current grid
function findLobe(vals, lon0, lon1) {
  const { nlat, nlon, step } = G; let best = Infinity, at = null;
  for (let j = Math.round(135 / step); j < nlat; j++) for (let i = 0; i < nlon; i++) {
    const lon = -180 + i * step; if (lon < lon0 || lon > lon1) continue;
    const v = vals[j * nlon + i]; if (v < best) { best = v; at = [-90 + j * step, lon]; }
  }
  return { at, best };
}

// ---------- a satellite in low orbit (ISS-like inclination) whose path crosses the weak spot
const SAT_R = (A + 500) / A, INC = 51.6 * Math.PI / 180, NODE = -32 * Math.PI / 180;
const orbitLL = u => {
  const x = Math.cos(u) * Math.cos(NODE) - Math.sin(u) * Math.sin(NODE) * Math.cos(INC);
  const y = Math.cos(u) * Math.sin(NODE) + Math.sin(u) * Math.cos(NODE) * Math.cos(INC);
  return [Math.asin(Math.sin(u) * Math.sin(INC)) * 180 / Math.PI, Math.atan2(y, x) * 180 / Math.PI];
};
const orbit = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 256 }, (_, k) => xyz(...orbitLL(k / 256 * 2 * Math.PI), SAT_R))),
  new THREE.LineBasicMaterial({ color: 0xe8edf5, transparent: true, opacity: 0.45 }));
const sat = dot(0xffffff); orbit.visible = sat.visible = false; scene.add(orbit, sat); allDots.push(sat);
let satU = 0;
function updateSat(dtMs) {
  if (!sat.visible) return;
  satU = (satU + dtMs / 1000 * 2 * Math.PI / 24) % (2 * Math.PI);   // one lap in 24 s
  const [la, lo] = orbitLL(satU); sat.position.copy(xyz(la, lo, SAT_R));
  const { nlon, step, out } = G, f = out[Math.round((la + 90) / step) * nlon + Math.round((lo + 180) / step)];
  const inside = f < saa.threshold_uT;
  sat.material.color.set(inside ? 0xff5a4f : 0xffffff);
  const msg = inside ? 'The satellite is over the weak spot: more radiation reaches it here.' : '';
  if ($('satMsg').textContent !== msg) $('satMsg').textContent = msg;
}
const outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc58bff, transparent: true, opacity: 0.9 }));
scene.add(outline);
// the 32 uT line around the weak spot, traced on the surface grid (marching squares)
function traceOutline(vals, level) {
  const { nlat, nlon, step } = G, pts = [];
  const P = (j, i) => xyz(-90 + j * step, -180 + i * step, 1.0012);
  const lerp = (a, b, fa, fb) => a.clone().lerp(b, (level - fa) / (fb - fa));
  for (let j = 0; j < nlat - 1; j++) for (let i = 0; i < nlon - 1; i++) {
    const v00 = vals[j * nlon + i], v01 = vals[j * nlon + i + 1], v10 = vals[(j + 1) * nlon + i], v11 = vals[(j + 1) * nlon + i + 1];
    if (Math.min(v00, v01, v10, v11) >= level || Math.max(v00, v01, v10, v11) < level) continue;
    const e = [];
    if ((v00 < level) !== (v01 < level)) e.push(lerp(P(j, i), P(j, i + 1), v00, v01));
    if ((v01 < level) !== (v11 < level)) e.push(lerp(P(j, i + 1), P(j + 1, i + 1), v01, v11));
    if ((v11 < level) !== (v10 < level)) e.push(lerp(P(j + 1, i + 1), P(j + 1, i), v11, v10));
    if ((v10 < level) !== (v00 < level)) e.push(lerp(P(j + 1, i), P(j, i), v10, v00));
    for (let k = 0; k + 1 < e.length; k += 2) pts.push(e[k], e[k + 1]);
  }
  outline.geometry.dispose(); outline.geometry = new THREE.BufferGeometry().setFromPoints(pts);
}

// ---------- state
const slider = $('slider');
let mode = 'explore', view = 'surface', idx = T.length - 1, playing = false, tierKey = null;
if (params.get('view') === 'core') view = 'core';
if (params.get('year')) { const y = +params.get('year'); idx = T.reduce((b, t, i) => Math.abs(t - y) < Math.abs(T[b] - y) ? i : b, 0); }
const m1 = S.m1, m2 = S.m2;
const revealed = () => m1.done[4];
const maxIdx = () => (mode === 'm1' && !revealed()) ? I2020 : T.length - 1;

function setTier(key) {
  tierKey = key;
  const t = TIERS[key];
  renderer.setPixelRatio(Math.min(devicePixelRatio, t.dpr));
  renderer.setSize(innerWidth, innerHeight);
  if (!G || G.step !== t.grid) { if (G) G.tex.dispose(); G = makeGrid(t.grid); globe.material.map = G.tex; globe.material.needsUpdate = true; }
  globe.geometry.dispose(); globe.geometry = new THREE.SphereGeometry(1, ...t.seg);
  refreshTiers(); draw();
}
function refreshTiers() {
  const bar = $('tiers');
  if (!bar.childElementCount) for (const k of ['auto', 'high', 'medium', 'low']) {
    const b = document.createElement('button'); b.dataset.tier = k; b.textContent = k === 'auto' ? 'Auto' : TIERS[k].label;
    b.onclick = () => { S.tier = k; save(); if (k === 'auto') benchmark(); else setTier(k); };
    bar.append(b);
  }
  bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tier === (S.tier === 'auto' ? 'auto' : tierKey)));
}

function drawLegend() {
  const v = viewSpec(), ctx = $('bar').getContext('2d'), img = ctx.createImageData(256, 1);
  for (let i = 0; i < 256; i++) { const [r, g, b] = v.map(i / 255); img.data.set([r, g, b, 255], i * 4); }
  ctx.putImageData(img, 0, 0);
  ['t0', 't1', 't2'].forEach((id, i) => $(id).textContent = v.ticks[i]);
  $('legendLabel').textContent = v.label; $('legendCaption').textContent = v.caption;
}
const fmtLatLon = (lat, lon) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;

function viewSpec() {
  if (view !== 'core' || depthR <= RC + 1) return VIEWS[view];
  const L = radialLimit(depthR), f = x => x.toLocaleString('en-US');
  return { ...VIEWS.core, lo: -L, hi: L, ticks: [`−${f(L)}`, '0', `+${f(L)}`],
    label: depthR >= A - 1 ? "Radial field at Earth's surface (µT)" : `Radial field ${depthText(depthR)} (µT)`,
    caption: 'Moving up from the core, the small patches blur and merge: the surface sees only their shadow. The color scale shrinks as the field weakens with distance.' };
}
let lastComputeMs = 0;
function draw() {
  if (!G) return;
  const t0 = performance.now(), v = viewSpec(), vals = computeGrid(core.coeffs[idx], view), px = G.pixels;
  for (let q = 0; q < vals.length; q++) {
    const [r, g, b] = v.map((vals[q] - v.lo) / (v.hi - v.lo));
    px[q * 4] = r; px[q * 4 + 1] = g; px[q * 4 + 2] = b; px[q * 4 + 3] = 255;
  }
  G.tex.needsUpdate = true;
  lastComputeMs = performance.now() - t0;

  const isCore = view === 'core';
  const rs = depthR / A;
  globe.scale.setScalar(isCore ? rs : 1); coastOnCore.scale.setScalar(rs);
  shell.visible = coastOnShell.visible = coastOnCore.visible = isCore; coastSurface.visible = !isCore;
  track.geometry.dispose(); track.geometry = new THREE.BufferGeometry().setFromPoints(poles.north.slice(0, idx + 1).map(([la, lo]) => xyz(la, lo, 1.0015)));
  const [plat, plon] = poles.north[idx];
  marker.position.copy(xyz(plat, plon, 1.0015));
  drop.visible = isCore;
  drop.geometry.dispose(); drop.geometry = new THREE.BufferGeometry().setFromPoints([xyz(plat, plon, 1.0), xyz(plat, plon, rs * 1.003)]);
  drop.computeLineDistances();
  // north pole marker belongs to Explore and Module 1; the weak spot's to Explore and Module 2
  marker.visible = track.visible = mode !== 'm2';
  drop.visible = isCore && mode !== 'm2';
  saaDot.visible = saaTrack.visible = outline.visible = !isCore && mode !== 'm1';
  if (outline.visible) traceOutline(vals, saa.threshold_uT);
  const [slat, slon, smin] = saa.min[idx];
  saaDot.position.copy(xyz(slat, slon, 1.0015));
  saaTrack.geometry.dispose(); saaTrack.geometry = new THREE.BufferGeometry().setFromPoints(saa.min.slice(0, idx + 1).map(([la, lo]) => xyz(la, lo, 1.0015)));
  tapDot.visible = mode === 'm2' && isCore && !!m2.tap;
  if (m2.tap) tapDot.position.copy(xyz(m2.tap[0], m2.tap[1], rs * 1.004));
  // labels: places on the surface (or on the outer shell in the core view); the two northern lobes in the core view
  placeLabels.forEach(sp => { sp.renderOrder = isCore ? 3 : 5; sp.position.copy(xyz(...sp.userData.ll, 1.02)); sp.material.opacity = isCore ? 0.55 : 0.9; });
  LOBES.forEach(([name, l0, l1], k) => {
    const sp = lobeLabels[k]; sp.userData.on = isCore && mode !== 'm2'; sp.visible = sp.userData.on;
    if (!sp.visible) return;
    const { at, best } = findLobe(vals, l0, l1);
    sp.setText([name, `${best.toFixed(0).replace('-', '−')} µT`], '#9cc9ff'); sp.position.copy(xyz(at[0], at[1], rs * 1.02));
  });
  orbit.visible = sat.visible = !isCore && mode !== 'm1' && $('orbitChk').checked;
  $('orbitRow').hidden = isCore || mode === 'm1'; $('depthRow').hidden = !isCore;
  if (!sat.visible) $('satMsg').textContent = '';
  $('depthLbl').textContent = depthText(depthR);
  const pct = saa.weak_area_pct[idx];
  $('saaArea').textContent = `${pct.toFixed(1)}% of Earth's surface (${(pct / 100 * saa.earth_area_km2 / 1e6).toFixed(0)} million km²)`;
  $('saaPos').textContent = fmtLatLon(slat, slon);
  $('saaMin').textContent = `${smin.toFixed(1)} µT`;

  slider.max = String(maxIdx()); slider.value = String(idx);
  $('year').textContent = T[idx].toFixed(T[idx] % 1 ? 2 : 0);
  $('yearNote').textContent = (mode === 'm1' && !revealed()) ? 'locked at 2020 until you reveal' : '';
  $('pos').textContent = fmtLatLon(plat, plon);
  const j = Math.max(0, idx - 4), dt = T[idx] - T[j];
  $('speed').textContent = dt > 0 ? `${(gcKm(poles.north[j], poles.north[idx]) / dt).toFixed(0)} km/yr over the past year` : '—';
  $('vSurface').classList.toggle('on', !isCore); $('vCore').classList.toggle('on', isCore);
  drawLegend();
  if (mode === 'm1') checkSteps();
  if (mode === 'm2') checkSteps2();
}

// ---------- Module 1
function stepState() {
  const cur = m1.done.indexOf(false);
  for (let i = 0; i < 5; i++) {
    const li = $('s' + (i + 1));
    li.classList.toggle('done', m1.done[i]); li.classList.toggle('current', i === cur);
  }
  $('lock4').disabled = !(cur === 3 && m1.fc);
  $('reveal5').disabled = cur !== 4;
  youDot.visible = mode === 'm1' && !!m1.fc && m1.done[2];
  if (m1.fc) youDot.position.copy(xyz(m1.fc[0], m1.fc[1], 1.0015));
  fcDots.forEach(d => d.visible = mode === 'm1' && revealed());
  $('m1Next').hidden = !revealed() || allDone2();
  if (revealed()) showResults();
  const cur2 = m2.done.indexOf(false);
  for (let i = 0; i < 4; i++) {
    const li = $('u' + (i + 1));
    li.classList.toggle('done', m2.done[i]); li.classList.toggle('current', i === cur2);
  }
  const both = revealed() && allDone2();
  $('codeBox').hidden = !both || mode === 'explore';
  $('codeWarn').hidden = CONFIG.codeRegistered;
  const todo = [!revealed() && 'Module 1', !allDone2() && 'Module 2'].filter(Boolean);
  $('codeTodo').hidden = mode === 'explore' || both || !(revealed() || allDone2());
  $('codeTodo').textContent = `Finish ${todo.join(' and ')} to get your completion code.`;
}
const allDone2 = () => m2.done.every(Boolean);
function seen(key, M = m1) { const s = M.seen[key] || (M.seen[key] = { lo: 9999, hi: 0 }); s.lo = Math.min(s.lo, T[idx]); s.hi = Math.max(s.hi, T[idx]); }
function checkSteps() {
  const cur = m1.done.indexOf(false);
  if (cur === 0 && view === 'core') { seen('core'); if (m1.seen.core.lo <= 2000 && m1.seen.core.hi >= 2020) complete(0); }
  else if (cur === 1 && view === 'surface') { seen('surface'); if (m1.seen.surface.lo <= 2000 && m1.seen.surface.hi >= 2020) complete(1); }
}
function complete(i) { if (!m1.done[i]) { m1.done[i] = true; save(); stepState(); } }
function complete2(i) { if (!m2.done[i]) { m2.done[i] = true; save(); stepState(); } }

// ---------- Module 2
function checkSteps2() {
  if (m2.done.indexOf(false) === 0 && view === 'surface') { seen('surface', m2); if (m2.seen.surface.lo <= 2000 && m2.seen.surface.hi >= 2025) complete2(0); }
}
$('q2a').value = m2.q2[0]; $('q2b').value = m2.q2[1];
$('check2').onclick = () => {
  if (!m2.done[0]) { $('hint2').textContent = 'Do step 1 first.'; return; }
  m2.q2 = [$('q2a').value, $('q2b').value]; save();
  const ok = [m2.q2[0] === 'grew', m2.q2[1] === 'west'];
  if (ok[0] && ok[1]) { $('hint2').textContent = `Right. It grew by ${((saa.weak_area_pct[I2025] - saa.weak_area_pct[0]) / 100 * saa.earth_area_km2 / 1e6).toFixed(0)} million km² and drifted west about ${gcKm(saa.min[0], saa.min[I2025]).toFixed(0)} km.`; complete2(1); view = 'core'; depthR = RC; $('depth').value = '0'; draw(); }
  else $('hint2').textContent = !ok[0] ? 'Not quite. Compare the Size at 1999 and at 2025.' : 'Not quite. Compare the Center longitude at 1999 and at 2025: a larger °W number means farther west.';
};
function tapCore(lat, lon) {
  if (depthR > RC + 1) { $('hint3b').textContent = 'Move the depth slider back to the top of the core first.'; return; }
  const br = brAt(core.coeffs[idx], lat, lon, RC);
  m2.tap = [lat, lon]; save(); draw();
  const where = lat < -5 && lon > -100 && lon < 60;
  let msg;
  if (!where) msg = 'Look in the southern half, under the South Atlantic or southern Africa.';
  else if (br > 30) msg = `There the field points out of the core (+${br.toFixed(0)} µT, red): the normal direction for the south. Find a blue patch.`;
  else if (br > -30) msg = `That spot is close to zero (${br.toFixed(0)} µT), on an edge. Tap nearer the middle of a blue patch.`;
  else { msg = `Yes: there the field points into the core (${br.toFixed(0)} µT), the reverse of normal for the south.`; complete2(2); }
  $('hint3b').textContent = msg;
}
$('ans4').value = m2.ans4;
$('save4').onclick = () => {
  if (m2.done.indexOf(false) < 3) { $('hint4').textContent = 'Do the steps above first.'; return; }
  const words = $('ans4').value.trim().split(/\s+/).filter(Boolean).length;
  if (words < 8) { $('hint4').textContent = 'Write at least a full sentence (8 words or more).'; return; }
  m2.ans4 = $('ans4').value.trim(); $('hint4').textContent = 'Saved.'; complete2(3);
};
document.querySelectorAll('#mythQ button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#mythQ button').forEach(x => x.classList.toggle('on', x === b));
  $('mythA').hidden = false;
});
function clearCode() { $('codeOut').innerHTML = ''; $('summaryBox').hidden = true; $('sumMsg').textContent = ''; lastCode = null; }
function resetM2() {
  Object.keys(m2).forEach(k => delete m2[k]); Object.assign(m2, NEW_M2());
  $('q2a').value = ''; $('q2b').value = ''; $('ans4').value = '';
  ['hint2', 'hint3b', 'hint4'].forEach(id => $(id).textContent = '');
  $('myth').open = false; $('mythA').hidden = true;
  document.querySelectorAll('#mythQ button').forEach(x => x.classList.remove('on'));
  clearCode(); save(); setMode('m2');
}
$('restart2').onclick = resetM2;

$('ans3').value = m1.ans3;
$('save3').onclick = () => {
  const words = $('ans3').value.trim().split(/\s+/).filter(Boolean).length;
  if (words < 8) { $('hint3').textContent = 'Write at least a full sentence (8 words or more).'; return; }
  m1.ans3 = $('ans3').value.trim(); $('hint3').textContent = 'Saved.'; complete(2);
  view = 'surface'; idx = I2020; placeCamera(fc.start.pos[0] - 4, fc.start.pos[1], 1.6); draw();
};
$('lock4').onclick = () => complete(3);
$('reveal5').onclick = () => { complete(4); idx = I2025; view = 'surface'; placeCamera(fc.actual.pos[0] - 4, fc.actual.pos[1], 1.4); draw(); };

function setForecast(lat, lon) {
  m1.fc = [lat, lon]; save();
  const d = gcKm(fc.start.pos, m1.fc);
  $('fcInfo').textContent = `Your forecast: ${fmtLatLon(lat, lon)}, ${d.toFixed(0)} km from the 2020 pole.`;
  stepState();
}
const speedAt = y => { const i = T.indexOf(y); return gcKm(poles.north[i - 4], poles.north[i]) / (T[i] - T[i - 4]); };
function showResults() {
  const you = gcKm(m1.fc, fc.actual.pos), moved = gcKm(fc.start.pos, fc.actual.pos);
  const css = c => '#' + c.toString(16).padStart(6, '0');
  const rows = [[`<span class="dot" style="background:var(--accent)"></span>Real pole, 2025`, fmtLatLon(...fc.actual.pos)],
    [`<span class="dot" style="background:var(--you)"></span>Your forecast`, `${you.toFixed(0)} km off`],
    ...fc.forecasts.map((f, i) => [`<span class="dot" style="background:${css(FC_COLORS[i])}"></span>${f.label}`, `${f.km_from_actual.toFixed(0)} km off`])];
  $('results').innerHTML = `<table class="res">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
    <p class="hint">The pole moved ${moved.toFixed(0)} km from 2020 to 2025. The 2019 forecasts assumed the field at the top of the core would keep changing at its 2019 rate. Drag the slider past 2025 to see where the pole went next.</p>
    <p class="hint">The tug-of-war: switch to <b>Top of the core</b> and compare the labels on the Canadian and Siberian lobes over the years. The pole moved about ${speedAt(2005).toFixed(0)} km/yr in 2005 and slowed to ${speedAt(2025).toFixed(0)} km/yr by 2025.</p>`;
  $('results').hidden = false;
}

// tap or click on the globe to place the forecast (step 4, surface view)
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const forecasting = mode === 'm1' && m1.done.indexOf(false) === 3 && view === 'surface';
  const tapping = mode === 'm2' && m2.done.indexOf(false) === 2 && view === 'core';
  if (!forecasting && !tapping) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(globe)[0];
  if (!hit) return;
  if (forecasting) setForecast(...latlon(hit.point)); else tapCore(...latlon(hit.point));
});

$('d2lGo').onclick = () => {
  const u = normalizeUser($('d2l').value);
  if (u.length < 2) { $('codeOut').innerHTML = '<p class="warn">Type your D2L username first.</p>'; return; }
  const code = certCode(CONFIG.codePrefix, CONFIG.codeSecret, u, CONFIG.points, dayKey(new Date()));
  $('codeOut').innerHTML = `<p class="hint">Your code for <b>${u}</b>:</p><div class="code">${code}</div><p class="hint">Enter your D2L username and this code in the Core Shadows assignment in D2L.</p>`;
  lastCode = { user: u, code, day: dayKey(new Date()) };
  $('summaryBox').hidden = false; $('sumMsg').textContent = '';
};
let lastCode = null;
const Q2 = { grew: 'grew', shrank: 'shrank', same: 'stayed the same size', west: 'west', east: 'east', none: 'nowhere' };
function summaryText() {
  const L = ['Core Shadows: completion summary'];
  if (lastCode) L.push(`D2L username: ${lastCode.user}`, `Date: ${lastCode.day}`, `Completion code: ${lastCode.code} (${CONFIG.points} points)`);
  L.push('', 'MODULE 1: THE POLE');
  if (m1.fc) {
    L.push(`My 2025 forecast: ${fmtLatLon(...m1.fc)}`, `Real pole in 2025: ${fmtLatLon(...fc.actual.pos)}`,
      `My forecast was ${gcKm(m1.fc, fc.actual.pos).toFixed(0)} km off.`);
    fc.forecasts.forEach(f => L.push(`${f.label} was ${f.km_from_actual.toFixed(1)} km off.`));
  }
  L.push(`Which lobe is winning, and why the pole moves: ${m1.ans3 || '(no answer saved)'}`);
  L.push('', 'MODULE 2: THE WEAK SPOT');
  if (m2.q2[0]) L.push(`From 1999 to 2025 the weak spot ${Q2[m2.q2[0]]} and its center moved ${Q2[m2.q2[1]]}.`);
  if (m2.tap) L.push(`Reversed patch I tapped on the core: ${fmtLatLon(...m2.tap)}`);
  L.push(`How the reversed patches weaken the field above them: ${m2.ans4 || '(no answer saved)'}`);
  return L.join('\n') + '\n';
}
$('copySum').onclick = async () => {
  const t = summaryText();
  try { await navigator.clipboard.writeText(t); $('sumMsg').textContent = 'Copied. Paste it into the D2L submission box.'; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
    $('sumMsg').textContent = ok ? 'Copied. Paste it into the D2L submission box.' : 'This browser blocked copying. Use Download summary instead.';
  }
};
$('dlSum').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([summaryText()], { type: 'text/plain' }));
  a.download = `core-shadows-${lastCode ? lastCode.user : 'summary'}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  $('sumMsg').textContent = 'Downloaded. If nothing appeared, open the page in its own tab and try again.';
};
function resetM1() {
  Object.keys(m1).forEach(k => delete m1[k]); Object.assign(m1, NEW_M1());
  $('ans3').value = ''; $('hint3').textContent = '';
  $('fcInfo').textContent = 'No forecast yet.';
  $('results').innerHTML = ''; $('results').hidden = true;
  clearCode(); save(); setMode('m1');
}
$('restart1').onclick = resetM1;

// ---------- mode, view and time controls
function setMode(m) {
  mode = m;
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('m1').hidden = m !== 'm1'; $('m2').hidden = m !== 'm2';
  $('exploreInfo').hidden = m !== 'explore'; $('saaInfo').hidden = m === 'm1';
  if (m === 'm1') { if (!revealed()) { idx = Math.min(idx, I2020); if (m1.done.indexOf(false) <= 1) idx = T.indexOf(1999); } placeCamera(55, -95, OVERVIEW()); }
  if (m === 'm2') { if (!m2.done[0]) { idx = 0; view = 'surface'; } placeCamera(-25, -30, OVERVIEW()); }
  stepState(); draw();
}
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => !b.disabled && setMode(b.dataset.mode));
slider.addEventListener('input', () => { idx = +slider.value; draw(); });
$('vSurface').onclick = () => { view = 'surface'; draw(); };
$('vCore').onclick = () => { view = 'core'; depthR = RC; $('depth').value = '0'; draw(); };
$('depth').addEventListener('input', () => { depthR = RC + (A - RC) * $('depth').value / 100; draw(); });
$('orbitChk').addEventListener('change', draw);
const playBtn = $('play');
playBtn.onclick = () => { playing = !playing; playBtn.textContent = playing ? '❚❚' : '▶'; if (playing && idx >= maxIdx()) idx = 0; };
addEventListener('resize', layout);

// ---------- benchmark (Auto)
const frameTimes = []; let measuring = false;
async function benchmark() {
  setTier('medium'); measuring = true; frameTimes.length = 0;
  $('gfx').textContent = 'Checking graphics…';
  const t0 = performance.now();
  while (frameTimes.length < 60 && performance.now() - t0 < 5000) await new Promise(r => setTimeout(r, 50));
  measuring = false;
  const s = [...frameTimes].sort((a, b) => a - b), ms = s.length ? s[Math.floor(s.length / 2)] : 99;
  let pick = 'medium';
  if (ms < 20 && lastComputeMs < 45) pick = 'high';
  else if (ms > 34 || lastComputeMs > 120) pick = 'low';
  if (S.tier === 'auto') setTier(pick);
  status();
}
let fps = 0;
const status = () => { $('gfx').textContent = `${TIERS[tierKey].label}${S.tier === 'auto' ? ' (auto)' : ''} · ${fps ? fps.toFixed(0) + ' fps · ' : ''}field update ${lastComputeMs.toFixed(0)} ms`; };

// ---------- start
setTier(params.get('tier') && TIERS[params.get('tier')] ? (S.tier = params.get('tier')) : (S.tier !== 'auto' && TIERS[S.tier] ? S.tier : 'medium'));
placeCamera(+(params.get('clat') ?? 55), +(params.get('clon') ?? -95), +(params.get('dist') ?? OVERVIEW()));
setMode(['m1', 'm2'].includes(params.get('mode')) ? params.get('mode') : 'explore');
if (m1.fc) setForecast(...m1.fc);
if (S.tier === 'auto') benchmark(); else status();

let lastStep = 0, lastT = performance.now(), fAcc = 0, fN = 0, lowSince = 0;
renderer.setAnimationLoop(time => {
  const dt = time - lastT; lastT = time;
  if (measuring) frameTimes.push(dt);
  fAcc += dt; fN++; if (fAcc > 500) { fps = fN * 1000 / fAcc; fAcc = 0; fN = 0; status(); }
  if (playing && time - lastStep > 120) {
    lastStep = time; idx = Math.min(maxIdx(), idx + 1); draw();
    if (idx === maxIdx()) { playing = false; playBtn.textContent = '▶'; }
    // Auto steps down if playing stays under 20 fps for 4 s
    if (S.tier === 'auto' && fps > 0 && fps < 20) { lowSince += 120; if (lowSince > 4000 && ORDER.indexOf(tierKey) > 0) { lowSince = 0; setTier(ORDER[ORDER.indexOf(tierKey) - 1]); } } else lowSince = 0;
  }
  updateSat(dt);
  // labels draw on top, so hide each one while its point is over the horizon of the sphere it sits on
  for (const sp of [...placeLabels, ...lobeLabels]) if (sp.userData.on !== false) {
    const R = sp.position.length() / 1.02; sp.visible = sp.position.dot(camera.position) > R * R * 1.02;
  }
  // markers keep a constant size on screen
  for (const d of allDots) { d.scale.setScalar(Math.max(0.0012, 0.0065 * camera.position.distanceTo(d.position))); }
  controls.update();
  renderer.render(scene, camera);
});
const inIframe = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
$('iframeNote').hidden = !inIframe; $('newTab').href = location.href.split('#')[0];
$('chkGo').onclick = () => {
  const u = normalizeUser($('chkUser').value), code = $('chkCode').value.trim().toUpperCase().replace(/\s+/g, '');
  if (u.length < 2 || !code) { $('chkOut').textContent = 'Type a username and a code.'; return; }
  const d = new Date();
  for (let k = 0; k < 366; k++, d.setDate(d.getDate() - 1)) {
    if (certCode(CONFIG.codePrefix, CONFIG.codeSecret, u, CONFIG.points, dayKey(d)) === code) {
      $('chkOut').textContent = `Valid: ${u} finished both modules on ${dayKey(d)} (${CONFIG.points} points).`; return;
    }
  }
  $('chkOut').textContent = `Not valid for ${u}. Check the spelling of the username, and that the code starts with ${CONFIG.codePrefix}-.`;
};
// ---------- keyboard and screen-reader access
// typed positions do the same as a tap on the globe
function readLL(latId, lonId) {
  const lat = parseFloat($(latId).value), lon = parseFloat($(lonId).value);
  return (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) ? [lat, lon] : null;
}
$('fcPlace').onclick = () => {
  if (m1.done.indexOf(false) !== 3) { $('fcInfo').textContent = 'Finish steps 1 to 3 first.'; return; }
  const ll = readLL('fcLat', 'fcLon');
  if (!ll) { $('fcInfo').textContent = 'Type a latitude from −90 to 90 and a longitude from −180 to 180.'; return; }
  if (view !== 'surface') { view = 'surface'; draw(); }
  setForecast(...ll);
};
$('tapPlace').onclick = () => {
  if (m2.done.indexOf(false) !== 2) { $('hint3b').textContent = 'Finish steps 1 and 2 first.'; return; }
  const ll = readLL('tapLat', 'tapLon');
  if (!ll) { $('hint3b').textContent = 'Type a latitude from −90 to 90 and a longitude from −180 to 180.'; return; }
  if (view !== 'core' || depthR !== RC) { view = 'core'; depthR = RC; $('depth').value = '0'; draw(); }
  tapCore(...ll);
};
// toggle buttons announce their state: mirror the "on" class into aria-pressed
const syncPressed = b => b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
const pressObserver = new MutationObserver(list => list.forEach(r => syncPressed(r.target)));
const watchSeg = () => document.querySelectorAll('.seg button').forEach(b => {
  if (!b.dataset.watched) { b.dataset.watched = '1'; syncPressed(b); pressObserver.observe(b, { attributes: true, attributeFilter: ['class'] }); }
});
watchSeg(); new MutationObserver(watchSeg).observe($('tiers'), { childList: true });

window.__screen = (lat, lon, r = 1) => { const v = xyz(lat, lon, r).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };  // used by the automated test
window.__ready = true;
