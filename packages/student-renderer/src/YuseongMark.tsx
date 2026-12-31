import React from "react";

/** Decorative companion to the localized success message. */
export function YuseongMark({ size = 32 }: { size?: number } = {}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" fill="none">
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3 22 6-5m-4 10 7-5m-1 7 4-3" />
        <path d="m20 3 3.1 5.7 6.3 1.3-4.4 4.8.7 6.5-5.9-2.7-6 2.6.9-6.5-4.3-4.9 6.4-1.1Z" fill="var(--mm-color-primary-soft)" />
        <path d="M17 12.5v.6m5-.6v.6m-4.4 2.3q1.8 1.8 3.6 0" />
      </g>
    </svg>
  );
}
