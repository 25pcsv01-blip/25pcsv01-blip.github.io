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
const blocks = [];
polys.forEach((poly, i) => {
  const shape = new THREE.Shape(poly.map(([x, y]) => { const p = at(x, y); return new THREE.Vector2(p.x, -p.z); }));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.8 + (i % 3) * 0.45, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  const block = new THREE.Mesh(geo, mat.block);
  block.castShadow = block.receiveShadow = true;
  block.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), mat.edge));
  blocks.push(block);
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
    g.strokeText(title, 256, 90, 496); g.fillStyle = ink; g.fillText(title, 256, 90, 496);
    g.font = 'italic 46px "Cormorant Garamond", Georgia, serif';
    g.strokeText(sub, 256, 148, 496); g.fillStyle = muted; g.fillText(sub, 256, 148, 496);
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

// ---------- 3D scenery: solid models that tell the story ----------
const models = new THREE.Group();
scene.add(models);
const swatch = [];   // [material, light colour, dark colour]
function paint(light, dark, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.15, flatShading: true, ...extra });
  swatch.push([m, light, dark]);
  return m;
}
const stone = paint('#f1e9d6', '#5a6f9e'), roof = paint('#b4553f', '#c96a55'), wood = paint('#7a5a3a', '#8b6c4c');
const leaf = paint('#4f8a5b', '#2f7a68'), steel = paint('#3c4a6b', '#9fb3dd', { metalness: 0.7, roughness: 0.3 });
const accent = paint('#d9822b', '#ffb050', { metalness: 0.4 }), glass = paint('#3f8fc4', '#6fd0ff', { emissive: '#0b2a3d' });
function add(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (parent, w, h, d, material, x, y, z) => add(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z);
const tube = (parent, r1, r2, h, material, x, y, z, n = 16) => add(parent, new THREE.CylinderGeometry(r1, r2, h, n), material, x, y, z);
function place(x, y, scale = 1, turn = 0) {
  const g = new THREE.Group();
  g.position.copy(at(x, y));
  g.scale.setScalar(scale);
  g.rotation.y = turn;
  models.add(g);
  return g;
}

// A columned institute building at each stage of study.
function institute(g, columns, floors) {
  const w = columns * 0.34 + 0.3;
  box(g, w + 0.3, 0.12, 1.3, stone, 0, 0.06, 0);
  box(g, w + 0.1, 0.12, 1.15, stone, 0, 0.18, 0);
  for (let f = 0; f < floors; f++) {
    const y = 0.24 + f * 0.72;
    box(g, w - 0.25, 0.6, 0.6, stone, 0, y + 0.3, -0.15);
    for (let i = 0; i < columns; i++) {
      const x = (i - (columns - 1) / 2) * 0.34;
      tube(g, 0.055, 0.07, 0.6, stone, x, y + 0.3, 0.38, 12);
      box(g, 0.14, 0.24, 0.02, glass, x + 0.17, y + 0.3, 0.16);
    }
    box(g, w, 0.12, 1.05, stone, 0, y + 0.66, 0);
  }
  const top = 0.24 + floors * 0.72;
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.08, 0), new THREE.Vector2(w / 2 + 0.08, 0), new THREE.Vector2(0, 0.5)]);
  add(g, new THREE.ExtrudeGeometry(gable, { depth: 1.1, bevelEnabled: false }), roof, 0, top, -0.55);
  return top + 0.5;
}
institute(place(40, 250, 1, 0.3), 4, 1);
institute(place(590, 40, 1, -0.1), 5, 1);
const spire = place(900, 215, 1, -0.45);
const spireTop = institute(spire, 4, 2);
tube(spire, 0.03, 0.03, 0.8, steel, 0, spireTop + 0.3, 0);
const beacon = add(spire, new THREE.OctahedronGeometry(0.17), accent, 0, spireTop + 0.8, 0);

// Graduation cap above the goal.
const cap = place(890, 100, 1.15, 0.6);
tube(cap, 0.32, 0.36, 0.3, steel, 0, 2.55, 0, 24);
box(cap, 1.15, 0.07, 1.15, steel, 0, 2.74, 0);
tube(cap, 0.018, 0.018, 0.55, accent, 0.55, 2.5, 0.2);
add(cap, new THREE.ConeGeometry(0.08, 0.2, 10), accent, 0.55, 2.16, 0.2);

// Jointed robot arm holding a part.
const arm = place(285, 55, 1.15, 0.5);
tube(arm, 0.5, 0.6, 0.28, steel, 0, 0.14, 0, 32);
let joint = arm;
const joints = [];
[[1.3, -0.45], [1.1, 1.15], [0.6, 1.0]].forEach(([len, bend]) => {
  add(joint, new THREE.SphereGeometry(0.2, 20, 14), accent, 0, joint === arm ? 0.35 : joint.userData.len, 0);
  const next = new THREE.Group();
  next.position.y = joint === arm ? 0.35 : joint.userData.len;
  next.rotation.z = bend;
  next.userData.len = len;
  next.userData.bend = bend;
  joints.push(next);
  box(next, 0.22, len, 0.22, stone, 0, len / 2, 0);
  joint.add(next);
  joint = next;
});
[-0.14, 0.14].forEach(x => box(joint, 0.07, 0.32, 0.12, steel, x, 0.75, 0));
add(joint, new THREE.IcosahedronGeometry(0.15), glass, 0, 0.95, 0);

// Camera rigs on tripods looking at the plan, with their view frustums.
const lines = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
swatch.push([lines, '#2a5ea8', '#7fd4ff']);
const heads = [], scans = [], trees = [], rotors = [];
[[30, 90], [480, -20], [900, 450]].forEach(([x, y]) => {
  const rig = place(x, y);
  [0, 1, 2].forEach(i => {
    const a = i * Math.PI * 2 / 3;
    const leg = tube(rig, 0.025, 0.04, 1.6, wood, Math.cos(a) * 0.25, 0.74, Math.sin(a) * 0.25, 8);
    leg.rotation.set(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32);
  });
  const head = new THREE.Group();
  head.position.y = 1.62;
  rig.add(head);
  box(head, 0.5, 0.34, 0.4, steel, 0, 0, 0);
  tube(head, 0.12, 0.14, 0.2, glass, 0, 0, 0.3).rotation.x = Math.PI / 2;
  const corners = [[-0.9, 0.6], [0.9, 0.6], [0.9, -0.6], [-0.9, -0.6]].map(([a, b]) => new THREE.Vector3(a, b, 2.2));
  const tip = new THREE.Vector3(0, 0, 0.4);
  const pts = corners.flatMap((c, i) => [tip, c, c, corners[(i + 1) % 4]]);
  head.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lines));
  head.lookAt(new THREE.Vector3(0, 0.3, 0));
  heads.push(head);
});

// Scanned objects as dense coloured point clouds, each in a detection box.
function scan(g, geo, h) {
  scans.push(g);
  const src = geo.toNonIndexed().attributes.position;
  const pos = [], col = [], c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  for (let n = 0; n < 4200; n++) {
    const i = Math.floor(rand() * src.count / 3) * 3;
    a.fromBufferAttribute(src, i); b.fromBufferAttribute(src, i + 1); d.fromBufferAttribute(src, i + 2);
    let p = rand(), q = rand();
    if (p + q > 1) { p = 1 - p; q = 1 - q; }
    a.addScaledVector(b.sub(a), p).addScaledVector(d.sub(a), q);
    pos.push(a.x, a.y + h, a.z);
    c.setHSL(THREE.MathUtils.clamp(0.55 + a.y * 0.3, 0, 1), 0.85, 0.52);
    col.push(c.r, c.g, c.b);
  }
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cloud.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.add(new THREE.Points(cloud, new THREE.PointsMaterial({ size: 0.045, vertexColors: true })));
  tube(g, 0.85, 0.95, 0.2, stone, 0, 0.1, 0, 32);
  cloud.computeBoundingBox();
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), lines));
  const frame = g.children[g.children.length - 1];
  cloud.boundingBox.getSize(frame.scale).addScalar(0.15);
  cloud.boundingBox.getCenter(frame.position);
}
scan(place(875, 385), new THREE.TorusKnotGeometry(0.55, 0.18, 120, 16), 1.15);
scan(place(120, 205), new THREE.SphereGeometry(0.65, 32, 20), 1.0);

// A quadrotor hovering over the plan.
const drone = place(640, 105, 1.1, 0.7);
box(drone, 0.4, 0.14, 0.4, steel, 0, 2.6, 0);
add(drone, new THREE.SphereGeometry(0.11, 16, 12), glass, 0, 2.47, 0.12);
[[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([x, z]) => {
  box(drone, 0.66, 0.05, 0.07, steel, x * 0.24, 2.62, z * 0.24).rotation.y = -x * z * Math.PI / 4;
  tube(drone, 0.06, 0.06, 0.14, accent, x * 0.47, 2.68, z * 0.47);
  add(drone, new THREE.TorusGeometry(0.28, 0.022, 8, 40), accent, x * 0.47, 2.76, z * 0.47).rotation.x = Math.PI / 2;
  rotors.push(box(drone, 0.52, 0.015, 0.05, accent, x * 0.47, 2.76, z * 0.47));
});

// Trees around the edges, for depth.
for (let i = 0; i < 70; i++) {
  const side = i % 3;
  const x = side === 0 ? -40 + rand() * 1040 : side === 1 ? -150 + rand() * 120 : 990 + rand() * 120;
  const y = side === 0 ? -110 + rand() * 90 : rand() * 480;
  const g = place(x, y, 0.7 + rand() * 0.8);
  tube(g, 0.07, 0.1, 0.4, wood, 0, 0.2, 0, 7);
  add(g, new THREE.ConeGeometry(0.45, 0.8, 7), leaf, 0, 0.75, 0);
  add(g, new THREE.ConeGeometry(0.34, 0.65, 7), leaf, 0, 1.15, 0);
  trees.push(g);
}

// Mountains around the plan: a potential-field landscape, flat where the robot drives.
const land = new THREE.PlaneGeometry(72, 52, 90, 66).rotateX(-Math.PI / 2);
const verts = land.attributes.position;
for (let i = 0; i < verts.count; i++) {
  const x = verts.getX(i), z = verts.getZ(i);
  const out = Math.hypot(Math.max(0, Math.abs(x) - 12.5), Math.max(0, -z - 7.5));
  const ridge = 1.3 + Math.sin(x * 0.55) * Math.cos(z * 0.45) + 0.6 * Math.sin(x * 1.3 + z * 0.9) + 0.3 * Math.sin(x * 2.7 - z * 2.1);
  verts.setY(i, Math.min(out, 6) * 0.55 * Math.max(0, ridge) - 0.08);
}
land.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(verts.count * 3), 3));
const hills = add(models, land, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));

// ---------- computer vision, spatial intelligence and world models ----------
const research = [];   // functions of time
const edgeLine = new THREE.LineBasicMaterial();
const boxLine = new THREE.LineBasicMaterial();
swatch.push([edgeLine, '#a07d34', '#d4b46c'], [boxLine, '#b4301f', '#ff8a6a']);
const frameOf = (parent, w, h, d, x, y, z, material = edgeLine) => {
  const f = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), material);
  f.position.set(x, y, z);
  parent.add(f);
  return f;
};
const wire = (parent, pts, material = edgeLine) =>
  parent.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), material));
const P3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Computer vision: a camera, the image it forms pixel by pixel, and what it detects.
const vision = place(215, 505, 0.95, 0.2);
box(vision, 0.8, 0.55, 0.6, steel, -1.7, 1.2, 0.9);
tube(vision, 0.2, 0.24, 0.35, glass, -1.7, 1.2, 0.45).rotation.x = Math.PI / 2;
tube(vision, 0.04, 0.06, 0.95, wood, -1.7, 0.47, 0.9);
const tones = [paint('#cfe3f2', '#1f3a66'), paint('#8fbcd9', '#2f5c8f'), paint('#7fae72', '#3f8f7a'), paint('#d9a441', '#ffb050'), paint('#b4553f', '#d9705a')];
// A tiny street picture: sky, a tree on the left, a car on the right.
const picture = ['0000000000', '0220000000', '2222000000', '0220004440', '0110044444', '1111111111'];
picture.forEach((row, r) => [...row].forEach((ch, c) => {
  box(vision, 0.27, 0.27, 0.08 + (+ch) * 0.03, tones[+ch], (c - 4.5) * 0.29, 2.05 - r * 0.29, -0.9);
}));
frameOf(vision, 1.2, 1.15, 0.35, -0.87, 1.33, -0.85, boxLine);
frameOf(vision, 1.5, 0.66, 0.35, 0.72, 0.92, -0.85, boxLine);
wire(vision, [[-1.45, 2.2], [1.45, 2.2], [1.45, 0.45], [-1.45, 0.45]].flatMap(([x, y]) => [P3(-1.7, 1.2, 0.45), P3(x, y, -0.9)]));
const scanBar = box(vision, 0.05, 1.8, 0.05, accent, 0, 1.33, -0.7);
research.push(t => { scanBar.position.x = Math.sin(t * 1.1) * 1.4; });
label('Computer vision', 'seeing', vision.position.clone().add(P3(0, 3.2, 0)));

// Spatial intelligence: a room rebuilt in 3D, with a box round each object and the relations between them.
const room = place(455, 515, 0.9, 0);
box(room, 3.4, 0.08, 2.4, stone, 0, 0.04, 0);
box(room, 3.4, 1.3, 0.07, stone, 0, 0.7, -1.2);
box(room, 0.07, 1.3, 2.4, stone, -1.7, 0.7, 0);
box(room, 0.9, 0.08, 0.6, wood, -0.6, 0.62, -0.2);
[[-1, -0.45], [-0.2, -0.45], [-1, 0.05], [-0.2, 0.05]].forEach(([x, z]) => box(room, 0.07, 0.56, 0.07, wood, x, 0.33, z));
const thing = add(room, new THREE.IcosahedronGeometry(0.18), accent, -0.6, 0.86, -0.2);
box(room, 0.5, 0.1, 0.5, leaf, 0.8, 0.45, 0.35);
box(room, 0.5, 0.6, 0.1, leaf, 0.8, 0.75, 0.58);
box(room, 0.4, 0.3, 0.4, leaf, 0.8, 0.23, 0.35);
box(room, 0.6, 1.0, 0.35, steel, 1.1, 0.58, -0.9);
const found = [[-0.6, 0.45, -0.2, 1.05, 0.75, 0.75], [-0.6, 0.93, -0.2, 0.45, 0.45, 0.45], [0.8, 0.57, 0.4, 0.65, 1, 0.65], [1.1, 0.58, -0.9, 0.75, 1.1, 0.5]];
const graph = found.map(([x, y, z, w, h, d], i) => {
  frameOf(room, w, h, d, x, y, z, boxLine);
  const node = P3(x, 2 + (i % 2) * 0.45, z);
  wire(room, [P3(x, y + h / 2, z), node]);
  add(room, new THREE.SphereGeometry(0.11, 14, 10), accent, node.x, node.y, node.z);
  return node;
});
const relations = [[0, 1], [0, 2], [2, 3], [1, 3], [0, 3]];
wire(room, relations.flatMap(([a, b]) => [graph[a], graph[b]]));
const sensed = relations.map(() => add(room, new THREE.SphereGeometry(0.055, 8, 6), glass));
research.push(t => {
  sensed.forEach((s, i) => s.position.copy(graph[relations[i][0]]).lerp(graph[relations[i][1]], (t * 0.5 + i * 0.2) % 1));
  thing.rotation.y = t;
});
label('Spatial intelligence', '3D understanding', room.position.clone().add(P3(0, 3.5, 0)));

// World model: from the present state, the model imagines the next ones.
const dream = place(745, 500, 0.95, -0.2);
const futures = [0, 1, 2].map(i => {
  const w = new THREE.Group();
  w.position.set((i - 1) * 1.75, 0.75, 0);
  dream.add(w);
  tube(w, 0.75, 0.6, 0.18, stone, 0, 0, 0, 28);
  [[-0.35, -0.25, 0.35], [0.3, -0.35, 0.22], [-0.15, 0.38, 0.18]].forEach(([x, z, h]) => box(w, 0.2, h, 0.2, leaf, x, 0.09 + h / 2, z));
  const bot = box(w, 0.2, 0.14, 0.24, accent, -0.3 + i * 0.3, 0.2, 0.12);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 - i * 0.08, depthWrite: false, side: THREE.DoubleSide }));
  swatch.push([dome.material, '#3f8fc4', '#6fd0ff']);
  dome.position.y = 0.09;
  w.add(dome);
  wire(w, Array.from({ length: 24 }, (_, k) => {
    const a = Math.floor((k + 1) / 2) / 12 * Math.PI * 2;
    return P3(Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75);
  }));
  tube(dream, 0.05, 0.08, 0.66, wood, w.position.x, 0.33, 0, 8);
  if (i < 2) add(dream, new THREE.ConeGeometry(0.09, 0.26, 10), accent, (i - 0.5) * 1.75, 1.45, 0).rotation.z = -Math.PI / 2;
  return { w, bot, i };
});
const thought = add(dream, new THREE.SphereGeometry(0.09, 12, 8), glass);
research.push(t => {
  futures.forEach(({ w, bot, i }) => {
    w.position.y = 0.75 + Math.sin(t * 1.1 - i * 1.2) * 0.07;
    bot.position.x = -0.3 + i * 0.3 + Math.sin(t * 1.1 - i * 1.2) * 0.07;
  });
  const u = (t * 0.4) % 1;
  thought.position.set(-1.75 + u * 3.5, 1.45 + Math.abs(Math.sin(u * Math.PI * 2)) * 0.45, 0);
});
label('World model', 'imagining what comes next', dream.position.clone().add(P3(0, 2.7, 0)));
research.forEach(f => f(0));

function paintModels(dark) {
  swatch.forEach(([m, light, night]) => m.color.set(dark ? night : light));
  const shades = (dark ? ['#16233f', '#2b4a7c', '#4d8fa8', '#d8e6ff'] : ['#d9d2b8', '#8fae78', '#b08f6a', '#ffffff'])
    .map(c => new THREE.Color(c));
  const colors = land.attributes.color, c = new THREE.Color();
  for (let i = 0; i < verts.count; i++) {
    const s = THREE.MathUtils.clamp(verts.getY(i) / 2.2, 0, 2.999);
    c.lerpColors(shades[Math.floor(s)], shades[Math.floor(s) + 1], s % 1);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  colors.needsUpdate = true;
}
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
  paintModels(dark);
  render();
}

// ---------- camera: each page section has its own viewpoint ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const views = {
  hero:     { pos: V(-4, 8.5, 13.5),  look: V(0, -2.4, 2.6) },
  overview: { pos: V(0, 14.5, 13),    look: V(0, 0, 1.5) },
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
let paused = false, driveTime = 0;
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
// Gentle movement of the scenery.
function moveScenery(t, dt) {
  rotors.forEach((r, i) => { r.rotation.y += dt * (i % 2 ? -22 : 22); });
  drone.position.y = Math.sin(t * 1.5) * 0.3;
  drone.rotation.y = 0.7 + Math.sin(t * 0.5) * 0.8;
  joints.forEach((j, i) => { j.rotation.z = j.userData.bend + Math.sin(t * 0.9 + i * 1.4) * 0.28; });
  arm.rotation.y = 0.5 + Math.sin(t * 0.45) * 0.7;
  heads.forEach((h, i) => { h.rotateY(Math.cos(t * 0.8 + i * 2) * dt * 0.3); });
  scans.forEach((s, i) => { s.rotation.y += dt * (i ? -0.5 : 0.5); });
  trees.forEach((g, i) => { g.rotation.z = Math.sin(t * 1.3 + i) * 0.045; });
  cap.position.y = Math.sin(t * 1.2) * 0.18;
  cap.rotation.y += dt * 0.6;
  beacon.rotation.y += dt * 2;
  gyro[0].rotation.x = t * 1.2;
  gyro[1].rotation.y = t * 1.5;
  gyro[2].rotation.x = gyro[2].rotation.y = t;
  gem.rotation.y = t * 1.8;
  rings.forEach((r, i) => { r.scale.setScalar(1.15 + Math.sin(t * 2 + i * 2) * 0.18); });
  dust.rotation.y = t * 0.04;
  research.forEach(f => f(t));
}
function step() {
  const dt = Math.min(clock.getDelta(), 0.05);
  aim();
  // The robot drives the covered path, rests at the current position, then starts again.
  if (!paused) {
    driveTime += dt;
    travelled = THREE.MathUtils.smoothstep(driveTime % 10, 0.4, 7.4);
    const moving = travelled > 0 && travelled < 1;
    if (moving) wheels.forEach(w => { w.rotation.x += dt * 9; });
    fov.rotation.y = Math.sin(driveTime * 2.4) * 0.5;
    placeRobot();
    moveScenery(driveTime, dt);
  }
  want.pos.x += mouse.x * 1.6;
  want.pos.y -= mouse.y * 1.0;
  const k = 1 - Math.exp(-dt * 3.5);
  camera.position.lerp(want.pos, k);
  look.lerp(want.look, k);
  camera.lookAt(look);
  render();
}
// Reduced motion: jump straight to the viewpoint and draw one frame.
function still() {
  aim();
  camera.position.copy(want.pos);
  camera.lookAt(want.look);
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

placeRobot();
robot.scale.setScalar(1.7);
goal.scale.setScalar(1.4);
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

// ---------- pause button ----------
if (!reduced) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'pause';
  button.textContent = 'Pause animation';
  button.addEventListener('click', () => {
    paused = !paused;
    button.textContent = paused ? 'Play animation' : 'Pause animation';
  });
  document.body.appendChild(button);
}
