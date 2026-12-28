import { expect, type Page } from '@playwright/test';

export type Looks = {
  /** Text that stands out too little from what is behind it, and the least contrast there is. */
  faint: string[];
  least: number;
  texts: number;
  /** Things to press or fill in without a name. */
  nameless: string[];
  /** Whether something is cut off or needs scrolling. */
  overflows: string[];
};

/** Looks at all that is on the page at the moment, except what is drawn in the picture. */
export const looksOf = (page: Page): Promise<Looks> => page.evaluate(look);

/** Contrast as WCAG has it: 4.5 to 1 for any text. */
export async function expectReadable(page: Page, where: string): Promise<number> {
  const { faint, least, texts, nameless, overflows } = await looksOf(page);
  expect(texts, `${where}: texts looked at`).toBeGreaterThan(0);
  expect({ faint, nameless, overflows }, where).toEqual({ faint: [], nameless: [], overflows: [] });
  return least;
}

/** Runs in the page, so it uses nothing from out here. */
export function look(): Looks {
  type Color = [number, number, number, number];
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const toColor = (css: string): Color => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: Color, below: Color): Color => {
    const mix = (i: number): number => top[i] * top[3] + below[i] * (1 - top[3]);
    return [mix(0), mix(1), mix(2), 1];
  };
  const behind = (e: Element | null): Color => {
    if (!e) return [255, 255, 255, 1];
    const color = toColor(getComputedStyle(e).backgroundColor);
    return color[3] === 1 ? color : over(color, behind(e.parentElement));
  };
  const light = (c: Color): number => {
    const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const looks: Looks = { faint: [], least: Infinity, texts: 0, nameless: [], overflows: [] };
  const see = (e: Element, words: string): void => {
    if (!words.trim() || e.closest('#news') || !e.checkVisibility({ visibilityProperty: true })) return;
    const back = behind(e);
    const [a, b] = [light(over(toColor(getComputedStyle(e).color), back)), light(back)];
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    looks.texts++;
    looks.least = Math.min(looks.least, contrast);
    if (contrast < 4.5) looks.faint.push(`${words.trim()}: ${contrast.toFixed(2)}`);
  };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) see(texts.currentNode.parentElement!, texts.currentNode.textContent!);
  for (const input of document.querySelectorAll('input')) see(input, input.value);

  for (const e of document.querySelectorAll<HTMLElement>('button, a, input, summary, [role=img]')) {
    if (!e.checkVisibility()) continue;
    const name = e.ariaLabel || e.innerText || (e as HTMLInputElement).labels?.[0]?.innerText;
    if (!name?.trim()) looks.nameless.push(e.outerHTML);
    const { left, right, top, bottom } = e.getBoundingClientRect();
    if (left < 0 || right > innerWidth || top < 0 || bottom > innerHeight) looks.overflows.push(e.innerText || e.outerHTML);
  }
  if (document.documentElement.scrollWidth > innerWidth) looks.overflows.push('the page, sideways');
  return looks;
}
