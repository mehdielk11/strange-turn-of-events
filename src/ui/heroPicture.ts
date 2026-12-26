/** The heroes as `Scene` draws them: 100 to the metre, y down, the middle at 0. */
const INK = '#12151a';
const LIGHT = '#f6f3ea';
const outline = `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`;
const ART = [
  `<rect x="-23" y="-48" width="46" height="96" rx="23" fill="#ff8c32" ${outline}/>
   <path d="M20-26 35-19 20-13Z" fill="#ff8c32" ${outline}/>
   <g fill="${LIGHT}"><circle cx="4" cy="-26" r="6"/><circle cx="17" cy="-26" r="6"/></g>
   <g fill="${INK}"><circle cx="6" cy="-26" r="3"/><circle cx="19" cy="-26" r="3"/></g>`,
  `<path d="M-12-48H12L23-32V48H-23V-32Z" fill="#4a9cf5" ${outline}/>
   <path d="M-8-32H32L26-16H-8Z" fill="${INK}"/>
   <path d="M5-27h6v6h-6zM17-27h6v6h-6z" fill="${LIGHT}"/>`,
] as const;

/** Decoration: the name always stands beside it. */
function picture(box: string, inside: string): SVGSVGElement {
  const frame = document.createElement('div');
  frame.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${inside}</svg>`;
  return frame.firstElementChild as SVGSVGElement;
}

export const heroPicture = (hero: 0 | 1): SVGSVGElement => picture('-40 -54 80 108', ART[hero]);

/** Both, chained together. */
export const pairPicture = (): SVGSVGElement =>
  picture(
    '-190 -54 380 124',
    `<path d="M-140 0Q0 120 140 0" fill="none" stroke="#aab4c3" stroke-width="7" stroke-linecap="round" stroke-dasharray="11 13"/>
     <g transform="translate(-140)">${ART[0]}</g><g transform="translate(140) scale(-1 1)">${ART[1]}</g>
     <g fill="${LIGHT}" stroke="${INK}" stroke-width="4"><circle cx="-140" r="7"/><circle cx="140" r="7"/></g>`,
  );
