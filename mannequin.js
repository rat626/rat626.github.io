/* A faceless 3D walking figure, drawn with plain WebGL (no libraries).
   The body is described as smooth-blended rounded shapes, turned into a mesh once when the page loads,
   and then bent at the joints every frame. World units: about 1.2 per cm. x = the walker's left, y = up, z = forward. */
self.Mannequin = (() => {
const D = Math.PI / 180;
const mm = (a, b) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; };
const mv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const tmv = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const rx = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const mix = (a, b, t) => a + (b - a) * t, sat = x => Math.max(0, Math.min(1, x));

// ---------------- skeleton ----------------
const HIP = 11, THIGH = 52, SHANK = 50, UPPER = 34, FORE = 28;
const BONES = ['pelvis', 'chest', 'head', 'thighL', 'shankL', 'footL', 'thighR', 'shankR', 'footR', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR'];
const ID = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = { chest: 'pelvis', head: 'chest', thighL: 'pelvis', shankL: 'thighL', footL: 'shankL', thighR: 'pelvis', shankR: 'thighR', footR: 'shankR', upperL: 'chest', foreL: 'upperL', handL: 'foreL', upperR: 'chest', foreR: 'upperR', handR: 'foreR' };

// angles in degrees; legs are measured against the vertical, arms against the chest
function skeleton(a) {
  const B = {}, put = (n, R, o) => (B[n] = { R, o });
  put('pelvis', mm(ry(a.pelvis[0] * D), mm(rz(a.pelvis[1] * D), rx(a.pelvis[2] * D))), a.at);
  put('chest', mm(ry(a.chest[0] * D), mm(rz(a.chest[1] * D), rx(a.chest[2] * D))), add(a.at, mv(B.pelvis.R, [0, 16, 0])));
  put('head', mm(ry(a.chest[0] * .3 * D), mm(rz(a.chest[1] * .25 * D), rx((a.nod || 0) * D))), add(B.chest.o, mv(B.chest.R, [0, 58, 0])));
  for (const [s, g] of [['L', 1], ['R', -1]]) {
    const l = a['leg' + s], m = a['arm' + s], tilt = rz(g * l.abd * D);
    put('thigh' + s, mm(tilt, rx(-l.hip * D)), add(a.at, mv(B.pelvis.R, [g * HIP, 0, 0])));
    put('shank' + s, mm(tilt, rx(-(l.hip - l.knee) * D)), add(B['thigh' + s].o, mv(B['thigh' + s].R, [0, -THIGH, 0])));
    put('foot' + s, mm(rz(g * l.abd * .5 * D), mm(ry(g * (l.out || 6) * D), rx(-(l.hip - l.knee + l.ankle) * D))), add(B['shank' + s].o, mv(B['shank' + s].R, [0, -SHANK, 0])));
    const U = mm(B.chest.R, mm(rz(g * m.abd * D), mm(rx(-m.flex * D), ry(-g * (m.twist || 0) * D))));
    put('upper' + s, U, add(B.chest.o, mv(B.chest.R, [g * 20, 48, -1])));
    put('fore' + s, mm(U, rx(-m.elbow * D)), add(B['upper' + s].o, mv(U, [0, -UPPER, 0])));
    put('hand' + s, mm(B['fore' + s].R, rx(-(m.wrist || 6) * D)), add(B['fore' + s].o, mv(B['fore' + s].R, [0, -FORE, 0])));
  }
  return B;
}
const at = (B, bone, p) => add(B[bone].o, mv(B[bone].R, p));
const REST = skeleton({ at: [0, 112, 0], pelvis: [0, 0, 0], chest: [0, 0, 0], legL: { hip: 0, knee: 0, ankle: 0, abd: 8 }, legR: { hip: 0, knee: 0, ankle: 0, abd: 8 }, armL: { flex: 0, abd: 38, elbow: 0, wrist: .01 }, armR: { flex: 0, abd: 38, elbow: 0, wrist: .01 } });

// ---------------- walking: joint angles through one stride, every 10% from heel strike ----------------
const wave = k => g => { const n = k.length, x = ((g % 1) + 1) % 1 * n, i = Math.floor(x), f = x - i, p = j => k[(i + j + n) % n], a = p(-1), b = p(0), c = p(1), d = p(2); return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
const NORMAL = { hip: wave([28, 25, 17, 8, -1, -9, -6, 8, 22, 29]), knee: wave([4, 15, 15, 9, 5, 9, 34, 60, 47, 15]), ankle: wave([0, -5, 3, 7, 10, 6, -16, -8, 0, 1]) };
const STIFF = { hip: wave([15, 13, 9, 3, -3, -7, -6, 2, 10, 15]), knee: wave([4, 4, 3, 2, 2, 4, 10, 15, 13, 7]), ankle: wave([-6, -3, 2, 5, 5, 1, -7, -10, -10, -9]) };
const PERIOD = 1.15;
function pose(t, stroke) {
  const ph = 2 * Math.PI * t / PERIOD, gL = ph / (2 * Math.PI) - .25, gR = gL + .5, swL = Math.max(0, Math.cos(ph)), swR = Math.max(0, -Math.cos(ph)), cL = Math.cos(2 * Math.PI * gL);
  const leg = (c, g, k) => ({ hip: c.hip(g) * k, knee: c.knee(g), ankle: c.ankle(g), abd: 0 });
  const swing = (c, k) => ({ flex: 2 - 17 * c * k, abd: 7, elbow: 20 - 13 * c * k, twist: 12 });
  const a = { at: [0, 0, 0], legL: leg(NORMAL, gL, stroke ? .86 : 1), legR: leg(stroke ? STIFF : NORMAL, gR, 1), armL: swing(cL, stroke ? .7 : 1), armR: swing(-cL, 1), nod: 2 };
  if (stroke) {
    const e = Math.pow(swR, 1.25);
    a.legR.abd = 3 + 17 * e; a.legR.out = 14; a.legL.abd = 2;
    a.pelvis = [-3 * cL, -9 * e, 4]; a.chest = [2 * cL, -6 * e + 1.5 * swL, 6];
    a.armR = { flex: 6, abd: 13, elbow: 82, twist: 48, wrist: 28 };
    a.at[0] = 5 * swR - 2.5 * swL;
  } else { a.pelvis = [-4 * cL, 2.5 * (swL - swR), 3]; a.chest = [6 * cL, -1.2 * (swL - swR), 3]; a.at[0] = 2.5 * (swR - swL); }
  let B = skeleton(a), low = 0, w = 0;   // stand the lowest part of the shoes on the floor
  for (const s of ['L', 'R']) for (const p of [[0, -9, -7], [0, -9, 12], [0, -8.2, 20]]) { const y = at(B, 'foot' + s, p)[1], k = Math.exp(-y * 1.2 - 140); low += y * k; w += k; }
  a.at[1] = -low / w;
  return skeleton(a);
}

// ---------------- body shape ----------------
// [bone, from, to, radius from, radius to, blend, keep only the part above this local height]
const SHAPES = [
  ['pelvis', [-7, 1, -.5], [7, 1, -.5], 9.7, 9.7, 5], ['pelvis', [-6.6, -3.5, -3.4], [-6.6, -2, -3], 8, 7.8, 4], ['pelvis', [6.6, -3.5, -3.4], [6.6, -2, -3], 8, 7.8, 4],
  ['chest', [0, 50, -1.5], [0, 66, .6], 6.2, 5.6, 3], ['chest', [0, 58, -2.5], [15, 50.5, -1.5], 4.2, 4.6, 5], ['chest', [0, 58, -2.5], [-15, 50.5, -1.5], 4.2, 4.6, 5],
];
for (const s of ['L', 'R']) SHAPES.push(
  ['thigh' + s, [0, 0, 0], [0, -THIGH, 0], 9, 5.8, 4], ['thigh' + s, [0, -10, 2], [0, -34, 1.8], 8.4, 6.3, 4],
  ['shank' + s, [0, 0, .4], [0, -SHANK, 0], 5.7, 3.6, 4], ['shank' + s, [0, -6, -1.6], [0, -25, -1.2], 5.3, 4.2, 5],
  ['foot' + s, [0, -4.6, -4], [0, -5.6, 11], 4.5, 4.5, 2.5, -9], ['foot' + s, [0, -5.6, 10], [0, -6.2, 17.5], 4.6, 3.8, 2, -9],
  ['upper' + s, [0, 0, 0], [0, -UPPER, 0], 6.3, 4.1, 5], ['fore' + s, [0, 0, 0], [0, -FORE, 0], 4.2, 2.6, 2.5], ['fore' + s, [0, -5, 0], [0, -13, 0], 4.6, 3.9, 3],
  ['hand' + s, [0, -2, 1.5], [0, -10, 1.7], 2.3, 2.4, 1.5], ['hand' + s, [0, -2, -1.4], [0, -10, -1.6], 2.3, 2.3, 1.5], ['hand' + s, [0, -10, 1.6], [0, -17, 2.2], 2.1, 1.5, 1.2], ['hand' + s, [0, -10, -1.5], [0, -16, -.6], 2, 1.5, 1.2], ['hand' + s, [0, -3, 3], [0, -9.5, 5.2], 1.7, 1.3, 1.2]);
const CLOTH = [];
for (const s of ['L', 'R']) CLOTH.push(['thigh' + s, [0, 2, .3], [0, -40, .8], 10, 10.2, 3, -29], ['upper' + s, [0, 0, 0], [0, -28, 0], 7.4, 7.2, 3, -18]);
const prep = l => l.map(([bone, a, b, ra, rb, k, cut]) => {
  const A = at(REST, bone, a), C = at(REST, bone, b), ba = sub(C, A), l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2, rr = ra - rb, a2 = Math.max(l2 - rr * rr, 1e-6);
  const up = mv(REST[bone].R, [0, 1, 0]), o = REST[bone].o;
  return { id: ID[bone], A, ba, l2, rr, a2, il2: 1 / l2, ra, rb, k, cut, up, c0: up[0] * o[0] + up[1] * o[1] + up[2] * o[2] };
});
const PRIM = prep(SHAPES), CL = prep(CLOTH);
function cone(p, x, y, z) {   // rounded cone
  const px = x - p.A[0], py = y - p.A[1], pz = z - p.A[2], yy = px * p.ba[0] + py * p.ba[1] + pz * p.ba[2], zz = yy - p.l2;
  const qx = px * p.l2 - p.ba[0] * yy, qy = py * p.l2 - p.ba[1] * yy, qz = pz * p.l2 - p.ba[2] * yy, x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * p.l2, z2 = zz * zz * p.l2, k = Math.sign(p.rr) * p.rr * p.rr * x2;
  let d;
  if (Math.sign(zz) * p.a2 * z2 > k) d = Math.sqrt(x2 + z2) * p.il2 - p.rb; else if (Math.sign(yy) * p.a2 * y2 < k) d = Math.sqrt(x2 + y2) * p.il2 - p.ra; else d = (Math.sqrt(x2 * p.a2 * p.il2) + yy * p.rr) * p.il2 - p.ra;
  if (p.cut !== undefined) { const c = p.cut - (x * p.up[0] + y * p.up[1] + z * p.up[2] - p.c0); const h = Math.max(.9 - Math.abs(d - c), 0) / .9; d = Math.max(d, c) + h * h * .225; }
  return d;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
// torso outline: height above the lower back, half width, half depth, forward shift
const TORSO = [[-20, 19.6, 12.8, -.9], [-8, 18.4, 12, -.5], [4, 17.4, 11.2, 0], [16, 17.6, 11.4, .2], [30, 18.8, 12, .2], [40, 18.8, 11.8, -.2], [49, 16.5, 9.6, -1], [57, 9.5, 7, -1.6], [64, 5, 5, -1]];
function torso(x, y, z) {
  const h = y - REST.chest.o[1]; let i = 0; while (i < TORSO.length - 2 && TORSO[i + 1][0] < h) i++;
  const a = TORSO[i], b = TORSO[i + 1], f = sat((h - a[0]) / (b[0] - a[0])), u = f * f * (3 - 2 * f), w = mix(a[1], b[1], u), d = mix(a[2], b[2], u), zz = z - mix(a[3], b[3], u);
  const q = Math.pow(Math.pow(Math.abs(x) / w, 2.3) + Math.pow(Math.abs(zz) / d, 2.3), 1 / 2.3), side = (q - 1) * Math.min(w, d) * (.75 + .25 * Math.min(1, q));
  return Math.max(side, h - 58, -15 - h);
}
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d); return (k - 1) * Math.min(r[0], r[1], r[2]); };
const SK = at(REST, 'head', [0, 15.6, .4]), JW = at(REST, 'head', [0, 7.6, 3.6]);
const skull = (x, y, z) => smin(ell(x, y, z, SK, [9, 10.2, 10.8]), ell(x, y, z, JW, [6.7, 6.2, 6.6]), 5);
const per = new Float32Array(BONES.length);
function field(x, y, z, bones) {
  if (bones) per.fill(1e3);
  let d = torso(x, y, z); if (bones) per[1] = d;
  const s = skull(x, y, z); if (bones) per[2] = s; d = smin(d, s, 3);
  for (const p of PRIM) { const c = cone(p, x, y, z); if (bones && c < per[p.id]) per[p.id] = c; d = smin(d, c, p.k); }
  for (const p of CL) { const c = cone(p, x, y, z); if (bones && c < per[p.id]) per[p.id] = c; d = smin(d, c, .5); }
  return d;
}

// ---------------- turn the shape into a mesh (surface nets), with joint weights and soft shading in the creases ----------------
function mesh(cell) {
  const lo = [-82, -3, -20], n = [Math.ceil(164 / cell), Math.ceil(222 / cell), Math.ceil(46 / cell)], N = [n[0] + 1, n[1] + 1, n[2] + 1], V = new Float32Array(N[0] * N[1] * N[2]).fill(99), G = 5, at3 = (i, j, k) => i + N[0] * (j + N[1] * k);
  for (let k = 0; k < N[2]; k += G) for (let j = 0; j < N[1]; j += G) for (let i = 0; i < N[0]; i += G) {
    const c = field(lo[0] + (i + G / 2) * cell, lo[1] + (j + G / 2) * cell, lo[2] + (k + G / 2) * cell), far = Math.abs(c) > G * cell * 1.25;
    for (let kk = k; kk < Math.min(k + G, N[2]); kk++) for (let jj = j; jj < Math.min(j + G, N[1]); jj++) for (let ii = i; ii < Math.min(i + G, N[0]); ii++) V[at3(ii, jj, kk)] = far ? c : field(lo[0] + ii * cell, lo[1] + jj * cell, lo[2] + kk * cell);
  }
  const idx = new Int32Array(V.length).fill(-1), P = [], F = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    let mask = 0; const c = []; for (let q = 0; q < 8; q++) { const v = V[at3(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; c.push(v); if (v < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) { const u = c[q], v = c[q | b]; if ((u < 0) !== (v < 0)) { const f = u / (u - v); sx += (q & 1) + (b === 1 ? f : 0); sy += (q >> 1 & 1) + (b === 2 ? f : 0); sz += (q >> 2) + (b === 4 ? f : 0); m++; } }
    idx[at3(i, j, k)] = P.length; P.push([lo[0] + (i + sx / m) * cell, lo[1] + (j + sy / m) * cell, lo[2] + (k + sz / m) * cell]);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? F.push(a, c, b, a, d, c) : F.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) {
    const v = V[at3(i, j, k)] < 0;
    if (v !== V[at3(i + 1, j, k)] < 0) quad(idx[at3(i, j - 1, k - 1)], idx[at3(i, j, k - 1)], idx[at3(i, j, k)], idx[at3(i, j - 1, k)], !v);
    if (v !== V[at3(i, j + 1, k)] < 0) quad(idx[at3(i - 1, j, k - 1)], idx[at3(i - 1, j, k)], idx[at3(i, j, k)], idx[at3(i, j, k - 1)], !v);
    if (v !== V[at3(i, j, k + 1)] < 0) quad(idx[at3(i - 1, j - 1, k)], idx[at3(i, j - 1, k)], idx[at3(i, j, k)], idx[at3(i - 1, j, k)], !v);
  }
  // each corner: position 3, normal 3, creases 1, bones 4, weights 4, clothing coordinates 4
  const out = [], push = (p, nn, ao, w, c) => out.push(...p, ...nn, ao, ...w.map(e => e[0]), ...w.map(e => e[1]), ...c), grad = p => { const e = .35, a = field(p[0] + e, p[1] - e, p[2] - e), b = field(p[0] - e, p[1] - e, p[2] + e), c = field(p[0] - e, p[1] + e, p[2] - e), d = field(p[0] + e, p[1] + e, p[2] + e), v = [a - b - c + d, -a - b + c + d, -a + b - c + d], l = Math.hypot(...v) || 1; return v.map(q => q / l); };
  const kin = (a, b) => a === b || PARENT[BONES[a]] === BONES[b] || PARENT[BONES[b]] === BONES[a];
  for (const p of P) {
    let nn = grad(p); const d0 = field(p[0], p[1], p[2]); for (let i = 0; i < 3; i++) p[i] -= nn[i] * Math.max(-.6, Math.min(.6, d0)); nn = grad(p);
    let ao = 0; [2, 5, 9].forEach((h, i) => { ao += Math.max(0, h - field(p[0] + nn[0] * h, p[1] + nn[1] * h, p[2] + nn[2] * h)) / h * [.4, .35, .25][i]; });
    field(p[0], p[1], p[2], true); let m = 0; for (let i = 1; i < per.length; i++) if (per[i] < per[m]) m = i;
    const dm = per[m], trunk = b => b < 2; let w = [];
    for (let i = 0; i < per.length; i++) if (kin(m, i)) { const v = Math.exp(-(per[i] - dm) * (trunk(i) || trunk(m) ? .32 : .5)); if (v > .02) w.push([i, v]); }
    if (m < 2) { const f = sat((p[1] - REST.pelvis.o[1] + 2) / 26), rest = w.filter(e => e[0] > 1); w = [[0, 1 - f], [1, f], ...rest]; }
    w.sort((a, b) => b[1] - a[1]); w = w.slice(0, 4); const s = w.reduce((a, e) => a + e[1], 0); w = w.map(e => [e[0], e[1] / s]); while (w.length < 4) w.push([0, 0]);
    const name = BONES[m], S = name.slice(-1), loc = b => tmv(REST[b].R, sub(p, REST[b].o)); let arm = 0, leg = 0, sole = 6;
    if (/upper|fore|hand/.test(name)) arm = Math.max(0, -loc('upper' + S)[1]);
    if (/thigh|shank|foot/.test(name)) { leg = Math.max(0, -loc('thigh' + S)[1]); if (name !== 'thigh' + S) sole = Math.max(-6, Math.min(6, loc('foot' + S)[1])); }
    const c = p[1] - REST.chest.o[1], neck = m === 2 ? 8 : m === 1 ? Math.max(-8, Math.min(8, c - 55.5 - Math.max(0, Math.abs(p[0]) - 4) * .9)) : -8;
    push(p, nn, 1 - .75 * ao, w, [arm, leg, neck, sole]);
  }
  // the two sensors: small boxes strapped to the lower back and the outside of the right shin
  const box = (bone, c, h) => {
    const corners = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    corners.forEach(f => { const u = f[0] ? [0, 1, 0] : [1, 0, 0], v = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], base = out.length / 19;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const q = [0, 1, 2].map(i => c[i] + (f[i] + u[i] * a + v[i] * b) * h[i]); push(at(REST, bone, q), mv(REST[bone].R, f), 1, [[ID[bone], 1], [0, 0], [0, 0], [0, 0]], [-20, 0, -8, 6]); });
      F.push(base, base + 1, base + 2, base, base + 2, base + 3); });
  };
  box('pelvis', IMU.pelvis, [6, 3.8, 1.8]); box('shankR', IMU.shank, [1.7, 5.6, 4]);
  return { data: new Float32Array(out), index: new Uint16Array(F), count: F.length, corners: out.length / 19 };
}
const CELL = 1.65;
const IMU = { pelvis: [0, 6, -13], shank: [-6.4, -20, -.6] };

// ---------------- drawing ----------------
const VS = `attribute vec3 p,n;attribute float ao;attribute vec4 bi,bw,cl;uniform vec4 B[45];uniform vec3 Cp,Cf,Cr,Cu;uniform vec4 lens,rect;uniform vec4 shade;
varying vec3 vN,vP;varying vec4 vC;varying float vA;varying vec2 vR;
vec3 mp(float b,vec4 v){int i=int(b+.5)*3;return vec3(dot(B[i],v),dot(B[i+1],v),dot(B[i+2],v));}
void main(){vec4 P=vec4(p,1.),N=vec4(n,0.);vec3 q=mp(bi.x,P)*bw.x+mp(bi.y,P)*bw.y+mp(bi.z,P)*bw.z+mp(bi.w,P)*bw.w;
vN=mp(bi.x,N)*bw.x+mp(bi.y,N)*bw.y+mp(bi.z,N)*bw.z+mp(bi.w,N)*bw.w;
if(shade.w>0.){float h=max(q.y,0.);q=vec3(q.x+shade.x*h,.05,q.z+shade.z*h);}
vP=q;vC=cl;vA=ao;vR=p.xy;vec3 v=q-Cp;float z=dot(v,Cf);vec2 s=vec2(lens.x*z+lens.z*dot(v,Cr),lens.y*z-lens.z*dot(v,Cu));
gl_Position=vec4((s.x-rect.x*z)/rect.z*2.-z,z-(s.y-rect.y*z)/rect.w*2.,(z-lens.w)/lens.w*z*.8,z);}`;
const FS = `precision highp float;varying vec3 vN,vP;varying vec4 vC;varying float vA;varying vec2 vR;uniform vec3 Cp,Cr,Cu,Cf;uniform vec4 shade;uniform vec3 skin,shirt,shorts,shoe,imu;
float st(float e,float x){return smoothstep(e-.35,e+.35,x);}
void main(){if(shade.w>0.){gl_FragColor=vec4(vec3(.24,.15,.06)*shade.w,shade.w);return;}
vec3 N=normalize(vN),V=normalize(Cp-vP);
vec3 c=mix(shorts,shirt,st(112.6,vR.y));c=mix(c,skin,st(17.6,vC.x));c=mix(c,skin,st(28.6,vC.y));
c=mix(c,vec3(.93,.91,.87),st(90.,vC.y));c=mix(c,skin,smoothstep(-.3,.3,vC.z));float foot=1.-smoothstep(-.6,.2,vC.w);c=mix(c,shoe,foot);c=mix(c,vec3(.95,.93,.89),foot*(1.-smoothstep(-6.,-5.4,vC.w)));
if(vR.x<0.)c=mix(c,vec3(.2,.19,.18),st(69.5,vC.y)*(1.-st(74.5,vC.y)));
bool chip=vC.x<-10.;if(chip)c=imu;
c=pow(c,vec3(2.2));
vec3 K=normalize(Cr*-.55+Cu*.8-Cf*.62),R=normalize(Cr*.9+Cu*.25+Cf*.25);
float k=dot(N,K),w=clamp((k+.32)/1.32,0.,1.);w*=w;float hemi=.5+.5*N.y,fr=pow(1.-clamp(dot(N,V),0.,1.),3.);
vec3 l=vec3(1.,.95,.87)*w*1.25+mix(vec3(.36,.29,.22),vec3(.5,.53,.58),hemi)*.62;l+=vec3(.75,.82,.95)*pow(clamp(dot(N,R),0.,1.),2.)*.22;
float ao=mix(vA,1.,chip?1.:0.);c*=l*ao*ao;c+=vec3(1.,.96,.9)*(fr*.07*hemi+pow(clamp(dot(N,normalize(K+V)),0.,1.),28.)*.045)*ao;
c=c/(1.+c*.18);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}`;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const LOOK = { skin: '#c79873', shirt: '#4f86d6', shorts: '#2c3a55', shoe: '#e9e4da', imu: '#e0457b' };
let cached = null, coming = null;
const HERE = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
const ready = () => cached ? Promise.resolve(cached) : coming || (coming = new Promise(done => {
  const here = () => done(cached = cached || mesh(CELL));
  try { const w = new Worker(HERE); w.onmessage = e => { done(cached = e.data); w.terminate(); }; w.onerror = () => { w.terminate(); here(); }; w.postMessage('build'); } catch (e) { here(); }
}));

function create(canvas, look = {}) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true, preserveDrawingBuffer: !!look.keep });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  let U, count, ok = false;
  function setup() {
    const M = cached, pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, M.data, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.index, gl.STATIC_DRAW);
    let o = 0; [['p', 3], ['n', 3], ['ao', 1], ['bi', 4], ['bw', 4], ['cl', 4]].forEach(([k, s]) => { const l = gl.getAttribLocation(pr, k); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 76, o * 4); } o += s; });
    U = k => gl.getUniformLocation(pr, k); count = M.count; const L = { ...LOOK, ...look }; for (const k of ['skin', 'shirt', 'shorts', 'shoe', 'imu']) gl.uniform3fv(U(k), hex(L[k]));
    const loc = {}; ['B', 'Cp', 'Cf', 'Cr', 'Cu', 'lens', 'rect', 'shade'].forEach(k => loc[k] = U(k)); U = loc; ok = true;
  }
  if (look.now) cached = cached || mesh(CELL);
  const begin = () => { try { setup(); } catch (e) { console.warn('3D walker unavailable:', e.message); look.failed && look.failed(); } };
  if (cached) begin(); else ready().then(begin);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; }); canvas.addEventListener('webglcontextrestored', () => { try { setup(); } catch (e) { /* stays blank */ } });
  const pal = new Float32Array(BONES.length * 12);
  return {
    get ready() { return ok; },
    // cam: {Cp, f, r, u, F, SX, SY}; rect: the part of the picture this canvas covers, in the same units as SX, SY
    draw(B, cam, rect, shadow = .2) {
      if (!ok) return;
      BONES.forEach((b, i) => { const R = mm(B[b].R, [0, 3, 6, 1, 4, 7, 2, 5, 8].map(k => REST[b].R[k])), t = sub(B[b].o, mv(R, REST[b].o)); for (let r = 0; r < 3; r++) { pal[i * 12 + r * 4] = R[r * 3]; pal[i * 12 + r * 4 + 1] = R[r * 3 + 1]; pal[i * 12 + r * 4 + 2] = R[r * 3 + 2]; pal[i * 12 + r * 4 + 3] = t[r]; } });
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.uniform4fv(U.B, pal); gl.uniform3fv(U.Cp, cam.Cp); gl.uniform3fv(U.Cf, cam.f); gl.uniform3fv(U.Cr, cam.r); gl.uniform3fv(U.Cu, cam.u); gl.uniform4f(U.lens, cam.SX, cam.SY, cam.F, cam.near || 560); gl.uniform4fv(U.rect, rect);
      if (shadow) {   // several faint, slightly shifted shadows add up to one soft one
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        for (let i = 0; i < 9; i++) { gl.stencilFunc(gl.NOTEQUAL, i + 1, 255); gl.uniform4f(U.shade, .36 + .055 * (i % 3 - 1), 0, .2 + .055 * (Math.floor(i / 3) - 1), shadow / 9); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); }
        gl.disable(gl.STENCIL_TEST);
      }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.uniform4f(U.shade, 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    }
  };
}
// how fast the floor has to move under a planted foot
function pace(stroke) { let s = 0; const n = 12, g0 = .12, g1 = .42, z = g => pose((g + .25) * PERIOD, stroke).footL.o[2]; s = (z(g0) - z(g1)) / ((g1 - g0) * PERIOD); return s; }
return { create, pose, at, pace, PERIOD, IMU, mesh: () => cached || (cached = mesh(CELL)) };
})();
if (typeof document === 'undefined') self.onmessage = () => { const m = self.Mannequin.mesh(); self.postMessage(m, [m.data.buffer, m.index.buffer]); };
