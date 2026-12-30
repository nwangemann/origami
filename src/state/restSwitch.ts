// `?rest=1` in the address the page opens on turns on an option that is off by default: each fold is shown
// once, then the paper rests before it with its fold lines standing (docs/motion.md, "The resting
// order"). It holds for the page visit.
export const restsBeforeFolds: boolean =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('rest') === '1';
