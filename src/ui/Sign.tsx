/** A drawn sign on a 24 unit grid, in the one stroke every sign shares (`.ctl-sign`). */
export function Sign({ d }: { d: string }) {
  return (
    <svg className="ctl-sign" viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
