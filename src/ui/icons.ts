/** Line drawings of 48 by 48, in the colour of the words around them. Decoration: a name always stands beside them. */
const lamp = (x: number, y = 0, size = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${size})"><path d="M-4 12a4 4 0 0 1 8 0M-6 12h12l2 5h-16zM-7 17l-2 7 2 9h14l2-9-2-7M-8 33h16v4h-16z"/>`;
const lit = (x: number, y = 0, size = 1): string => `${lamp(x, y, size)}<path d="M0 21c4 4 3 9 0 9s-4-5 0-9z" fill="currentColor"/></g>`;

const DRAWINGS = {
  lanterns: lit(14) + lit(34),
  cursed: `${lamp(24)}</g><path d="M11 39L37 9"/>`,
  helping: lit(9, 12, 0.7) + lit(39, 12, 0.7) + lit(24, 0, 1),
  friends: '<circle cx="17" cy="16" r="6"/><circle cx="33" cy="18" r="5"/><path d="M5 38c0-9 5-13 12-13s12 4 12 13zM32 27c7-1 11 3 11 11h-9"/>',
  keyboard: '<rect x="4" y="14" width="40" height="22" rx="4"/><path d="M11 21h1M18 21h1M25 21h1M32 21h1M37 21h1M11 26h1M18 26h1M25 26h1M32 26h1M37 26h1M16 31h16"/>',
  settings: '<path d="M8 15h18M36 15h4M8 33h4M22 33h18"/><circle cx="31" cy="15" r="5"/><circle cx="17" cy="33" r="5"/>',
  arrow: '<path d="M8 24h30M29 15l9 9-9 9"/>',
  send: '<rect x="8" y="16" width="24" height="24" rx="4"/><path d="M22 8h18v18M40 8L22 26"/>',
  chain: '<rect x="3" y="16" width="24" height="16" rx="8"/><rect x="21" y="16" width="24" height="16" rx="8"/>',
};

export function icon(name: keyof typeof DRAWINGS): SVGSVGElement {
  const frame = document.createElement('div');
  frame.innerHTML = `<svg class="icon" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${DRAWINGS[name]}</svg>`;
  return frame.firstElementChild as SVGSVGElement;
}
