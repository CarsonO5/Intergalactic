import { MAP_H, MAP_W, stepCost, walkable } from "../../shared/map.ts";
import type { Tile } from "../../shared/types.ts";

const DIRS: Tile[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** A* over the tile map. Returns the tiles after the start, [] if already there, or null if unreachable. */
export function findPath(from: Tile, to: Tile): Tile[] | null {
  const key = (x: number, y: number) => y * MAP_W + x;
  if (!walkable(to[0], to[1])) return null;
  const start = key(...from), goal = key(...to);
  if (start === goal) return [];
  const guess = (x: number, y: number) => Math.hypot(x - to[0], y - to[1]);
  const cost = new Float64Array(MAP_W * MAP_H).fill(Infinity);
  const came = new Int32Array(MAP_W * MAP_H).fill(-1);
  const open: { k: number; f: number }[] = [{ k: start, f: guess(...from) }];
  cost[start] = 0;
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.f < open[best]!.f) best = i;
    const { k } = open.splice(best, 1)[0]!;
    if (k === goal) {
      const path: Tile[] = [];
      for (let at = goal; at !== start; at = came[at]!) path.unshift([at % MAP_W, Math.floor(at / MAP_W)]);
      return path;
    }
    const x = k % MAP_W, y = Math.floor(k / MAP_W);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!walkable(nx, ny)) continue;
      // No squeezing diagonally past a wall corner
      if (dx && dy && (!walkable(x + dx, y) || !walkable(x, y + dy))) continue;
      const next = cost[k]! + stepCost(nx, ny) * (dx && dy ? Math.SQRT2 : 1);
      const nk = key(nx, ny);
      if (next < cost[nk]!) {
        cost[nk] = next;
        came[nk] = k;
        open.push({ k: nk, f: next + guess(nx, ny) });
      }
    }
  }
  return null;
}
