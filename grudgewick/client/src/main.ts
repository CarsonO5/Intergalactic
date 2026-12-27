import "@fontsource-variable/grandstander";
import "@fontsource-variable/familjen-grotesk";
import "@fontsource/old-standard-tt/400.css";
import "@fontsource/old-standard-tt/400-italic.css";
import "@fontsource/old-standard-tt/700.css";
import "./style.css";
import {
  LETTER_MAX, SPEEDS,
  type CharacterId, type ChatView, type GodKind, type Profile, type ServerMessage, type SlowUpdate, type Snapshot,
} from "../../shared/types.ts";
import { flag } from "./flags.ts";
import { Scene } from "./scene.ts";
import { clock, dramaView, esc, meterView, paperView, profileView, webView, type Cards } from "./ui.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Tab = "drama" | "web" | "paper";

let cards = {} as Cards;
let paperName = "";
let snap: Snapshot | null = null;
let slow: SlowUpdate | null = null;
let profile: Profile | null = null;
let selected: CharacterId | null = null;
let tab: Tab = "drama";
let webPick: CharacterId | null = null;
let paperDay: number | null = null;
let socket: WebSocket | null = null;

const scene = new Scene();
const send = (message: object) => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };

/** Only touch the page when something changed, so focus, scrolling and hovering survive. */
const painted = new Map<HTMLElement, string>();
function paint(el: HTMLElement, html: string): void {
  if (painted.get(el) === html) return;
  painted.set(el, html);
  el.innerHTML = html;
}

// ---- Connection -----------------------------------------------------------------------------

function connect(): void {
  socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  socket.onmessage = (event) => receive(JSON.parse(event.data as string) as ServerMessage | { type: "notice"; text: string });
  socket.onclose = () => {
    notice("Lost touch with the town. Reconnecting...", 0);
    setTimeout(connect, 1500);
  };
  socket.onopen = () => notice("", 0);
}

function receive(message: ServerMessage | { type: "notice"; text: string }): void {
  switch (message.type) {
    case "hello":
      cards = Object.fromEntries(message.cards.map((c) => [c.id, c])) as Cards;
      paperName = message.newspaper;
      document.title = message.town;
      $("town").textContent = message.town;
      makeTags();
      $("letter-to").innerHTML = message.cards.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
      break;
    case "snapshot": snap = message; scene.update(message); drawTop(); break;
    case "slow": slow = message; drawPanel(); paint($("meter"), meterView(message.meter)); drawBanner(); break;
    case "profile": if (message.id === selected) { profile = message; drawPanel(); } break;
    case "notice": notice(message.text); break;
  }
}

// ---- Top bar, banner and panel --------------------------------------------------------------

function drawTop(): void {
  if (!snap) return;
  $("clock").textContent = `Day ${snap.day}, ${clock(snap.minute)}`;
  $("pause").textContent = snap.paused ? "Play" : "Pause";
  for (const b of $("speeds").querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === snap.speed));
  drawBanner();
}

let noticeText = "", noticeUntil = 0;
function notice(text: string, ms = 5000): void {
  noticeText = text;
  noticeUntil = ms ? performance.now() + ms : Infinity;
  drawBanner();
}
function drawBanner(): void {
  const warning = noticeText && performance.now() < noticeUntil ? noticeText : "";
  const text = warning || slow?.meter.quiet || snap?.events.filter((e) => e.kind !== "stranger").map((e) => e.label).join(". ") || "";
  $("banner").textContent = text;
  $("banner").hidden = !text;
}

const TABS: [Tab, string][] = [["drama", "Drama"], ["web", "Who hates who"], ["paper", "Front page"]];
function drawPanel(): void {
  if (!slow || !snap) return;
  paint($("tabs"), TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${!selected && tab === id}">${label}</button>`).join(""));
  const live = selected && snap.characters.find((c) => c.id === selected);
  paint($("panel"), selected && live
    ? profileView(cards[selected], live, profile, slow.relationships, cards)
    : tab === "drama" ? dramaView(slow.drama, cards, snap.day)
    : tab === "web" ? webView(slow.relationships, cards, webPick)
    : paperView(slow.papers, paperDay, paperName));
}

function select(id: CharacterId | null): void {
  selected = id;
  profile = null;
  if (id) send({ type: "inspect", id });
  drawPanel();
  $("panel").scrollTop = 0;
}
setInterval(() => { if (selected) send({ type: "inspect", id: selected }); }, 2000);

$("side").addEventListener("click", (event) => {
  const el = (event.target as Element).closest<HTMLElement>("[data-tab],[data-back],[data-web],[data-pick],[data-paper],#stop-ai");
  if (!el) return;
  if (el.id === "stop-ai") return send({ type: "stop_ai", on: !slow?.meter.stopped });
  const d = el.dataset;
  if (d.tab) { tab = d.tab as Tab; select(null); }
  else if (d.back !== undefined) select(null);
  else if (d.web !== undefined) { webPick = d.web === webPick ? null : ((d.web || null) as CharacterId | null); drawPanel(); }
  else if (d.pick) select(d.pick as CharacterId);
  else if (d.paper) { paperDay = Number(d.paper); drawPanel(); }
});
$("side").addEventListener("keydown", (event) => {
  const node = (event.target as Element).closest<HTMLElement>("g[data-web]");
  if (node && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); node.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
});

// ---- Controls -------------------------------------------------------------------------------

$("speeds").innerHTML = SPEEDS.map((s) => `<button type="button" data-speed="${s}">${s}x</button>`).join("");
$("speeds").addEventListener("click", (e) => { const s = (e.target as HTMLElement).dataset.speed; if (s) send({ type: "speed", value: Number(s) }); });
$("pause").addEventListener("click", () => send({ type: "pause", on: !snap?.paused }));
$("record").addEventListener("click", () => setRecording(true));

const GOD: [GodKind, string][] = [["power_outage", "Cut the power"], ["lost_wallet", "Lose a wallet"], ["festival", "Throw a festival"], ["anonymous_letter", "Send a letter"], ["stranger", "Bring in a stranger"]];
$("god").innerHTML = `<p>Meddle:</p>${GOD.map(([k, label]) => `<button type="button" data-god="${k}">${label}</button>`).join("")}`;
$("god").addEventListener("click", (e) => {
  const kind = (e.target as HTMLElement).dataset.god as GodKind | undefined;
  if (kind === "anonymous_letter") $<HTMLDialogElement>("letter").showModal();
  else if (kind) send({ type: "god", kind });
});

const letter = $<HTMLDialogElement>("letter"), letterText = $<HTMLTextAreaElement>("letter-text");
letterText.maxLength = LETTER_MAX;
const countLetter = () => { $("letter-count").textContent = `${LETTER_MAX - letterText.value.length} characters left`; };
letterText.addEventListener("input", countLetter);
countLetter();
letter.addEventListener("close", () => {
  if (letter.returnValue === "send") {
    send({ type: "god", kind: "anonymous_letter", text: letterText.value, to: $<HTMLSelectElement>("letter-to").value });
    letterText.value = "";
    countLetter();
  }
  letter.returnValue = "";
});

function setRecording(on: boolean): void {
  scene.recording = on;
  document.body.classList.toggle("recording", on);
  history.replaceState(null, "", on ? "#record" : location.pathname);
  if (on) notice("", 0);
  scene.app.resize();
}
addEventListener("keydown", (e) => {
  if (letter.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "v" || e.key === "V") setRecording(!scene.recording);
  else if (e.key === "Escape" && scene.recording) setRecording(false);
  else if (e.key === " " && !(e.target as Element).closest?.("button,g,select,textarea")) { e.preventDefault(); send({ type: "pause", on: !snap?.paused }); }
});

// ---- Name tags, bubbles and the recording view ----------------------------------------------

const tags = new Map<CharacterId, HTMLButtonElement>();
function makeTags(): void {
  tags.forEach((t) => t.remove());
  for (const c of Object.values(cards)) {
    const tag = document.createElement("button");
    tag.type = "button";
    tag.className = "tag";
    tag.textContent = c.first;
    tag.addEventListener("click", () => select(c.id));
    $("labels").append(tag);
    tags.set(c.id, tag);
  }
}

const bubbles = new Map<string, HTMLElement>();
interface Bubble { key: string; who: CharacterId; to?: CharacterId; text: string; kind: "say" | "think" | "wait" }

function wantedBubbles(s: Snapshot): Bubble[] {
  const says = s.chats.map((c): Bubble => (c.line
    ? { key: `chat${c.id}`, who: c.line.speaker, to: c.line.speaker === c.a ? c.b : c.a, text: c.line.text, kind: "say" }
    : { key: `chat${c.id}`, who: c.a, text: "...", kind: "wait" }));
  const thinks = s.thoughts.map((t): Bubble => ({ key: `think${t.who}`, who: t.who, text: t.text, kind: "think" }));
  // One voice at a time in the recording view
  return scene.recording ? [...says.filter((b) => !star || b.key === `chat${star.id}`), ...(says.length ? [] : thinks.slice(0, 1))] : [...says, ...thinks];
}

let star: ChatView | null = null;

function drawLabels(): void {
  requestAnimationFrame(drawLabels);
  if (!snap || !tags.size) return;
  const stage = $("stage").getBoundingClientRect();

  star = snap.chats.find((c) => c.id === star?.id) ?? snap.chats.find((c) => c.line) ?? snap.chats[0] ?? null;
  if (scene.recording) {
    scene.follow(star?.line?.speaker ?? star?.a ?? snap.thoughts[0]?.who ?? followSomeone(snap));
    drawHook();
  }

  const placedTags: { x: number; y: number; w: number }[] = [];
  const spots = snap.characters.map((c) => ({ c, at: scene.screen(c.id, "feet")! })).sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
  for (const { c, at } of spots) {
    const tag = tags.get(c.id)!;
    // In a crowd, stack the names instead of printing them over each other
    const [w, line] = [tag.offsetWidth, tag.offsetHeight * 0.8];
    for (const p of placedTags) if (Math.abs(p.x - at.x) < (p.w + w) / 2 - 4 && Math.abs(p.y - at.y) < line) at.y = p.y + line;
    placedTags.push({ x: at.x, y: at.y, w });
    tag.style.transform = `translate(-50%, 0) translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    tag.classList.toggle("asleep", c.asleep);
    tag.classList.toggle("selected", c.id === selected);
    const label = c.asleep ? `${cards[c.id].first} z z` : cards[c.id].first;
    if (tag.textContent !== label) tag.textContent = label;
    if (tag.title !== c.activity) tag.title = c.activity;
  }

  const wanted = wantedBubbles(snap);
  for (const [key, el] of bubbles) if (!wanted.some((b) => b.key === key)) { el.remove(); bubbles.delete(key); }
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  for (const b of wanted) {
    let el = bubbles.get(b.key);
    if (!el) {
      el = document.createElement("div");
      $("labels").append(el);
      bubbles.set(b.key, el);
    }
    const id = `${b.kind}|${b.who}|${b.text}`;
    if (el.dataset.id !== id) {
      el.dataset.id = id;
      el.className = `bubble ${b.kind}`;
      el.innerHTML = b.kind === "wait" ? "<i></i><i></i><i></i>" : `<b>${esc(cards[b.who].first)}</b>${esc(b.text)}`;
    }
    const head = scene.screen(b.who, "head")!;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const top = scene.recording && !$("hook").hidden ? $("hook").offsetTop + $("hook").offsetHeight + 10 : 6;
    const x = Math.min(stage.width - w - 6, Math.max(6, head.x - w / 2));
    // Sit above both people when the listener would otherwise be hidden behind the words
    const listener = b.to && scene.screen(b.to, "head");
    const covers = listener && listener.x > x - 8 && listener.x < x + w + 8 && listener.y < head.y;
    let y = Math.max(top, (covers ? listener.y : head.y) - h - 10);
    for (const p of placed) if (x < p.x + p.w && x + w > p.x && y < p.y + p.h + 6 && y + h > p.y) y = p.y - h - 8 > top ? p.y - h - 8 : p.y + p.h + 8;
    placed.push({ x, y, w, h });
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    el.style.setProperty("--tail", `${Math.min(w - 18, Math.max(18, head.x - x)).toFixed(0)}px`);
    el.classList.toggle("low", y > head.y);
  }
}

let followed: { id: CharacterId; until: number } | null = null;
/** Between conversations, drift to whoever is on the move. */
function followSomeone(s: Snapshot): CharacterId {
  if (!followed || performance.now() > followed.until) {
    const awake = s.characters.filter((c) => !c.asleep);
    const pick = awake.find((c) => c.activity.startsWith("marching") || c.activity.startsWith("bursting")) ?? awake.find((c) => c.moving) ?? awake[0] ?? s.characters[0]!;
    followed = { id: pick.id, until: performance.now() + 6000 };
  }
  return followed.id;
}

/** The card at the top of the vertical view: enough for a stranger to follow the feud. */
function drawHook(): void {
  if (!snap || !slow) return;
  let html = "";
  if (star) {
    const [a, b] = [cards[star.a], cards[star.b]];
    const [ab, ba] = [star.a, star.b].map((from, i) => slow!.relationships.find((r) => r.from === from && r.to === (i ? star!.a : star!.b))!);
    const strong = Math.abs(ab!.score) >= Math.abs(ba!.score) ? ab! : ba!;
    const [me, them] = strong === ab ? [a, b] : [b, a];
    const verb = strong.score <= -40 ? "can't stand" : strong.score < -10 ? "doesn't trust" : strong.score < 25 ? "is sizing up" : "trusts";
    html = `<p class="versus">${flag(me.id)}<span>${esc(me.first)} ${verb} ${esc(them.first)}</span>${flag(them.id)}</p>
      <p class="why">"${esc(strong.reason)}"</p><p class="psst"><b>${esc(me.first)}'s secret:</b> ${esc(me.secret)}</p>`;
  } else {
    const top = slow.drama.find((d) => d.importance >= 7) ?? slow.drama[0];
    if (top) html = `<p class="versus"><span>Earlier today</span></p><p class="why">${esc(top.text)}</p>`;
    if (top && top.day !== snap.day) html = html.replace("Earlier today", `Day ${top.day}`);
  }
  $("hook").hidden = !html;
  paint($("hook"), html);
}

// ---- Go -------------------------------------------------------------------------------------

scene.onPick = (id) => select(id);
await Promise.all([document.fonts.load('700 19px "Grandstander Variable"'), document.fonts.load('400 16px "Familjen Grotesk Variable"')]);
await scene.start($("canvas"));
connect();
drawLabels();
if (location.hash === "#record") setRecording(true);
