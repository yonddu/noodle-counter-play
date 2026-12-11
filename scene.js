import * as T from './vendor/three.module.min.js';
import { BOWL_PROFILE, SOURCE, BROTH, BROTH_RADIUS, RADIUS, TABLE_BACK, FLOOR } from './physics.js';
import { ACTOR_BASE, ACTOR_SCALE, COUNT, GUEST_ARMS, GUEST_BOWL } from './world.js';

export const WIDTH = 1280;
export const HEIGHT = 800;
const SHIRTS = [0x587e75, 0xb26951, 0x6d777d, 0x9b7956, 0x7f666f, 0x46606c];
const BOWLS = [0xa4bab0, 0xd58c68, 0x83a5a8, 0xbab18a];
const SKINS = [0xca8d6d, 0xa86b4e, 0xd4a283, 0xad7759];
const HAIR = [0x272722, 0x3e2d24, 0x443326, 0x262725];
const NOODLES = [0xf0bc5e, 0xf8cf7b, 0xe9af59, 0xf5c370, 0xe4a34d, 0xf8d28c, 0xf5c778];
const unitSphere = new T.SphereGeometry(1, 18, 12);
const unitCylinder = new T.CylinderGeometry(1, 1, 1, 18);
const unitBox = new T.BoxGeometry(1, 1, 1);
const up = new T.Vector3(0, 1, 0);

const ceramic = color => new T.MeshStandardMaterial({ color, roughness: .24, metalness: .02 });
const matte = color => new T.MeshStandardMaterial({ color, roughness: .84 });

function mesh(parent, geometry, material, position, size, shadow = true) {
  const item = new T.Mesh(geometry, material);
  if (position) item.position.fromArray(position);
  if (size) item.scale.fromArray(size);
  item.castShadow = shadow;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function rod(parent, from, to, radius, material) {
  const a = new T.Vector3(...from);
  const b = new T.Vector3(...to);
  const direction = b.clone().sub(a);
  const item = mesh(parent, unitCylinder, material, a.addScaledVector(direction, .5).toArray(),
    [radius, direction.length(), radius]);
  item.quaternion.setFromUnitVectors(up, direction.normalize());
  return item;
}

function putFingerSegment(instances, index, from, to, radius, transform, direction) {
  direction.subVectors(to, from);
  const length = direction.length();
  transform.position.copy(from).addScaledVector(direction, .5);
  transform.quaternion.setFromUnitVectors(up, direction.normalize());
  transform.scale.set(radius, length, radius);
  transform.updateMatrix();
  instances.setMatrixAt(index, transform.matrix);
}

function woodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const cx = canvas.getContext('2d');
  const boards = ['#875f42', '#865b40', '#8f6244', '#80583f', '#91664b', '#875d43', '#906347', '#825d49'];
  for (let row = 0; row < boards.length; row++) {
    const start = row * 64;
    cx.fillStyle = boards[row];
    cx.fillRect(0, start, 1024, 64);
    cx.fillStyle = '#4b3329';
    cx.fillRect(0, start, 1024, 1);
    for (let grain = 0; grain < 86; grain++) {
      const offset = (grain * 7.733 + row * 2.7) % 62;
      const phase = grain * 2.399963 + row;
      cx.strokeStyle = grain % 3 === 0 ? '#f8d1a51b' : '#2f1d121d';
      cx.beginPath();
      for (let x = 0; x <= 1024; x += 18) {
        const y = start + offset + Math.sin(x * .009 + phase) * 1.38 + Math.sin(x * .019 + phase * 2) * .48;
        if (!x) cx.moveTo(x, y);
        else cx.lineTo(x, y);
      }
      cx.stroke();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeBowl(radius, height, coloring) {
  const root = new T.Group();
  const inside = ceramic(0xe9ded0);
  inside.side = T.DoubleSide;
  const outside = ceramic(coloring);
  outside.side = T.DoubleSide;
  const profile = BOWL_PROFILE.map(([r, y]) => new T.Vector2(r * radius, y * height));
  mesh(root, new T.LatheGeometry(profile.slice(0, 11), 64), outside);
  mesh(root, new T.LatheGeometry(profile.slice(10), 64), inside);
  mesh(root, unitCylinder, outside, [0, .042, 0], [radius * .43, .063, radius * .43]);
  const edge = ceramic(new T.Color(coloring).multiplyScalar(.75));
  const rim = mesh(root, new T.TorusGeometry(radius * .977, .009, 9, 64), edge, [0, height * .945, 0]);
  rim.rotation.x = -Math.PI / 2;
  return root;
}

function kitchen(scene) {
  const floor = matte(0x564740);
  mesh(scene, unitBox, floor, [0, FLOOR - .12, -1], [18, .24, 14], false);
  const tile = matte(0x6a574a);
  const alternate = matte(0x715d50);
  for (let x = -6; x <= 6; x += 1.38) {
    for (let z = -5.1; z <= -1.28; z += 1.27) {
      mesh(scene, unitBox, Math.floor(x + z) % 2 === 0 ? tile : alternate,
        [x, FLOOR + .005, z], [1.36, .011, 1.25], false);
    }
  }
  const panel = matte(0x344841);
  mesh(scene, unitBox, panel, [0, -.55, (3.65 + TABLE_BACK) * .5], [13.9, .69, 3.35]);
  const wood = new T.MeshStandardMaterial({ map: woodTexture(), color: 0xf0d3af, roughness: .57 });
  const length = 3.65 - TABLE_BACK;
  mesh(scene, unitBox, wood, [0, -.13, (3.65 + TABLE_BACK) * .5], [14, .26, length]);
  const matteGreen = matte(0x35534a);
  const narrowGreen = matte(0x617966);
  mesh(scene, unitBox, matteGreen, [0, .008, 1.1], [9.24, .016, 3.57], false);
  for (const sign of [-1, 1]) {
    mesh(scene, unitBox, narrowGreen, [0, .018, 1.1 + sign * 1.69], [9.04, .005, .016], false);
    mesh(scene, unitBox, narrowGreen, [sign * 4.52, .018, 1.1], [.016, .005, 3.39], false);
  }

  const source = makeBowl(SOURCE.radius, SOURCE.height, 0x8dad9d);
  source.position.set(SOURCE.x, SOURCE.y, SOURCE.z);
  scene.add(source);
  const brothMaterial = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 surface; void main(){surface=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float time;varying vec2 surface;
    float grain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*41614.81);}
    void main(){vec2 p=surface*15.;vec2 cell=floor(p);vec2 delta=fract(p)-vec2(.25+.5*grain(cell),.24+.5*grain(cell+9.));
      float oil=(1.-smoothstep(.05,.22,length(delta)))*smoothstep(.55,.97,grain(cell+12.));
      float edge=smoothstep(.69,.99,length(surface));float wave=.5+.5*sin(surface.x*23.+surface.y*15.+time*1.7);
      gl_FragColor=vec4(mix(vec3(.32,.105,.019),vec3(.65,.31,.076),oil*.68+edge*.25+wave*.06),.66+edge*.09);
      #include <colorspace_fragment>
    }` });
  const broth = mesh(scene, new T.CircleGeometry(BROTH_RADIUS, 64), brothMaterial,
    [SOURCE.x, BROTH, SOURCE.z], null, false);
  broth.rotation.x = -Math.PI / 2;
  return brothMaterial;
}

function customerModel(person) {
  const group = new T.Group();
  const tone = person.id % SKINS.length;
  const skin = matte(SKINS[tone]);
  const hair = matte(HAIR[tone]);
  const eye = matte(0x332724);
  const lips = matte(new T.Color(SKINS[tone]).multiplyScalar(.64));
  const fabric = matte(SHIRTS[person.id % SHIRTS.length]);
  const seam = matte(new T.Color(fabric.color).multiplyScalar(.73));
  const lightSeam = matte(new T.Color(fabric.color).lerp(new T.Color(0xc8b6aa), .35));
  const trousers = matte(0x3b4144);
  const shoes = matte(0x302826);
  const torso = new T.LatheGeometry([
    new T.Vector2(0, -.39), new T.Vector2(.35, -.39), new T.Vector2(.43, -.18),
    new T.Vector2(.45, .36), new T.Vector2(.43, .51), new T.Vector2(.32, .61),
    new T.Vector2(.15, .65), new T.Vector2(0, .65),
  ], 30);
  mesh(group, torso, fabric, [0, 0, -.025], [1, 1, .53]);
  mesh(group, unitCylinder, skin, [0, .69, .015], [.119, .25, .102]);
  mesh(group, unitSphere, seam, [0, .628, .039], [.174, .051, .145]);
  mesh(group, unitSphere, skin, [0, 1.012, .025], [.198, .262, .189]);
  mesh(group, unitSphere, hair, [0, 1.135, -.013], [.208, .174, .214]);
  const fringe = mesh(group, unitSphere, hair, [-.068, 1.179, .118], [.159, .089, .089]);
  fringe.rotation.z = .25;
  const legs = [];
  for (const sign of [-1, 1]) {
    mesh(group, unitSphere, skin, [sign * .194, 1.019, .027], [.045, .069, .041]);
    mesh(group, unitSphere, eye, [sign * .078, 1.033, .200], [.021, .016, .012], false);
    const brow = mesh(group, unitSphere, hair, [sign * .077, 1.082, .191], [.047, .012, .014], false);
    brow.rotation.z = -sign * .12;
    const leg = new T.Group();
    leg.position.set(sign * .185, -.29, -.02);
    mesh(leg, unitCylinder, trousers, [0, -.27, 0], [.131, .54, .137]);
    mesh(leg, unitSphere, shoes, [0, -.565, .043], [.137, .081, .199]);
    group.add(leg);
    legs.push(leg);
  }
  const segmentInstances = new T.InstancedMesh(unitCylinder, skin, 20);
  const tipInstances = new T.InstancedMesh(unitSphere, skin, 10);
  segmentInstances.receiveShadow = tipInstances.receiveShadow = true;
  group.add(segmentInstances, tipInstances);
  const fingerTransform = new T.Object3D();
  const direction = new T.Vector3();
  let fingerIndex = 0;
  for (const arm of GUEST_ARMS) {
    const { sign, angle, shoulder, elbow, wrist, palm, fingers, thumb } = arm;
    const sleeve = elbow.clone().lerp(wrist, .91);
    mesh(group, unitSphere, fabric, shoulder.toArray(), [.165, .171, .145]);
    rod(group, shoulder, elbow, .111, fabric);
    mesh(group, unitSphere, fabric, elbow.toArray(), [.111, .106, .108]);
    rod(group, elbow, sleeve, .077, fabric);
    rod(group, sleeve, wrist, .084, lightSeam);
    rod(group, wrist, palm, .048, skin);
    const palmMesh = mesh(group, unitSphere, skin, palm.toArray(), [.055, .066, .088]);
    palmMesh.rotation.y = -sign * angle;
    for (const finger of [...fingers, thumb]) {
      const [base, knuckle, tip] = finger;
      const radius = finger === thumb ? .022 : .015;
      putFingerSegment(segmentInstances, fingerIndex * 2, base, knuckle, radius, fingerTransform, direction);
      putFingerSegment(segmentInstances, fingerIndex * 2 + 1, knuckle, tip, radius * .92, fingerTransform, direction);
      fingerTransform.position.copy(tip);
      fingerTransform.scale.setScalar(radius);
      fingerTransform.updateMatrix();
      tipInstances.setMatrixAt(fingerIndex++, fingerTransform.matrix);
    }
  }
  mesh(group, unitSphere, skin, [0, .986, .21], [.044, .045, .049]);
  mesh(group, unitSphere, lips, [0, .910, .193], [.056, .010, .011], false);
  if (person.id % 3 === 1) {
    const beanie = matte(new T.Color(fabric.color).lerp(new T.Color(0x252d30), .26));
    mesh(group, unitSphere, beanie, [0, 1.189, -.017], [.223, .151, .218]);
    mesh(group, unitSphere, lightSeam, [0, 1.144, .009], [.221, .039, .223]);
  }
  const bowl = makeBowl(GUEST_BOWL.radius, GUEST_BOWL.height, BOWLS[person.id % BOWLS.length]);
  bowl.position.set(0, GUEST_BOWL.y, GUEST_BOWL.z);
  group.add(bowl);
  group.scale.setScalar(ACTOR_SCALE);
  return { group, legs };
}

const SIDES = 7;
const MAX_ROWS = 40;
const VERTICES_PER_ROPE = MAX_ROWS * SIDES;
const sin = Array.from({ length: SIDES }, (_, i) => Math.sin(i * Math.PI * 2 / SIDES));
const cos = Array.from({ length: SIDES }, (_, i) => Math.cos(i * Math.PI * 2 / SIDES));
const right = new T.Vector3(1, 0, 0);
const back = new T.Vector3(0, 0, 1);

class RopeMesh {
  constructor(rope, material) {
    const geometry = new T.BufferGeometry();
    this.position = new T.BufferAttribute(new Float32Array(VERTICES_PER_ROPE * 3), 3).setUsage(T.DynamicDrawUsage);
    this.normal = new T.BufferAttribute(new Float32Array(VERTICES_PER_ROPE * 3), 3).setUsage(T.DynamicDrawUsage);
    this.indices = new T.BufferAttribute(new Uint16Array(VERTICES_PER_ROPE * 6), 1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setIndex(this.indices);
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.version = -1;
    this.mode = '';
    this.rows = 0;
    this.count = 0;
    this.samples = Array.from({ length: MAX_ROWS }, () => new T.Vector3());
    this.tangent = new T.Vector3();
    this.side = new T.Vector3();
    this.across = new T.Vector3();
    this.surfaceNormal = new T.Vector3();
    this.rounded = new T.Vector3();
  }

  show(rope, mode = 'all', force = false) {
    if (!force && this.version === rope.version && this.mode === mode) return;
    this.version = rope.version;
    this.mode = mode;
    this.mesh.castShadow = rope.dynamic;
    const { tangent, side, across, surfaceNormal: normal, rounded, samples } = this;
    let row = 0;
    let count = 0;
    const ranges = mode === 'contents' ? [[rope.first, rope.last]] : mode === 'scraps'
      ? [[0, rope.first - 1], [rope.last + 1, rope.points.length - 1]] : [[0, rope.points.length - 1]];
    for (const [start, limit] of ranges) {
      let first = start;
      while (first <= limit) {
        let end = first;
        while (end < limit && !rope.cuts.has(end)) end++;
        if (first === end) {
          this.#ring(row++, rounded.copy(rope.points[first]).addScaledVector(up, -.015), right, back, normal);
          this.#ring(row++, rounded.copy(rope.points[first]).addScaledVector(up, .015), right, back, normal);
          count = this.#link(row - 2, count);
        } else {
          let sampleCount = 0;
          for (let i = first; i < end; i++) {
            const point = rope.points[i];
            const next = rope.points[i + 1];
            const before = rope.points[Math.max(first, i - 1)];
            const after = rope.points[Math.min(end, i + 2)];
            rounded.copy(point).add(next).sub(before).sub(after).multiplyScalar(.058).clampLength(0, .010);
            samples[sampleCount++].copy(point);
            samples[sampleCount++].copy(point).lerp(next, .5).add(rounded);
          }
          samples[sampleCount++].copy(rope.points[end]);
          side.set(0, 0, 0);
          for (let i = 0; i < sampleCount; i++) {
            tangent.subVectors(samples[Math.min(i + 1, sampleCount - 1)], samples[Math.max(0, i - 1)]).normalize();
            if (!tangent.lengthSq()) tangent.copy(up);
            side.addScaledVector(tangent, -side.dot(tangent)).normalize();
            if (side.lengthSq() < .01) side.crossVectors(tangent, Math.abs(tangent.y) < .9 ? up : right).normalize();
            across.crossVectors(tangent, side);
            this.#ring(row++, samples[i], side, across, normal);
            if (i > 0) count = this.#link(row - 2, count);
          }
        }
        first = end + 1;
      }
    }
    this.rows = row;
    this.count = count;
    this.position.needsUpdate = this.normal.needsUpdate = this.indices.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, count);
  }

  #ring(row, point, side, across, normal) {
    for (let i = 0; i < SIDES; i++) {
      const index = row * SIDES + i;
      normal.copy(side).multiplyScalar(cos[i]).addScaledVector(across, sin[i]);
      this.normal.setXYZ(index, normal.x, normal.y, normal.z);
      this.position.setXYZ(index, point.x + normal.x * RADIUS, point.y + normal.y * RADIUS, point.z + normal.z * RADIUS);
    }
  }

  #link(row, count) {
    for (let i = 0; i < SIDES; i++) {
      const a = row * SIDES + i;
      const b = row * SIDES + (i + 1) % SIDES;
      const indices = this.indices.array;
      indices[count++] = a;
      indices[count++] = b;
      indices[count++] = a + SIDES;
      indices[count++] = b;
      indices[count++] = b + SIDES;
      indices[count++] = a + SIDES;
    }
    return count;
  }
}

class StaticNoodles {
  constructor(scene) {
    const vertices = VERTICES_PER_ROPE * COUNT;
    const geometry = new T.BufferGeometry();
    this.position = new T.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(T.DynamicDrawUsage);
    this.normal = new T.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(T.DynamicDrawUsage);
    this.indices = new T.BufferAttribute(new Uint32Array(vertices * 6), 1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setIndex(this.indices);
    const colors = new Float32Array(vertices * 3);
    for (let id = 0; id < COUNT; id++) {
      const color = new T.Color(NOODLES[id % NOODLES.length]);
      for (let vertex = id * VERTICES_PER_ROPE; vertex < (id + 1) * VERTICES_PER_ROPE; vertex++) {
        color.toArray(colors, vertex * 3);
      }
    }
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    geometry.setDrawRange(0, 0);
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .34, side: T.DoubleSide });
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.scratch = new RopeMesh(null, material);
    this.slots = new Map();
    this.visible = new Set();
  }

  sync(ropes) {
    const next = new Set();
    let changed = false;
    for (const rope of ropes) {
      if (rope.dynamic || (rope.banked && !rope.cuts.size)) continue;
      next.add(rope);
      const previous = this.slots.get(rope.id);
      if (previous?.rope === rope && previous.version === rope.version) {
        if (!this.visible.has(rope)) changed = true;
        continue;
      }
      this.scratch.show(rope, rope.banked ? 'scraps' : 'all', true);
      const offset = rope.id * VERTICES_PER_ROPE;
      const values = this.scratch.rows * SIDES * 3;
      this.position.array.set(this.scratch.position.array.subarray(0, values), offset * 3);
      this.normal.array.set(this.scratch.normal.array.subarray(0, values), offset * 3);
      this.position.addUpdateRange(offset * 3, values);
      this.normal.addUpdateRange(offset * 3, values);
      const indices = Uint32Array.from(this.scratch.indices.array.subarray(0, this.scratch.count), index => index + offset);
      this.slots.set(rope.id, { rope, version: rope.version, indices });
      this.position.needsUpdate = this.normal.needsUpdate = true;
      changed = true;
    }
    if (!changed && this.visible.size === next.size) return;
    this.visible = next;
    let size = 0;
    for (const rope of next) {
      const { indices } = this.slots.get(rope.id);
      this.indices.array.set(indices, size);
      size += indices.length;
    }
    this.indices.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, size);
  }
}

export class CounterScene {
  constructor() {
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x41362f);
    this.camera = new T.OrthographicCamera(-5.76, 5.76, 3.6, -3.6, .01, 50);
    this.camera.position.set(0, 7.8, 10.8);
    this.camera.lookAt(0, .38, -.59);
    this.camera.updateMatrixWorld();

    this.scene.add(new T.HemisphereLight(0xffeed4, 0x6b7663, 1.65));
    const key = new T.DirectionalLight(0xffe1b1, 2.3);
    key.position.set(-4, 8, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { near: .5, far: 24, left: -8, right: 8, bottom: -7, top: 7 });
    key.shadow.normalBias = .024;
    key.shadow.bias = -.0004;
    this.scene.add(key);
    const back = new T.DirectionalLight(0xc1e5f4, .48);
    back.position.set(6, 4, -5);
    this.scene.add(back);

    this.broth = kitchen(this.scene);
    this.people = new Map();
    this.ropes = new Map();
    this.staticNoodles = new StaticNoodles(this.scene);
    this.noodleMaterials = NOODLES.map(color => new T.MeshStandardMaterial({ color, roughness: .34, side: T.DoubleSide }));
    this.dropMaterial = new T.MeshStandardMaterial({ color: 0xd4862f, roughness: .15, transparent: true, opacity: .86 });
    this.dropViews = [];
    this.ringViews = [];
    this.ringGeometry = new T.RingGeometry(.75, 1, 24);
    this.revision = -1;
  }

  show(world) {
    this.broth.uniforms.time.value = world.time;
    if (this.revision !== world.revision) {
      this.#clear(this.ropes, true);
      this.#clear(this.people, false);
      this.revision = world.revision;
    }
    this.staticNoodles.sync(world.ropes);
    const moving = world.ropes.filter(rope => rope.dynamic || rope.banked);
    const ropeSet = new Set(moving);
    for (const [rope, visual] of this.ropes) {
      if (ropeSet.has(rope)) continue;
      visual.mesh.removeFromParent();
      visual.mesh.geometry.dispose();
      this.ropes.delete(rope);
    }
    for (const rope of moving) {
      let visual = this.ropes.get(rope);
      if (!visual) {
        visual = new RopeMesh(rope, this.noodleMaterials[rope.id % NOODLES.length]);
        this.scene.add(visual.mesh);
        this.ropes.set(rope, visual);
      }
      const docked = rope.banked && !rope.dynamic;
      visual.show(rope, docked ? 'contents' : 'all');
      visual.mesh.position.x = docked ? rope.banked.x - rope.dockX : 0;
    }
    const people = new Set(world.people);
    for (const [person, visual] of this.people) if (!people.has(person)) {
      this.#removeCustomer(visual);
      this.people.delete(person);
    }
    for (const person of world.people) {
      let visual = this.people.get(person);
      if (!visual) {
        visual = customerModel(person);
        this.scene.add(visual.group);
        this.people.set(person, visual);
      }
      visual.group.position.set(person.x, ACTOR_BASE, person.z);
      const gait = Math.sin(world.time * 8.1 + person.id * 1.7);
      visual.legs[0].rotation.z = gait * .23;
      visual.legs[1].rotation.z = -gait * .23;
    }
    this.#liquid(world);
  }

  #liquid(world) {
    while (this.dropViews.length < world.drops.length) {
      this.dropViews.push(mesh(this.scene, unitSphere, this.dropMaterial, null, null, false));
    }
    this.dropViews.forEach((view, i) => {
      const drop = world.drops[i];
      view.visible = !!drop;
      if (!drop) return;
      view.position.copy(drop.position);
      const d = drop.size * .5;
      view.scale.set(d, d * Math.min(2.3, 1.2 + Math.abs(drop.velocity.y) * .17), d);
    });
    while (this.ringViews.length < world.ripples.length) {
      const material = new T.MeshBasicMaterial({ color: 0xe0a057, transparent: true,
        depthWrite: false, side: T.DoubleSide });
      const ring = mesh(this.scene, this.ringGeometry, material, null, null, false);
      ring.rotation.x = -Math.PI / 2;
      this.ringViews.push(ring);
    }
    this.ringViews.forEach((view, i) => {
      const ripple = world.ripples[i];
      view.visible = !!ripple;
      if (!ripple) return;
      view.position.copy(ripple.position);
      view.position.y += .008;
      const progress = ripple.age / ripple.life;
      view.scale.setScalar(ripple.scale * (.21 + progress * .79));
      view.material.opacity = (1 - progress) * .56;
    });
  }

  #clear(map, ropes) {
    for (const visual of map.values()) {
      if (ropes) {
        visual.mesh.removeFromParent();
        visual.mesh.geometry.dispose();
      } else this.#removeCustomer(visual);
    }
    map.clear();
  }

  #removeCustomer(visual) {
    const materials = new Set();
    visual.group.traverse(item => {
      if (!item.isMesh) return;
      if (item.isInstancedMesh) item.dispose();
      if (![unitBox, unitCylinder, unitSphere].includes(item.geometry)) item.geometry.dispose();
      materials.add(item.material);
    });
    for (const material of materials) material.dispose();
    visual.group.removeFromParent();
  }
}
