import type { LocationId, Tile } from "./types.ts";

export const MAP_W = 48;
export const MAP_H = 27;

export type Ground = "grass" | "road" | "paving" | "water" | "planks" | "floor" | "wall" | "door" | "garden";
export type FurnitureKind =
  | "bed" | "desk" | "counter" | "oven" | "shelf" | "table" | "car" | "bench" | "fountain" | "press"
  | "exam" | "workbench" | "taps" | "roses" | "fence" | "tree" | "bandstand" | "crates" | "lamp" | "scale";

export interface Furniture { kind: FurnitureKind; x: number; y: number; w: number; h: number; solid: boolean }

export interface Place {
  id: LocationId;
  name: string;
  /** Full footprint, walls included */
  x: number; y: number; w: number; h: number;
  /** Interior places have walls, a floor and one door */
  door: Tile | null;
  wall: number;
  floor: number;
  /** Where the person who runs the place stands */
  work: Tile;
  /** Where everyone else stands */
  visit: Tile[];
}

const f = (kind: FurnitureKind, x: number, y: number, w = 1, h = 1, solid = true): Furniture => ({ kind, x, y, w, h, solid });

export const PLACES: Place[] = [
  { id: "home_winifred", name: "Winifred's house", x: 1, y: 2, w: 7, h: 6, door: [4, 7], wall: 0x7b4f8a, floor: 0xd9c7a8,
    work: [5, 4], visit: [[4, 5], [5, 5], [3, 5]] },
  { id: "garden", name: "the rose garden", x: 8, y: 2, w: 2, h: 6, door: null, wall: 0, floor: 0,
    work: [8, 6], visit: [[9, 6], [9, 7]] },
  { id: "home_ansel", name: "Ansel's house", x: 11, y: 2, w: 6, h: 6, door: [13, 7], wall: 0x3f7f86, floor: 0xcfd6c4,
    work: [14, 4], visit: [[13, 5], [14, 5], [12, 5]] },
  { id: "townhall", name: "the town hall", x: 18, y: 1, w: 12, h: 7, door: [23, 7], wall: 0xb8453a, floor: 0xe3d3b0,
    work: [23, 2], visit: [[22, 4], [25, 4], [23, 5], [21, 5], [26, 5], [20, 3]] },
  { id: "newspaper", name: "the newspaper office", x: 31, y: 2, w: 7, h: 6, door: [34, 7], wall: 0x46607e, floor: 0xd4cdbd,
    work: [33, 3], visit: [[34, 5], [33, 5], [35, 4], [32, 5]] },
  { id: "clinic", name: "the clinic", x: 39, y: 2, w: 8, h: 6, door: [42, 7], wall: 0x5aa39a, floor: 0xe6ece6,
    work: [41, 3], visit: [[43, 5], [42, 5], [44, 5], [41, 5]] },
  { id: "bakery", name: "the bakery", x: 1, y: 11, w: 9, h: 6, door: [9, 14], wall: 0xe08a3c, floor: 0xe9d5a8,
    work: [4, 13], visit: [[6, 13], [6, 14], [7, 13], [7, 15], [8, 13], [7, 12], [8, 15]] },
  { id: "home_teo", name: "Teo's cottage", x: 11, y: 11, w: 5, h: 5, door: [15, 13], wall: 0x6f8f3f, floor: 0xd8c39a,
    work: [13, 12], visit: [[13, 13], [13, 14], [12, 14]] },
  { id: "square", name: "the square", x: 17, y: 10, w: 14, h: 7, door: null, wall: 0, floor: 0,
    work: [20, 14], visit: [[21, 12], [26, 12], [22, 15], [25, 15], [19, 11], [28, 11], [27, 14], [21, 14], [26, 14], [23, 10], [24, 15]] },
  { id: "dock", name: "the dock", x: 32, y: 11, w: 14, h: 5, door: null, wall: 0, floor: 0,
    work: [44, 13], visit: [[43, 14], [41, 13], [39, 14], [37, 13], [35, 14], [36, 13]] },
  { id: "houseboat", name: "Hob's houseboat", x: 39, y: 17, w: 6, h: 5, door: [41, 17], wall: 0x2f6f9f, floor: 0xc9a878,
    work: [42, 19], visit: [[42, 20], [41, 19]] },
  { id: "garage", name: "the garage", x: 1, y: 20, w: 9, h: 6, door: [5, 20], wall: 0x5b6470, floor: 0xb9b9b4,
    work: [5, 22], visit: [[6, 22], [6, 23], [7, 23], [5, 24], [7, 22]] },
  { id: "shop", name: "the shop", x: 12, y: 20, w: 8, h: 6, door: [15, 20], wall: 0x2f8f6a, floor: 0xdfd2b4,
    work: [18, 22], visit: [[16, 22], [16, 23], [15, 22], [15, 23], [14, 21], [16, 21]] },
  { id: "bar", name: "the bar", x: 21, y: 20, w: 13, h: 6, door: [27, 20], wall: 0x8a3b52, floor: 0xb98a5e,
    work: [31, 22], visit: [[29, 22], [29, 23], [25, 23], [23, 23], [26, 23], [28, 23], [24, 22], [27, 22], [29, 21], [25, 21], [23, 21], [28, 24]] },
];

export const PLACE: Record<LocationId, Place> = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<LocationId, Place>;

export const FURNITURE: Furniture[] = [
  f("bed", 2, 3, 1, 1, false), f("desk", 6, 3), f("shelf", 5, 3),
  f("roses", 8, 3, 2, 3, false), f("fence", 10, 2, 1, 6),
  f("bed", 12, 3, 1, 1, false), f("shelf", 15, 3),
  f("desk", 22, 3, 3, 1), f("shelf", 19, 2), f("shelf", 28, 2), f("table", 27, 4),
  f("desk", 32, 4, 2, 1), f("press", 36, 5), f("bed", 36, 3, 1, 1, false),
  f("desk", 40, 4, 2, 1), f("exam", 44, 4, 2, 1), f("shelf", 45, 3),
  f("oven", 3, 12, 2, 1), f("counter", 5, 13, 1, 2), f("bed", 2, 15, 1, 1, false),
  f("bed", 12, 12, 1, 1, false), f("workbench", 14, 12),
  f("fountain", 23, 12, 2, 2), f("bench", 20, 14, 1, 1, false), f("bench", 27, 14, 1, 1, false), f("bandstand", 29, 15, 2, 2),
  f("scale", 34, 12), f("crates", 33, 15),
  f("bed", 40, 19, 1, 1, false), f("crates", 43, 18),
  f("car", 3, 22, 2, 2), f("workbench", 8, 21), f("bed", 2, 24, 1, 1, false),
  f("counter", 17, 22, 1, 2), f("shelf", 13, 22, 1, 2), f("bed", 18, 24, 1, 1, false),
  f("counter", 30, 22, 1, 2), f("taps", 32, 21), f("table", 24, 23), f("table", 27, 23),
  f("bed", 32, 24, 1, 1, false), f("bed", 22, 24, 1, 1, false),
  f("lamp", 17, 9), f("lamp", 30, 9), f("lamp", 10, 19), f("lamp", 35, 19),
  ...([
    [0, 0], [3, 0], [9, 0], [14, 0], [16, 1], [30, 0], [38, 1], [47, 0], [47, 4], [0, 4], [0, 11],
    [0, 18], [0, 23], [11, 22], [11, 25], [20, 24], [35, 22], [35, 25], [0, 14], [31, 11], [46, 9], [38, 9], [20, 21],
  ] as Tile[]).map(([x, y]) => f("tree", x, y)),
];

function buildGround(): Ground[][] {
  const g: Ground[][] = Array.from({ length: MAP_H }, () => Array<Ground>(MAP_W).fill("grass"));
  const rect = (x: number, y: number, w: number, h: number, kind: Ground) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j]?.[i] !== undefined) g[j]![i] = kind;
  };
  rect(37, 10, MAP_W - 37, MAP_H - 10, "water");
  rect(0, 8, MAP_W, 2, "road");
  rect(0, 17, 37, 2, "road");
  rect(10, 8, 1, 11, "road");
  rect(16, 8, 1, 11, "road");
  rect(17, 10, 14, 7, "paving");
  rect(31, 13, 6, 2, "road");
  rect(35, 13, 10, 2, "planks");
  rect(41, 15, 1, 2, "planks");
  rect(8, 2, 2, 6, "garden");
  for (const p of PLACES) {
    if (!p.door) continue;
    rect(p.x, p.y, p.w, p.h, "wall");
    rect(p.x + 1, p.y + 1, p.w - 2, p.h - 2, "floor");
    g[p.door[1]]![p.door[0]] = "door";
    // A short path from bottom-row doors up to the road
    if (p.y === 20) rect(p.door[0], 19, 1, 1, "road");
  }
  return g;
}

export const GROUND: Ground[][] = buildGround();

const solidTiles = new Set(
  FURNITURE.filter((i) => i.solid).flatMap((i) =>
    Array.from({ length: i.w * i.h }, (_, n) => `${i.x + (n % i.w)},${i.y + Math.floor(n / i.w)}`)),
);

export function walkable(x: number, y: number): boolean {
  const ground = GROUND[y]?.[x];
  return ground !== undefined && ground !== "wall" && ground !== "water" && !solidTiles.has(`${x},${y}`);
}

/** Lower is preferred. People keep to roads but will cut across grass. */
export function stepCost(x: number, y: number): number {
  const ground = GROUND[y]?.[x];
  return ground === "grass" ? 2.2 : ground === "garden" ? 4 : 1;
}

export function placeAt(x: number, y: number): LocationId | null {
  const tx = Math.round(x), ty = Math.round(y);
  return PLACES.find((p) => tx >= p.x && tx < p.x + p.w && ty >= p.y && ty < p.y + p.h)?.id ?? null;
}
