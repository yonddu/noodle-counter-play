import { Vector3 } from './vendor/three.module.min.js';

export const STEP = 1 / 120;
export const RADIUS = 0.029;
export const TABLE_BACK = -1.13;
export const FLOOR = -0.92;
export const BROTH = 0.285;
export const BROTH_RADIUS = 0.99;
export const SOURCE = { x: 0, y: 0, z: 0.53, radius: 1.34, height: 0.69, speed: 0 };
export const BOWL_PROFILE = [
  [0, .065], [.42, .065], [.48, .075], [.56, .12], [.68, .22], [.83, .40],
  [.94, .66], [.985, .89], [1, .965], [.991, 1], [.969, 1.013], [.946, .976],
  [.937, .87], [.881, .65], [.785, .46], [.66, .30], [.52, .219], [.41, .209], [0, .209],
];
// The inner wall runs from the lip down to the flat interior floor.
const INNER_BOWL_PROFILE = BOWL_PROFILE.slice(10, -1).reverse();

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const probe = new Vector3();
const segmentMiddle = new Vector3();
const nearestBody = new Vector3();
const UP = new Vector3(0, 1, 0);

export function prepareBowl(bowl) {
  bowl.profile = BOWL_PROFILE.map(([r, y]) => [r * bowl.radius, y * bowl.height]);
  return bowl;
}

export function overBowl(point, bowl, margin = 0) {
  return Math.hypot(point.x - bowl.x, point.z - bowl.z) <= bowl.radius + margin;
}

export function insideBowl(point, bowl) {
  const height = (point.y - bowl.y) / bowl.height;
  if (height < INNER_BOWL_PROFILE[0][1] || height > INNER_BOWL_PROFILE.at(-1)[1]) return false;
  for (let i = 1; i < INNER_BOWL_PROFILE.length; i++) {
    const [upperRadius, upperHeight] = INNER_BOWL_PROFILE[i];
    if (height > upperHeight) continue;
    const [lowerRadius, lowerHeight] = INNER_BOWL_PROFILE[i - 1];
    const radius = lowerRadius + (upperRadius - lowerRadius) * (height - lowerHeight) / (upperHeight - lowerHeight);
    return Math.hypot(point.x - bowl.x, point.z - bowl.z) <= radius * bowl.radius;
  }
  return false;
}

export function floorHeight(point) {
  return point.z >= TABLE_BACK && point.z < 3.66 && Math.abs(point.x) < 6.95 ? 0 : FLOOR;
}

// Project the particle outside the ceramic's full radial cross-section. Both
// sides of the wall and the rounded rim remain solid when the bowl moves.
export function collideBowl(point, bowl, particleRadius = RADIUS) {
  const x = point.x - bowl.x;
  const z = point.z - bowl.z;
  const y = point.y - bowl.y;
  if (y < -particleRadius || y > bowl.height * 1.02 + particleRadius ||
      Math.abs(x) > bowl.radius + particleRadius || Math.abs(z) > bowl.radius + particleRadius) return false;
  const radial = Math.hypot(x, z);
  if (radial > bowl.radius + particleRadius) return false;

  let inside = false;
  let bestDistance = Infinity;
  let edgeR = 0;
  let edgeY = 0;
  let normalR = 0;
  let normalY = 1;
  const profile = bowl.profile;
  for (let i = 1; i < profile.length; i++) {
    const [ar, ay] = profile[i - 1];
    const [br, by] = profile[i];
    const dr = br - ar;
    const dy = by - ay;
    if ((ay > y) !== (by > y) && radial < ar + dr * (y - ay) / dy) inside = !inside;
    const ratio = clamp(((radial - ar) * dr + (y - ay) * dy) / (dr * dr + dy * dy), 0, 1);
    const r = ar + dr * ratio;
    const h = ay + dy * ratio;
    const distance = (radial - r) ** 2 + (y - h) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      edgeR = r;
      edgeY = h;
      const length = Math.hypot(dr, dy);
      normalR = dy / length;
      normalY = -dr / length;
    }
  }
  if (!inside && bestDistance >= particleRadius ** 2) return false;
  if (bestDistance > 1e-9) {
    const direction = (inside ? -1 : 1) / Math.sqrt(bestDistance);
    normalR = (radial - edgeR) * direction;
    normalY = (y - edgeY) * direction;
  }
  const nextR = Math.max(0, edgeR + normalR * particleRadius);
  if (radial > 1e-6) {
    point.x = bowl.x + x * nextR / radial;
    point.z = bowl.z + z * nextR / radial;
  }
  point.y = bowl.y + edgeY + normalY * particleRadius;
  return true;
}

function resolveSweep(point, previous, bowls) {
  const distance = point.distanceTo(previous);
  if (distance < 0.039) return;
  for (const bowl of bowls) {
    if (Math.min(point.y, previous.y) > bowl.y + bowl.height + RADIUS ||
        Math.max(point.y, previous.y) < bowl.y - RADIUS ||
        Math.min(Math.abs(point.x - bowl.x), Math.abs(previous.x - bowl.x)) > bowl.radius + distance ||
        Math.min(Math.abs(point.z - bowl.z), Math.abs(previous.z - bowl.z)) > bowl.radius + distance) continue;
    const steps = Math.min(9, Math.ceil(distance / .026));
    for (let i = 1; i < steps; i++) {
      probe.copy(previous).lerp(point, i / steps);
      if (collideBowl(probe, bowl)) {
        point.copy(probe);
        break;
      }
    }
  }
}

export function bodyContact(point, person, radius = RADIUS, apply = false) {
  if (point.y < -.83 || point.y > 1.84 || Math.abs(point.x - person.x) > 1.42 ||
      Math.abs(point.z - person.z) > 1.68) return false;
  let touched = false;
  for (const capsule of person.colliders) {
    const { a, direction, lengthSquared } = capsule;
    const lx = point.x - person.x - a.x;
    const ly = point.y - a.y;
    const lz = point.z - person.z - a.z;
    const ratio = lengthSquared ? clamp((lx * direction.x + ly * direction.y + lz * direction.z) / lengthSquared, 0, 1) : 0;
    const x = lx - direction.x * ratio;
    const y = ly - direction.y * ratio;
    const z = lz - direction.z * ratio;
    const distance = Math.hypot(x, y, z);
    const minimum = capsule.radius + radius;
    if (distance >= minimum) continue;
    if (!apply) return true;
    touched = true;
    nearestBody.set(x, y, z);
    if (distance < 1e-6) nearestBody.copy(UP);
    else nearestBody.multiplyScalar(1 / distance);
    point.addScaledVector(nearestBody, minimum - distance);
  }
  return touched;
}

export function makeCapsule(a, b, radius) {
  const direction = new Vector3().subVectors(b, a);
  return { a, direction, lengthSquared: direction.lengthSq(), radius };
}

export function createRope(index) {
  const points = [];
  const angle = index * 2.399963;
  const driftAngle = angle * 1.65;
  const drift = .10 + (index % 4) * .065;
  const radius = .43 + (index % 5) * .045;
  const sweep = (4.10 + (index % 6) * .14) * (index % 2 ? 1 : -1);
  for (let part = 0; part <= 19; part++) {
    const t = part / 19;
    const heading = angle + (t - .5) * sweep;
    const radial = radius + Math.sin(t * Math.PI * 2 + angle) * .087;
    const x = Math.cos(heading) * radial + Math.cos(driftAngle) * drift;
    const z = Math.sin(heading) * radial + Math.sin(driftAngle) * drift;
    const crest = (index % 7) * .018 * (1 - .45 * Math.hypot(x, z) / BROTH_RADIUS);
    points.push(new Vector3(x + SOURCE.x, BROTH - .018 + crest + Math.sin(t * Math.PI * 2 + angle) * .030, z + SOURCE.z));
  }
  const lengths = points.slice(1).map((point, i) => point.distanceTo(points[i]));
  return { id: index, points, previous: points.map(point => point.clone()), lengths,
    first: 0, last: points.length - 1, cuts: new Set(), grip: null, support: null, dynamic: false,
    version: 0, lost: false, banked: null, landing: null, settle: 0, floorTime: 0,
    stuckTo: null, adhesion: new Array(points.length).fill(null), adhesionCount: 0,
    idle: 0, contacts: new Array(points.length) };
}

function attachToPerson(rope, index, person, point) {
  if (rope.adhesionCount >= 2 || (rope.stuckTo && rope.stuckTo !== person) ||
      (rope.banked && index >= rope.first && index <= rope.last)) return;
  const bowl = person.bowl;
  if (point.y <= bowl.y + bowl.height + .04 && point.y >= bowl.y && overBowl(point, bowl, -.12)) return;
  for (let near = Math.max(0, index - 3); near <= Math.min(rope.points.length - 1, index + 3); near++) {
    if (rope.adhesion[near]) return;
  }
  rope.stuckTo = person;
  rope.adhesion[index] = new Vector3(point.x - person.x, point.y, point.z - person.z);
  rope.adhesionCount++;
}

export function hasPlayableAdhesion(rope) {
  for (let index = rope.first; index <= rope.last; index++) if (rope.adhesion[index]) return true;
  return false;
}

function equate(a, b, length, stiffness, pinnedA, pinnedB) {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const z = b.z - a.z;
  const distance = Math.hypot(x, y, z);
  if (distance < 1e-6 || (pinnedA && pinnedB)) return;
  const correction = stiffness * (distance - length) / distance / (pinnedA || pinnedB ? 1 : 2);
  if (!pinnedA) a.set(a.x + x * correction, a.y + y * correction, a.z + z * correction);
  if (!pinnedB) b.set(b.x - x * correction, b.y - y * correction, b.z - z * correction);
}

export function simulateRope(rope, bowls, people, dt = STEP) {
  if (!rope.dynamic) return;
  const { points, previous, lengths, cuts, contacts, grip, support, adhesion } = rope;
  const attachment = grip || support;
  const pinned = attachment?.index ?? -1;
  const damping = Math.exp(-(grip ? 2.15 : 2.35) * dt);
  const gravity = 9.8 * dt * dt;
  contacts.fill(null);
  if (attachment) {
    const { anchor } = attachment;
    resolveSweep(anchor, points[pinned], bowls);
    anchor.y = Math.max(anchor.y, floorHeight(anchor) + RADIUS);
    for (const bowl of bowls) collideBowl(anchor, bowl);
    for (const person of people) bodyContact(anchor, person, RADIUS, true);
  }
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (i === pinned || adhesion[i]) {
      previous[i].copy(point);
      if (i === pinned) point.copy(attachment.anchor);
      else point.set(rope.stuckTo.x + adhesion[i].x, adhesion[i].y, rope.stuckTo.z + adhesion[i].z);
      continue;
    }
    const old = previous[i];
    const inBroth = Math.hypot(point.x - SOURCE.x, point.z - SOURCE.z) <= BROTH_RADIUS;
    const buoyancy = inBroth && point.y < BROTH + .025 && point.y > .14
      ? Math.min(.0022, (BROTH + .025 - point.y) * .060) : 0;
    const dx = (point.x - old.x) * damping;
    const dy = (point.y - old.y) * damping;
    const dz = (point.z - old.z) * damping;
    old.copy(point);
    const weight = grip && i >= rope.first && i <= rope.last ? 1.38 : 1;
    point.set(point.x + dx, point.y + dy - gravity * weight + buoyancy, point.z + dz);
    resolveSweep(point, old, bowls);
  }

  const passes = rope.lost && !grip ? 3 : 6;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < lengths.length; i++) {
      if (!cuts.has(i)) equate(points[i], points[i + 1], lengths[i], 1,
        i === pinned || adhesion[i], i + 1 === pinned || adhesion[i + 1]);
      if (pass < 3 && i + 1 < lengths.length && !cuts.has(i) && !cuts.has(i + 1)) {
        equate(points[i], points[i + 2], (lengths[i] + lengths[i + 1]) * .96,
          .18, i === pinned || adhesion[i], i + 2 === pinned || adhesion[i + 2]);
      }
    }
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (i === pinned) {
        point.copy(attachment.anchor);
        continue;
      }
      if (adhesion[i]) continue;
      const ground = floorHeight(point) + RADIUS;
      if (point.y < ground) {
        point.y = ground;
        contacts[i] = 0;
      }
      for (const bowl of bowls) if (collideBowl(point, bowl)) contacts[i] = bowl.speed;
      for (const person of people) if (bodyContact(point, person, RADIUS, true)) {
        contacts[i] = person.speed;
        attachToPerson(rope, i, person, point);
        if (adhesion[i]) break;
      }
    }
    // A link can straddle the rim even when both end particles miss it.
    if (pass === 2 || pass === passes - 1) {
      for (let i = 0; i < lengths.length; i++) {
        if (cuts.has(i)) continue;
        const a = points[i];
        const b = points[i + 1];
        segmentMiddle.copy(a).lerp(b, .5);
        probe.copy(segmentMiddle);
        for (const bowl of bowls) {
          if (!collideBowl(probe, bowl, RADIUS * .87)) continue;
          probe.sub(segmentMiddle).multiplyScalar(.84);
          if (i !== pinned && !adhesion[i]) a.add(probe);
          if (i + 1 !== pinned && !adhesion[i + 1]) b.add(probe);
          contacts[i] = bowl.speed;
          contacts[i + 1] = bowl.speed;
          break;
        }
      }
    }
  }

  let shifted = 0;
  for (let i = 0; i < points.length; i++) {
    if (i === pinned || adhesion[i]) continue;
    const point = points[i];
    const old = previous[i];
    shifted = Math.max(shifted, point.distanceToSquared(old));
    const speed = contacts[i];
    if (speed !== null) {
      old.x = point.x - ((point.x - old.x) * .59 + speed * dt * .41);
      old.y = point.y - Math.max(0, point.y - old.y) * .18;
      old.z = point.z - (point.z - old.z) * .59;
    }
  }
  rope.version++;
  rope.idle = !attachment && shifted < .000016 ? rope.idle + dt : 0;
  if (rope.idle > .34 && rope.lost && !rope.stuckTo) rope.dynamic = false;
  if (rope.idle > .51 && !rope.banked && points.every(point => point.y < SOURCE.height &&
      overBowl(point, SOURCE, -.19))) rope.dynamic = false;
}

export function cutAt(rope, index) {
  if (index < rope.first || index >= rope.last) return false;
  rope.cuts.add(index);
  rope.version++;
  return true;
}

export function releaseIntoBowl(rope, bowl) {
  for (let i = rope.first; i <= rope.last; i++) {
    const point = rope.points[i];
    const previous = rope.previous[i];
    const inwardX = clamp((bowl.x - point.x) * .76, -1.2, 1.2);
    const inwardZ = clamp((bowl.z - point.z) * .76, -1.2, 1.2);
    previous.x = point.x - (point.x - previous.x) * .26 - (bowl.speed * .88 + inwardX) * STEP;
    previous.y = point.y - Math.min(-.006, (point.y - previous.y) * .32);
    previous.z = point.z - (point.z - previous.z) * .26 - inwardZ * STEP;
  }
}

prepareBowl(SOURCE);
