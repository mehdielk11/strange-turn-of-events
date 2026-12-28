import { expect, test } from 'vitest';
import { MenuPad } from '../../src/input/menuPad';

test('each press of the gamepad is told once, and what was down before is not', () => {
  const told: string[] = [];
  let pad: Gamepad | null = null;
  const put = (down: number[], axes = [0, 0]): void => {
    pad = { connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) } as unknown as Gamepad;
    menu.look();
  };
  const menu = new MenuPad((what, stick) => told.push(stick ? `stick ${what}` : what), () => [pad]);
  menu.look();
  put([0]);
  expect(told).toEqual([]);
  put([]);
  put([0]);
  put([0]);
  put([9, 13], [0.1, -0.9]);
  put([1], [0.9, 0]);
  expect(told).toEqual(['press', 'menu', 'down', 'stick up', 'back', 'stick right']);
});
