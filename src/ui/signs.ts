// The paths of the interface's drawn signs, on a 24 unit grid (`Sign`).
export const SIGNS = {
  previous: 'M14.5 5.5L8 12l6.5 6.5',
  next: 'M9.5 5.5L16 12l-6.5 6.5',
  replay: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5',
  sound: 'M3 9.5v5h3.5l5 4v-13l-5 4zM15 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  soundOff: 'M3 9.5v5h3.5l5 4v-13l-5 4zM15.5 9.5l5 5M20.5 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
} as const;
