import server from '../../server/index';
import { Room as RealRoom } from '../../server/room';

export { Visitors } from '../../server/visitors';
export default server;

/** From `at` on, by the real clock, the room's clock is this much ahead, or else stands still at a moment. */
type Shift = { at: number; ahead: number; still?: number };

/** What each room was woken for. Kept outside the room, which is not always in memory. */
const counts = new Map<string, { messages: number; alarms: number }>();

/** The room server as it is, with a few more requests that only a test can make. */
export class Room extends RealRoom {
  private rang = () => {};

  /** In storage, as a room taken out of memory must not go back in time. */
  private get shifts(): Shift[] {
    return this.ctx.storage.kv.get<Shift[]>('test') ?? [];
  }

  private get counts() {
    const id = this.ctx.id.toString();
    if (!counts.has(id)) counts.set(id, { messages: 0, alarms: 0 });
    return counts.get(id)!;
  }

  protected override now(): number {
    return this.toRoomTime(Date.now());
  }

  protected override lastBeat(socket: WebSocket): number {
    return this.toRoomTime(super.lastBeat(socket));
  }

  private toRoomTime(real: number): number {
    const shift = this.shifts.findLast(({ at }) => at <= real);
    return shift?.still ?? real + (shift?.ahead ?? 0);
  }

  override webSocketMessage(socket: WebSocket, text: string | ArrayBuffer): void {
    this.counts.messages++;
    super.webSocketMessage(socket, text);
  }

  override async alarm(): Promise<void> {
    this.counts.alarms++;
    await super.alarm();
    this.rang();
  }

  override async fetch(request: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    const { storage } = this.ctx;
    if (pathname === '/test/later') {
      // A heartbeat from before must be earlier by the clock, too.
      while (this.ctx.getWebSockets().some((s) => super.lastBeat(s) >= Date.now())) await scheduler.wait(1);
      const ahead = (this.shifts.at(-1)?.ahead ?? 0) + Number(searchParams.get('ms'));
      storage.kv.put('test', [...this.shifts, { at: Date.now(), ahead }]);
      // The alarm goes off if that is when it would have.
      const due = await storage.getAlarm();
      if (due !== null && due <= this.now()) {
        const rang = new Promise<void>((resolve) => (this.rang = resolve));
        await storage.setAlarm(Date.now());
        await rang;
      }
      return new Response();
    }
    if (pathname === '/test/still') {
      storage.kv.put('test', [...this.shifts, { at: Date.now(), ahead: 0, still: this.now() }]);
      return new Response();
    }
    if (pathname === '/test/stored') {
      const entries = [...storage.kv.list()].filter(([name]) => name !== 'test');
      return Response.json({ entries, alarm: await storage.getAlarm(), ...this.counts });
    }
    return super.fetch(request);
  }
}
