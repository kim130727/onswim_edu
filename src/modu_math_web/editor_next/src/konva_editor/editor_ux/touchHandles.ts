// Use the larger targets on hybrid tablets even when a mouse is connected.
const touch = typeof window !== "undefined" && window.matchMedia?.("(any-pointer: coarse)").matches;
export const handleRadius = touch ? 8 : 6;
export const handleHitWidth = touch ? 28 : 16;
export const anchorSize = touch ? 18 : 10;
