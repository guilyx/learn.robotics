/**
 * Geometry of the learn.robotics mark: a two-link arm whose hand has reached its target.
 * Shared by the React logo (which animates it), the share image and the favicon script.
 * Not a client module, so server code (opengraph-image) can read the numbers.
 */

/** Shoulder position, link lengths and the resting joint angles (degrees, y up). */
export const SHOULDER = { x: 9.6, y: 20 };
export const L1 = 12.5;
export const L2 = 11.5;
export const REST = { t1: 72, t2: -104 };
export const HAND_R = 3.6;
const rad = Math.PI / 180;

export function armPose(t1: number, t2: number) {
  const e = { x: SHOULDER.x + L1 * Math.cos(t1 * rad), y: SHOULDER.y - L1 * Math.sin(t1 * rad) };
  const a = (t1 + t2) * rad;
  const h = { x: e.x + L2 * Math.cos(a), y: e.y - L2 * Math.sin(a) };
  return { e, h };
}

export function linkPath(t1: number, t2: number) {
  const { e, h } = armPose(t1, t2);
  return `M${SHOULDER.x} ${SHOULDER.y} L${e.x.toFixed(2)} ${e.y.toFixed(2)} L${h.x.toFixed(2)} ${h.y.toFixed(2)}`;
}

/** Static geometry at rest. */
export const MARK = {
  base: "M5.6 24 H13.6",
  links: linkPath(REST.t1, REST.t2),
  shoulder: SHOULDER,
  elbow: armPose(REST.t1, REST.t2).e,
  hand: armPose(REST.t1, REST.t2).h,
  handR: HAND_R,
};
