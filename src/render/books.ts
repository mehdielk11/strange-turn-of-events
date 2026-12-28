import { Container, type Sprite } from 'pixi.js';
import type { Vec } from '../sim/math';
import type { Room } from '../sim/room';
import { PX } from './look';
import { css, mix, noiseFrom } from './palette';
import { part } from './paint';

const COUNT = 48;
/** They come down no faster than this, in m/s, and get there within about this many seconds. */
const FALL_SPEED = 9;
const GETS_GOING = 0.3;
/** Seconds in which all of them begin to fall, most of them early. */
const SPREAD = 3.5;
const COVERS = [0x8c3b36, 0x3f6a58, 0x3d5583, 0x9a6a2f, 0x6a4576];

/** One book: where it comes from, where it stays, and when it falls. */
export type Fall = { x: number; from: number; rest: number; begins: number; lands: number; sway: number; spin: number; open: boolean; lies: number };

/** How far something light has fallen after `t` seconds. */
const fallen = (t: number): number => FALL_SPEED * (t - GETS_GOING * (1 - Math.exp(-t / GETS_GOING)));

/** Books from all over the ceiling of a room, each down to what lies below it. */
export function fallsIn({ boxes, exit }: Room): Fall[] {
  const noise = noiseFrom(77);
  const floor = exit.y - exit.hh;
  // Between the walls: where there is ground at the height of the way out, and a ceiling.
  const ground = boxes.filter((b) => Math.abs(b.y + b.hh - floor) < 0.01);
  const [left, right] = [Math.min(...ground.map((b) => b.x - b.hw)), Math.max(...ground.map((b) => b.x + b.hw))];
  const falls: Fall[] = [];
  for (let i = 0; falls.length < COUNT && i < COUNT * 8; i++) {
    const x = left + (right - left) * noise();
    const over = boxes.filter((b) => Math.abs(b.x - x) < b.hw + 0.3);
    // Past whatever hangs down there, behind it.
    const ceiling = Math.max(...over.map((b) => b.y - b.hh).filter((y) => y > floor + 3));
    const rest = Math.max(...over.map((b) => b.y + b.hh).filter((y) => y < ceiling));
    if (!Number.isFinite(ceiling) || !Number.isFinite(rest) || ceiling - rest < 3) continue;
    // Out of the stone, so that nobody sees it appear.
    const from = ceiling + 0.4;
    let time = 0;
    while (fallen(time) < from - rest) time += 0.01;
    const begins = SPREAD * noise() ** 2.2;
    const way = noise() < 0.5 ? -1 : 1;
    falls.push({ x, from, rest, begins, lands: begins + time, sway: 0.2 + 0.4 * noise(), spin: way * (1.5 + 3 * noise()), open: noise() < 0.45, lies: (noise() - 0.5) * 0.16 });
  }
  return falls;
}

/** Where a book is `t` seconds after the tower fell, and how it is turned. It lies still once it is down. */
export function bookAt({ x, from, rest, begins, lands, sway, spin, lies }: Fall, t: number): Vec & { angle: number } {
  const left = Math.max(0, lands - t);
  const calm = Math.min(1, left);
  return {
    x: x + sway * calm * Math.sin(left * 3.1),
    y: left === 0 ? rest : Math.max(rest, from - fallen(Math.max(0, t - begins))),
    angle: lies + spin * left,
  };
}

/** The tower's books, which come down when it does. What they do is the same in both windows. */
export class BooksArt {
  readonly shape = new Container();
  private readonly books: { fall: Fall; shape: Sprite }[];

  constructor(room: Room) {
    this.books = fallsIn(room).map((fall, i) => ({ fall, shape: fall.open ? openBook(COVERS[i % COVERS.length]) : closedBook(COVERS[i % COVERS.length]) }));
    this.shape.addChild(...this.books.map((b) => b.shape));
  }

  /** `t`: seconds since the tower fell. */
  draw(t: number): void {
    for (const { fall, shape } of this.books) {
      const { x, y, angle } = bookAt(fall, t);
      shape.visible = t > fall.begins;
      shape.position.set(x * PX, -y * PX);
      shape.rotation = angle;
      // An open one beats its pages like wings.
      if (fall.open) shape.scale.y = 1 + 0.45 * Math.min(1, Math.max(0, fall.lands - t)) * Math.sin(t * 17 + fall.x);
    }
  }
}

/** From the side: 0, 0 is the middle of its lower edge. */
const closedBook = (cover: number): Sprite =>
  part(`book ${cover}`, 52, 20, 26, 17, (c) => {
    c.strokeStyle = '#0b1019';
    c.lineWidth = 2.4;
    c.fillStyle = css(cover);
    c.beginPath();
    c.roundRect(-22, -14, 44, 14, 3);
    c.fill();
    c.stroke();
    c.fillStyle = '#e9dcbc';
    c.fillRect(-15, -11, 36, 8);
    c.fillStyle = 'rgb(120 95 60 / 0.55)';
    for (const y of [-9, -6.6]) c.fillRect(-15, y, 36, 1);
    c.fillStyle = css(mix(cover, 0xffffff, 0.3));
    c.fillRect(-19, -13, 40, 1.4);
  });

/** Lying on its back with its pages up. */
const openBook = (cover: number): Sprite =>
  part(`open book ${cover}`, 66, 28, 33, 24, (c) => {
    c.strokeStyle = '#0b1019';
    c.lineWidth = 2.4;
    for (const side of [-1, 1]) {
      c.fillStyle = css(cover);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(side * 14, -7, side * 30, -4);
      c.lineTo(side * 30, -8);
      c.quadraticCurveTo(side * 13, -13, 0, -5);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#efe4c8';
      c.beginPath();
      c.moveTo(0, -4);
      c.quadraticCurveTo(side * 12, -12, side * 27, -8);
      c.lineTo(side * 26, -13);
      c.quadraticCurveTo(side * 11, -20, 0, -10);
      c.closePath();
      c.fill();
      c.stroke();
    }
  });
