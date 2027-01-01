// The paths of the interface's drawn signs, on a 24 unit grid (`Sign`): straight strokes only.
export const SIGNS = {
  previous: 'M14.5 5.5L8 12l6.5 6.5',
  next: 'M9.5 5.5L16 12l-6.5 6.5',
  // An octagon's seven sides, open where the arrow's corner stands.
  replay: 'M20 12l-2.34 5.66L12 20l-5.66-2.34L4 12l2.34-5.66L12 4l5.1 2.1M20 3.5v5.5h-5.5',
  sound: 'M3 9.5v5h3.5l5 4v-13l-5 4zM15 8.5l2.2 3.5-2.2 3.5M18 5.5l4 6.5-4 6.5',
  soundOff: 'M3 9.5v5h3.5l5 4v-13l-5 4zM15.5 9.5l5 5M20.5 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
} as const;
