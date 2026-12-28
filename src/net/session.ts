import type { Names } from './names';
import type { Buttons } from '../sim/buttons';
import { fingerprint } from '../sim/math';
import { DT } from '../sim/tuning';
import type { SimWorld, Way, WorldView } from '../sim/world';
import { isMessage, type Link, type Message, type PlayerSignal, type Tale } from './link';
import * as T from './tuning';

export type Status = 'waiting' | 'playing' | 'stalled' | 'paused';

type HelloMessage = Extract<Message, { t: 'hello' }>;
type InputsMessage = Extract<Message, { t: 'inputs' }>;
type StateMessage = Extract<Message, { t: 'state' }>;
type PauseMessage = Extract<Message, { t: 'pause' }>;

/** Whose tab is hidden, and the ms until the game goes on; null while that is not known. */
export type Pause = { mine: boolean; theirs: boolean; left: number | null };

const TICK_MS = DT * 1000;

/** Everything that starts afresh with a new run. */
class Run {
  /** The next tick to run. */
  tick = 0;
  /** Own buttons by tick, known up to `tick` + INPUT_DELAY - 1. */
  readonly own = new Map<number, Buttons>();
  /** The partner's buttons by tick, as far as they were heard. */
  readonly theirs = new Map<number, Buttons>();
  /** All of the partner's buttons are known up to this tick. */
  confirmed = T.INPUT_DELAY - 1;
  /** The partner knows all of ours up to this tick. */
  acked = T.INPUT_DELAY - 1;
  /** The latest tick any of the partner's buttons were heard for. */
  newestHeard = 0;
  /** What was taken for the partner's buttons on ticks past `confirmed`. */
  readonly guesses = new Map<number, Buttons>();
  /** First tick that ran on a wrong guess. */
  wrongFrom = Infinity;

  /** The world before each tick. */
  readonly saves = new Map<number, Uint8Array>();
  /** What the world looks like at each tick, as far as is known now. */
  readonly views = new Map<number, WorldView>();
  /** The last tick that no guess can change any more and that the world has come to, as of the last frame. */
  settled = -1;
  /** The last tick that `takeConfirmed` told of. */
  told = -1;
  nextPrint = T.PRINT_EVERY;
  readonly prints = new Map<number, number>();
  readonly theirPrints = new Map<number, number>();
  /** The last tick at which the worlds were found to differ. */
  mismatchAt = 0;
  /** Tick whose world the partner needs. */
  stateWanted: number | null = null;
  repair: StateMessage | null = null;

  /** When the partner was last heard in this run. */
  heardAt: number | null = null;
  /** The room that the partner would begin in. Nothing runs before it is known, as both have to begin in the same. */
  theirRoom: number | null = null;
  /** Whether the partner is known to be in this run and to know our room: it sends nothing but hellos before. */
  joined = false;
  /** Messages in a row that do not fit this run. */
  strays = 0;

  /** How often our tab was hidden or shown again, the partner's likewise, and the latest of ours it is known to know. */
  turn = 0;
  theirTurn = 0;
  turnHeard = 0;

  /** Average ticks by which we were ahead of the partner's messages when they arrived, and what the partner found. */
  lead: number | null = null;
  theirLead: number | null = null;
  lastSkip = -Infinity;
  /** When the buttons of each tick, not acknowledged yet, were first sent. */
  readonly sentAt = new Map<number, number>();

  readonly id: number;
  /** The room that we would begin in. */
  readonly room: number;
  /** How we would play. */
  readonly way: Way;
  /** What we had to tell when it began. */
  readonly tale: Tale | undefined;

  constructor(id: number, { room, way }: Pick<WorldView, 'room' | 'way'>, tale?: Tale) {
    this.id = id;
    this.room = room;
    this.way = way;
    this.tale = tale;
    // Nobody can press anything that acts before the delay is over.
    for (let t = 0; t < T.INPUT_DELAY; t++) {
      this.own.set(t, 0);
      this.theirs.set(t, 0);
    }
  }

  /** Whether the partner knows whether our tab is hidden. */
  get toldTurn(): boolean {
    return this.turnHeard === this.turn;
  }

  /** Forgets what is too old to be needed. */
  prune(): void {
    const old = this.tick - T.HISTORY;
    for (const map of [this.own, this.theirs, this.guesses, this.saves, this.views, this.prints, this.theirPrints]) map.delete(old);
  }
}

/**
 * One player's copy of the game. It runs ahead on a guess of the partner's buttons and, when the real ones turn out
 * different, goes back and runs those ticks again.
 */
export class Session {
  /** Totals since the session was made: ticks run again, times it stalled, comparisons that failed. Ping is an average. */
  readonly stats = { replayed: 0, stalls: 0, mismatches: 0, pingMs: 0 };
  private readonly world: SimWorld;
  private readonly link: Link;
  private readonly player: 0 | 1;
  private readonly now: () => number;
  private readonly corrected: ((was: WorldView, is: WorldView) => void) | undefined;
  private readonly signalled: ((s: PlayerSignal) => void) | undefined;
  private readonly tale: (() => Tale) | undefined;
  private readonly names: { mine: () => Names; theirs: (names: Names) => void } | undefined;
  private readonly met: ((mine: Tale, theirs: Tale, room: number) => void) | undefined;
  private run: Run;
  private lastReached: { readonly room: number; readonly at: number };
  private stalled = false;
  /** Whether our tab is hidden. */
  private away = false;
  /** When the pause is over: Infinity while anybody is away. It has not begun if this is in the past. */
  private resumeAt = -Infinity;
  /** What `ahead` was when the pause began. */
  private aheadInPause: number | null = null;
  private lastFrameAt: number | null = null;
  /**
   * Ticks of time not run yet. Starting half way keeps frames that come about one tick apart from running now none,
   * now two.
   */
  private owed = 0.5;
  /** Buttons seen since the last tick ran. */
  private pressed: Buttons = 0;

  /**
   * `world` is at the start of the room that this player would begin in. The run begins there, or in the partner's room
   * if that comes before it, and is played in the way of player 0. `corrected` is told what the world was taken to be, and what it is, each time that ticks
   * were run again. `signalled` is told what the partner signals.
   * `tale` is asked at the start of each run for what this player has to tell. `met` hears once in each run, before
   * anything of it is certain, what both have told, and in which room it begins.
   * `names` gives what this player calls the heroes, and is told what the partner does.
   */
  constructor(opts: {
    world: SimWorld;
    link: Link;
    player: 0 | 1;
    now: () => number;
    corrected?: (was: WorldView, is: WorldView) => void;
    signalled?: (s: PlayerSignal) => void;
    tale?: () => Tale;
    met?: (mine: Tale, theirs: Tale, room: number) => void;
    names?: { mine: () => Names; theirs: (names: Names) => void };
  }) {
    this.world = opts.world;
    this.link = opts.link;
    this.player = opts.player;
    this.now = opts.now;
    this.corrected = opts.corrected;
    this.signalled = opts.signalled;
    this.tale = opts.tale;
    this.met = opts.met;
    this.names = opts.names;
    const start = this.world.view();
    this.lastReached = { room: start.room, at: 0 };
    this.run = new Run(Math.max(0, Math.floor(this.now())), start, this.tale?.());
    this.link.onMessage((m) => this.receive(m));
  }

  get status(): Status {
    if (this.isPaused) return 'paused';
    const { heardAt } = this.run;
    if (heardAt === null || this.now() - heardAt >= T.SILENCE_MS) return 'waiting';
    return this.stalled ? 'stalled' : 'playing';
  }

  /**
   * No guess can change any more what the world was at this tick, or before it. -1 as long as not even that is certain
   * where the run begins, as the partner may have to begin in an earlier room.
   */
  get certain(): number {
    const { theirRoom, room, confirmed } = this.run;
    return theirRoom === null && room > 0 ? -1 : confirmed + 1;
  }

  /** The latest tick at which the world is known for certain, as of the last frame; -1 while there is none. */
  get confirmedTick(): number {
    return this.run.settled;
  }

  /** The world at `confirmedTick`. While there is none, the one that this player would begin in. */
  get confirmed(): WorldView {
    return this.run.views.get(this.run.settled) ?? this.world.view();
  }

  /**
   * The world at every tick that has become certain since the last call, oldest first, so that nothing is missed if
   * those are many. Call once a frame, after `frame`. It is never empty: when nothing is new it holds `confirmed`.
   *
   * Usually each tick comes once and follows on the one before. If it does not, the world was replaced: a new run begins
   * at tick 0, and after a repair the last tick is told again, as it is now.
   */
  takeConfirmed(): WorldView[] {
    const { run } = this;
    const fresh: WorldView[] = [];
    while (run.told < run.settled) {
      const view = run.views.get(++run.told);
      if (view) fresh.push(view);
    }
    return fresh.length > 0 ? fresh : [this.confirmed];
  }

  /**
   * The room that both have come to for certain, and the tick at which they did: 0 if the run began there. A new object
   * each time. The world may be in the next one already, on a guess.
   */
  get reached(): { readonly room: number; readonly at: number } {
    return this.lastReached;
  }

  /** The partner's buttons, as last heard for certain. */
  get partnerHolds(): Buttons {
    return this.run.theirs.get(this.run.confirmed) ?? 0;
  }

  /** Null if the game is not paused. */
  get pause(): Pause | null {
    if (!this.isPaused) return null;
    const left = this.resumeAt === Infinity ? null : this.resumeAt - this.now();
    return { mine: this.away, theirs: this.run.theirTurn % 2 === 1, left };
  }

  private get isPaused(): boolean {
    return this.now() < this.resumeAt;
  }

  /**
   * Call when our tab is hidden and when it is shown again. The game stands still on both sides from when they hear of
   * it until COUNTDOWN_MS after both are back. The two worlds may stop some ticks apart, as with any news that is under
   * way; what one of them guessed is put right as usual. A hidden tab need not call `frame`.
   */
  setAway(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    this.run.turn++;
    this.holdUp();
    this.tellTurn();
  }

  /** Somebody has gone or come back. */
  private holdUp(): void {
    this.resumeAt = Infinity;
    this.countDown();
  }

  /** Sets when to go on, once both are there and the partner knows that we are. */
  private countDown(): void {
    const { away, run, resumeAt } = this;
    if (resumeAt === Infinity && !away && run.theirTurn % 2 === 0 && run.toldTurn) this.resumeAt = this.now() + T.COUNTDOWN_MS;
  }

  private tellTurn(): void {
    const { run } = this;
    if (!run.joined) this.sayHello();
    if (run.theirRoom === null) return;
    this.link.send({ t: 'pause', run: run.id, turn: run.turn, heard: run.theirTurn, known: run.toldTurn });
  }

  /** Tells the partner something that has no part in the game. Lost if the partner is not in this run yet. */
  say(signal: PlayerSignal): void {
    if (this.run.theirRoom !== null) this.link.send({ t: 'signal', run: this.run.id, ...signal });
  }

  /** Tells the partner what this player calls the heroes: by itself when they meet, and to be called when it changes. */
  tellNames(): void {
    if (this.names && this.run.theirRoom !== null) this.link.send({ t: 'names', run: this.run.id, names: this.names.mine() });
  }

  /** Ticks from the one the world is at to the moment of the last frame, 0 to 1: for drawing between two ticks. */
  get ahead(): number {
    return this.stalled ? 1 : (this.aheadInPause ?? this.owed);
  }

  /**
   * Call every animation frame with the buttons held now. They act 2 ticks after the tick the world is at. `at` is the
   * time the frame is for, on the same clock: frames run a little after it, not always by as much.
   */
  frame(local: Buttons, at = this.now()): void {
    const { isPaused } = this;
    this.aheadInPause = isPaused ? (this.aheadInPause ?? this.owed) : null;
    const due = this.takeDueTicks(at);
    const standing = isPaused || this.status === 'waiting';
    // What is pressed between two ticks, or while stalled, counts for the next tick to run. While the partner is away
    // there is no play: only what is still held when they return counts.
    this.pressed = standing ? local : this.pressed | local;
    this.correct();
    if (due > 0) {
      if (!standing) this.advance(due, local);
      this.sendInputs();
      if (!this.run.toldTurn) this.tellTurn();
    }
    this.run.settled = Math.min(this.certain, this.run.tick);
    this.lookWhere();
    this.takePrints();
    this.sendState();
  }

  private lookWhere(): void {
    const { room, tick, since } = this.world.view();
    const { lastReached } = this;
    const at = tick - since;
    if (at <= this.certain && (room !== lastReached.room || at !== lastReached.at)) this.lastReached = { room, at };
  }

  /** Whole ticks of time that passed since the last frame. Those that will not be run now are never caught up. */
  private takeDueTicks(at: number): number {
    this.owed += Math.max(0, at - (this.lastFrameAt ?? at)) / TICK_MS;
    this.lastFrameAt = at;
    const due = Math.floor(this.owed);
    this.owed -= due;
    return due;
  }

  private advance(due: number, local: Buttons): void {
    const { run } = this;
    const wasStalled = this.stalled;
    const from = run.tick;
    let ticks = Math.min(due, T.MAX_TICKS_PER_FRAME);
    if (this.canRun() && this.shouldSkip()) ticks--;
    for (; ticks > 0 && this.canRun(); ticks--) {
      run.own.set(run.tick + T.INPUT_DELAY, this.pressed);
      this.pressed = local;
      this.runTick();
      run.prune();
    }
    if (run.tick > from) this.pressed = 0;
    this.stalled = ticks > 0;
    if (this.stalled && !wasStalled) this.stats.stalls++;
  }

  private canRun(): boolean {
    return this.run.tick - this.run.confirmed <= T.MAX_GUESSED;
  }

  /** Runs the next tick, on a guess if the partner's buttons for it are not known. */
  private runTick(): void {
    const { run, world } = this;
    const { tick } = run;
    let theirs: Buttons;
    if (tick <= run.confirmed) {
      theirs = run.theirs.get(tick)!;
    } else {
      theirs = run.theirs.get(run.confirmed)!;
      run.guesses.set(tick, theirs);
    }
    const own = run.own.get(tick)!;
    run.saves.set(tick, world.save());
    if (!run.views.has(tick)) run.views.set(tick, world.view());
    world.step(this.player === 0 ? [own, theirs] : [theirs, own]);
    run.views.set(++run.tick, world.view());
  }

  /** Runs again what ran on a wrong guess, or on a world that had gone wrong. */
  private correct(): void {
    const { run, world } = this;
    const { repair, wrongFrom } = run;
    run.repair = null;
    run.wrongFrom = Infinity;
    if (!repair && wrongFrom >= run.tick) return;
    const was = world.view();
    let from = wrongFrom;
    if (repair && this.tryRepair(repair)) from = repair.tick;
    else if (wrongFrom < run.tick) this.replay(wrongFrom, run.saves.get(wrongFrom)!);
    else return;
    this.stats.replayed += run.tick - from;
    this.corrected?.(was, world.view());
  }

  /**
   * Puts the partner's world in the place of ours. That it matches its print does not mean that it is a world, or one
   * that can be played on. If it is not, all stays as it was, and false is returned. Only guesses may have changed, and
   * where they have, `wrongFrom` says so already.
   */
  private tryRepair({ tick, data }: StateMessage): boolean {
    const { run, world } = this;
    const present = run.tick;
    const before = world.save();
    const saves = new Map(run.saves);
    const views = new Map(run.views);
    // The partner's world may be another one at this tick already.
    run.views.delete(tick);
    try {
      this.replay(tick, data);
    } catch {
      world.restore(before);
      run.tick = present;
      for (const [t, save] of saves) run.saves.set(t, save);
      for (const [t, view] of views) run.views.set(t, view);
      return false;
    }
    run.told = Math.max(run.told, tick) - 1;
    run.prints.set(tick, run.theirPrints.get(tick)!);
    // Later prints were of the wrong world: they are taken again.
    run.nextPrint = tick + T.PRINT_EVERY;
    return true;
  }

  /** Runs again from the world `save`, which was before tick `from`, to where we are. */
  private replay(from: number, save: Uint8Array): void {
    const { run } = this;
    const present = run.tick;
    this.world.restore(save);
    run.tick = from;
    while (run.tick < present) this.runTick();
  }

  /**
   * Whether to let the partner catch up. Our lead over its messages is made up of how far we are ahead and how long
   * they took; the partner's lead over ours of the same time minus how far we are ahead.
   */
  private shouldSkip(): boolean {
    const { run } = this;
    if (run.lead === null || run.theirLead === null) return false;
    if ((run.lead - run.theirLead) / 2 <= T.MAX_AHEAD || run.tick - run.lastSkip < T.SKIP_EVERY) return false;
    run.lastSkip = run.tick;
    return true;
  }

  private sendInputs(): void {
    const { run } = this;
    // Until the partner is known to be in this run, it may not have heard of it, or not of our room.
    if (!run.joined) this.sayHello();
    if (run.heardAt === null) return;
    const last = this.lastOwn();
    if (!run.sentAt.has(last) && last > run.acked) run.sentAt.set(last, this.now());
    this.sendButtons(last);
    // After a bad spell the partner may lack more than one message holds, and could not go on without the oldest.
    const newestOfRest = last - T.MAX_BUTTONS;
    if (newestOfRest > run.acked) this.sendButtons(newestOfRest);
  }

  private sayHello(): void {
    const { id, room, way, tale } = this.run;
    this.link.send({ t: 'hello', run: id, room, way, ...(tale && { tale }) });
  }

  /** The last tick for which our buttons are settled. */
  private lastOwn(): number {
    return this.run.tick + T.INPUT_DELAY - 1;
  }

  private sendButtons(last: number): void {
    const { run } = this;
    const buttons: Buttons[] = [];
    for (let t = Math.max(0, last - T.MAX_BUTTONS + 1); t <= last; t++) buttons.push(run.own.get(t)!);
    const m: InputsMessage = { t: 'inputs', run: run.id, last, buttons, ack: run.confirmed };
    if (run.lead !== null) m.lead = run.lead;
    this.link.send(m);
  }

  /** Takes and sends the fingerprint of each due tick, once nothing before it can change any more. */
  private takePrints(): void {
    const { run } = this;
    while (run.nextPrint < run.tick && run.nextPrint <= run.confirmed + 1) {
      const tick = run.nextPrint;
      run.nextPrint += T.PRINT_EVERY;
      run.prints.set(tick, fingerprint(run.saves.get(tick)!));
      this.sendPrint(tick);
      this.compare(tick);
    }
  }

  private sendPrint(tick: number): void {
    this.link.send({ t: 'print', run: this.run.id, tick, value: this.run.prints.get(tick)! });
  }

  private compare(tick: number): void {
    const { run } = this;
    const theirs = run.theirPrints.get(tick);
    if (theirs === undefined || !run.prints.has(tick) || theirs === run.prints.get(tick)) return;
    // Once per tick, though the message may come twice. If the state gets lost, the next print shows it.
    if (tick <= run.mismatchAt) return;
    run.mismatchAt = tick;
    this.stats.mismatches++;
    if (this.player === 0) run.stateWanted = tick;
  }

  private sendState(): void {
    const { run } = this;
    const tick = run.stateWanted;
    run.stateWanted = null;
    const data = tick === null ? undefined : run.saves.get(tick);
    if (tick === null || !data) return;
    // The partner checks the state against the print, which may have got lost the first time.
    this.sendPrint(tick);
    this.link.send({ t: 'state', run: run.id, tick, data });
  }

  private receive(m: unknown): void {
    if (!isMessage(m)) return;
    if (m.t === 'names') return this.names?.theirs(m.names);
    const { run } = this;
    if (m.t === 'hello' && m.run > run.id) {
      this.restart(m.run);
      this.meet(m);
    } else if (m.run !== run.id || (m.t === 'hello' && run.newestHeard > 0)) {
      this.countStray();
    } else if (m.t === 'hello') {
      this.meet(m);
    } else if (run.theirRoom !== null && this.take(m)) {
      // What comes before the hello is as good as lost, and will be sent again.
      run.joined = true;
      run.strays = 0;
      run.heardAt = this.now();
    }
    // A hidden tab has no frames in which to tell the partner again what it does not know yet.
    if (this.away && !this.run.toldTurn) this.tellTurn();
  }

  /** The partner is in this run, and would begin in that room. */
  private meet({ room: theirRoom, way: theirWay, tale }: HelloMessage): void {
    const { run } = this;
    run.heardAt = this.now();
    if (run.theirRoom !== null) return;
    run.theirRoom = theirRoom;
    this.tellNames();
    // The world is at the start of our own.
    const way = this.player === 0 ? run.way : theirWay;
    if (theirRoom < run.room || way !== run.way) this.begin(Math.min(theirRoom, run.room), way);
    if (run.tale && tale) this.met?.(run.tale, tale, Math.min(theirRoom, run.room));
  }

  private begin(room: number, way: Way): void {
    this.world.startAt(room, way);
    this.lastReached = { room, at: 0 };
  }

  /**
   * One message of another run, or a hello from a partner that has already played in this one, is only late. Many in a
   * row mean that the partner was reloaded, or is in another run. It takes part in a new one, as that has a higher
   * number than any before. Until the partner plays, its hellos are no strays: on a slow line it sends many before our
   * answer reaches it.
   */
  private countStray(): void {
    const { run } = this;
    // Not joined: our hello is on its way to the partner already.
    if (!run.joined) return;
    run.strays++;
    if (run.strays >= T.MAX_STRAYS) this.restart(run.id + 1);
  }

  private restart(id: number): void {
    const { room } = this.lastReached;
    // What was agreed on before stays.
    const { way } = this.world.view();
    this.run = new Run(id, { room, way }, this.tale?.());
    if (this.away) this.run.turn = 1;
    if (this.isPaused) this.holdUp();
    this.stalled = false;
    this.pressed = 0;
    this.begin(room, way);
  }

  /** Uses a message of this run. False if it cannot be true. */
  private take(m: Exclude<Message, HelloMessage | { t: 'names' }>): boolean {
    switch (m.t) {
      case 'inputs':
        return this.takeInputs(m);
      case 'print':
        return this.takePrint(m.tick, m.value);
      case 'state':
        return this.takeState(m);
      case 'pause':
        return this.takePause(m);
      case 'signal':
        this.signalled?.(m);
        return true;
    }
  }

  private takeInputs({ last, buttons, ack, lead }: InputsMessage): boolean {
    const { run } = this;
    // The partner cannot know buttons we have not pressed, nor have run further than those allow.
    if (ack > this.lastOwn() || last > this.lastOwn() + T.MAX_GUESSED + T.INPUT_DELAY) return false;

    const first = last - buttons.length + 1;
    buttons.forEach((b, i) => {
      if (first + i > run.confirmed) run.theirs.set(first + i, b);
    });
    while (run.theirs.has(run.confirmed + 1)) {
      const tick = ++run.confirmed;
      if (tick < run.tick && run.guesses.get(tick) !== run.theirs.get(tick)) run.wrongFrom = Math.min(run.wrongFrom, tick);
    }

    if (ack > run.acked) this.takeAck(ack);
    if (last >= run.newestHeard) {
      run.newestHeard = last;
      const theirTick = last - T.INPUT_DELAY + 1;
      run.lead = smooth(run.lead, run.tick - theirTick);
      run.theirLead = lead ?? null;
    }
    return true;
  }

  private takeAck(ack: number): void {
    const { run } = this;
    const sentAt = run.sentAt.get(ack);
    const ping = sentAt === undefined ? Infinity : this.now() - sentAt;
    // Longer means that the partner was away, not that the connection is slow.
    // The average starts from the first one.
    if (ping < T.SILENCE_MS) this.stats.pingMs = smooth(this.stats.pingMs || null, ping);
    for (let t = run.acked + 1; t <= ack; t++) run.sentAt.delete(t);
    run.acked = ack;
  }

  private takePause({ turn, heard, known }: PauseMessage): boolean {
    const { run } = this;
    // The partner cannot know what has not happened.
    if (heard > run.turn) return false;
    run.turnHeard = Math.max(run.turnHeard, heard);
    // Also if it was away for so short a time that nothing was heard of it. What is not new is late, or told again.
    if (turn > run.theirTurn) {
      run.theirTurn = turn;
      this.holdUp();
    } else {
      this.countDown();
    }
    // Known on both sides, it is not answered, or the two would go on for ever.
    if (!known) this.tellTurn();
    return true;
  }

  private takePrint(tick: number, value: number): boolean {
    const { run } = this;
    // A tick can only be confirmed by the partner once we have pressed our buttons for all before it.
    if (tick === 0 || tick % T.PRINT_EVERY !== 0 || tick > this.lastOwn() + 1) return false;
    if (tick <= run.tick - T.HISTORY) return true;
    run.theirPrints.set(tick, value);
    this.compare(tick);
    return true;
  }

  /** Player 0 is taken to be right. Its state must be of a tick where we differ, and match the print it sent. */
  private takeState(m: StateMessage): boolean {
    const { run } = this;
    const theirs = run.theirPrints.get(m.tick);
    const ours = run.prints.get(m.tick);
    if (this.player === 0 || theirs === undefined || ours === undefined) return false;
    if (theirs !== ours && theirs === fingerprint(m.data)) run.repair = m;
    return true;
  }
}

function smooth(average: number | null, value: number): number {
  return average === null ? value : average + (value - average) * T.SMOOTHING;
}
