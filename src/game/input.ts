import { clamp } from '../core/math';

export interface Control {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
  fire: boolean;
  aim: boolean;
  edges: string[];
}

/**
 * Keyboard, mouse, and multitouch. Look deltas are in pixels since the last consume.
 * Stick Y is positive when the thumb is pushed up the screen (forward).
 */
export class Input {
  private keys = new Set<string>();
  private holds = new Set<string>();
  private edges: string[] = [];
  private lookX = 0;
  private lookY = 0;
  private mouse = new Set<number>();
  private stick = { x: 0, y: 0 };
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lastLook = { x: 0, y: 0 };
  private forced = { on: false, forward: 0, strafe: 0 };
  private capture: () => boolean;

  constructor(capture: () => boolean) {
    this.capture = capture;
  }

  attach(canvas: HTMLCanvasElement): void {
    window.addEventListener('keydown', (event) => {
      if (this.typing()) return;
      if (!this.capture() && event.code !== 'Escape') return;
      if (event.repeat) return;
      this.keys.add(event.code);
      this.edges.push(event.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.clear();
      this.holds.clear();
      this.stick.x = 0;
      this.stick.y = 0;
      this.stickId = null;
      this.lookId = null;
    });
    canvas.addEventListener('mousedown', (event) => {
      if (!this.capture()) return;
      this.mouse.add(event.button);
      if (event.button === 0) this.edges.push('Fire');
    });
    window.addEventListener('mouseup', (event) => {
      this.mouse.delete(event.button);
    });
    window.addEventListener('mousemove', (event) => {
      if (!this.capture()) return;
      if (document.pointerLockElement === canvas || this.mouse.has(2) || this.mouse.has(0)) {
        this.lookX += event.movementX;
        this.lookY += event.movementY;
      }
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.capture() || event.pointerType === 'mouse') return;
      if (event.clientX > canvas.clientWidth * 0.42) {
        this.lookId = event.pointerId;
        this.lastLook = { x: event.clientX, y: event.clientY };
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.lookId) return;
      this.lookX += event.clientX - this.lastLook.x;
      this.lookY += event.clientY - this.lastLook.y;
      this.lastLook = { x: event.clientX, y: event.clientY };
    });
    const endLook = (event: PointerEvent) => {
      if (event.pointerId === this.lookId) this.lookId = null;
    };
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
    window.addEventListener('touchmove', (event) => {
      if (this.capture()) event.preventDefault();
    }, { passive: false });
  }

  watch(el: HTMLElement): void {
    const hold = el.dataset.hold;
    const edge = el.dataset.edge;
    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      if (hold) this.holds.add(hold);
      if (edge) this.edges.push(edge);
    });
    const release = () => {
      if (hold) this.holds.delete(hold);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  bindStick(el: HTMLElement): void {
    const knob = el.querySelector('.knob') as HTMLElement | null;
    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      this.stickId = event.pointerId;
      this.stickOrigin = { x: event.clientX, y: event.clientY };
    });
    el.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.stickId) return;
      const radius = Math.max(24, el.clientWidth * 0.38);
      const dx = clamp((event.clientX - this.stickOrigin.x) / radius, -1, 1);
      const dy = clamp((event.clientY - this.stickOrigin.y) / radius, -1, 1);
      this.stick.x = dx;
      this.stick.y = -dy;
      if (knob) knob.style.transform = `translate(${dx * radius}px, ${dy * radius}px)`;
    });
    const end = (event: PointerEvent) => {
      if (event.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stick.x = 0;
      this.stick.y = 0;
      if (knob) knob.style.transform = 'translate(0px, 0px)';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  setMove(forward: number, strafe: number): void {
    this.forced = { on: true, forward, strafe };
  }

  consumeLook(): { x: number; y: number } {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  sample(): Control {
    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;
    forward += this.stick.y;
    strafe += this.stick.x;
    if (this.forced.on) {
      forward = this.forced.forward;
      strafe = this.forced.strafe;
    }
    const edges = this.edges.splice(0, this.edges.length);
    return {
      forward: clamp(forward, -1, 1),
      strafe: clamp(strafe, -1, 1),
      jump: this.keys.has('Space') || this.holds.has('jump'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.holds.has('sprint'),
      fire: this.mouse.has(0) || this.holds.has('fire'),
      aim: this.mouse.has(2) || this.holds.has('aim'),
      edges,
    };
  }

  private typing(): boolean {
    const node = document.activeElement;
    if (!node) return false;
    const tag = node.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || (node as HTMLElement).isContentEditable;
  }
}
