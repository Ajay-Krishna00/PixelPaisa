import { steps } from "framer-motion";

/**
 * Stepped easings — the motion equivalent of the pixel grid.
 *
 * `steps(n)` quantises an animation into n discrete frames, so a fade happens
 * in five visible jumps rather than a smooth ramp. It is what stops the motion
 * reading as generic web polish while everything else on screen is hard-edged.
 *
 * Precomputed at module scope because `steps()` allocates a closure: inlining
 * `ease: steps(3)` in a component would build a new easing function on every
 * render, and the bar chart renders dozens of animated cells.
 */
export const STEP_3 = steps(3);
export const STEP_4 = steps(4);
export const STEP_5 = steps(5);
export const STEP_6 = steps(6);

/** Sheets and anything draggable — mass should feel continuous, not quantised. */
export const SPRING_SHEET = {
  type: "spring",
  stiffness: 420,
  damping: 36,
} as const;
