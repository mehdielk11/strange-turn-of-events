import { ATLAS, DETAIL, type Piece } from '../render/heroAtlas';

/** The file with the heroes' parts, and its size. */
const PARTS = `${import.meta.env.BASE_URL}art/heroes.webp`;
const [WIDE, HIGH] = [1020, 352];

/** A part with its joint at this place, in pixels. */
function part({ frame: [x, y, w, h], from: [jx, jy] }: Piece, at: [number, number], turn = 0): string {
  return `<g transform="translate(${at}) rotate(${turn})"><svg x="${-jx}" y="${-jy}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">
    <image href="${PARTS}" width="${WIDE}" height="${HIGH}"/></svg></g>`;
}
/** Where a hat sits on its hero, as `heroArt.ts` has it. */
const hat = (x: number, y: number): [number, number] => [x * DETAIL, y * DETAIL];
/** The torso hangs from the neck. */
const under = ({ from, to }: { from: number[]; to: number[] }): [number, number] => [from[0] - to[0], from[1] - to[1]];

const { wren, bodkin } = ATLAS;
/** Head and shoulders. The neck is at 0, 0. */
const BUSTS = [
  part(wren.torso, under(wren.torso)) + part(wren.cape, [0, 0]) + part(wren.head, [0, 0]) + part(wren.hat, hat(-1.3, -21.3)),
  part(bodkin.torso, under(bodkin.torso)) + part(bodkin.shoulder, [-34, 26], 8) + part(bodkin.hat, hat(0.8, -21.4)) + part(bodkin.head, [0, 0]),
] as const;

/** A hero's portrait. Decoration: the name always stands beside it. */
export function heroPicture(hero: 0 | 1): SVGSVGElement {
  const frame = document.createElement('div');
  frame.innerHTML = `<svg viewBox="-132 -200 264 270" aria-hidden="true">${BUSTS[hero]}</svg>`;
  return frame.firstElementChild as SVGSVGElement;
}
