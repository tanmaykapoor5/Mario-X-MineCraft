import type { Player } from './player.ts';

/**
 * Two-way side-scroller camera: it leads slightly in the direction of travel,
 * follows horizontally with a soft lag, and only re-aims vertically when the
 * player lands or nears the top or bottom of the view (platform snapping), so
 * ordinary jumps do not bob the screen.
 */
export interface Camera {
  /** Top-left of the view in world pixels. */
  x: number;
  y: number;
  lead: number;
  anchorY: number;
}

/** The rectangle of the world the camera may show, in pixels. */
export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LEAD_FRACTION = 0.1; // of view width
const LEAD_LERP = 0.04;
const FOLLOW_X = 0.14;
const FOLLOW_Y = 0.1;
const FEET_AT = 0.68; // where the player's feet sit in the view, top = 0
const TOP_LIMIT = 0.18;
const BOTTOM_LIMIT = 0.86;

type Align = 'centre' | 'end';

/** Keep the view inside the bounds along one axis. */
function clampAxis(v: number, view: number, min: number, size: number, align: Align): number {
  // An area smaller than the view is centred sideways, and sits on the
  // bottom edge vertically so open sky fills the space above it.
  if (size <= view) return align === 'centre' ? min + (size - view) / 2 : min + size - view;
  return Math.min(Math.max(v, min), min + size - view);
}

function targetX(cam: Camera, p: Player, viewW: number): number {
  return p.x + p.w / 2 + cam.lead - viewW / 2;
}

export function createCamera(p: Player, viewW: number, viewH: number, b: Bounds): Camera {
  const cam: Camera = { x: 0, y: 0, lead: 0, anchorY: p.y + p.h };
  cam.x = clampAxis(targetX(cam, p, viewW), viewW, b.x, b.w, 'centre');
  cam.y = clampAxis(cam.anchorY - viewH * FEET_AT, viewH, b.y, b.h, 'end');
  return cam;
}

/**
 * Advance the camera one step. With `follow` false it keeps its aim but is
 * still held inside the bounds (used while the player is in a scripted move).
 */
export function stepCamera(cam: Camera, p: Player, viewW: number, viewH: number, b: Bounds, follow = true): void {
  if (follow) {
    const moving = Math.abs(p.vx) > 0.4;
    const wantLead = moving ? Math.sign(p.vx) * viewW * LEAD_FRACTION : cam.lead;
    cam.lead += (wantLead - cam.lead) * LEAD_LERP;

    const tx = clampAxis(targetX(cam, p, viewW), viewW, b.x, b.w, 'centre');
    cam.x += (tx - cam.x) * FOLLOW_X;

    const feet = p.y + p.h;
    if (p.onGround) {
      cam.anchorY = feet;
    } else {
      // Mid-air the view holds still unless the player is about to leave it.
      const top = cam.y + viewH * TOP_LIMIT;
      const bottom = cam.y + viewH * BOTTOM_LIMIT;
      if (p.y < top) cam.anchorY = p.y + viewH * (FEET_AT - TOP_LIMIT);
      else if (feet > bottom) cam.anchorY = feet - viewH * (BOTTOM_LIMIT - FEET_AT);
    }
    const ty = clampAxis(cam.anchorY - viewH * FEET_AT, viewH, b.y, b.h, 'end');
    cam.y += (ty - cam.y) * FOLLOW_Y;
  }
  cam.x = clampAxis(cam.x, viewW, b.x, b.w, 'centre');
  cam.y = clampAxis(cam.y, viewH, b.y, b.h, 'end');
}
