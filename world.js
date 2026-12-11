import { MathUtils, Vector3 } from './vendor/three.module.min.js';
import { STEP, RADIUS, SOURCE, BROTH, BROTH_RADIUS, FLOOR, prepareBowl, overBowl, insideBowl, floorHeight,
  collideBowl, makeCapsule, createRope, simulateRope, hasPlayableAdhesion, releaseIntoBowl, cutAt, BOWL_PROFILE } from './physics.js';

export const COUNT = 200;
export const REST_HEIGHT = .34;
const CARRY_HEIGHT = .88;
export const GRIP = .73;
export const OVERPRESS = .93;
export const OVERPRESS_LIMIT = 2.05;
export const JAW = new Vector3(1.43, .254, -.185);
export const AIM_CENTER = .49;
export const SERVICE_Z = -3.67;
const SERVICE_BOWL_Z = -2.18;
const SERVICE_BOWL_BASE = .20;
const SERVICE_BOWL_HEIGHT = .49;
const SERVICE_BOWL_RADIUS = 1.07;
export const WALK_SPEED = 1.20;
export const ACTOR_SCALE = 1.20;
export const ACTOR_BASE = FLOOR * (1 - ACTOR_SCALE);
const SPACING = 2.56;
const ENTRY = -6.4;
const EXIT = 6.13;
const ROPE_LIMIT = 15;
const SCOOP_HEIGHT = .052;
const SCOOP_DIP = .155;
const FINAL_LANDING_TIME = 1.35;
const MOVE_UP = new Vector3(0, 1, 0);
const working = new Vector3();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const approach = (value, target, amount) => value + clamp(target - value, -amount, amount);

export const GUEST_BOWL = {
  y: (SERVICE_BOWL_BASE - ACTOR_BASE) / ACTOR_SCALE,
  z: (SERVICE_BOWL_Z - SERVICE_Z) / ACTOR_SCALE,
  radius: SERVICE_BOWL_RADIUS / ACTOR_SCALE,
  height: SERVICE_BOWL_HEIGHT / ACTOR_SCALE,
};

export const GUEST_ARMS = [-1, 1].map(sign => {
  const angle = .13;
  const outward = new Vector3(sign * Math.cos(angle), 0, Math.sin(angle));
  const alongRim = new Vector3(-sign * Math.sin(angle), 0, Math.cos(angle));
  const contact = (edge, height, sideOffset) => new Vector3(0, GUEST_BOWL.y + height * GUEST_BOWL.height, GUEST_BOWL.z)
    .addScaledVector(outward, edge).addScaledVector(alongRim, sideOffset);
  const wallRadius = BOWL_PROFILE[7][0] * GUEST_BOWL.radius;
  const rimRadius = BOWL_PROFILE[9][0] * GUEST_BOWL.radius;
  const palm = contact(wallRadius + .051, .89, .008);
  const wrist = palm.clone().addScaledVector(outward, .085).addScaledVector(alongRim, -.126);
  wrist.y -= .056;
  const fingers = [-.053, -.022, .009, .040].map(offset => [
    contact(wallRadius + .066, .84, offset),
    contact(rimRadius + .026, .984, offset),
    contact(rimRadius - .012, 1.028, offset),
  ]);
  const thumb = [contact(wallRadius + .072, .87, .065), contact(rimRadius + .028, 1.03, .086),
    contact(rimRadius - .029, 1.046, .096)];
  return { sign, angle, shoulder: new Vector3(sign * .377, .489, .015),
    elbow: new Vector3(sign * .793, .282, .48), wrist, palm, fingers, thumb };
});

const p = (x, y, z) => new Vector3(x * ACTOR_SCALE, ACTOR_BASE + y * ACTOR_SCALE, z * ACTOR_SCALE);
const capsule = (a, b, radius) => makeCapsule(a, b, radius * ACTOR_SCALE);
export const BODY_COLLIDERS = [
  capsule(p(0, .93, .01), p(0, 1.13, .01), .205),
  capsule(p(-.34, .54, -.02), p(.34, .54, -.02), .19),
  capsule(p(0, -.23, -.02), p(0, .48, -.02), .28),
  ...GUEST_ARMS.flatMap(({ shoulder, elbow, wrist, palm }) => [
    capsule(p(...shoulder), p(...elbow), .108),
    capsule(p(...elbow), p(...wrist), .077),
    capsule(p(...wrist), p(...palm), .050),
  ]),
];

function newCustomer(id, x) {
  const z = SERVICE_Z;
  const bowl = prepareBowl({ x, y: SERVICE_BOWL_BASE, z: SERVICE_BOWL_Z,
    radius: SERVICE_BOWL_RADIUS, height: SERVICE_BOWL_HEIGHT, speed: WALK_SPEED });
  return { id, x, z, speed: WALK_SPEED, bowl, colliders: BODY_COLLIDERS, portions: [],
    draped: new Set(), messy: false };
}

export function aimFromRay(origin, direction, out) {
  const slope = (SERVICE_BOWL_BASE + SERVICE_BOWL_HEIGHT - REST_HEIGHT) / (SERVICE_BOWL_Z - SOURCE.z);
  const distance = (REST_HEIGHT + slope * (origin.z - SOURCE.z) - origin.y) /
    (direction.y - slope * direction.z);
  return out.copy(origin).addScaledVector(direction, distance);
}

function curling(value, down, dt) {
  return approach(value, down ? 1 : 0, (down ? (value < GRIP ? 10.8 : .36) : 4.95) * dt);
}

function canGrab(rope) {
  return !rope.lost && !rope.banked && (!rope.stuckTo || !hasPlayableAdhesion(rope));
}

function inSource(rope) {
  if (rope.grip) return false;
  for (let i = rope.first; i <= rope.last; i++) {
    if (insideBowl(rope.points[i], SOURCE)) return true;
  }
  return false;
}

export class NoodleWorld {
  constructor() {
    this.aim = new Vector3();
    this.tip = new Vector3();
    this.reset();
  }

  reset() {
    this.ropes = Array.from({ length: COUNT }, (_, i) => createRope(i));
    this.people = [newCustomer(0, .45), newCustomer(1, .45 - SPACING), newCustomer(2, .45 - SPACING * 2)];
    this.customerId = this.people.length;
    this.indexDown = false;
    this.hoveredCustomer = null;
    this.releaseCustomer = null;
    this.releaseAge = 0;
    this.index = this.thumb = this.pressure = this.liftSpeed = 0;
    this.aim.set(.05, REST_HEIGHT, .52);
    this.tip.copy(this.aim);
    this.hasAim = false;
    this.supported = [];
    this.held = [];
    this.ready = true;
    this.candidate = null;
    this.spilling = false;
    this.failedGrip = false;
    this.slip = this.overpressure = 0;
    this.lost = this.delivered = this.served = this.success = 0;
    this.remaining = this.ropes.length;
    this.emptyTime = 0;
    this.finished = false;
    this.started = false;
    this.time = 0;
    this.message = '';
    this.messageUntil = 0;
    this.drops = [];
    this.ripples = [];
    this.dripWait = this.dripAge = this.dripCursor = 0;
    this.revision = (this.revision || 0) + 1;
  }

  setAim(x, z) {
    this.hasAim = true;
    this.aim.x = clamp(x, -4.42, 4.0);
    this.aim.z = clamp(z, -3.72, 2.74);
  }

  setButton(which, down) {
    if (this.finished) return;
    if (which === 0) {
      if (!down && this.indexDown && this.held.length && !this.failedGrip) {
        this.releaseCustomer = this.hoveredCustomer || this.customerBelow(this.loadCenter(), .05);
        this.releaseAge = 0;
      }
      this.indexDown = down;
      if (down) {
        this.started = true;
        this.releaseCustomer = null;
      }
    }
  }

  get gripping() { return this.indexDown; }

  loadCenter(out = new Vector3()) {
    if (this.held.length === 0) return out.copy(this.tip);
    out.set(0, 0, 0);
    for (const contact of this.held) out.add(contact.anchor);
    return out.multiplyScalar(1 / this.held.length);
  }

  customerBelow(point, margin = 0) {
    let customer = null;
    let best = Infinity;
    for (const person of this.people) {
      const distance = Math.hypot(point.x - person.bowl.x, point.z - person.bowl.z);
      if (distance <= person.bowl.radius + margin && distance < best) {
        customer = person;
        best = distance;
      }
    }
    return customer;
  }

  notice(key, tone = '', duration = 1.45) {
    this.message = key;
    this.messageTone = tone;
    this.messageUntil = this.time + duration;
  }

  step(dt = STEP) {
    if (this.finished) return;
    this.time += dt;
    if (this.started) this.#walk(dt);
    this.#moveHand(dt);
    const closing = this.gripping || !!this.releaseCustomer;
    this.index = curling(this.index, closing, dt);
    this.thumb = curling(this.thumb, closing, dt);
    this.pressure = this.index * .54 + this.thumb * .46;
    if (this.pressure < .62) this.ready = true;
    if (this.held.length) {
      this.#moveGrip(dt);
      if (this.held.length) this.#drip(dt);
    } else {
      this.#seek(this.ready && this.gripping && this.pressure >= GRIP, dt);
    }
    const bowls = [SOURCE, ...this.people.map(person => person.bowl)];
    let settling = false;
    this.remaining = 0;
    for (const rope of this.ropes) {
      simulateRope(rope, bowls, this.people, dt);
      if (rope.dynamic && this.#measureRope(rope, dt)) settling = true;
      if (canGrab(rope)) {
        if (inSource(rope)) this.remaining++;
        else if (!rope.grip && rope.dynamic && (rope.idle < .42 || rope.landing)) settling = true;
      }
      if (rope.banked && rope.dynamic && (!rope.stuckTo || rope.stuckTo === rope.banked) &&
          this.time - rope.bankTime > .58) {
        rope.dockX = rope.banked.x;
        rope.dynamic = false;
        rope.version++;
      }
    }
    this.#liquid(dt, bowls);
    if (this.remaining > 0 || this.held.length) {
      this.emptyTime = 0;
    } else {
      this.emptyTime += dt;
      if (!settling || this.emptyTime >= FINAL_LANDING_TIME) this.#finish();
    }
  }

  #finish() {
    for (const person of this.people) {
      if (!person.portions.length) continue;
      this.served++;
      this.success++;
    }
    for (const rope of this.ropes) this.#lose(rope);
    this.indexDown = false;
    this.candidate = null;
    this.finished = true;
  }

  #walk(dt) {
    for (const person of this.people) {
      person.x += person.speed * dt;
      person.bowl.x = person.x;
    }
    this.people = this.people.filter(person => {
      if (person.x < EXIT) return true;
      this.served++;
      const amount = person.portions.length;
      if (amount > 0) {
        this.success++;
        this.notice('served', 'grip');
      } else {
        this.notice(person.messy ? 'guestSpill' : 'missed', 'warn');
      }
      const departing = new Set(person.portions);
      for (const rope of person.draped) {
        if (rope.stuckTo !== person) continue;
        if (!rope.banked && hasPlayableAdhesion(rope)) {
          this.#lose(rope);
          departing.add(rope);
        } else {
          rope.stuckTo = null;
          rope.adhesion.fill(null);
          rope.adhesionCount = 0;
        }
      }
      this.ropes = this.ropes.filter(rope => !departing.has(rope));
      return false;
    });
    if (this.remaining > 0 && (!this.people.length || Math.min(...this.people.map(person => person.x)) > ENTRY + SPACING)) {
      this.people.push(newCustomer(this.customerId++, ENTRY));
    }
  }

  #moveHand(dt) {
    const move = 1 - Math.exp(-20 * dt);
    this.tip.x += (this.aim.x - this.tip.x) * move;
    this.tip.z += (this.aim.z - this.tip.z) * move;
    if (!this.held.length) {
      const lowerStick = working.copy(this.tip).addScaledVector(JAW, .30);
      const distance = Math.hypot(lowerStick.x - SOURCE.x, lowerStick.z - SOURCE.z);
      const dip = this.hasAim ? 1 - MathUtils.smoothstep(distance, .48, 1.16) : 0;
      const height = REST_HEIGHT - SCOOP_DIP * dip;
      this.tip.y += (height - this.tip.y) * move;
      this.liftSpeed = 0;
      return;
    }
    const service = this.releaseCustomer || this.hoveredCustomer;
    const requestedHeight = service ? Math.max(CARRY_HEIGHT, service.bowl.y + service.bowl.height + .47) : CARRY_HEIGHT;
    const offset = requestedHeight - this.tip.y;
    this.liftSpeed = approach(this.liftSpeed, clamp(offset * 15, -11, 11), 80 * dt);
    this.tip.y += this.liftSpeed * dt;
    if (offset * (requestedHeight - this.tip.y) <= 0) {
      this.tip.y = requestedHeight;
      this.liftSpeed = 0;
    }
  }

  #seek(grabbing, dt) {
    this.candidate = null;
    const scooping = this.hasAim && this.ready &&
      insideBowl(working.copy(this.aim).addScaledVector(JAW, AIM_CENTER), SOURCE) &&
      insideBowl(working.copy(this.tip).addScaledVector(JAW, AIM_CENTER), SOURCE);
    for (let i = this.supported.length - 1; i >= 0; i--) {
      const contact = this.supported[i];
      const target = this.#supportPoint(contact.along);
      if (scooping && canGrab(contact.rope) && insideBowl(target, SOURCE)) {
        contact.anchor.add(target.sub(contact.anchor).clampLength(0, 4.8 * dt));
      } else {
        const { rope, index } = contact;
        rope.support = null;
        rope.previous[index].copy(rope.points[index]);
        this.supported.splice(i, 1);
      }
    }
    if (this.supported.length === ROPE_LIMIT) {
      this.#useSupport(grabbing);
      return;
    }

    const matches = [];
    let nearest = 1;
    const start = this.tip;
    const jawLength = JAW.lengthSq();
    for (const rope of this.ropes) {
      if (!canGrab(rope) || rope.support) continue;
      let index = -1;
      let score = 1;
      let along = 0;
      for (let i = rope.first; i <= rope.last; i++) {
        working.subVectors(rope.points[i], start);
        const fraction = clamp(working.dot(JAW) / jawLength, 0, 1);
        working.addScaledVector(JAW, -fraction);
        const distance = (working.x ** 2 + working.z ** 2) / .275 ** 2 + working.y ** 2 / .302 ** 2;
        if (distance < score && (!scooping || insideBowl(rope.points[i], SOURCE))) {
          score = distance;
          index = i;
          along = fraction;
        }
      }
      if (index < 0) continue;
      if (scooping && !insideBowl(this.#supportPoint(along), SOURCE)) continue;
      if (score < nearest) {
        nearest = score;
        this.candidate = rope.points[index];
      }
      if (scooping || grabbing) matches.push({ rope, index, score, along });
    }
    matches.sort((a, b) => a.score - b.score);
    if (scooping) {
      const firstContact = this.supported.length === 0;
      for (const contact of matches.slice(0, ROPE_LIMIT - this.supported.length)) {
        const { rope, index } = contact;
        contact.anchor = rope.points[index].clone();
        rope.support = contact;
        rope.dynamic = true;
        this.supported.push(contact);
      }
      if (firstContact && this.supported.length) this.#ripple(this.supported[0].anchor, true);
      this.#useSupport(grabbing);
    } else if (matches.length) {
      this.#grab(matches.slice(0, ROPE_LIMIT));
    }
  }

  #supportPoint(along) {
    working.copy(this.tip).addScaledVector(JAW, along);
    working.y += SCOOP_HEIGHT;
    return working;
  }

  #useSupport(grabbing) {
    if (!this.supported.length) return;
    this.candidate = this.supported[0].anchor;
    if (grabbing) this.#grab(this.supported.splice(0));
  }

  #grab(matches) {
    this.held = matches.sort((a, b) => a.along - b.along);
    this.held.forEach((contact, i) => {
      contact.slot = this.held.length === 1 ? clamp(contact.along, .035, .95) : .04 + .90 * i / (this.held.length - 1);
      contact.anchor ??= contact.rope.points[contact.index].clone();
      contact.rope.support = null;
      contact.rope.grip = contact;
      contact.rope.dynamic = true;
      contact.rope.settle = contact.rope.floorTime = 0;
    });
    this.ready = false;
    this.candidate = null;
    this.dripAge = this.dripCursor = 0;
    this.dripWait = .05;
    this.#ripple(this.loadCenter(), true);
  }

  #moveGrip(dt) {
    for (const contact of this.held) {
      working.copy(this.tip).addScaledVector(JAW, contact.slot);
      working.y += SCOOP_HEIGHT;
      const clearance = SOURCE.y + SOURCE.height + .14;
      if (contact.anchor.y < clearance && overBowl(contact.anchor, SOURCE, .10) &&
          !overBowl(working, SOURCE, -.05)) {
        working.x = contact.anchor.x;
        working.z = contact.anchor.z;
        working.y = Math.max(working.y, clearance + .025);
      }
      working.sub(contact.anchor).clampLength(0, 11.5 * dt);
      contact.anchor.add(working);
    }
    if (this.releaseCustomer) {
      const target = this.releaseCustomer;
      const center = this.loadCenter();
      this.releaseAge += dt;
      if (this.people.includes(target) && overBowl(center, target.bowl, -.17) &&
          center.y >= target.bowl.y + target.bowl.height + .045) {
        while (this.held.length) releaseIntoBowl(this.#detach().rope, target.bowl);
        this.#resetGrip();
        return;
      }
      if (this.releaseAge < .43 && this.people.includes(target)) return;
      this.releaseCustomer = null;
    }
    if (this.gripping && this.pressure >= OVERPRESS && !this.failedGrip) this.overpressure += dt;
    else this.overpressure = Math.max(0, this.overpressure - 2.5 * dt);
    if (this.overpressure >= OVERPRESS_LIMIT && !this.failedGrip) {
      this.failedGrip = true;
      for (let i = 0; i < 3 && this.held.length; i++) {
        const contact = this.#detach();
        cutAt(contact.rope, clamp(contact.index, contact.rope.first, contact.rope.last - 1));
        this.#lose(contact.rope);
      }
      this.notice('snapped', 'warn');
    }
    if (this.gripping && !this.failedGrip) {
      this.slip = 0;
      this.spilling = false;
      return;
    }
    this.slip += dt;
    if (this.slip < (this.spilling ? .043 : .045) && this.held.length) return;
    const center = this.loadCenter();
    if (!this.spilling && !this.failedGrip && !this.customerBelow(center) && !overBowl(center, SOURCE)) {
      this.notice('slipped', 'warn');
    }
    this.spilling = true;
    this.slip -= .043;
    for (let i = 0; i < 3 && this.held.length; i++) this.#detach();
    if (!this.held.length) this.#resetGrip();
  }

  #detach(index = this.held.length - 1) {
    const [contact] = this.held.splice(index, 1);
    contact.rope.grip = null;
    return contact;
  }

  #resetGrip() {
    this.slip = this.overpressure = 0;
    this.spilling = this.failedGrip = false;
    this.releaseCustomer = null;
  }

  #measureRope(rope, dt) {
    const middle = rope.points[(rope.first + rope.last) >> 1];
    const person = rope.stuckTo;
    if (person) {
      const firstContact = !person.draped.has(rope);
      person.messy = true;
      person.draped.add(rope);
      if (!rope.banked && !rope.lost && hasPlayableAdhesion(rope)) {
        if (rope.grip) {
          this.#detach(this.held.indexOf(rope.grip));
          if (!this.held.length) this.#resetGrip();
        }
        if (firstContact) this.notice('guestSpill', 'warn');
      }
    }

    if (rope.grip || rope.lost || rope.banked) return;
    const customer = this.customerBelow(middle, -.04);
    const bowl = customer?.bowl;
    let inside = 0;
    let inWell = 0;
    let steady = 0;
    let touchesFloor = false;
    for (let index = rope.first; index <= rope.last; index++) {
      const point = rope.points[index];
      if (bowl && overBowl(point, bowl, -.042) && point.y >= bowl.y + bowl.height * .14 &&
          point.y <= bowl.y + bowl.height + .026) {
        inside++;
        if (overBowl(point, bowl, -bowl.radius * .19) && point.y < bowl.y + bowl.height * .79) inWell++;
        if (Math.abs(point.y - rope.previous[index].y) < .019) steady++;
      }
      if (point.y < floorHeight(point) + .06) touchesFloor = true;
    }
    const length = rope.last - rope.first + 1;
    const contains = inside >= Math.ceil(length * .58) && inWell >= Math.ceil(length * .19) &&
      steady >= Math.ceil(inside * .61);
    if (contains) {
      if (rope.landing !== customer) rope.settle = 0;
      rope.landing = customer;
      rope.settle += dt;
      if (rope.settle >= .25) {
        rope.banked = customer;
        rope.bankTime = this.time;
        customer.portions.push(rope);
        this.delivered++;
      }
    } else {
      rope.landing = null;
      rope.settle = 0;
    }
    rope.floorTime = touchesFloor && !contains ? rope.floorTime + dt : 0;
    if (rope.floorTime > .38 && !rope.banked) this.#lose(rope);
    return !!person && inside > 0 && !rope.lost && !rope.banked;
  }

  #lose(rope) {
    if (rope.lost || rope.banked) return;
    rope.lost = true;
    this.lost++;
  }

  #drip(dt) {
    if (this.tip.y < .68 || this.dripAge >= 2.1) return;
    this.dripAge += dt;
    this.dripWait -= dt;
    if (this.dripWait > 0) return;
    this.dripWait = .066 + .044 * this.dripAge + (this.dripCursor % 3) * .012;
    for (let attempt = 0; attempt < this.held.length; attempt++) {
      const { rope } = this.held[this.dripCursor++ % this.held.length];
      const index = rope.points[rope.first].y < rope.points[rope.last].y ? rope.first : rope.last;
      const point = rope.points[index];
      if (point.y <= BROTH + .09 || this.drops.length >= 26) continue;
      const position = point.clone().addScaledVector(MOVE_UP, -.035);
      const velocity = new Vector3().subVectors(point, rope.previous[index]).multiplyScalar(.3 / dt);
      velocity.y = Math.min(-.25, velocity.y - .35);
      this.drops.push({ position, velocity, size: .037 + (this.dripCursor % 5) * .003 });
      break;
    }
  }

  #liquid(dt, bowls) {
    this.drops = this.drops.filter(drop => {
      const previousY = drop.position.y;
      drop.velocity.y -= dt * 9.8;
      drop.position.addScaledVector(drop.velocity, dt);
      const soup = previousY > BROTH && drop.position.y <= BROTH && overBowl(drop.position, SOURCE, BROTH_RADIUS - SOURCE.radius);
      const impact = soup || bowls.some(bowl => collideBowl(drop.position, bowl, .012));
      const ground = floorHeight(drop.position);
      if (impact || drop.position.y <= ground) {
        drop.position.y = soup ? BROTH : Math.max(ground, drop.position.y);
        this.#ripple(drop.position, false);
        return false;
      }
      return true;
    });
    for (const ring of this.ripples) ring.age += dt;
    this.ripples = this.ripples.filter(ring => ring.age < ring.life);
  }

  #ripple(point, grab) {
    if (grab && !overBowl(point, SOURCE, BROTH_RADIUS - SOURCE.radius)) return;
    if (this.ripples.length >= 20) this.ripples.shift();
    const position = point.clone();
    if (grab) position.y = BROTH;
    this.ripples.push({ position, life: grab ? .45 : .24, age: 0, scale: grab ? .26 : .11 });
  }
}
