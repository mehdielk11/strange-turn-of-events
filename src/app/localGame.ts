import { sharedMap } from '../input/keys';
import type { Buttons } from '../sim/buttons';
import type { Notice } from '../ui/overlay';
import type { LocalSession } from './localSession';
import { Play, type PlayActions } from './play';

/** Both heroes on one keyboard: no friend far away, and no connection. */
export class LocalGame extends Play {
  constructor(act: PlayActions) {
    super(null, sharedMap, act);
  }

  /** To be called once the overlay is in the page. */
  begin(): Promise<void> {
    return this.start(null);
  }

  protected held(hero: 0 | 1): Buttons {
    return this.keyboard.read(hero);
  }

  protected override menuOpened(isOpen: boolean): void {
    super.menuOpened(isOpen);
    this.standOrGo();
  }

  /** Each frame, as the menu may be open since before there was a game, and not every loss of the focus is told. */
  protected override drawn(): void {
    this.standOrGo();
  }

  /** Nobody far away has to be waited for, so nothing goes on that these two can't see to. */
  private standOrGo(): void {
    (this.game?.session as LocalSession | undefined)?.setStopped(this.menu.isOpen || !document.hasFocus());
  }

  protected notice(): Notice {
    const { pause } = this.game!.session;
    if (pause) return { kind: 'paused', who: 'me', left: pause.left };
    return document.hasFocus() ? null : { kind: 'notFocused' };
  }
}
