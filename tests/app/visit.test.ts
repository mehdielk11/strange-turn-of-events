import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadGame } from '../../src/app/loadGame';
import { Visit } from '../../src/app/visit';
import { RoomClient } from '../../src/net/roomClient';
import { Tab, World } from '../net/browser';
import { fake, openPage } from '../ui/fakePage';

vi.mock('../../src/app/loadGame', () => ({ loadGame: vi.fn(async () => class {}) }));

const CODE = 'BCDFGH';
let world: World;
beforeEach(() => {
  vi.useFakeTimers();
  world = new World();
  openPage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** One player's page in a tab, and what it shows. */
function visit(tab: Tab) {
  let root: unknown;
  const page = { show: (screen: { root: unknown }) => void (root = screen.root), showGame: () => {}, setTitle: () => {}, goToStart: () => {}, again: () => {} };
  const visit = tab.open(() => new Visit(CODE, page));
  const client = visit['client'];
  return {
    client,
    seen: () => fake(root).seen,
    /** As when the page is loaded again: it says nothing to anyone. */
    vanish: () => {
      const socket = client['socket'] as unknown as { end(code: number): void };
      visit['over'] = true;
      client['stop']();
      socket.end(1001);
    },
  };
}

function join(): RoomClient {
  const friend = new Tab().open(() => new RoomClient(CODE, { hideAddress: false }));
  friend.join();
  return friend;
}

test('a friend whose computer sleeps does not become present when the waiting player loads the lobby again', async () => {
  const tab = new Tab();
  const before = visit(tab);
  await pass(100);
  join();
  await pass(4000);
  expect(before.seen()).toContain('Your friend is here. Choose your hero');
  // The server does not notice that the friend sleeps.
  world.tap = (data, from) => (from === 1 ? [] : [data]);
  before.vanish();
  const again = visit(tab);
  await pass(4000);
  expect(world.view().seats[1].online).toBe(true);
  expect(again.seen()).toContain('Your friend hasn’t come back yet');
  expect(again.seen()).toContain('Send your friend this link');
  // It wakes up, and its page has to say something of its own accord or be loaded again.
  world.tap = (data) => [data];
  again.client['note']({ ask: true });
  await pass(100);
  expect(again.seen()).toContain('Your friend is here. Choose your hero');
});

test.each([
  ['the picture can’t start', new Error('No picture', { cause: 'picture' }), /^The picture can’t start/],
  ['the game does not come over the line', new TypeError('Failed to fetch'), /^The game’s server can’t be reached/],
])('when %s, the player is told just that', async (_, error, told) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(loadGame).mockRejectedValue(error);
  const me = visit(new Tab());
  await pass(100);
  const friend = join();
  await pass(100);
  me.client.chooseHero(0);
  friend.chooseHero(1);
  for (const client of [me.client, friend]) client.setReady(true);
  await pass(2000);
  expect(me.seen()).toMatch(told);
  vi.mocked(loadGame).mockReset();
});
