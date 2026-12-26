export const Btn = { Left: 1, Right: 2, Jump: 4, Brace: 8, Tug: 16, Skill: 32, Reset: 64, Grab: 128 } as const;

/** Bits of `Btn` held during one step. */
export type Buttons = number;
