// How the canvas draws: antialiasing and the tone map, the same on the page and the contact sheet.
import { NeutralToneMapping } from 'three';
import { LIGHTS } from './view.ts';
import { leaveOutClockNotice } from './threeConsole.ts';

// Before the first canvas makes its clock.
leaveOutClockNotice();

/**
 * The Neutral tone map keeps a color's hue and rolls only the brightest values off, so white
 * paper in full sun holds its fibers instead of clipping. It applies to the lit materials (paper,
 * gravel, slab, rocks); the sky, blossom and petals draw their colors as written.
 */
export const RENDERER = {
  antialias: true,
  /** The fold arrow's overlapping parts are each drawn once a pixel by stencil (`Arrow.tsx`). */
  stencil: true,
  toneMapping: NeutralToneMapping,
  toneMappingExposure: LIGHTS.exposure,
} as const;

/** The contact sheet's canvas is read back for screenshots. */
export const SHEET_RENDERER = { ...RENDERER, preserveDrawingBuffer: true } as const;
