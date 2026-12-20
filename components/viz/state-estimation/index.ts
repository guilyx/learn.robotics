/**
 * Visuals for the "state-estimation" chapter.
 * Every component exported here is usable by name inside lesson MDX.
 */
import { NoisyRange } from "./NoisyRange";
import { SmoothingLag } from "./SmoothingLag";
import { FuseGaussians } from "./FuseGaussians";
import { TiltFusion } from "./TiltFusion";
import { Kalman1D } from "./Kalman1D";
import { KalmanOverTime } from "./KalmanOverTime";

export const viz = {
  NoisyRange,
  SmoothingLag,
  FuseGaussians,
  TiltFusion,
  Kalman1D,
  KalmanOverTime,
};
