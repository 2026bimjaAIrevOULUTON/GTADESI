import * as THREE from 'three';
import { CastMember } from './cast.js';
import { makePerson } from './rig.js';
import { damp, lerpAngle, clamp } from '../core/math.js';

const R = 0.32, HIP = new THREE.Vector3();

export class Player {
  constructor(theme, world, pack = null) {
    this.world = world; this.person = pack ? makePerson(pack, theme.player) : new CastMember(theme.player); this.group = this.person.root;
    this.x = 0; this.z = 0; this.y = 0; this.vy = 0; this.h = 0; this.speed = 0; this.vx = 0; this.vz = 0; this.grounded = true; this.vehicle = null; this.stepSound = false;
  }
  place(x, z, h, y) { this.x = x; this.z = z; this.h = h; this.y = y ?? this.world.groundAt(x, z); this.vy = 0; this.speed = 0; this.grounded = true; this.sync(); }

  /** moveX/moveY are stick values, camYaw is where the camera looks. first: seen through the hero's eyes, so turning is instant. */
  step(dt, a, hit, camYaw, first = false) {
    if (this.vehicle) { this.stepSound = false; this.person.animate(dt, 0, 'sit'); this.settle(dt); return; }
    const len = Math.min(1, Math.hypot(a.moveX, a.moveY)), want = len > 0.05 ? (a.run ? 6.4 : 2.3 + 1.4 * Math.max(0, len - 0.6)) * len : 0;
    if (len > 0.05) {
      // Stick up means away from the camera.
      const target = camYaw - Math.atan2(a.moveX, a.moveY);
      this.h = lerpAngle(this.h, target, first && this.grounded ? 1 : damp(this.grounded ? 12 : 4, dt));
    } else if (first && this.speed < 0.3) this.h = camYaw;
    this.speed += (want - this.speed) * damp(this.grounded ? 9 : 2, dt);
    this.vx = Math.sin(this.h) * this.speed; this.vz = Math.cos(this.h) * this.speed;
    this.x += this.vx * dt; this.z += this.vz * dt;
    if (hit.jump && this.grounded) { this.vy = 4.9; this.grounded = false; }
    this.vy -= 15 * dt; this.y += this.vy * dt;
    for (const c of this.world.collide(this.x, this.z, R, this.y + 1.7, this.y)) { this.x += c.nx * c.depth; this.z += c.nz * c.depth; }
    const g = this.world.groundAt(this.x, this.z, this.y);
    // Going down stairs or a moving lift: stay on the surface instead of dropping in little hops.
    if (this.grounded && this.vy <= 0 && this.y > g && this.y - g < 0.5) { this.y = g; this.vy = 0; }
    else if (this.y <= g) { this.y += (g - this.y) * (this.vy < -1 ? 1 : damp(18, dt)); if (this.y < g - 0.2 || g - this.y < 0.02) this.y = g; this.vy = 0; this.grounded = true; }
    else if (this.y > g + 0.05) this.grounded = false;
    this.stepSound = this.person.animate(dt, this.speed, this.grounded ? 'ground' : 'air');
    this.sync();
  }
  /** Circle push from a moving car, so traffic nudges the player instead of passing through. */
  push(nx, nz, depth) { this.x += nx * depth; this.z += nz * depth; }
  sync() { this.group.position.set(this.x, this.y, this.z); this.group.rotation.y = this.h; }

  /** A modelled character sits however its own clip sits: move the body so its hips rest on the seat. */
  settle(dt) {
    const hip = this.hipBone; if (!hip) return;
    const g = this.group, [, sy, sz] = this.vehicle.T.seat; g.updateMatrixWorld(true);
    HIP.setFromMatrixPosition(hip.matrixWorld); g.parent.worldToLocal(HIP);
    const k = dt > 0 ? damp(12, dt) : 1; g.position.y += (sy - HIP.y) * k; g.position.z += (sz - HIP.z) * k;
  }
  enter(v) {
    this.vehicle = v; v.driver = this; v.asleep = false;
    v.shell.add(this.group); const [sx, sy, sz] = v.T.seat;
    this.group.position.set(sx, sy - (this.person.sitHeight ?? 0.56), sz); this.group.rotation.set(0, 0, 0); this.group.scale.setScalar(this.person.look.height * 0.94);
    if (this.person.pack && this.hipBone === undefined) { this.hipBone = null; this.group.traverse((o) => { if (!this.hipBone && o.isBone && /hips|pelvis/i.test(o.name)) this.hipBone = o; }); }
    if (this.hipBone) { this.person.animate(0.5, 0, 'sit'); this.settle(0); }
  }
  exit(scene) {
    const v = this.vehicle; if (!v) return false;
    // Step out on the driver's side if there is room, otherwise the other side.
    for (const side of [-1, 1, -1.7, 1.7]) {
      const d = (v.T.wid / 2 + 0.75) * side, x = v.x + Math.cos(v.h) * d, z = v.z - Math.sin(v.h) * d;
      if (this.world.collide(x, z, R, v.y + 1.7, v.y).length) continue;
      scene.add(this.group); this.group.scale.setScalar(this.person.look.height);
      this.vehicle = null; v.driver = null; v.throttle = 0; v.brake = 0; v.steer = 0; v.handbrake = true;
      this.x = x; this.z = z; this.y = this.world.groundAt(x, z); this.h = v.h; this.speed = 0; this.vy = 0; this.sync();
      setTimeout(() => { if (!v.driver) v.handbrake = false; }, 1500);
      return true;
    }
    return false;
  }
}
