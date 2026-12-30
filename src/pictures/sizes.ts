/**
 * The sides of the small copies of each model's picture, in pixels, each in a folder of that name:
 * 52 for the list beside the model, 128 for the strip and its sheet (docs/design.md).
 */
export const SMALL_PICTURES = [52, 128] as const;

export type SmallPicture = (typeof SMALL_PICTURES)[number];
