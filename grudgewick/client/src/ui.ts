import type { CharacterCard, CharacterId, DramaItem, Meter, Paper, Profile, Relationship } from "../../shared/types.ts";
import { flag, flagMarks } from "./flags.ts";

export type Cards = Record<CharacterId, CharacterCard>;

/** Everything from the server is text written by a model or a viewer, so it is always escaped. */
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function clock(minute: number): string {
  const m = Math.floor(minute);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
const usd = (n: number, digits = 2) => `$${n.toFixed(digits)}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const signed = (n: number) => (Math.round(n) > 0 ? `+${Math.round(n)}` : String(Math.round(n)));

export function dramaView(items: DramaItem[], cards: Cards, today: number): string {
  if (!items.length) return `<p class="empty">Nothing worth gossiping about yet. Give it a minute, or meddle using the buttons below the map.</p>`;
  const biggest = [...items].filter((i) => i.day === today).sort((a, b) => b.importance - a.importance || b.id - a.id)[0];
  const rest = items.filter((i) => i !== biggest);
  const row = (i: DramaItem, big = false) => `
    <li class="${big ? "big" : ""} ${i.importance >= 8 ? "hot" : ""}">
      <span class="flags">${i.people.slice(0, 3).map(flag).join("")}</span>
      <div><p>${esc(i.text)}</p><time>Day ${i.day}, ${clock(i.minute)}</time></div>
    </li>`;
  return `${biggest ? `<h2>Biggest moment today</h2><ul class="drama">${row(biggest, true)}</ul>` : ""}
    ${rest.length ? `<h2>Latest</h2><ul class="drama">${rest.map((i) => row(i)).join("")}</ul>` : ""}`;
}

const RING: CharacterId[] = ["dorrit", "cyrus", "nadia", "marlo", "gus", "hob", "imogen", "winifred", "teo", "ansel"];

export function webView(rels: Relationship[], cards: Cards, picked: CharacterId | null): string {
  const at = (id: CharacterId, r = 128) => {
    const a = (RING.indexOf(id) / RING.length) * Math.PI * 2 - Math.PI / 2;
    return [180 + Math.cos(a) * r, 178 + Math.sin(a) * r] as const;
  };
  const lines = rels
    .filter((r) => Math.abs(r.score) >= 25)
    .sort((a, b) => Math.abs(a.score) - Math.abs(b.score))
    .map((r) => {
      const [x1, y1] = at(r.from), [x2, y2] = at(r.to);
      // Each direction bows its own way, so one-sided feelings stay visible
      const [mx, my] = [(x1 + x2) / 2 + (y2 - y1) * 0.12, (y1 + y2) / 2 - (x2 - x1) * 0.12];
      const faded = picked && r.from !== picked && r.to !== picked;
      return `<path d="M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}" class="${r.score < 0 ? "bad" : "good"}${faded ? " faded" : ""}" stroke-width="${(Math.abs(r.score) / 18).toFixed(1)}"/>`;
    }).join("");
  const nodes = RING.map((id) => {
    const [x, y] = at(id), [lx, ly] = at(id, 153);
    const anchor = Math.abs(lx - 180) < 60 ? "middle" : lx > 180 ? "start" : "end";
    return `<g class="node${picked === id ? " picked" : ""}" data-web="${id}" tabindex="0" role="button" aria-label="Show ${cards[id].first}'s relationships">
      <circle cx="${x}" cy="${y}" r="17"/><svg x="${x - 11}" y="${y - 8.8}" width="22" height="17.6" viewBox="0 0 20 16">${flagMarks(id)}</svg>
      <text x="${lx}" y="${ly + (ly < 178 ? 0 : 9)}" text-anchor="${anchor}">${esc(cards[id].first)}</text></g>`;
  }).join("");
  const list = picked
    ? `<h2>How ${esc(cards[picked].first)} feels</h2>${feelings(rels.filter((r) => r.from === picked), cards)}`
    : `<h2>Strongest feelings</h2>${feelings([...rels].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 8), cards, true)}`;
  return `<svg class="web" viewBox="-40 6 440 344" role="group" aria-label="Relationship web">${lines}${nodes}</svg>
    <p class="key"><span class="bad">Grudge</span><span class="good">Friendship</span> Thicker means stronger. ${picked ? `<button type="button" data-web="">Show everyone</button>` : "Pick someone to see only their side."}</p>${list}`;
}

function feelings(rels: Relationship[], cards: Cards, both = false): string {
  return `<ul class="feelings">${[...rels].sort((a, b) => a.score - b.score).map((r) => `
    <li><span class="score ${r.score < 0 ? "bad" : "good"}">${signed(r.score)}</span>
      <div><button type="button" data-pick="${r.to}">${both ? `${esc(cards[r.from].first)} on ${esc(cards[r.to].first)}` : esc(cards[r.to].first)}</button><p>${esc(r.reason)}</p></div></li>`).join("")}</ul>`;
}

export function profileView(card: CharacterCard, live: { activity: string }, p: Profile | null, rels: Relationship[], cards: Cards): string {
  const memories = p?.memories.map((m) => `
    <li><p>${esc(m.text)}</p>
      <small>${m.old ? "Before you arrived" : `Day ${m.day}, ${clock(m.minute)}`}. ${m.source === "gossip" ? "Heard as gossip" : "Knows firsthand"}. Importance ${m.importance}.</small>
      ${m.truth && !m.isTrue ? `<p class="truth">What really happened: ${esc(m.truth)}</p>` : ""}</li>`).join("") ?? "";
  return `
    <button type="button" class="back" data-back>Back to the town</button>
    <div class="who">${flag(card.id)}<div><h2>${esc(card.name)}</h2><p>${card.age}, ${esc(card.job)}. ${esc(capital(card.traits.join(", ")))}.</p></div></div>
    <dl>
      <dt>Right now</dt><dd>${esc(capital(live.activity))}</dd>
      <dt>Mood</dt><dd>${esc(capital(p?.mood ?? ""))}</dd>
      <dt>Goal today</dt><dd>${esc(capital(p?.goal ?? ""))}</dd>
      <dt>Carrying</dt><dd>${esc(capital(p?.items.join(", ") || "nothing"))}</dd>
      <dt>Wants</dt><dd>${esc(card.want)}</dd>
      <dt>Started out furious because</dt><dd>${esc(card.grudge)}</dd>
    </dl>
    <p class="secret"><b>Only you know this</b>${esc(card.secret)}</p>
    <h2>On ${esc(card.first)}'s mind</h2><ul class="memories">${memories}</ul>
    <h2>How ${esc(card.first)} feels</h2>${feelings(rels.filter((r) => r.from === card.id), cards)}`;
}

export function paperView(papers: Paper[], day: number | null, name: string): string {
  const paper = papers.find((p) => p.day === day) ?? papers[0];
  if (!paper) return `<p class="empty">The first edition comes out on the morning of day 2. Imogen is still collecting quotes.</p>`;
  const others = papers.length > 1 ? `<div class="editions" role="group" aria-label="Editions">${papers.map((p) => `<button type="button" data-paper="${p.day}" aria-pressed="${p === paper}">Day ${p.day}</button>`).join("")}</div>` : "";
  return `${others}<article class="paper">
      <header><h2>${esc(name)}</h2><p>Day ${paper.day}. Written, edited and defended by Imogen Sprat.</p></header>
      <h3>${esc(paper.headline)}</h3><p class="lead">${esc(paper.lead)}</p>
      <h4>${esc(paper.second_headline)}</h4><p>${esc(paper.second_story)}</p>
      <h4>Heard around the harbor</h4><p>${esc(paper.gossip)}</p>
      <h4>Letters</h4><p>${esc(paper.letter)} <em>${esc(paper.letter_signed)}</em></p>
    </article>`;
}

export function meterView(m: Meter): string {
  const share = m.budget > 0 ? Math.min(100, (m.spentToday / m.budget) * 100) : 100;
  const callShare = m.maxCalls > 0 ? Math.min(100, (m.callsToday / m.maxCalls) * 100) : 100;
  return `
    ${m.mock ? `<p class="mock">Practice mode. Lines are canned and these dollars are pretend.</p>` : ""}
    <div class="gauge"><p><b>${usd(m.spentToday, 3)}</b> of ${usd(m.budget)} spent today</p><div class="bar"><i style="width:${share}%"></i></div></div>
    <div class="gauge"><p><b>${m.callsToday}</b> of ${m.maxCalls} calls today</p><div class="bar"><i style="width:${callShare}%"></i></div></div>
    <p class="rates"><span><b>${m.perTownDay === null ? "After day 1" : usd(m.perTownDay, 3)}</b> per town day</span>
      <span title="Your average on days you watched, times 30"><b>${m.projectedMonth === null ? "$0.00" : usd(m.projectedMonth)}</b> a month at this rate</span></p>
    <button type="button" id="stop-ai" class="${m.stopped ? "resume" : "stop"}">${m.stopped ? "Allow AI calls again" : "Stop all AI calls"}</button>`;
}
