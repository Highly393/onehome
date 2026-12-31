/**
 * Where things are in the Home picture, as shares of its width and height.
 * Measured from the 3D model by scripts/render-hero-parts.py, so what moves sits
 * exactly on the road, the chimney and the windows. Render the picture again
 * with another camera and these need to be measured again.
 */

/** Height over width of the pictures. */
export const SCENE_RATIO = 1.6;

/** Down the road towards you: x, y, and how big the car looks there. */
export const ROAD: readonly (readonly [number, number, number])[] = [
  [0.7849, 0.5136, 0.517],
  [0.7985, 0.5281, 0.558],
  [0.8064, 0.545, 0.605],
  [0.8078, 0.565, 0.661],
  [0.802, 0.589, 0.729],
  [0.7888, 0.6184, 0.811],
  [0.7683, 0.6552, 0.915],
  [0.7412, 0.7028, 1.049],
  [0.7085, 0.7668, 1.228],
  [0.6714, 0.8574, 1.483],
  [0.6323, 0.9959, 1.872],
];

/** The car's picture, as a share of the scene's width. */
export const CAR = { size: 0.12 } as const;

/** Street lamps, farthest first: x, y, scale. */
export const LAMPS: readonly (readonly [number, number, number])[] = [
  [0.712, 0.4107, 0.367],
  [0.7505, 0.4279, 0.399],
  [0.7917, 0.4469, 0.436],
  [0.8315, 0.4676, 0.481],
  [0.8658, 0.4879, 0.536],
  [0.8913, 0.5082, 0.604],
  [0.9049, 0.5342, 0.692],
  [0.9062, 0.5689, 0.809],
  [0.8974, 0.6177, 0.974],
];

/**
 * The front door, beside the porch post: its left edge and width, the height of its
 * middle top edge and how tall it is, and how much the wall leans in the picture.
 */
export const DOOR = { x: 0.5214, y: 0.7005, w: 0.0395, h: 0.0414, lean: -11 } as const;

export const CHIMNEY = [0.4757, 0.505] as const;

/** The windows people walk past, and how much of the window they fill. */
export const WINDOWS = [
  { x: 0.3733, y: 0.7015, w: 0.0604, h: 0.0344, tall: 0.86 },
  { x: 0.5153, y: 0.6393, w: 0.0478, h: 0.0318, tall: 0.66 },
] as const;

export const FIREFLIES: readonly (readonly [number, number])[] = [
  [0.14, 0.77],
  [0.27, 0.8],
  [0.36, 0.78],
  [0.62, 0.72],
  [0.08, 0.7],
  [0.86, 0.74],
];

/** Where the picture lands in its frame: it covers the frame, held to the bottom and centred. */
export function stageFor(boxWidth: number, boxHeight: number): { left: number; top: number; w: number; h: number } {
  const w = Math.max(boxWidth, boxHeight / SCENE_RATIO);
  const h = w * SCENE_RATIO;
  return { left: (boxWidth - w) / 2, top: boxHeight - h, w, h };
}
