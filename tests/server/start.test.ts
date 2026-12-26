import { expect, test } from 'vitest';
import { RoomServer } from './helpers';

test('a server that does not start can still be closed', async () => {
  const server = new RoomServer('no-such-file.ts');
  await expect(server.start()).rejects.toThrow();
  await server.close();
}, 20_000);
