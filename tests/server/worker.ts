import server from '../../server/index';
import { Room as RealRoom } from '../../server/room';

export default server;

/** The room server as it is, with two more requests that only a test can make. */
export class Room extends RealRoom {
  private ahead?: number;

  /** Also called while the room is being made, when nothing here is set yet. */
  protected override now(): number {
    return Date.now() + (this.ahead ?? 0);
  }

  override async fetch(request: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    const { storage } = this.ctx;
    if (pathname === '/test/later') {
      // Turns this room's clock forward, and has the alarm go off if that is when it would have.
      this.ahead = (this.ahead ?? 0) + Number(searchParams.get('ms'));
      const due = await storage.getAlarm();
      if (due !== null && due <= this.now()) await storage.setAlarm(Date.now());
      return new Response();
    }
    if (pathname === '/test/stored') {
      return Response.json({ entries: [...storage.kv.list()], alarm: await storage.getAlarm() });
    }
    return super.fetch(request);
  }
}
