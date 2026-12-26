import type { LagLink } from '../net/link';

/** Sends on each message of a link when it is due, instead of with the next frame. */
export class Delivery {
  private readonly link: LagLink;
  private readonly now: () => number;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `now` is the link's clock. */
  constructor(link: LagLink, now: () => number) {
    this.link = link;
    this.now = now;
  }

  /** Sends on what is due and sees to the rest. Call it whenever something was sent. */
  pump(): void {
    this.link.pump();
    clearTimeout(this.timer);
    const { nextDue } = this.link;
    // Rounded up, as a timer that fires a moment too early would find nothing due.
    if (nextDue !== null) this.timer = setTimeout(() => this.pump(), Math.ceil(nextDue - this.now()));
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}
