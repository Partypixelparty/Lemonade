import type { Transition } from "motion/react";

/** Signature spring for layoutId pills and selection highlights. */
export const spring: Transition = { type: "spring", stiffness: 420, damping: 32, mass: 1 };

/** Slightly softer spring for panels and drawers. */
export const springSoft: Transition = { type: "spring", stiffness: 340, damping: 34, mass: 1 };

/** Snappy spring for micro-interactions (icons, toggles). */
export const springSnappy: Transition = { type: "spring", stiffness: 560, damping: 30, mass: 0.7 };

export const easeOutExpo: [number, number, number, number] = [0.16, 1, 0.3, 1];
