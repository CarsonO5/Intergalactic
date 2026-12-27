import type { CharacterId } from "../../shared/types.ts";

/** Each character flies their own signal flag. It marks them in the feed, the web and the recording view. */
const R = "#e4493a", Y = "#f5c33b", B = "#2456a6", W = "#ffffff", K = "#0a2530";
const FLAGS: Record<CharacterId, string> = {
  dorrit: `<path fill="${Y}" d="M0 0h20L0 16z"/><path fill="${R}" d="M20 0v16H0z"/>`,
  cyrus: `<path fill="${B}" d="M0 0h20v16H0z"/><path fill="${W}" d="M6 5h8v6H6z"/>`,
  nadia: `<path fill="${B}" d="M0 0h20v16H0z"/><path fill="${W}" d="M3 3h14v10H3z"/><path fill="${R}" d="M7 6h6v4H7z"/>`,
  marlo: `<path fill="${R}" d="M0 0h20v16H0z"/><path fill="${W}" d="M10 0h10v8H10zM0 8h10v8H0z"/>`,
  gus: `<path fill="${Y}" d="M0 0h20v16H0z"/><path fill="${K}" d="M10 0h10v8H10zM0 8h10v8H0z"/>`,
  hob: `<path fill="${B}" d="M0 0h20v16H0z"/><path fill="${W}" d="M0 5.3h20v5.4H0z"/>`,
  imogen: `<path fill="${R}" d="M0 0h6.7v16H0z"/><path fill="${W}" d="M6.7 0h6.6v16H6.7z"/><path fill="${B}" d="M13.3 0H20v16h-6.7z"/>`,
  winifred: `<path fill="${Y}" d="M0 0h10v16H0z"/><path fill="${B}" d="M10 0h10v16H10z"/>`,
  teo: `<path fill="${Y}" d="M0 0h20v16H0z"/><circle fill="${K}" cx="10" cy="8" r="4.5"/>`,
  ansel: `<path fill="${W}" d="M0 0h20v16H0z"/><path stroke="${R}" stroke-width="4" d="M0 0l20 16M20 0L0 16"/>`,
};

export const flagMarks = (id: CharacterId): string => FLAGS[id];
export const flag = (id: CharacterId): string => `<svg class="flag" viewBox="0 0 20 16" aria-hidden="true">${FLAGS[id]}</svg>`;
