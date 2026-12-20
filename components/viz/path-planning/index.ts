/**
 * Visuals for the "path-planning" chapter.
 * Every component exported here is usable by name inside lesson MDX.
 */
import { GridGraph } from "./GridGraph";
import { BFSGrid } from "./BFSGrid";
import { DijkstraGrid } from "./DijkstraGrid";
import { AStarCompare } from "./AStarCompare";
import { HeuristicBars } from "./HeuristicBars";
import { RRTGrow } from "./RRTGrow";
import { CSpaceArm } from "./CSpaceArm";

export const viz = {
  GridGraph,
  BFSGrid,
  DijkstraGrid,
  AStarCompare,
  HeuristicBars,
  RRTGrow,
  CSpaceArm,
};
