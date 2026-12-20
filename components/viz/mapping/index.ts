/**
 * Visuals for the "mapping" chapter.
 * Every component exported here is usable by name inside lesson MDX.
 */
import { TimeOfFlight } from "./TimeOfFlight";
import { LidarScan } from "./LidarScan";
import { LidarFailures } from "./LidarFailures";
import { BeamCells } from "./BeamCells";
import { LogOddsCell } from "./LogOddsCell";
import { OccupancyBuilder } from "./OccupancyBuilder";
import { SlamLoop } from "./SlamLoop";

export const viz = {
  TimeOfFlight,
  LidarScan,
  LidarFailures,
  BeamCells,
  LogOddsCell,
  OccupancyBuilder,
  SlamLoop,
};
