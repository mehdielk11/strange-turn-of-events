type Child = Node | string;

/** Makes an element with these properties and children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export const button = (words: string, press: () => void, className = ''): HTMLButtonElement =>
  el('button', { type: 'button', className, onclick: press }, words);

/** A heading that can take the focus when its screen appears, so that screen readers begin there. */
export const heading = (words: string): HTMLHeadingElement => el('h1', { tabIndex: -1 }, words);

/** Sets an element's text only if it is another: most of these run in every frame. */
export function setText(element: HTMLElement, words: string): void {
  if (element.textContent !== words) element.textContent = words;
}

/** Puts the focus on the button that begins with these words, for who comes back to where it leads from. */
export function focusButton(root: Element, words: string): void {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent.startsWith(words));
  // As if by Tab, so that it can be seen.
  found?.focus({ focusVisible: true } as FocusOptions);
}

/** Has screen readers say something that others see. Also when it is what they said last. */
export function announce(words: string): void {
  const news = document.getElementById('news')!;
  // They say only what has changed. The space at the end is not heard.
  news.textContent = news.textContent === words ? `${words}\u00a0` : words;
}

/** Moves the focus on to the next thing in `root` that can be pressed or set, or back, and round at the ends. */
export function moveFocus(root: Element, way: 1 | -1): void {
  const all = [...root.querySelectorAll<HTMLElement>('button, input, a[href]')].filter((e) => e.checkVisibility());
  if (all.length === 0) return;
  const at = all.indexOf(document.activeElement as HTMLElement);
  // A page may name what most people came for.
  const first = Math.max(0, all.findIndex((e) => e.dataset.first !== undefined));
  const next = at < 0 ? (way > 0 ? first : all.length - 1) : (at + way + all.length) % all.length;
  // As if by Tab, so that it can be seen.
  all[next].focus({ focusVisible: true } as FocusOptions);
}
