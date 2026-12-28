// One action state fed by keyboard, mouse and any standard-mapping gamepad (DualSense, DualShock 4, Xbox).
import { clamp } from './math.js';

const DEAD = 0.14;
const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

// Standard gamepad button indices.
export const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, ps: 16, pad: 17 };

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.pressedKeys = new Set();
    this.mouseDX = 0; this.mouseDY = 0;
    this.pad = null; this.padButtons = []; this.padPrev = []; this.padIndex = -1;
    this.usingPad = false; this.onDeviceChange = () => {}; this.onPad = () => {};
    this.invertY = false; this.sensitivity = 1; this.vibration = true;
    this.a = {}; // current actions
    this.hit = {}; // pressed this frame

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code); this.pressedKeys.add(e.code); this.setDevice(false);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; }
    });
    addEventListener('mousedown', (e) => { if (e.button === 0) this.clicked = true; });
    addEventListener('gamepadconnected', (e) => { this.padIndex = e.gamepad.index; this.onPad(true, e.gamepad.id); this.rumble(0.5, 0.9, 220); });
    addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index === this.padIndex) { this.padIndex = -1; this.pad = null; this.setDevice(false); this.onPad(false, e.gamepad.id); } });
  }

  setDevice(pad) { if (pad !== this.usingPad) { this.usingPad = pad; this.onDeviceChange(pad); } }
  lockPointer() { if (!this.usingPad && document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.()?.catch?.(() => {}); }
  unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** Shake the controller. weak and strong are 0..1 motor strengths. */
  rumble(weak, strong, ms) {
    if (!this.vibration) return;
    const act = this.pad?.vibrationActuator || navigator.getGamepads?.()[this.padIndex]?.vibrationActuator;
    try { act?.playEffect?.('dual-rumble', { duration: ms, weakMagnitude: clamp(weak, 0, 1), strongMagnitude: clamp(strong, 0, 1) })?.catch?.(() => {}); } catch { /* not supported */ }
  }

  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = pads[this.padIndex];
    if (!pad) for (const p of pads) if (p && p.connected && p.mapping === 'standard') { pad = p; this.padIndex = p.index; break; }
    if (!pad) for (const p of pads) if (p && p.connected) { pad = p; this.padIndex = p.index; break; }
    this.pad = pad || null;
    this.padPrev = this.padButtons;
    this.padButtons = pad ? pad.buttons.map((b) => b.value) : [];
    const k = (c) => this.keys.has(c), kp = (c) => this.pressedKeys.has(c);
    const pb = (i) => this.padButtons[i] || 0;
    const pp = (i) => pb(i) > 0.5 && !((this.padPrev[i] || 0) > 0.5);
    const ax = (i) => (pad ? dz(pad.axes[i] || 0) : 0);

    if (pad && (this.padButtons.some((v) => v > 0.5) || Math.abs(ax(0)) + Math.abs(ax(1)) + Math.abs(ax(2)) + Math.abs(ax(3)) > 0.5)) this.setDevice(true);

    const kx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const ky = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const a = this.a;
    a.moveX = clamp(kx + ax(0), -1, 1); a.moveY = clamp(ky - ax(1), -1, 1);
    const s = this.sensitivity, inv = this.invertY ? -1 : 1;
    a.lookX = ax(2) * 2.6 * s; a.lookY = ax(3) * 1.7 * s * inv;      // radians per second
    a.lookDX = this.mouseDX * 0.0023 * s; a.lookDY = this.mouseDY * 0.0023 * s * inv; // radians
    this.mouseDX = this.mouseDY = 0;
    a.run = k('ShiftLeft') || k('ShiftRight') || pb(B.cross) > 0.5 || pb(B.l3) > 0.5;
    a.throttle = Math.max(ky > 0 ? 1 : 0, pb(B.r2));
    a.brake = Math.max(ky < 0 ? 1 : 0, pb(B.l2));
    a.steer = clamp(kx + ax(0), -1, 1);
    a.handbrake = k('Space') || pb(B.cross) > 0.5;
    a.horn = k('KeyH') || pb(B.circle) > 0.5 || pb(B.l3) > 0.5;
    a.lookBack = k('KeyB') || pb(B.r3) > 0.5;

    const h = this.hit;
    h.jump = kp('Space') || pp(B.square);
    h.use = kp('KeyF') || kp('KeyE') || kp('Enter') || pp(B.triangle);
    h.camera = kp('KeyC') || pp(B.share);
    h.pause = kp('Escape') || kp('KeyP') || pp(B.options) || pp(B.pad);
    h.radio = kp('KeyR') || pp(B.r1);
    h.time = kp('KeyT') || pp(B.up);
    h.view = kp('KeyV') || pp(B.l1);
    h.look = kp('KeyL') || pp(B.right);
    h.city = kp('KeyM') || pp(B.down);
    h.up = kp('ArrowUp') || kp('KeyW') || pp(B.up) || (ax(1) < -0.6 && !this.stickUp);
    h.down = kp('ArrowDown') || kp('KeyS') || pp(B.down) || (ax(1) > 0.6 && !this.stickDown);
    h.left = kp('ArrowLeft') || kp('KeyA') || pp(B.left);
    h.right = kp('ArrowRight') || kp('KeyD') || pp(B.right);
    h.ok = kp('Enter') || kp('Space') || pp(B.cross);
    h.back = kp('Escape') || kp('Backspace') || pp(B.circle);
    h.number = 0; for (let n = 1; n <= 4; n++) if (kp('Digit' + n) || kp('Numpad' + n)) h.number = n;
    h.click = !!this.clicked; this.clicked = false;
    h.any = this.pressedKeys.size > 0 || this.padButtons.some((v, i) => v > 0.5 && !((this.padPrev[i] || 0) > 0.5));
    this.stickUp = ax(1) < -0.6; this.stickDown = ax(1) > 0.6;
    this.pressedKeys.clear();
    return a;
  }
}
