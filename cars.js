// How each car looks: where its lamps, wheels, steering wheel and instruments are in its 3D model.
// Nothing here affects how a car drives; that is in physics.js and the car's data file.
import * as THREE from './three.module.min.js';
const V3 = THREE.Vector3;

export function split(geo, keep) { // geometry made of the triangles for which keep(centre x, vertex id, centre y, centre z) is true
  const src = geo.index.array, p = geo.attributes.position, out = [];
  for (let i = 0; i < src.length; i += 3) { const [a, b, c] = [src[i], src[i + 1], src[i + 2]]; if (keep((p.getX(a) + p.getX(b) + p.getX(c)) / 3, a, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)) out.push(a, b, c); }
  const g = geo.clone(); g.setIndex(out); return g;
}
function islands(geo) { // label connected pieces, joining vertices at the same place
  const p = geo.attributes.position, n = p.count, par = new Int32Array(n), map = new Map(); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < n; i++) { par[i] = i; const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); if (map.has(k)) par[i] = f(map.get(k)); else map.set(k, i); }
  const t = geo.index.array; for (let i = 0; i < t.length; i += 3) { const a = f(t[i]); par[f(t[i + 1])] = a; par[f(t[i + 2])] = f(a); }
  const box = {}; for (let i = 0; i < n; i++) { const r = f(i), b = box[r] || (box[r] = new THREE.Box3()); b.expandByPoint(new V3().fromBufferAttribute(p, i)); } return { f, box };
}
// chain of transforms from a mesh up to a named node (or the top)
function chain(o, stop) { const M = new THREE.Matrix4(); for (let n = o; n && n.name !== stop; n = n.parent) { n.updateMatrix(); M.premultiply(n.matrix); } return M; }
// column axis: normal of the steering wheel rim, found from its shape (perpendicular to the widest fore-aft spread)
function columnAxis(geo) { const p = geo.attributes.position, id = new Set(geo.index.array); let a = 0, b = 0, c = 0; for (const i of id) { const y = p.getY(i), z = p.getZ(i); if (Math.hypot(p.getX(i), y, z) < 0.15) continue; a += y * y; b += y * z; c += z * z; } const th = 0.5 * Math.atan2(2 * b, a - c); return new V3(0, -Math.sin(th), Math.cos(th)).normalize(); }
function dot(parent, at, normal, colour, r = 0.0034) { const d = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color: colour, toneMapped: false })); d.position.copy(at); d.quaternion.setFromUnitVectors(new V3(0, 0, 1), normal); parent.add(d); return d; }
const mesh = (g, m, parent) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = !m.transparent; parent.add(q); return q; };

// ---------------------------------------------------------------- Beetle
// The file is 1/100 scale with y up and the nose along +z. Rims, drums and hubs are separate parts but each axle's
// two tyres are one mesh, so tyres are split left/right here. The steering wheel is cut out of the interior mesh.
const beetle = {
  short: 'Beetle', data: './car-data.json', model: './beetle.glb', chase: { back: 6.4, up: 2.05, look: 0.95, mid: -1.2 }, eye: [0.262, 0.905, 0.02], tilt: 0.055, brake: 'Drum °C', rev: 5500, red: 4600,
  credit: 'Car model: “1968 Volkswagen Beetle” by Ddiaz Design, Sketchfab, CC BY-NC-SA 4.0, adapted here.',
  lamps: {
    head: () => [0.5155, 0.385, 1.77],
    small: [['rearAll', 'red', 0.549, 0.41, -1.61, -1], ['frontAll', 'amber', 0.549, 0.603, 1.49, 1], ['rev', 'bulb', 0.549, 0.347, -1.61, -1]],
    zones: [['head', 'head', 'warm', 0.5155, 0.385, 1.781, 1, 0.0205], ['front', 'frontAll', 'amber', 0.523, 0.603, 1.487, 1, 0.0028], ['turn', 'turn', 'red', 0.549, 0.452, -1.555, -1, 0.0035], ['tail', 'tail', 'red', 0.549, 0.398, -1.60, -1, 0.0052], ['rev', 'rev', 'bulb', 0.549, 0.347, -1.622, -1, 0.0042]]
  },
  build({ gltf, car, lamps, root, wheels }) {
    const WZ = [1.3271, -1.0832], WY = 0.1073, WX = 0.669, MS = car.P.geom.wheelbase / (WZ[0] - WZ[1]), out = { handwheel: null };
    const mats = new Map(), fix = m => { if (mats.has(m)) return mats.get(m); let r = m;
      if (m.name.includes('Glass')) r = new THREE.MeshStandardMaterial({ color: 0x9fb0b4, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
      else { if (m.transmission) m.transmission = 0; if (m.name === 'llanta') { m.roughness = 0.95; m.envMapIntensity = 0.3; } } mats.set(m, r); return r; };
    const body = new THREE.Group(); root.add(body); body.scale.setScalar(MS); body.position.set(0, car.hub0[0][2] - WY * MS, -WZ[0] * MS); body.add(lamps.root); out.body = body;
    const list = []; gltf.scene.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      const geo = o.geometry.clone().applyMatrix4(chain(o, 'RootNode')), mat = fix(o.material), nm = o.name + (o.parent ? o.parent.name : ''); geo.computeBoundingBox();
      const c = geo.boundingBox.getCenter(new V3()), add = (g, parent) => mesh(g, mat, parent);
      const taken = this.take(lamps, geo, o.material); if (taken) { for (const [g, m] of taken) body.add(new THREE.Mesh(g, m)); continue; }
      const toWheel = (g, i) => { const sd = i & 1 ? -1 : 1; g.translate(-sd * WX, -WY, -WZ[i >> 1]); g.scale(MS, MS, MS); add(g, wheels[i].spin); };
      if (/llanta/.test(nm)) for (const sd of [0, 1]) toWheel(split(geo, x => sd ? x < 0 : x > 0), (c.z > 0 ? 0 : 2) + sd);
      else if (/SM_(Hub|Disk)/.test(nm)) toWheel(geo, (c.z > 0 ? 0 : 2) + (c.x < 0 ? 1 : 0));
      else if (/Details_INT/.test(nm)) { // instruments: the dial is lit at night
        const C = new V3(0.2625, 0.701, 0.675), near = (x, a, y, z) => Math.hypot(x - C.x, y - C.y) < 0.062 && Math.abs(z - C.z) < 0.06, d = split(geo, near); add(split(geo, (...k) => !near(...k)), body);
        if (d.index.count) { const dm = add(d, body); dm.material = mat.clone(); const p = d.attributes.position, n = new V3(), c = new V3(), t = d.index.array, A = new V3(), B = new V3(), D = new V3(); let w = 0;
          for (let i = 0; i < t.length; i += 3) { A.fromBufferAttribute(p, t[i]); B.fromBufferAttribute(p, t[i + 1]); D.fromBufferAttribute(p, t[i + 2]); const q = B.clone().sub(A).cross(D.clone().sub(A)), ar = q.length(); if (q.z > 0) q.negate(); n.add(q); c.addScaledVector(A.add(B).add(D), ar / 3); w += ar; }
          c.divideScalar(w); n.normalize(); const m = dm.material; m.emissiveMap = m.map; m.emissive = new THREE.Color(0.75, 0.95, 0.72); m.emissiveIntensity = 0; lamps.dash.push([m, 0, 0.55]);
          const up = new V3(0, 1, 0).addScaledVector(n, -n.y).normalize(), right = new V3().crossVectors(up, n).normalize(); // four warning lamps at the bottom of the dial
          [['high', 0x2a5cff], ['oil', 0x18d060], ['turn', 0x18d060], ['gen', 0xff1a08]].forEach(([k, col], i) => { lamps.tells[k] = dot(body, c.clone().addScaledVector(n, 0.004).addScaledVector(up, -0.041 + 0.0025 * Math.abs(i - 1.5)).addScaledVector(right, (i - 1.5) * 0.0098), n, col); }); }
      } else if (/Interior/.test(nm) && /MAT_127/.test(nm)) {
        const { f, box } = islands(geo), hub = new V3(0.2625, 0.673, 0.511), own = new Set();
        for (const k in box) { const b = box[k], q = b.getCenter(new V3()), s = b.getSize(new V3()); if (q.distanceTo(hub) < 0.075 && s.x > 0.2 && s.x < 0.45 && s.z < 0.25) own.add(+k); }
        if (own.size) { const sw = split(geo, (x, a) => own.has(f(a))); add(split(geo, (x, a) => !own.has(f(a))), body); const piv = new THREE.Group(); piv.position.copy(hub); body.add(piv); sw.translate(-hub.x, -hub.y, -hub.z); out.handwheel = add(sw, piv); } else add(geo, body);
      } else add(geo, body);
    }
    if (out.handwheel) out.axis = columnAxis(out.handwheel.geometry);
    return out;
  },
  // Take over a lamp part of the model. Returns the pieces to add to the car, or null if it is not a lamp.
  take(lamps, geo, mat) {
    const n = mat.name, c = geo.boundingBox.getCenter(new V3()), out = [], front = c.z > 0;
    const piece = (keep, zoneName, make) => { const g = split(geo, keep); if (!g.index.count) return; const m = make(lamps.zones[zoneName]); lamps.zones[zoneName].mats.push(m); out.push([g, m]); };
    if (n.includes('Lights')) {
      const make = head => z => { const m = mat.clone(); m.emissiveMap = head ? mat.emissiveMap : mat.map; m.emissive = new THREE.Color(...z.c); m.emissiveIntensity = 0; return m; };
      for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R', on = x => x * s > 0;
        if (front) { piece((x, a, y) => on(x) && y < 0.5, 'head' + k, make(true)); piece((x, a, y) => on(x) && y >= 0.5, 'front' + k, make(false)); }
        else { piece((x, a, y) => on(x) && y >= 0.425, 'turn' + k, make(false)); piece((x, a, y) => on(x) && y < 0.425 && y >= 0.369, 'tail' + k, make(false)); piece((x, a, y) => on(x) && y < 0.369, 'rev' + k, make(false)); } }
    } else if (/red_glass|orange_glass/.test(n)) {
      const red = n[0] === 'r', make = z => new THREE.MeshStandardMaterial({ color: red ? 0x8c0503 : 0xc25a08, transparent: true, opacity: red ? 0.62 : 0.55, roughness: 0.12, metalness: 0, side: THREE.DoubleSide, depthWrite: false, emissive: new THREE.Color(...z.c), emissiveIntensity: 0 });
      for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R'; if (red) { piece((x, a, y) => x * s > 0 && y >= 0.425, 'turn' + k, make); piece((x, a, y) => x * s > 0 && y < 0.425, 'tail' + k, make); } else piece(x => x * s > 0, 'front' + k, make); }
    } else return null;
    return out;
  }
};

// ---------------------------------------------------------------- Miura
// Metres once multiplied by 100. Each wheel is one mesh with its caliper apart; every lamp has its own compartments.
const HINGE = [0.622, 0.486, 1.85], LENS = [0.622, 0.596, 1.835];
const miura = {
  short: 'Miura SV', data: './miura-data.json', model: './miura.glb', chase: { back: 6.3, up: 1.85, look: 0.8, mid: -1.25 }, eye: [0.382, 0.905, -0.30], tilt: 0.045, brake: 'Disc °C', rev: 9000, red: 7850,
  credit: 'Car model: “1971 Lamborghini Miura SV” by Ddiaz Design, Sketchfab, CC BY-NC-SA 4.0, adapted here.',
  lamps: {
    // the lens swings up about a hinge at its lower edge
    head: (r, a) => { const t = r * a, y = LENS[1] - HINGE[1], z = LENS[2] - HINGE[2]; return [LENS[0], HINGE[1] + y * Math.cos(t) - z * Math.sin(t), HINGE[2] + y * Math.sin(t) + z * Math.cos(t)]; },
    small: [['tail', 'red', 0.558, 0.57, -2.15, -1], ['turn', 'amber', 0.665, 0.57, -2.14, -1], ['front', 'amber', 0.625, 0.38, 2.02, 1], ['park', 'bulb', 0.49, 0.38, 2.07, 1], ['rev', 'bulb', 0.453, 0.57, -2.15, -1]],
    zones: [['head', 'head', 'warm', 0.622, 0.59, 1.86, 1, 0.026], ['front', 'front', 'amber', 0.625, 0.381, 2.01, 1, 0.0062], ['park', 'park', 'bulb', 0.494, 0.381, 2.06, 1, 0.0055], ['side', 'side', 'amber', 0.814, 0.43, 1.75, 0, 0.0006], ['turn', 'turn', 'amber', 0.665, 0.569, -2.14, -1, 0.0088], ['tail', 'tail', 'red', 0.558, 0.57, -2.155, -1, 0.0086], ['rev', 'rev', 'bulb', 0.453, 0.571, -2.16, -1, 0.0086]]
  },
  build({ gltf, car, lamps, root, wheels }) {
    const WZ = [1.186, -1.313], WY = 0.3365, WX = [0.7085, 0.7434], MS = car.P.geom.wheelbase / (WZ[0] - WZ[1]), out = { handwheel: null }, mats = new Map();
    const fix = m => { if (mats.has(m)) return mats.get(m); let r; const n = m.name.replace('Miura', '');
      if (n === 'GlassMtl1') r = new THREE.MeshStandardMaterial({ color: 0x5f6a6c, transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
      else if (n === 'OEMPaint1') { r = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.86, 0.72, 0.28), map: m.map, roughness: 0.45, metalness: 0.0, envMapIntensity: 0.7, clearcoat: 0.8, clearcoatRoughness: 0.05, side: THREE.DoubleSide }); }
      else { r = new THREE.MeshStandardMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(r, m); r.defines = { STANDARD: '' }; if (r.transparent) { r.transparent = false; r.alphaTest = 0.4; r.depthWrite = true; } if (n === 'Wheel2A1') { r.metalness = 0.55; r.envMapIntensity = 0.8; } }
      r.name = m.name; mats.set(m, r); return r; };
    const body = new THREE.Group(); root.add(body); body.scale.setScalar(MS); body.position.set(0, car.hub0[0][2] - WY * MS, -WZ[0] * MS); body.add(lamps.root); out.body = body;
    const pods = [1, -1].map(s => { const g = new THREE.Group(); g.position.set(s * HINGE[0], HINGE[1], HINGE[2]); body.add(g); return g; }), toPod = (g, m, s) => { g.translate(-s * HINGE[0], -HINGE[1], -HINGE[2]); return mesh(g, m, pods[s > 0 ? 0 : 1]); };
    const lens = (zone, colour, opacity) => { const z = lamps.zones[zone], m = new THREE.MeshStandardMaterial({ color: colour, transparent: true, opacity, roughness: 0.1, metalness: 0, depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color(...z.c), emissiveIntensity: 0 }); z.mats.push(m); return m; };
    const hub = new V3(0.382, 0.681, 0.139), column = new THREE.Group(); column.position.copy(hub); body.add(column);
    const S = new THREE.Matrix4().makeScale(100, 100, 100), list = []; gltf.scene.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      const geo = o.geometry.clone().applyMatrix4(chain(o).premultiply(S)), n = o.material.name; geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new V3()), s = c.x > 0 ? 1 : -1, k = s > 0 ? 'L' : 'R', mat = () => fix(o.material);
      if (/Wheel2A|Caliper/.test(n)) { const i = (c.z > 0 ? 0 : 2) + (s > 0 ? 0 : 1); geo.translate(-s * WX[i >> 1], -WY - (i > 1 ? 0.0016 : 0), -WZ[i >> 1]); geo.scale(MS, MS, MS); mesh(geo, mat(), /Caliper/.test(n) ? wheels[i].g : wheels[i].spin); continue; }
      if (n === 'Light_glass') {
        if (c.z > 1.7 && c.y > 0.5) { const m = lens('head' + k, 0xdfe6e6, 0.42); m.emissiveIntensity = 0; toPod(geo, m, s); }
        else if (c.z > 1.7) body.add(new THREE.Mesh(geo, lens('park' + k, 0xe8ecec, 0.3)));
        else if (Math.abs(c.x) > 0.2) body.add(new THREE.Mesh(geo, lens('rev' + k, 0xe8ecec, 0.3))); else body.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xdddddd, transparent: true, opacity: 0.4 })));
      } else if (/GlassAmber|GlassRed/.test(n)) {
        const red = /Red/.test(n), col = red ? 0xa00602 : 0xd06a0a;
        for (const q of [1, -1]) { const Q = q > 0 ? 'L' : 'R', on = x => x * q > 0;
          if (red) { body.add(new THREE.Mesh(split(geo, (x, a, y) => on(x) && y > 0.5), lens('tail' + Q, col, 0.6))); mesh(split(geo, (x, a, y) => on(x) && y <= 0.5), new THREE.MeshStandardMaterial({ color: 0x8c0503, roughness: 0.25 }), body); }
          else { body.add(new THREE.Mesh(split(geo, (x, a, y, z) => on(x) && z < 0), lens('turn' + Q, col, 0.55))); body.add(new THREE.Mesh(split(geo, (x, a, y, z) => on(x) && z > 0 && Math.abs(x) < 0.75), lens('front' + Q, col, 0.55))); body.add(new THREE.Mesh(split(geo, (x, a, y, z) => on(x) && z > 0 && Math.abs(x) >= 0.75), lens('side' + Q, col, 0.7))); } }
      } else if (/Body0CLight1/.test(n)) { // lamp bodies and reflectors: cut into compartments, headlamps go on their hinges
        const base = mat(); base.emissive = new THREE.Color(0); base.emissiveMap = null; const rest = [];
        const zoneOf = (x, y, z) => { const X = Math.abs(x); if (z > 1.6 && y > 0.48 && X < 0.76) return 'pod'; if (z < -2 && y > 0.5) return X > 0.612 ? 'turn' : X > 0.506 ? 'tail' : 'rev'; if (z > 1.8 && y < 0.45) return X > 0.55 ? 'front' : 'park'; return ''; };
        for (const q of [1, -1]) for (const zn of ['pod', 'turn', 'tail', 'rev', 'front', 'park']) { const g = split(geo, (x, a, y, z) => x * q > 0 && zoneOf(x, y, z) === zn); if (!g.index.count) continue;
          if (zn === 'pod') toPod(g, base, q); else { const z = lamps.zones[zn + (q > 0 ? 'L' : 'R')], m = base.clone(); m.emissive = new THREE.Color(...z.c); m.emissiveMap = m.map; m.emissiveIntensity = 0; z.mats.push(m); mesh(g, m, body); } }
        mesh(split(geo, (x, a, y, z) => !zoneOf(x, y, z)), base, body);
      } else if (/Interior|Badge/.test(n) && geo.boundingBox.min.z < 0.3 && geo.boundingBox.max.z > 0) { // pick out the steering wheel
        const { f, box } = islands(geo), own = new Set(); for (const b in box) { const q = box[b].getCenter(new V3()), z = box[b].getSize(new V3()); if (Math.hypot(q.x - hub.x, q.y - hub.y) < 0.09 && q.z > 0.02 && q.z < 0.235 && z.x < 0.42 && z.z < 0.26) own.add(+b); }
        const m = mat(); if (/InteriorA1/.test(n)) { m.emissive = new THREE.Color(0.8, 0.95, 0.85); lamps.dash.push([m, 0.55, 0.35]); }
        if (own.size) { const sw = split(geo, (x, a) => own.has(f(a))); sw.translate(-hub.x, -hub.y, -hub.z); const w = mesh(sw, m, column); if (!out.axis || /InteriorA1/.test(n)) out.axis = columnAxis(sw); w.userData.own = own.size; mesh(split(geo, (x, a) => !own.has(f(a))), m, body); } else mesh(geo, m, body);
      } else mesh(geo, mat(), body);
    }
    out.handwheel = column;
    // Speedometer and rev counter: the needles in the model are painted on, so working faces are laid over them
    const face = (x, from, to, step, big, unit, zero) => { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d'); g.translate(256, 256); g.fillStyle = '#050606'; g.beginPath(); g.arc(0, 0, 256, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#f2f2ec'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let v = from; v <= to + 1e-6; v += step) { const a = (v - (from + to) / 2) / (to - from) * 236 * Math.PI / 180, main = Math.abs(v / big - Math.round(v / big)) < 1e-6, [sn, cs] = [Math.sin(a), -Math.cos(a)]; g.lineWidth = main ? 9 : 4; g.beginPath(); g.moveTo(sn * 232, cs * 232); g.lineTo(sn * (main ? 190 : 208), cs * (main ? 190 : 208)); g.stroke(); if (main) { g.font = '700 44px Arial,sans-serif'; g.fillText(String(v), sn * 150, cs * 150); } }
      g.font = '600 26px Arial,sans-serif'; g.fillText(unit, 0, 96);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0.8, 0.95, 0.85), emissiveIntensity: 0, roughness: 0.8 }); lamps.dash.push([m, 0.45, 0.45]);
      const h = new THREE.Group(); h.position.set(x, 0.685, 0.3545); h.rotation.set(0.041, Math.PI, 0); body.add(h); h.add(new THREE.Mesh(new THREE.CircleGeometry(0.0565, 48), m));
      const nm = new THREE.MeshStandardMaterial({ color: 0xf4efe6, emissive: 0xffe9d0, emissiveIntensity: 0, roughness: 0.6 }); lamps.dash.push([nm, 0.35, 0.55]); const nd = new THREE.Group(); nd.position.z = 0.0022; const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.0022, 0.052), nm); bar.position.y = 0.019; nd.add(bar); const cap = new THREE.Mesh(new THREE.CircleGeometry(0.0062, 20), new THREE.MeshStandardMaterial({ color: 0x3a3c3c, roughness: 0.5 })); cap.position.z = 0.0006; nd.add(cap); h.add(nd);
      return v => { nd.rotation.z = -(Math.min(to * 1.02, Math.max(zero, v)) - (from + to) / 2) / (to - from) * 236 * Math.PI / 180; }; };
    const speed = face(0.5008, 40, 320, 10, 40, 'km/h', 36), revs = face(0.2629, 0, 100, 2.5, 10, 'giri/min x 100', 0), N = new V3(0, -0.041, -1).normalize();
    // warning lamps: row under the small gauges (main beam is orange, as on the car) and the indicator repeater in the speedometer
    lamps.tells.high = dot(body, new V3(0.0423, 0.5664, 0.3595), N, 0xff8a10, 0.0045); lamps.tells.gen = dot(body, new V3(0.0, 0.5664, 0.3595), N, 0xff1a08, 0.0045); lamps.tells.turn = dot(body, new V3(0.5008, 0.655, 0.351), N, 0x18d060, 0.0035); lamps.tells.oil = dot(body, new V3(-0.0423, 0.5664, 0.3595), N, 0xff1a08, 0.0045);
    out.update = (car, lights) => { speed(Math.abs(car.speed) * 3.6); revs(car.rpm / 100); const a = lights.raised * (lights.L.raiseAngle || 0) / 57.3; for (const p of pods) p.rotation.x = a; };
    return out;
  }
};
export const CARS = { beetle, miura };
