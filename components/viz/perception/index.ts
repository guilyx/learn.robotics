/**
 * Visuals for the "perception" chapter.
 * Every component exported here is usable by name inside lesson MDX.
 */
import { PinholeCamera } from "./PinholeCamera";
import { StereoDepth } from "./StereoDepth";
import { DepthToCloud } from "./DepthToCloud";
import { FitShowdown } from "./FitShowdown";
import { RansacStepper } from "./RansacStepper";
import { DetectorScene } from "./DetectorScene";
import { IouBoxes } from "./IouBoxes";

export const viz = {
  PinholeCamera,
  StereoDepth,
  DepthToCloud,
  FitShowdown,
  RansacStepper,
  DetectorScene,
  IouBoxes,
};
