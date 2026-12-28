import { button, el, heading } from './dom';
import type { Screen } from './lobby';
import * as words from './words';

export type MenuActions = {
  /** The menu is open now, or closed. */
  opened(isOpen: boolean): void;
  restart(): void;
  leave(): void;
  /** Screens that the menu leads to. `back` leads back into it. */
  settings(back: () => void, keys: () => void): Screen;
  keys(back: () => void): Screen;
};

/** What Escape opens over the game. */
export class Menu {
  readonly root = el('div', { className: 'menu', hidden: true, role: 'dialog', ariaModal: 'true', ariaLabel: words.menu.titleOnline });
  private current: Screen | null = null;

  /** `behind` can't be used while the menu is open. `online`: the friend plays on meanwhile. */
  constructor(
    private readonly behind: HTMLElement[],
    private readonly online: boolean,
    private readonly act: MenuActions,
  ) {}

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Escape: one step back, or the menu itself if it is not there. */
  back(): void {
    if (this.isOpen) this.current!.back!();
    else this.open();
  }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    for (const e of this.behind) e.inert = true;
    this.act.opened(true);
    this.main();
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    for (const e of this.behind) e.inert = false;
    this.act.opened(false);
  }

  private main(): void {
    const { menu, settings } = words;
    const title = heading(this.online ? menu.titleOnline : menu.title);
    const goOn = button(menu.goOn, () => this.close());
    const list = el(
      'div',
      { className: 'choices' },
      goOn,
      button(menu.restart, () => {
        this.close();
        this.act.restart();
      }),
      button(settings.title, () => this.settings()),
      button(menu.leave, this.act.leave),
    );
    const root = el('section', { className: 'panel' }, title, ...(this.online ? [el('p', {}, menu.online)] : []), list);
    this.show({ root, title, back: () => this.close() });
    goOn.focus();
  }

  private settings(): void {
    this.show(this.act.settings(() => this.main(), () => this.show(this.act.keys(() => this.settings()))));
  }

  private show(screen: Screen): void {
    this.current = screen;
    this.root.replaceChildren(screen.root);
    screen.title.focus();
  }
}
