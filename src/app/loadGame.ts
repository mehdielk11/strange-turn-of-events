import type { OnlineGame } from './onlineGame';

/** How long to wait before each further try, in ms. */
const AGAIN_MS = [1000, 2000, 4000];

let loading: Promise<typeof OnlineGame> | undefined;

/**
 * Loads the game with its physics and its drawing, which are large: the lobby is there long before. Fails if that does
 * not work after a few tries; the next call begins anew. If all is there but the picture can't start, the error's `cause`
 * is 'picture'.
 */
export function loadGame(): Promise<typeof OnlineGame> {
  return (loading ??= load().catch((error: unknown) => {
    loading = undefined;
    throw error;
  }));
}

async function load(): Promise<typeof OnlineGame> {
  for (let tries = 0; ; tries++) {
    try {
      const { OnlineGame, loadParts } = await import('./onlineGame');
      await loadParts();
      return OnlineGame;
    } catch (error) {
      if (tries === AGAIN_MS.length || (error as Error).cause === 'picture') throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, AGAIN_MS[tries]));
  }
}
