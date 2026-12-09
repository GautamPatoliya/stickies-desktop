'use client';

/** A push pin seen from the front: round head, a collar, a soft highlight; casts its shadow down-right. */
export function Pin({ color, x }: { color: string; x: number }) {
  return (
    <svg className="pin" viewBox="0 0 26 26" style={{ left: `${x}%` }} aria-hidden>
      <circle cx="13" cy="13" r="9" fill={color} />
      <circle cx="13" cy="13" r="9" fill="none" stroke="rgba(0,0,0,.16)" strokeWidth="1" />
      <circle cx="13" cy="13" r="5.2" fill="rgba(0,0,0,.1)" />
      <circle cx="13" cy="13" r="4.4" fill={color} />
      <ellipse cx="10.2" cy="9.6" rx="2.6" ry="1.8" fill="rgba(255,255,255,.55)" transform="rotate(-30 10.2 9.6)" />
    </svg>
  );
}
