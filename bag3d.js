// EasySeal Endobag · interactive 3D model (three.js). Units: centimetres.
import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const W = 5, H = 10;           // Small: 5 x 10 cm
const U = 120, V = 70;         // mesh resolution
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// cross-section of the bag at height v (0 bottom seam .. 1 mouth), for a mix of states
function section(v, s) {
  // flat (as packed): thin pillow; open: cup with wide mouth; closed: pillow body, gathered neck
  const aF = W / 2, bF = 0.22 * Math.sqrt(Math.sin(Math.PI * Math.min(v, 0.97))) + 0.02;
  const aO = W / 2 * (0.94 + 0.06 * v), bO = 1.9 * Math.pow(smooth(v * 1.05), 0.75) + 0.02;
  const neck = smooth((v - 0.72) / 0.28);
  const aC = W / 2 * (1 - 0.86 * neck) * (1 + 0.05 * Math.sin(Math.PI * v)), bC = (0.85 * Math.sin(Math.PI * Math.min(v / 0.85, 1)) + 0.05) * (1 - 0.55 * neck) + 0.28 * neck;
  return {
    a: aF * s.flat + aO * s.open + aC * s.closed,
    b: bF * s.flat + bO * s.open + bC * s.closed,
    wr: neck * s.closed // wrinkle strength
  };
}

function cordTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#efe9dd'; g.fillRect(0, 0, 256, 64);
  for (let i = -64; i < 320; i += 16) {
    g.strokeStyle = 'rgba(160,145,120,.55)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 40, 64); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(i + 6, 0); g.lineTo(i + 46, 64); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelSprite(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(31,42,55,.92)'; g.beginPath(); g.roundRect(8, 16, 240, 64, 32); g.fill();
  g.fillStyle = '#fff'; g.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(2.4, 0.9, 1); sp.renderOrder = 10; return sp;
}

export function createBagViewer(el, opts = {}) {
  const bg = opts.background ?? 0xE6DFD3;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!opts.capture });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  el.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block'; renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
  camera.position.set(7, 17, 21);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(1.2, 4.4, 0.8); controls.enableDamping = true; controls.minDistance = 8; controls.maxDistance = 60;
  controls.autoRotate = opts.autoRotate ?? true; controls.autoRotateSpeed = 1.4;

  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(6, 14, 10); scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 0.6));

  // soft floor shadow
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const sg = sc.getContext('2d'), gr = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(31,42,55,.28)'); gr.addColorStop(1, 'rgba(31,42,55,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(9, 4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.5, -1.15, 1); scene.add(shadow);

  const group = new THREE.Group(); scene.add(group);

  // bag film
  // clear film: see-through with bright reflections (works on every phone, no heavy transmission pass)
  const film = new THREE.MeshPhysicalMaterial({
    color: 0xdcebf7, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false,
    side: THREE.DoubleSide, specularIntensity: 1, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5
  });
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((U + 1) * (V + 1) * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const idx = [];
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  geo.setIndex(idx);
  const bag = new THREE.Mesh(geo, film); group.add(bag);

  // crisp seams: two sides + bottom
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x8fb3cc, transparent: true, opacity: 1 });
  const seamGeo = new THREE.BufferGeometry(); seamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 12 + 6), 3));
  const seams = new THREE.LineSegments(seamGeo, edgeMat); group.add(seams);

  // hem, cord, knot, tail
  const hemMat = new THREE.MeshPhysicalMaterial({ color: 0xe4f0f9, roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false, clearcoat: 1, envMapIntensity: 2.2 });
  const tex = cordTexture();
  const cordMat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.6, roughness: 0.95, color: 0xffffff });
  let hem, cordRing, knot, tail, ends;
  const cordCache = {};
  function cordFor(rep) {
    if (!cordCache[rep]) { const m = cordMat.clone(); m.map = tex.clone(); m.map.needsUpdate = true; m.map.repeat.set(rep, 1); m.bumpMap = m.map; cordCache[rep] = m; }
    return cordCache[rep];
  }
  const dispose = m => { if (m) { group.remove(m); m.geometry?.dispose(); m.traverse?.(o => o !== m && o.geometry?.dispose()); } };

  function ellipseCurve(a, b, y) {
    const pts = []; for (let i = 0; i < 64; i++) { const u = i / 64 * Math.PI * 2; pts.push(new THREE.Vector3(a * Math.cos(u), y, b * Math.sin(u))); }
    return new THREE.CatmullRomCurve3(pts, true);
  }
  function tube(curve, r, mat, seg = 160, rep = 1) {
    const t = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, 12, curve.closed), mat);
    if (mat.map) t.material = cordFor(rep);
    return t;
  }

  let state = { flat: 0, open: 1, closed: 0 }, target = { ...state };

  function build() {
    const p = geo.attributes.position.array;
    let k = 0;
    for (let j = 0; j <= V; j++) {
      const v = j / V, sct = section(v, state), y = v * H;
      for (let i = 0; i <= U; i++) {
        const u = i / U * Math.PI * 2;
        const wr = 1 + 0.16 * sct.wr * Math.sin(u * 14 + v * 3);
        p[k++] = sct.a * Math.cos(u) * wr; p[k++] = y; p[k++] = sct.b * Math.sin(u) * wr;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
    const sp = seamGeo.attributes.position.array; let m = 0;
    for (const side of [1, -1]) for (let j = 0; j < V; j++) {
      const s0 = section(j / V, state), s1 = section((j + 1) / V, state);
      sp.set([side * s0.a, j / V * H, 0, side * s1.a, (j + 1) / V * H, 0], m); m += 6;
    }
    const s0 = section(0, state); sp.set([-s0.a, 0, 0, s0.a, 0, 0], m);
    seamGeo.attributes.position.needsUpdate = true; seamGeo.setDrawRange(0, m / 3 + 2);

    const top = section(1, state), yH = H - 0.25;
    const ha = top.a + 0.02, hb = Math.max(top.b, 0.08) + 0.02;
    [hem, cordRing, knot, tail, ends].forEach(dispose);
    hem = tube(ellipseCurve(ha, hb, yH), 0.2, hemMat, 160); group.add(hem);
    cordRing = tube(ellipseCurve(ha, hb, yH), 0.1, cordMat, 160, 14); group.add(cordRing);

    // knot at the right-hand corner
    const kx = ha + 0.15, ky = yH;
    knot = new THREE.Group();
    [[0, 0, 0, 0.3], [0.22, 0.12, 0.08, 0.24], [0.08, -0.2, -0.06, 0.24], [0.3, -0.06, 0.12, 0.2]].forEach(([dx, dy, dz, r]) => {
      const s = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, 0.12, 10, 20), cordMat); s.position.set(kx + dx, ky + dy, dz); s.rotation.set(dx * 4, dy * 5, dz * 6); knot.add(s);
    });
    group.add(knot);
    // two short frayed ends hanging from the knot
    ends = new THREE.Group();
    [[-0.12, 0.08], [0.16, -0.08]].forEach(([dx, dz], i) => {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(kx + dx, ky - 0.1, dz), new THREE.Vector3(kx + dx * 2 - 0.1, ky - 1.2, dz * 2), new THREE.Vector3(kx + dx * 3 - 0.3, ky - 2.2 - i * 0.4, dz * 3)]);
      ends.add(tube(c, 0.09, cordMat, 30, 2));
      for (let f = 0; f < 3; f++) {
        const e = c.getPoint(1);
        const fc = new THREE.CatmullRomCurve3([e, e.clone().add(new THREE.Vector3((f - 1) * 0.18, -0.45, (f - 1) * 0.08))]);
        ends.add(new THREE.Mesh(new THREE.TubeGeometry(fc, 4, 0.035, 5), cordMat));
      }
    });
    group.add(ends);
    // long pull thread
    const fy = -1.1; // floor
    const tc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(kx + 0.2, ky + 0.1, 0), new THREE.Vector3(kx + 1.4, ky + 1.3, 0.5), new THREE.Vector3(kx + 2.6, ky + 0.4, 0.2),
      new THREE.Vector3(kx + 3.0, ky - 4, 0.8), new THREE.Vector3(kx + 2.6, fy + 0.4, 1.6), new THREE.Vector3(kx + 1.2, fy + 0.1, 3.2),
      new THREE.Vector3(kx - 1.8, fy + 0.1, 3.8), new THREE.Vector3(kx - 3.2, fy + 0.1, 2.2), new THREE.Vector3(kx - 1.4, fy + 0.1, 1.2),
      new THREE.Vector3(kx + 1.6, fy + 0.1, 2.0), new THREE.Vector3(kx + 4.2, fy + 0.1, 3.4)
    ]);
    tail = tube(tc, 0.1, cordMat, 300, 36); group.add(tail);
  }
  group.position.x = 0;

  // dimension labels
  const dims = new THREE.Group();
  const dl = new THREE.LineBasicMaterial({ color: 0x0D6E74 });
  const line = (a, b) => { const g = new THREE.BufferGeometry().setFromPoints([a, b]); return new THREE.Line(g, dl); };
  dims.add(line(new THREE.Vector3(-W / 2, -0.7, 0), new THREE.Vector3(W / 2, -0.7, 0)));
  dims.add(line(new THREE.Vector3(-W / 2 - 0.8, 0, 0), new THREE.Vector3(-W / 2 - 0.8, H, 0)));
  const lw = labelSprite('5 cm'); lw.position.set(0, -1.5, 0); dims.add(lw);
  const lh = labelSprite('10 cm'); lh.position.set(-W / 2 - 2.2, H / 2, 0); dims.add(lh);
  dims.visible = opts.dims ?? true; group.add(dims);

  function resize() {
    const w = el.clientWidth || 300, h = el.clientHeight || 300;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 50 : w / h < 1.2 ? 40 : 32; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(el); resize();

  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) controls.autoRotate = false;
  let last = performance.now(), dirty = true;
  build();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    let moving = false;
    for (const key of ['flat', 'open', 'closed']) {
      const d = target[key] - state[key];
      if (Math.abs(d) > 0.002) { state[key] += d * Math.min(1, dt * (reduce ? 60 : 4)); moving = true; } else state[key] = target[key];
    }
    if (moving || dirty) { build(); dirty = false; }
    controls.update(); renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    setState(name) { target = { flat: 0, open: 0, closed: 0 }; target[name] = 1; },
    setAutoRotate(on) { controls.autoRotate = on && !reduce; },
    setDims(on) { dims.visible = on; },
    reset() { camera.position.set(7, 17, 21); controls.target.set(1.2, 4.4, 0.8); controls.update(); },
    renderer, camera, controls
  };
}
