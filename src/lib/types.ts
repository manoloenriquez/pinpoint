/** Shared domain contracts. All distances are yards; all coordinates are yards in hole space unless noted. */

export interface Point {
  x: number;
  y: number;
}
export type Polygon = Point[];

export type Units = 'yards' | 'meters';
export type Hand = 'right' | 'left';

export const CLUB_CATEGORIES = ['driver', 'wood', 'hybrid', 'iron', 'wedge', 'custom'] as const;
export type ClubCategory = (typeof CLUB_CATEGORIES)[number];

export interface Club {
  id: string;
  name: string;
  /** At most 4 characters, e.g. "D", "3W", "7i", "56°". */
  shortName: string;
  category: ClubCategory;
  loft: number | null;
  /** Position in the bag, 0-based. */
  order: number;
  createdAt: number;
}

/** `measured` = launch monitor or other device. `estimated` = judged by eye. */
export type ShotSource = 'measured' | 'estimated';
export type ShotInput = 'keypad' | 'grid' | 'csv' | 'sample';
export const SHOT_QUALITIES = ['flush', 'ok', 'mishit'] as const;
export type ShotQuality = (typeof SHOT_QUALITIES)[number];

export interface Shot {
  id: string;
  sessionId: string;
  clubId: string;
  /** Forward carry along the target line, yards, >= 0. */
  carry: number;
  /** Signed lateral deviation, yards. Positive is right of the target line, for every golfer. */
  lateral: number;
  quality: ShotQuality;
  source: ShotSource;
  input: ShotInput;
  notes: string;
  createdAt: number;
}

export interface Session {
  id: string;
  name: string;
  startedAt: number;
  /** null while the session is in progress. At most one session is in progress. */
  endedAt: number | null;
  /** Default source for shots logged from the keypad. Grid entries are always estimated. */
  source: ShotSource;
  notes: string;
}

/**
 * An editable shape. `points` are control points; the painted and classified outline is
 * `featurePath(points, smooth)`. `islands` are cut-outs (dry land inside water).
 */
export interface CourseShape {
  id: string;
  points: Polygon;
  smooth: boolean;
  islands?: Polygon[];
}

export type TreeKind = 'broadleaf' | 'conifer';
/** Visual only: trees never affect a simulation. */
export interface Tree {
  id: string;
  x: number;
  y: number;
  /** Canopy radius, yards. */
  r: number;
  kind: TreeKind;
}

export interface Hole {
  id: string;
  name: string;
  par: 3 | 4 | 5;
  /** Card yardage, played along the intended line. Informational: geometry drives every calculation. */
  distance: number;
  description: string;
  tee: Point;
  flag: Point;
  green: CourseShape;
  fairways: CourseShape[];
  bunkers: CourseShape[];
  water: CourseShape[];
  /** Outside this shape is out of bounds. null = no out of bounds. */
  boundary: CourseShape | null;
  trees: Tree[];
  /** Seeds decorative terrain so a hole always looks the same. */
  terrainSeed: number;
  isSample: boolean;
  createdAt: number;
  updatedAt: number;
}

export const LIES = ['green', 'fairway', 'rough', 'bunker', 'water', 'ob'] as const;
export type Lie = (typeof LIES)[number];

export type SamplingModel = 'smoothed' | 'empirical' | 'normal';
export const SIM_COUNTS = [1000, 10000, 50000] as const;
export type SimCount = (typeof SIM_COUNTS)[number];

export interface Settings {
  golferName: string;
  hand: Hand;
  units: Units;
  /** 0 = conservative, 0.5 = balanced, 1 = aggressive. */
  risk: number;
  simCount: SimCount;
  model: SamplingModel;
  excludeOutliers: boolean;
  /** false until the golfer chooses sample data or their own profile. */
  onboarded: boolean;
}

/** Hard validation limits, shared by forms and CSV import. Yards. */
export const LIMITS = { maxCarry: 450, maxLateral: 200, maxNotes: 280, maxName: 40 } as const;
