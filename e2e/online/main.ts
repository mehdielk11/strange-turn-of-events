import { addTestHook } from '../../src/app/testHook';
import { RoomClient, type RoomState } from '../../src/net/roomClient';
import { Session } from '../../src/net/session';
import type { Scene } from '../../src/render/scene';
import { greyRoom } from '../../src/sim/room';
import { initSim, SimWorld } from '../../src/sim/world';

/** What the checks use, besides `__grey` for the session that is being played. */
export type Online = {
  create(): Promise<string>;
  /** Only on a room's own page, /r/CODE. */
  readonly client: RoomClient;
  /** Every state so far, with the time in ms since 1970. */
  readonly states: readonly (Omit<RoomState, 'link'> & { at: number })[];
  /** How many links there were so far. */
  readonly links: number;
  readonly session: Session;
  /** No frames any more, as in a hidden tab, or again. */
  hide(hidden: boolean): void;
};

declare global {
  interface Window {
    __online: Online;
  }
}

await initSim();
const now = (): number => performance.timeOrigin + performance.now();
/** Nothing is drawn. */
const noScene = { draw: () => {} } as unknown as Scene;

const states: Online['states'][number][] = [];
let links = 0;
let session: Session | undefined;
let request = 0;
let hidden = false;

const code = /^\/r\/(\w+)$/.exec(location.pathname)?.[1];
const client = new RoomClient(code ?? '', { hideAddress: location.search === '?hide' });
let playing: RoomState['link'];
client.onChange(({ link, ...state }) => {
  states.push({ ...state, at: now() });
  document.getElementById('phase')!.textContent = state.phase;
  if (link && link !== playing) play(link, state.seat!);
  playing = link;
});

/** Plays on a link until there is another. */
function play(link: NonNullable<RoomState['link']>, player: 0 | 1): void {
  links++;
  cancelAnimationFrame(request);
  const world = new SimWorld(greyRoom);
  session = new Session({ world, link, player, now });
  const runFrame = addTestHook(session, world, player, noScene);
  const frame = (time: number): void => {
    request = requestAnimationFrame(frame);
    if (!hidden) runFrame(0, performance.timeOrigin + time);
  };
  request = requestAnimationFrame(frame);
}

window.__online = {
  create: () => RoomClient.create(),
  client,
  states,
  get links() {
    return links;
  },
  get session() {
    return session!;
  },
  hide: (h) => {
    hidden = h;
  },
};
if (code) client.join();
