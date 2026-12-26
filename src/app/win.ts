import type { WorldView } from '../sim/world';

/** Whether the chapter was finished, going by a world that may still be corrected. */
export class Win {
  /** Stays true until both have begun again. */
  reached = false;

  /** Call every frame. No guess can change the world of tick `certain` any more. */
  see({ tick, since, finishedAt }: WorldView, certain: number): void {
    if (finishedAt !== null) this.reached = finishedAt <= certain;
    // The new start may be a wrong guess as well.
    else if (tick - since <= certain) this.reached = false;
  }
}
