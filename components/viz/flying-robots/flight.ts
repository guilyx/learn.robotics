/**
 * Shared maths for the flying-robots visuals: propellers and the X-quad mixer, the planar
 * quadrotor with its cascaded controller, wing lift and stall, banked turns, and a quadplane
 * transition. Plain TypeScript, no React, so it can be checked from a script.
 *
 * Units: metres, seconds, newtons, radians (degrees only where a name says Deg).
 */

export const G = 9.81;
export const RHO = 1.225; // kg/m³, sea-level air
export const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const toRad = (d: number) => (d * Math.PI) / 180;
export const toDeg = (r: number) => (r * 180) / Math.PI;

/* ───────────── Propellers and the X-quad mixer (lesson: quadrotors) ───────────── */

/** Thrust per propeller: 0.1 N per (1000 rpm)², i.e. f = k_f ω² with k_f ≈ 9.1e-6 N·s². */
export const KF_RPM = 0.1;
export const thrustFromRpm = (rpm: number) => KF_RPM * (rpm / 1000) ** 2;
export const rpmFromThrust = (f: number) => 1000 * Math.sqrt(Math.max(0, f) / KF_RPM);
/** Each newton of thrust comes with this much twist on the body (N·m per N). */
export const YAW_C = 0.016;
/** Motor offset from the centre along x and along y (arm length 0.177 m). */
export const ARM_D = 0.125;
export const QUAD_MASS = 1.0;
export const QUAD_WEIGHT = QUAD_MASS * G;
export const RPM_MAX = 8000;
export const F_MAX = thrustFromRpm(RPM_MAX); // 6.4 N per motor

/**
 * Motor order: front-left, front-right, rear-right, rear-left (clockwise seen from above).
 * Body frame: x forward, y left, z up. Front-left and rear-right spin clockwise seen from above.
 */
export const MOTORS = [
  { key: "FL", name: "front-left", x: ARM_D, y: ARM_D, spin: "cw" as const },
  { key: "FR", name: "front-right", x: ARM_D, y: -ARM_D, spin: "ccw" as const },
  { key: "RR", name: "rear-right", x: -ARM_D, y: -ARM_D, spin: "cw" as const },
  { key: "RL", name: "rear-left", x: -ARM_D, y: ARM_D, spin: "ccw" as const },
];

export type Wrench = { thrust: number; roll: number; pitch: number; yaw: number };

/** Forward model: four motor thrusts → total thrust and the three torques (right-hand rule). */
export function wrench(f: number[]): Wrench {
  const [fl, fr, rr, rl] = f;
  return {
    thrust: fl + fr + rr + rl,
    roll: ARM_D * (fl + rl - fr - rr), // left minus right: + lifts the left side
    pitch: ARM_D * (rl + rr - fl - fr), // rear minus front: + tips the nose down
    yaw: YAW_C * (fl + rr - fr - rl), // clockwise props minus counter-clockwise: + turns left
  };
}

/** The mixer: the inverse of wrench(). Returns motor thrusts in the MOTORS order (not clipped). */
export function mix(thrust: number, roll: number, pitch: number, yaw: number) {
  const t = thrust / 4;
  const r = roll / (4 * ARM_D);
  const p = pitch / (4 * ARM_D);
  const y = yaw / (4 * YAW_C);
  return [t + r - p + y, t - r - p - y, t - r + p + y, t + r + p - y];
}

/* ───────────── Planar quadrotor and the cascade (lesson: flight-control) ───────────── */

/** Seen from the front: y to the right, z up, φ counter-clockwise. */
export type PState = { y: number; z: number; phi: number; vy: number; vz: number; omega: number };

export const PQ = {
  m: 1.0,
  I: 0.01, // kg·m² about the roll axis
  arm: 0.2, // m from the centre to each rotor
  fMax: 9.81, // N per rotor: thrust-to-weight of 2
  maxTilt: toRad(35),
};

/** One explicit step of the planar dynamics. */
export function planarStep(s: PState, T: number, tau: number, dt: number): PState {
  const ay = (-T / PQ.m) * Math.sin(s.phi);
  const az = (T / PQ.m) * Math.cos(s.phi) - G;
  const alpha = tau / PQ.I;
  // semi-implicit Euler: new speeds, then positions with them (stable for the stiff tilt loop)
  const vy = s.vy + ay * dt;
  const vz = s.vz + az * dt;
  const omega = s.omega + alpha * dt;
  return { y: s.y + vy * dt, z: s.z + vz * dt, phi: s.phi + omega * dt, vy, vz, omega };
}

export const ZETA_OUT = 0.8;
export const ZETA_IN = 0.7;

/**
 * The cascade. Outer loop: position error → desired acceleration (PD, natural frequency wOut).
 * Convert to a tilt and a thrust. Inner loop: tilt error → torque (PD, natural frequency wIn).
 * Rotor thrusts are clipped to [0, fMax].
 */
export function cascade(s: PState, target: { y: number; z: number }, wOut: number, wIn: number) {
  const ay = wOut * wOut * (target.y - s.y) - 2 * ZETA_OUT * wOut * s.vy;
  const az = clampN(wOut * wOut * (target.z - s.z) - 2 * ZETA_OUT * wOut * s.vz, -0.5 * G, 0.8 * G);
  const phiRef = clampN(Math.atan2(-ay, G + az), -PQ.maxTilt, PQ.maxTilt);
  const T = (PQ.m * (G + az)) / Math.cos(phiRef);
  const tau = PQ.I * (wIn * wIn * (phiRef - s.phi) - 2 * ZETA_IN * wIn * s.omega);
  // two rotors, seen from the front: T = fL + fR, tau = arm (fR - fL)
  const fR = clampN(T / 2 + tau / (2 * PQ.arm), 0, PQ.fMax);
  const fL = clampN(T / 2 - tau / (2 * PQ.arm), 0, PQ.fMax);
  return { T: fL + fR, tau: PQ.arm * (fR - fL), phiRef, fL, fR };
}

/* ───────────── Wings (lessons: fixed-wing, vtol) ───────────── */

/** A small fixed-wing drone: 2 kg, 0.4 m² of wing. */
export const PLANE = { m: 2.0, S: 0.4 };
export const PLANE_WEIGHT = PLANE.m * G;
export const ALPHA_STALL = 14; // degrees

/** Lift coefficient against angle of attack (degrees): straight, rounding off, then a stall. */
export function cl(alphaDeg: number) {
  const a = alphaDeg;
  if (a <= 10) return 0.25 + 0.09 * a;
  if (a <= ALPHA_STALL) return 1.15 + 0.09 * (a - 10) - (0.09 / 8) * (a - 10) ** 2;
  const top = 1.15 + 0.36 - 0.18; // 1.33 at the stall angle
  if (a <= 16) return top - 0.175 * (a - ALPHA_STALL);
  return top - 0.35 - 0.015 * (a - 16);
}
export const CL_MAX = cl(ALPHA_STALL);

export const lift = (v: number, alphaDeg: number, S = PLANE.S) => 0.5 * RHO * v * v * S * cl(alphaDeg);
export const stallSpeed = (m = PLANE.m, S = PLANE.S) => Math.sqrt((2 * m * G) / (RHO * S * CL_MAX));

/** Turn radius for a level, banked turn. */
export const turnRadius = (v: number, bankDeg: number) => (v * v) / (G * Math.tan(toRad(bankDeg)));

/* ───────────── Quadplane transition (lesson: vtol) ───────────── */

export const TRANS = {
  alpha: 6, // degrees: the wing's angle while the lift rotors are still on
  push: 6, // N from the pusher propeller
  vCruise: 16,
  h0: 15, // m, starting height
  tEnd: 11,
  dt: 0.01,
};

/** Airspeed at which the wing alone carries the weight at the transition angle. */
export const fullWingSpeed = () => Math.sqrt(PLANE_WEIGHT / (0.5 * RHO * PLANE.S * cl(TRANS.alpha)));

export type TransSample = {
  t: number;
  v: number;
  h: number;
  wing: number; // N of lift from the wing
  rotors: number; // N from the lift rotors
  alpha: number;
  rotorsOn: boolean;
  stalled: boolean;
};

/**
 * Speed up with the pusher. Lift rotors hold the height and carry whatever the wing doesn't,
 * until the airspeed reaches `cutAt`. Then the autopilot holds height with the wing alone by
 * changing the angle of attack (up to 20°, past the stall if it has to).
 */
export function simulateTransition(cutAt: number) {
  const { dt, tEnd, h0, push, vCruise } = TRANS;
  const k = 0.5 * RHO * PLANE.S;
  let v = 0, h = h0, vz = 0, t = 0;
  let on = true;
  let crashedAt: number | null = null;
  let cutTime: number | null = null;
  let minH = h0;
  let stalledEver = false;
  const out: TransSample[] = [];
  while (t <= tEnd + 1e-9) {
    if (on && v >= cutAt) {
      on = false;
      cutTime = t;
    }
    let alpha = TRANS.alpha;
    let wing: number;
    let rotors = 0;
    const q = Math.max(1e-6, k * v * v);
    if (on) {
      // the rotors hold the height and carry whatever the wing doesn't
      wing = q * cl(alpha);
      if (wing > PLANE_WEIGHT) {
        alpha = (PLANE_WEIGHT / q - 0.25) / 0.09;
        wing = PLANE_WEIGHT;
      }
      rotors = PLANE_WEIGHT - wing;
    } else {
      // wing alone: ask for the lift that holds the height, by changing the angle of attack
      const want = PLANE_WEIGHT + PLANE.m * (1.0 * (h0 - h) - 2.0 * vz);
      alpha = clampN((want / q - 0.25) / 0.09, -2, 18);
      wing = q * cl(alpha);
    }
    const stalled = alpha > ALPHA_STALL;
    if (stalled) stalledEver = true;
    out.push({ t, v, h, wing: Math.min(wing, PLANE_WEIGHT), rotors, alpha, rotorsOn: on, stalled });
    if (crashedAt !== null) break;
    // vertical
    const lifted = wing + rotors;
    if (on) {
      vz = 0;
    } else {
      vz += ((lifted - PLANE_WEIGHT) / PLANE.m) * dt;
      h += vz * dt;
    }
    minH = Math.min(minH, h);
    if (h <= 0) {
      h = 0;
      crashedAt = t;
    }
    // horizontal: pusher against drag; holds cruise speed once there
    const cd = 0.04 + 0.05 * cl(alpha) ** 2 + (stalled ? 0.1 : 0) + (on ? 0.02 : 0);
    const drag = k * v * v * cd;
    const thrust = v >= vCruise ? Math.min(push, drag) : push;
    v = Math.max(0, v + ((thrust - drag) / PLANE.m) * dt);
    t += dt;
  }
  return { samples: out, cutTime, crashedAt, minH, heightLost: h0 - minH, stalledEver };
}
