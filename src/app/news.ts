import type { Session } from '../net/session';
import type { Room } from '../sim/room';
import type { WorldView } from '../sim/world';
import { Events, type GameEvent } from './events';

/** Hands on what happens in the game, each thing once, to all who want to hear of it: the sound, the particles. */
export class News {
  readonly listeners: ((event: GameEvent) => void)[] = [];
  private readonly events: Events;

  constructor(player: 0 | 1, rooms: readonly Room[]) {
    this.events = new Events(player, rooms);
  }

  /** As `Events.correct`. */
  correct(was: WorldView, is: WorldView): void {
    this.events.correct(was, is);
  }

  /** Call once a frame, after `session.frame`, with the world as it is guessed now. Nobody else may call `takeConfirmed`. */
  tell(view: WorldView, session: Session): void {
    for (const sure of session.takeConfirmed()) {
      for (const event of this.events.update(view, sure, session.confirmedTick)) for (const listener of this.listeners) listener(event);
    }
  }
}
