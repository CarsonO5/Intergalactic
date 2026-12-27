import { Application, Container, Graphics, Text } from "pixi.js";
import { FURNITURE, GROUND, MAP_H, MAP_W, PLACES, type Furniture } from "../../shared/map.ts";
import type { CharacterId, Snapshot } from "../../shared/types.ts";

/** Map units per tile. The whole map is then scaled to fit the window or follow the camera. */
export const T = 32;

interface Look { coat: number; trim: number; skin: number; hair: number; extra: (g: Graphics) => void }

const LOOKS: Record<CharacterId, Look> = {
  dorrit: { coat: 0xe8763a, trim: 0xfff4e0, skin: 0xf0c4a0, hair: 0xd9d9de, extra: (g) => g.ellipse(0, -35, 9, 6).fill(0xffffff).rect(-7, -33, 14, 5).fill(0xffffff).rect(-5, -16, 10, 13).fill(0xfff4e0) },
  cyrus: { coat: 0x2f7d5b, trim: 0xd9b45a, skin: 0xd9a37c, hair: 0x4a3b32, extra: (g) => g.rect(-7, -25, 5, 3).stroke({ color: 0x222222, width: 1 }).rect(2, -25, 5, 3).stroke({ color: 0x222222, width: 1 }).rect(-1.5, -17, 3, 11).fill(0xd9b45a) },
  nadia: { coat: 0x7d8ea3, trim: 0xffffff, skin: 0xb97f56, hair: 0x201a1c, extra: (g) => g.roundRect(-9, -31, 4, 15, 2).fill(0x201a1c).roundRect(5, -31, 4, 15, 2).fill(0x201a1c).rect(6, -13, 6, 8).fill(0xf5e9c9) },
  marlo: { coat: 0x3b2a4a, trim: 0xe4493a, skin: 0x8e5a3c, hair: 0x7b3fa0, extra: (g) => g.poly([-8, -31, 1, -39, 9, -31]).fill(0x7b3fa0).rect(-3, -17, 6, 3).fill(0xe4493a) },
  gus: { coat: 0x35507a, trim: 0x8a9bb5, skin: 0xe0ab85, hair: 0x6b4428, extra: (g) => g.roundRect(-8, -35, 16, 5, 2).fill(0xc0392b).rect(-10, -31, 9, 2).fill(0xc0392b).roundRect(-6, -23, 12, 6, 3).fill(0x6b4428) },
  hob: { coat: 0xf2c12e, trim: 0xd29f12, skin: 0xd99a78, hair: 0xf2f2f2, extra: (g) => g.poly([-10, -30, 0, -40, 10, -30]).fill(0xf2c12e).roundRect(-7, -23, 14, 9, 5).fill(0xf2f2f2) },
  imogen: { coat: 0xb03a5b, trim: 0xffffff, skin: 0xf2cba8, hair: 0xb5421f, extra: (g) => g.circle(0, -36, 5).fill(0xb5421f).rect(4, -37, 11, 2).fill(0xf5c33b) },
  winifred: { coat: 0x6a3d8f, trim: 0xf5c33b, skin: 0x7c4a30, hair: 0x2a2024, extra: (g) => g.ellipse(0, -34, 10, 6).fill(0x2a2024).poly([-8, -17, -4, -17, 8, -5, 8, -1]).fill(0xf5c33b) },
  teo: { coat: 0x8a9a3b, trim: 0x5d4630, skin: 0xc98d62, hair: 0x2f2019, extra: (g) => g.circle(-5, -33, 4).circle(1, -35, 4).circle(6, -32, 4).fill(0x2f2019).rect(-9, -7, 18, 3).fill(0x5d4630) },
  ansel: { coat: 0xffffff, trim: 0x3f9c96, skin: 0xf3d2b8, hair: 0xe0b85a, extra: (g) => g.poly([-8, -28, -8, -35, 8, -33, 8, -29]).fill(0xe0b85a).moveTo(-4, -17).quadraticCurveTo(0, -8, 4, -17).stroke({ color: 0x3f9c96, width: 2 }) },
};

const shade = (color: number, by: number): number => {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * by)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const noise = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

interface Actor { box: Container; body: Graphics; head: Graphics; blanket: Graphics; x: number; y: number; tx: number; ty: number; moving: boolean; asleep: boolean; step: number; face: number }

export class Scene {
  readonly app = new Application();
  readonly actors = new Map<CharacterId, Actor>();
  private readonly world = new Container();
  private readonly people = new Container();
  private readonly waves = new Graphics();
  private readonly night = new Graphics();
  private readonly glow = new Graphics();
  private readonly bunting = new Graphics();
  private readonly wallet = new Graphics();
  private visitor: Actor | null = null;
  private latest: Snapshot | null = null;
  private time = 0;
  private camera = { x: (MAP_W * T) / 2, y: (MAP_H * T) / 2, scale: 1 };
  private focus: CharacterId | null = null;
  recording = false;
  onPick: (id: CharacterId) => void = () => {};

  async start(host: HTMLElement): Promise<void> {
    await this.app.init({ background: 0x9ac47c, antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true, resizeTo: host });
    host.append(this.app.canvas);
    this.world.addChild(drawGround(), this.waves, drawBuildings(), ...signs(), this.bunting, this.wallet, this.people, this.night, this.glow);
    this.app.stage.addChild(this.world);
    this.people.sortableChildren = true;
    drawBunting(this.bunting);
    this.wallet.roundRect(-7, -5, 14, 10, 2).fill(0x7a4a24).rect(-7, -1, 14, 2).fill(0xf5c33b);
    for (const [id, look] of Object.entries(LOOKS) as [CharacterId, Look][]) {
      const actor = makeActor(look);
      actor.box.eventMode = "static";
      actor.box.cursor = "pointer";
      actor.box.on("pointertap", () => this.onPick(id));
      this.actors.set(id, actor);
      this.people.addChild(actor.box);
    }
    this.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
  }

  update(s: Snapshot): void {
    const first = !this.latest;
    this.latest = s;
    for (const c of s.characters) {
      const a = this.actors.get(c.id)!;
      Object.assign(a, { tx: c.x * T + T / 2, ty: c.y * T + T / 2 + 8, moving: c.moving, asleep: c.asleep });
      if (first) [a.x, a.y] = [a.tx, a.ty];
    }
    // Pairs in conversation turn to face each other
    for (const chat of s.chats) {
      const [a, b] = [this.actors.get(chat.a)!, this.actors.get(chat.b)!];
      a.face = b.tx >= a.tx ? 1 : -1;
      b.face = -a.face;
    }
    if (s.visitor && !this.visitor) {
      this.visitor = makeActor({ coat: 0x4b4b52, trim: 0x222226, skin: 0xe0b08a, hair: 0x33333a, extra: (g) => g.ellipse(0, -31, 13, 3).fill(0x33333a).roundRect(-7, -39, 14, 9, 2).fill(0x33333a) });
      [this.visitor.x, this.visitor.y] = [s.visitor.x * T + T / 2, s.visitor.y * T + T / 2];
      this.people.addChild(this.visitor.box);
    }
    if (this.visitor && !s.visitor) { this.visitor.box.destroy({ children: true }); this.visitor = null; }
    if (this.visitor && s.visitor) Object.assign(this.visitor, { tx: s.visitor.x * T + T / 2, ty: s.visitor.y * T + T / 2 + 8, moving: s.visitor.moving });
    this.wallet.visible = s.lostItem !== null;
    if (s.lostItem) this.wallet.position.set(s.lostItem.x * T + T / 2, s.lostItem.y * T + T / 2);
    this.bunting.visible = s.events.some((e) => e.kind === "festival");
    this.drawNight(s);
  }

  /** Who the camera follows in the recording view */
  follow(id: CharacterId | null): void { this.focus = id; }

  /** Screen position of a character's feet, or the top of their head */
  screen(id: CharacterId | "visitor", part: "feet" | "head"): { x: number; y: number } | null {
    const a = id === "visitor" ? this.visitor : this.actors.get(id);
    if (!a) return null;
    const y = part === "feet" ? a.y + 5 : a.y - (a.asleep ? 24 : 42);
    return { x: a.x * this.world.scale.x + this.world.x, y: y * this.world.scale.y + this.world.y };
  }

  private frame(dt: number): void {
    this.time += dt;
    for (const a of [...this.actors.values(), ...(this.visitor ? [this.visitor] : [])]) {
      const k = 1 - Math.exp(-dt * 11);
      const dx = a.tx - a.x;
      a.x += dx * k;
      a.y += (a.ty - a.y) * k;
      if (a.moving && Math.abs(dx) > 1.5) a.face = dx > 0 ? 1 : -1;
      a.step = a.moving ? a.step + dt * 11 : 0;
      a.box.position.set(a.x, a.y - (a.moving ? Math.abs(Math.sin(a.step)) * 2.6 : 0));
      a.box.zIndex = a.y;
      a.box.scale.x = a.face;
      a.body.visible = !a.asleep;
      a.blanket.visible = a.asleep;
      a.head.y = a.asleep ? 10 : 0;
    }
    this.drawWaves();
    this.moveCamera(dt);
  }

  private moveCamera(dt: number): void {
    const { width, height } = this.app.screen;
    const [w, h] = [MAP_W * T, MAP_H * T];
    let target = { x: w / 2, y: h / 2, scale: Math.min(width / w, height / h) };
    if (this.recording) {
      const a = this.focus ? this.actors.get(this.focus) : null;
      const scale = width / (12.5 * T);
      const hw = width / 2 / scale;
      target = {
        scale,
        x: Math.min(w - hw, Math.max(hw, a ? a.x : w / 2)),
        // Keep the speaker below the middle, clear of the card at the top
        y: (a ? a.y : h / 2) - (height / scale) * 0.12,
      };
    }
    const k = this.recording ? 1 - Math.exp(-dt * 2.4) : 1;
    this.camera.x += (target.x - this.camera.x) * k;
    this.camera.y += (target.y - this.camera.y) * k;
    this.camera.scale += (target.scale - this.camera.scale) * (this.recording ? 1 - Math.exp(-dt * 8) : 1);
    this.world.scale.set(this.camera.scale);
    this.world.position.set(width / 2 - this.camera.x * this.camera.scale, height / 2 - this.camera.y * this.camera.scale);
  }

  private drawWaves(): void {
    this.waves.clear();
    for (let i = 0; i < 26; i++) {
      const [tx, ty] = [37 + Math.floor(noise(i, 1) * 11), 10 + Math.floor(noise(i, 2) * 17)];
      if (GROUND[ty]?.[tx] !== "water") continue;
      const x = tx * T + 8 + Math.sin(this.time * 0.8 + i) * 5, y = ty * T + 16 + noise(i, 3) * 8;
      this.waves.moveTo(x, y).quadraticCurveTo(x + 5, y - 4, x + 10, y).quadraticCurveTo(x + 15, y + 4, x + 20, y);
    }
    this.waves.stroke({ color: 0x8fd0da, width: 2, alpha: 0.6 });
  }

  private drawNight(s: Snapshot): void {
    const h = s.minute / 60;
    const dark = h < 5 || h > 21.5 ? 0.62 : h < 7 ? (0.62 * (7 - h)) / 2 : h > 17.5 ? (0.62 * (h - 17.5)) / 4 : 0;
    const outage = s.events.some((e) => e.kind === "power_outage");
    this.night.clear();
    this.glow.clear();
    const alpha = Math.min(0.7, dark + (outage ? 0.28 : 0));
    if (alpha > 0.01) this.night.rect(-MARGIN * T, -MARGIN * T, (MAP_W + 2 * MARGIN) * T, (MAP_H + 2 * MARGIN) * T).fill({ color: 0x0b1f45, alpha });
    if (outage || dark < 0.12) return;
    const strength = Math.min(1, dark * 1.8);
    for (const lamp of FURNITURE.filter((f) => f.kind === "lamp")) {
      for (const [r, a] of [[90, 0.08], [55, 0.12], [26, 0.2]] as const) {
        this.glow.circle(lamp.x * T + 16, lamp.y * T + 4, r).fill({ color: 0xffd27a, alpha: a * strength });
      }
    }
    // A building is lit while someone inside is awake
    for (const p of PLACES) {
      if (!p.door || !s.characters.some((c) => !c.asleep && c.x > p.x && c.x < p.x + p.w - 1 && c.y > p.y && c.y < p.y + p.h - 1)) continue;
      this.glow.rect((p.x + 1) * T, (p.y + 1) * T, (p.w - 2) * T, (p.h - 2) * T).fill({ color: 0xffc861, alpha: 0.3 * strength });
    }
  }
}

function makeActor(look: Look): Actor {
  const box = new Container();
  const body = new Graphics(), head = new Graphics(), blanket = new Graphics();
  body.ellipse(0, 1, 11, 4).fill({ color: 0x000000, alpha: 0.2 })
    .roundRect(-6, -7, 5, 8, 2).roundRect(1, -7, 5, 8, 2).fill(0x2c2a33)
    .roundRect(-10, -19, 20, 16, 6).fill(look.coat).stroke({ color: shade(look.coat, 0.65), width: 1.5 });
  head.circle(0, -25, 9.5).fill(look.skin).stroke({ color: shade(look.skin, 0.7), width: 1.5 })
    .moveTo(-9.7, -26).arc(0, -26, 9.7, Math.PI, 0).closePath().fill(look.hair)
    .circle(1.5, -23.5, 1.3).circle(6, -23.5, 1.3).fill(0x1c1c22);
  look.extra(head);
  blanket.roundRect(-11, -9, 22, 16, 4).fill(look.coat).rect(-11, -9, 22, 4).fill(0xffffff);
  box.addChild(body, head, blanket);
  box.hitArea = { contains: (x: number, y: number) => x > -16 && x < 16 && y > -42 && y < 10 };
  return { box, body, head, blanket, x: 0, y: 0, tx: 0, ty: 0, moving: false, asleep: false, step: 0, face: 1 };
}

/** Scenery drawn past the edge of the map, so no window shape ever shows the end of the world */
const MARGIN = 14;
const GROUND_COLOR = { grass: 0x9ac47c, road: 0xdccfae, paving: 0xc8c5c2, water: 0x2b7d94, planks: 0xb98d5d, floor: 0x9ac47c, wall: 0x9ac47c, door: 0x9ac47c, garden: 0x7fa45e };

function drawGround(): Graphics {
  const g = new Graphics();
  const clamp = (n: number, max: number) => Math.min(max - 1, Math.max(0, n));
  for (let y = -MARGIN; y < MAP_H + MARGIN; y++) for (let x = -MARGIN; x < MAP_W + MARGIN; x++) {
    const outside = x < 0 || y < 0 || x >= MAP_W || y >= MAP_H;
    const kind = GROUND[clamp(y, MAP_H)]![clamp(x, MAP_W)]!;
    g.rect(x * T, y * T, T + 0.5, T + 0.5).fill(!outside && x > 37 && y > 15 && kind !== "planks" ? GROUND_COLOR.water : GROUND_COLOR[kind]);
    if (outside && kind === "grass" && noise(x, y) > 0.8) furniture(g, { kind: "tree", x, y, w: 1, h: 1, solid: true });
    const n = noise(x, y);
    if (kind === "grass" && n > 0.55) {
      const [px, py] = [x * T + 6 + n * 16, y * T + 8 + noise(y, x) * 16];
      g.moveTo(px, py).lineTo(px - 2, py - 5).moveTo(px, py).lineTo(px + 2, py - 5).stroke({ color: 0x7aa75d, width: 1.5 });
    }
    if (kind === "road" && n > 0.7) g.circle(x * T + n * 26, y * T + noise(y, x) * 28, 1.8).fill(0xc4b48d);
    if (kind === "paving") g.rect(x * T + 1, y * T + 1, T - 2, T - 2).fill((x + y) % 2 ? 0xd3d0cc : 0xcbc8c4);
    if (!outside && x > 37 && y > 15 && kind !== "planks") continue;
    if (kind === "planks") for (let i = 0; i < 3; i++) g.rect(x * T, y * T + i * 11 + 9, T, 1.5).fill(0x8f6a42);
  }
  // A pale shoreline where land meets water
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (GROUND[y]![x] !== "water") continue;
    if (GROUND[y]![x - 1] && !["water", "planks", "wall"].includes(GROUND[y]![x - 1]!)) g.rect(x * T, y * T, 5, y === MAP_H - 1 ? T * (MARGIN + 1) : T).fill(0xf0e3bd);
    if (GROUND[y - 1]?.[x] && !["water", "planks", "wall"].includes(GROUND[y - 1]![x]!)) g.rect(x * T, y * T, x === MAP_W - 1 ? T * (MARGIN + 1) : T, 5).fill(0xf0e3bd);
  }
  return g;
}

function drawBuildings(): Graphics {
  const g = new Graphics();
  for (const p of PLACES) {
    if (!p.door) continue;
    const [x, y, w, h] = [p.x * T, p.y * T, p.w * T, p.h * T];
    g.roundRect(x + 4, y + 8, w, h, 8).fill({ color: 0x000000, alpha: 0.16 });
    g.roundRect(x, y, w, h, 8).fill(p.wall).stroke({ color: shade(p.wall, 0.6), width: 2, alignment: 1 });
    g.rect(x + T - 8, y + T - 4, w - 2 * T + 16, h - 2 * T + 12).fill(p.floor);
    for (let i = 1; i < p.h - 1; i++) g.rect(x + T - 8, y + i * T + T - 2, w - 2 * T + 16, 1.5).fill({ color: shade(p.floor, 0.82), alpha: 0.7 });
    g.rect(x + T - 8, y + T - 4, w - 2 * T + 16, 7).fill({ color: 0x000000, alpha: 0.14 });
    const [dx, dy] = [p.door[0] * T, p.door[1] * T];
    g.rect(dx + 1, dy - 1, T - 2, T + 2).fill(shade(p.floor, 0.8)).rect(dx + 5, dy + 8, T - 10, T - 16).fill(shade(p.wall, 1.25));
  }
  for (const f of [...FURNITURE].sort((a, b) => a.y - b.y)) furniture(g, f);
  return g;
}

function furniture(g: Graphics, f: Furniture): void {
  const [x, y, w, h] = [f.x * T, f.y * T, f.w * T, f.h * T];
  const box = (color: number, inset = 3) => g.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, 4).fill(color).stroke({ color: shade(color, 0.65), width: 1.5 });
  switch (f.kind) {
    case "bed": box(0xf4efe6); g.roundRect(x + 7, y + 5, w - 14, 9, 3).fill(0xffffff).stroke({ color: 0xcfc6b8, width: 1 }); break;
    case "desk": box(0x9a6b3f); g.rect(x + 8, y + 9, 12, 9).fill(0xffffff).rect(x + w - 14, y + 8, 6, 6).fill(0xe4493a); break;
    case "counter": box(0xa8743f); g.rect(x + 7, y + 7, w - 14, h - 14).fill(0xc9935a); break;
    case "oven": box(0x6b6f78); for (let i = 0; i < f.w; i++) g.roundRect(x + i * T + 8, y + 12, 16, 11, 3).fill(0xff9a3c); break;
    case "shelf": box(0x8a5f38); for (let j = 0; j < f.h * 2; j++) for (let i = 0; i < 3; i++) g.rect(x + 7 + i * 6.5, y + 6 + j * 13, 5, 8).fill([0xe4493a, 0xf5c33b, 0x2456a6, 0x3e8e5a][(i + j + f.x) % 4]!); break;
    case "table": g.circle(x + 16, y + 16, 13).fill(0x9a6b3f).stroke({ color: 0x6a4727, width: 1.5 }).circle(x + 12, y + 13, 3).circle(x + 20, y + 18, 3).fill(0xf5e2a8); break;
    case "car": g.roundRect(x + 4, y + 8, w - 8, h - 16, 12).fill(0xd64c3f).stroke({ color: 0x8f2f26, width: 2 }).roundRect(x + 18, y + 14, w - 34, h - 28, 6).fill(0xbfe3ea); break;
    case "bench": g.rect(x + 2, y + 6, 28, 6).rect(x + 2, y + 15, 28, 7).fill(0x8a5f38); break;
    case "fountain": g.circle(x + 32, y + 32, 31).fill(0xaaa6a1).circle(x + 32, y + 32, 25).fill(0x5fb7c6).circle(x + 32, y + 32, 9).fill(0xaaa6a1).circle(x + 32, y + 32, 5).fill(0xd8f3f5); break;
    case "press": box(0x4c4f57); g.rect(x + 7, y + 12, 18, 10).fill(0xffffff); break;
    case "exam": box(0xffffff); g.rect(x + 10, y + 13, w - 20, 6).fill(0x9ad1cb); break;
    case "workbench": box(0xb98d5d); g.rect(x + 8, y + 12, 14, 3).fill(0x4c4f57).rect(x + 19, y + 9, 4, 9).fill(0xe4493a); break;
    case "taps": box(0x6a4727); for (let i = 0; i < 3; i++) g.rect(x + 8 + i * 7, y + 6, 3, 12).fill(0xf5c33b); break;
    case "roses": for (let i = 0; i < 12; i++) { const [rx, ry] = [x + 8 + (i % 4) * 16, y + 14 + Math.floor(i / 4) * 30]; g.circle(rx, ry + 5, 7).fill(0x4e7f45).circle(rx, ry, 4.5).fill(i % 3 ? 0xd8345f : 0xf38aa5); } break;
    case "fence": for (let i = 0; i < f.h * 2; i++) g.poly([x + 9, y + i * 16 + 14, x + 9, y + i * 16 + 4, x + 16, y + i * 16, x + 23, y + i * 16 + 4, x + 23, y + i * 16 + 14]).fill(0xfaf6ec).stroke({ color: 0xb9ad93, width: 1.5 }); break;
    case "tree": g.ellipse(x + 17, y + 29, 14, 5).fill({ color: 0x000000, alpha: 0.18 }).rect(x + 13, y + 16, 6, 13).fill(0x7d5633).circle(x + 16, y + 6, 15).fill(0x4f8a4b).circle(x + 11, y + 2, 8).fill(0x64a15c); break;
    case "bandstand": g.circle(x + 32, y + 30, 27).fill({ color: 0xb98d5d, alpha: 0.35 }).stroke({ color: 0x8f6a42, width: 2 }); for (const [px, py] of [[10, 14], [50, 14], [10, 46], [50, 46]] as const) g.rect(x + px, y + py, 5, 9).fill(0xe4493a); g.rect(x + 18, y + 22, 28, 14).fill(0xfaf6ec).stroke({ color: 0x8f6a42, width: 1.5 }); break;
    case "crates": box(0xb07d47); g.moveTo(x + 5, y + 5).lineTo(x + 27, y + 27).moveTo(x + 27, y + 5).lineTo(x + 5, y + 27).stroke({ color: 0x7d5633, width: 2 }); break;
    case "scale": g.rect(x + 14, y + 6, 4, 20).fill(0x5b6470).rect(x + 4, y + 8, 24, 3).fill(0x5b6470).circle(x + 6, y + 16, 5).circle(x + 26, y + 13, 5).fill(0xf5c33b); break;
    case "lamp": g.rect(x + 14, y + 4, 4, 24).fill(0x2c3a42).circle(x + 16, y + 3, 5).fill(0xffe3a1).stroke({ color: 0x2c3a42, width: 1.5 }); break;
  }
}

function signs(): Text[] {
  const names: Partial<Record<string, string>> = { townhall: "Town hall", newspaper: "The Gull", home_winifred: "Winifred", home_ansel: "Dr. Quill", home_teo: "Teo", houseboat: "Hob", clinic: "Clinic", bakery: "Pell's Bakery", garage: "Garage", shop: "Nettle's", bar: "The Bar" };
  return PLACES.filter((p) => p.door).map((p) => {
    const text = new Text({ text: names[p.id] ?? p.name, style: { fontFamily: "Grandstander Variable", fontWeight: "700", fontSize: 19, fill: 0xffffff }, resolution: 3 });
    text.anchor.set(0.5);
    // Painted on whichever wall has no door in it
    const doorOnTop = p.door![1] === p.y;
    text.position.set((p.x + p.w / 2) * T, (doorOnTop ? p.y + p.h - 0.42 : p.y + 0.42) * T);
    return text;
  });
}

function drawBunting(g: Graphics): void {
  const colors = [0xe4493a, 0xf5c33b, 0x2456a6, 0xffffff];
  for (const [y0, sag] of [[10.2, 26], [16.6, -26]] as const) {
    const [x1, x2, y] = [17 * T, 31 * T, y0 * T];
    const at = (t: number) => [x1 + (x2 - x1) * t, y + Math.sin(t * Math.PI) * sag] as const;
    g.moveTo(...at(0));
    for (let i = 1; i <= 24; i++) g.lineTo(...at(i / 24));
    g.stroke({ color: 0x33424a, width: 1.5 });
    for (let i = 0; i < 24; i++) { const [x, py] = at((i + 0.5) / 24); g.poly([x - 7, py, x + 7, py, x, py + 14]).fill(colors[i % 4]!); }
  }
  g.visible = false;
}
