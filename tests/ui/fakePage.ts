import { vi } from 'vitest';

type Child = FakeElement | string;

/** As much of a page's element as the lobby and the cards use. */
export class FakeElement {
  hidden = false;
  onclick: (() => void) | null = null;
  readonly dataset: Record<string, string> = {};
  readonly firstElementChild = null;
  readonly style: Record<string, string> = {};
  readonly classList = { add: () => {}, remove: () => {}, toggle: () => {} };
  /** Whether it is in the page. */
  isConnected = true;
  private children: Child[] = [];

  constructor(readonly tag: string) {}

  get textContent(): string {
    return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }

  set textContent(words: string) {
    this.children = [words];
  }

  /** The words that can be seen. */
  get seen(): string {
    if (this.hidden) return '';
    return this.children.map((child) => (typeof child === 'string' ? child : child.seen)).join(' ').replace(/\s+/g, ' ').trim();
  }

  append(...children: (Child | null)[]): void {
    this.children.push(...children.filter((child) => child !== null));
  }

  replaceChildren(...children: Child[]): void {
    this.children = children;
  }

  contains(other: unknown): boolean {
    return other === this || this.children.some((child) => typeof child !== 'string' && child.contains(other));
  }

  /** All that can be pressed and seen, by their words. */
  get buttons(): Map<string, FakeElement> {
    if (this.hidden) return new Map();
    if (this.tag === 'button') return new Map([[this.seen, this]]);
    return new Map(this.children.flatMap((child) => (typeof child === 'string' ? [] : [...child.buttons])));
  }

  querySelector(): FakeElement | null {
    return [...this.buttons.values()][0] ?? null;
  }

  querySelectorAll(): FakeElement[] {
    return [...this.buttons.values()];
  }

  /** All elements of this kind. */
  all(tag: string): FakeElement[] {
    return this.children.flatMap((child) => (typeof child === 'string' ? [] : [...(child.tag === tag ? [child] : []), ...child.all(tag)]));
  }

  press(words: string): void {
    this.buttons.get(words)!.onclick!();
  }

  setAttribute(): void {}
  addEventListener(): void {}
  focus(): void {
    (document as unknown as { activeElement: unknown }).activeElement = this;
  }
}

/** Puts a page in place for this check. Returns what screen readers are told, each time that they are. */
export function openPage(): string[] {
  const told: string[] = [];
  const news = new FakeElement('p');
  Object.defineProperty(news, 'textContent', {
    get: () => told.at(-1) ?? '',
    // A browser says nothing of a text that becomes what it was.
    set: (words: string) => words !== told.at(-1) && told.push(words),
  });
  vi.stubGlobal('document', { createElement: (tag: string) => new FakeElement(tag), getElementById: () => news, activeElement: null });
  return told;
}

/** An element of the page, as the fake that it is. */
export const fake = (element: unknown): FakeElement => element as FakeElement;
