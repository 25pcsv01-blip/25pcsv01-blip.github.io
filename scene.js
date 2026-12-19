// 3D world for the site: the studies-as-a-motion-plan figure, built in Three.js.
// If WebGL or the CDN is unavailable, the page stays as the flat 2D version.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = document.querySelector('.site-nav [aria-current="page"]')?.getAttribute('href') || '';

const canvas = document.createElement('canvas');
canvas.id = 'world';
canvas.setAttribute('aria-hidden', 'true');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
document.body.prepend(canvas);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
root.classList.add('has3d');

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 18, 46);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

// Same coordinates as the 960x460 SVG figure, mapped onto the ground plane.
const at = (x, y, h = 0) => new THREE.Vector3((x - 480) / 50, h, (y - 230) / 50);

// ---------- materials (colours are filled in by applyTheme) ----------
const mat = {
  floor: new THREE.MeshStandardMaterial({ roughness: 0.95, transparent: true, opacity: 0.55 }),
  block: new THREE.MeshPhysicalMaterial({ roughness: 0.25, metalness: 0.15, clearcoat: 1 }),
  edge: new THREE.LineBasicMaterial(),
  tree: new THREE.LineBasicMaterial({ transparent: true }),
  path: new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 }),
  gold: new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.85 }),
  body: new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0.6, clearcoat: 1 }),
  fov: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  beam: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
  dust: new THREE.PointsMaterial({ size: 0.055, transparent: true, opacity: 0.8, depthWrite: false }),
};

const hemi = new THREE.HemisphereLight(0xffffff, 0x445066, 1.5);
const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
sun.position.set(-6, 12, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 9, bottom: -9 });
const rim = new THREE.PointLight(0xc9a85c, 30, 20);
rim.position.set(8, 4, -4);
scene.add(hemi, sun, rim);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), mat.floor);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.02;
floor.receiveShadow = true;
scene.add(floor);
let grid;

// ---------- obstacles ----------
const polys = [
  [[170,150],[285,120],[310,215],[205,250]],
  [[330,300],[450,285],[465,390],[345,400]],
  [[430,60],[530,75],[515,205],[420,190]],
  [[610,215],[720,185],[755,280],[650,320]],
  [[760,40],[830,70],[790,140],[725,110]],
];
polys.forEach((poly, i) => {
  const shape = new THREE.Shape(poly.map(([x, y]) => { const p = at(x, y); return new THREE.Vector2(p.x, -p.z); }));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.8 + (i % 3) * 0.45, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  const block = new THREE.Mesh(geo, mat.block);
  block.castShadow = block.receiveShadow = true;
  block.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), mat.edge));
  scene.add(block);
});

// ---------- RRT exploration tree (seeded, so it looks the same every visit) ----------
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const blocked = (x, y) => polys.some(poly => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
});
const nodes = [[80, 350]];
const treePoints = [];
for (let tries = 0; nodes.length < 650 && tries < 6000; tries++) {
  const tx = 20 + rand() * 920, ty = 15 + rand() * 430;
  let near = nodes[0], best = Infinity;
  for (const n of nodes) {
    const d = (n[0] - tx) ** 2 + (n[1] - ty) ** 2;
    if (d < best) { best = d; near = n; }
  }
  const step = Math.min(1, 24 / Math.sqrt(best));
  const x = near[0] + (tx - near[0]) * step, y = near[1] + (ty - near[1]) * step;
  if (blocked(x, y) || blocked((x + near[0]) / 2, (y + near[1]) / 2)) continue;
  nodes.push([x, y]);
  treePoints.push(at(near[0], near[1], 0.03), at(x, y, 0.03));
}
const tree = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(treePoints), mat.tree);
scene.add(tree);

// ---------- path: solid = ground covered, dashed = still to go ----------
const curveOf = pts => new THREE.CatmullRomCurve3(pts.map(([x, y]) => at(x, y, 0.2)), false, 'centripetal');
const done = curveOf([[80,350],[207,309],[334,268],[412,258],[540,265],[575,218],[637,172],[684,155]]);
const todo = curveOf([[684,155],[742,160],[791,176],[852,155],[890,100]]);
const doneMesh = new THREE.Mesh(new THREE.TubeGeometry(done, 260, 0.085, 10), mat.path);
doneMesh.castShadow = true;
scene.add(doneMesh);
const dashGeo = new THREE.SphereGeometry(0.065, 12, 8);
for (let i = 1; i < 22; i++) {
  const dot = new THREE.Mesh(dashGeo, mat.gold);
  dot.position.copy(todo.getPointAt(i / 22));
  scene.add(dot);
}

// ---------- waypoints and goal ----------
const labels = [];
const sprites = [];
function label(title, sub, pos) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 192;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.scale.set(2.5, 0.94, 1);
  sprite.position.copy(pos);
  sprite.renderOrder = 10;
  scene.add(sprite);
  sprites.push(sprite);
  labels.push((ink, muted, halo) => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 192);
    g.textAlign = 'center';
    g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = halo;
    g.font = '600 76px "Cormorant Garamond", Georgia, serif';
    g.strokeText(title, 256, 90); g.fillStyle = ink; g.fillText(title, 256, 90);
    g.font = 'italic 46px "Cormorant Garamond", Georgia, serif';
    g.strokeText(sub, 256, 148); g.fillStyle = muted; g.fillText(sub, 256, 148);
    texture.needsUpdate = true;
  });
}
function pillar(x, y) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.22, 32), mat.gold);
  base.position.y = 0.11;
  base.castShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 10, 48), mat.gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.3;
  g.add(base, ring);
  g.position.copy(at(x, y));
  scene.add(g);
  return ring;
}
const rings = [pillar(80, 350), pillar(540, 265)];
label('B.Tech', 'completed', at(80, 350, 1.3));
label('M.Tech', 'completed', at(540, 265, 1.3));
label('Doctorate', 'in progress', at(890, 100, 2.5));

const goal = new THREE.Group();
const gyro = [0, 1, 2].map(i => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.62 - i * 0.13, 0.035, 12, 64), mat.gold);
  goal.add(r);
  return r;
});
const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.19), mat.gold);
goal.add(gem);
goal.position.copy(at(890, 100, 1));
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 9, 32, 1, true), mat.beam);
beam.position.copy(at(890, 100, 4.5));
scene.add(goal, beam);

// ---------- robot with a camera and its field of view ----------
const robot = new THREE.Group();
const part = (geo, material, x, y, z) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  robot.add(m);
  return m;
};
part(new THREE.BoxGeometry(0.46, 0.2, 0.62), mat.body, 0, 0.26, 0);
const wheelGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 20).rotateZ(Math.PI / 2);
const wheels = [[-0.28, -0.2], [0.28, -0.2], [-0.28, 0.2], [0.28, 0.2]]
  .map(([x, z]) => part(wheelGeo, mat.gold, x, 0.13, z));
part(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10), mat.gold, 0, 0.5, 0.05);
part(new THREE.BoxGeometry(0.26, 0.17, 0.17), mat.body, 0, 0.72, 0.08);
part(new THREE.SphereGeometry(0.06, 16, 12), mat.gold, 0, 0.72, 0.18);
const fov = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2, 4, 1, true).rotateY(Math.PI / 4).rotateX(-Math.PI / 2), mat.fov);
fov.position.set(0, 0.66, 1.18);
robot.add(fov);
scene.add(robot);

// ---------- drifting point cloud ----------
const dustPos = new Float32Array(900 * 3);
for (let i = 0; i < 900; i++) dustPos.set([(rand() - 0.5) * 34, rand() * 11, (rand() - 0.5) * 24], i * 3);
const dust = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3)), mat.dust);
scene.add(dust);

// ---------- theme ----------
function applyTheme() {
  const css = getComputedStyle(root);
  const v = name => css.getPropertyValue(name).trim();
  const bg = new THREE.Color(v('--bg'));
  const dark = bg.getHSL({}).l < 0.5;
  scene.fog.color.copy(bg);
  mat.floor.color.set(v('--surface'));
  mat.block.color.set(dark ? '#24365c' : '#e4dcc8');
  mat.edge.color.set(v('--gold'));
  mat.tree.color.set(v('--gold'));
  mat.tree.opacity = dark ? 0.45 : 0.5;
  mat.path.color.set(v('--path'));
  mat.path.emissive.set(dark ? '#33508f' : '#000000');
  mat.gold.color.set(v('--gold'));
  mat.gold.emissive.set(dark ? '#3a2c0c' : '#000000');
  mat.body.color.set(dark ? '#8fa6d8' : '#1b2c52');
  mat.fov.color.set(v('--path'));
  mat.beam.color.set(v('--gold'));
  mat.dust.color.set(v('--gold'));
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  grid = new THREE.GridHelper(48, 48, v('--line'), v('--line'));
  grid.material.transparent = true;
  grid.material.opacity = dark ? 0.6 : 0.8;
  scene.add(grid);
  labels.forEach(draw => draw(v('--ink'), v('--muted'), v('--bg')));
  render();
}

// ---------- camera: each page section has its own viewpoint ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const views = {
  hero:     { pos: V(-5, 9.5, 15),    look: V(0, 2.6, -1.5) },
  overview: { pos: V(0, 12.5, 10.5),  look: V(0, 0, 0.4) },
  follow:   { pos: V(-2.5, 4.2, 7),   look: V(2.4, 0.4, -0.8) },
  goal:     { pos: V(4.5, 5, 5.5),    look: V(7.2, 1.2, -2.4) },
};
let stops = [];
function layout() {
  const mid = el => el.getBoundingClientRect().top + scrollY + el.offsetHeight / 2 - innerHeight / 2;
  const max = Math.max(1, root.scrollHeight - innerHeight);
  const plot = document.querySelector('.plot');
  if (plot) {
    stops = [[0, views.hero], [mid(plot), views.overview],
             [mid(document.querySelector('section')), views.follow], [max, views.goal]];
  } else if (page.startsWith('about')) {
    stops = [[0, views.hero], [max * 0.5, views.follow], [max, views.overview]];
  } else {
    stops = [[0, views.goal], [max, views.hero]];
  }
  stops.forEach((s, i) => { s[0] = Math.min(max, Math.max(i ? stops[i - 1][0] + 1 : 0, s[0])); });
}
const want = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
const look = views.hero.look.clone();
function aim() {
  let i = 0;
  while (i < stops.length - 2 && scrollY > stops[i + 1][0]) i++;
  const [a, from] = stops[i], [b, to] = stops[i + 1] || stops[i];
  const t = THREE.MathUtils.smoothstep(scrollY, a, Math.max(b, a + 1));
  want.pos.lerpVectors(from.pos, to.pos, t);
  want.look.lerpVectors(from.look, to.look, t);
  // Pull back on narrow screens. The overview has to fit the whole plan (about 22 units wide).
  const near = THREE.MathUtils.clamp(1.35 / camera.aspect, 1, 2.1);
  const fit = view => {
    if (view !== views.overview) return near;
    const halfWidth = view.pos.distanceTo(view.look) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    return Math.max(1, 11 / halfWidth);
  };
  const back = THREE.MathUtils.lerp(fit(from), fit(to), t);
  want.pos.sub(want.look).multiplyScalar(back).add(want.look);
  // Keep fog and labels in step with the camera distance.
  scene.fog.near = 18 * back;
  scene.fog.far = 46 * back;
  sprites.forEach(s => s.scale.set(2.5, 0.94, 1).multiplyScalar(Math.sqrt(back)));
}

const mouse = { x: 0, y: 0 };
addEventListener('pointermove', e => {
  mouse.x = e.clientX / innerWidth - 0.5;
  mouse.y = e.clientY / innerHeight - 0.5;
});

// ---------- animation ----------
let travelled = reduced ? 1 : 0;
const clock = new THREE.Clock();
function placeRobot() {
  const u = THREE.MathUtils.clamp(travelled, 0, 1);
  const p = done.getPointAt(u), dir = done.getTangentAt(u);
  robot.position.set(p.x, 0.02, p.z);
  robot.rotation.y = Math.atan2(dir.x, dir.z);
}
function render() {
  if (stops.length) renderer.render(scene, camera);
}
function step() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  aim();
  want.pos.x += mouse.x * 1.6;
  want.pos.y -= mouse.y * 1.1;
  const k = 1 - Math.exp(-dt * 3.5);
  camera.position.lerp(want.pos, k);
  look.lerp(want.look, k);
  camera.lookAt(look);

  tree.geometry.setDrawRange(0, Math.floor(Math.min(1, t / 3.5) * treePoints.length / 2) * 2);
  // The robot drives the covered path, then stays at the current position.
  const before = travelled;
  travelled = Math.min(1, travelled + dt * 0.16);
  wheels.forEach(w => { w.rotation.x += (travelled - before) * 60; });
  placeRobot();
  fov.rotation.y = Math.sin(t * 0.9) * 0.22;
  gyro[0].rotation.x = t * 0.9;
  gyro[1].rotation.y = t * 1.2;
  gyro[2].rotation.x = gyro[2].rotation.y = t * 0.7;
  gem.rotation.y = t * 1.5;
  rings.forEach((r, i) => r.scale.setScalar(1 + Math.sin(t * 2 + i * 2) * 0.09));
  dust.rotation.y = t * 0.018;
  render();
}
// Without motion: jump straight to the viewpoint and draw one frame.
function still() {
  aim();
  camera.position.copy(want.pos);
  camera.lookAt(want.look);
  placeRobot();
  render();
}

function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  layout();
  if (reduced) still(); else render();
}
addEventListener('resize', resize);
new ResizeObserver(() => layout()).observe(document.body);

resize();
aim();
camera.position.copy(want.pos);
look.copy(want.look);
camera.lookAt(look);
applyTheme();
document.fonts?.ready.then(applyTheme);
new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

if (reduced) {
  still();
  addEventListener('scroll', still, { passive: true });
} else {
  renderer.setAnimationLoop(step);
}

// ---------- cards tilt toward the pointer ----------
if (!reduced && matchMedia('(pointer: fine)').matches) {
  document.querySelectorAll('.honour, .focus li, .stack li').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(700px) rotateX(${-y * 9}deg) rotateY(${x * 11}deg) translateZ(14px)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });
}
