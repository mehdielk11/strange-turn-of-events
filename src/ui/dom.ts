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

/** Has screen readers say something that others see. Also when it is what they said last. */
export function announce(words: string): void {
  const news = document.getElementById('news')!;
  // They say only what has changed. The space at the end is not heard.
  news.textContent = news.textContent === words ? `${words}\u00a0` : words;
}
